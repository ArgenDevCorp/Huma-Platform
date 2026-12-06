-- B15 (panel, T7): paused-send flag for the dashboard (decision 26) and cancelling a pending
-- payslip with the misdelivery record (decision 54). New functions only: nothing shared with
-- other blocks is redefined here.

-- True when a sending batch waits because send_started_by lost payslips:edit (decision 26).
create or replace function public.payslip_batch_paused(p_org uuid, p_batch uuid)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'view');
  select * into b from public.payslip_batches x where x.organization_id = p_org and x.id = p_batch;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return b.status = 'sending' and not private.user_can_edit_payslips(p_org, b.send_started_by);
end;
$$;

revoke execute on function public.payslip_batch_paused(uuid, uuid) from public, anon;
grant execute on function public.payslip_batch_paused(uuid, uuid) to authenticated;

-- Cancels the pending payslip of an item (decision 4). When the link was already opened the
-- reason is mandatory (3..500) and 'payslip.misdelivered' is audited (decision 54).
-- Returns whether the payslip had been viewed.
create or replace function public.cancel_payslip_item(p_org uuid, p_item uuid, p_reason text default null,
  p_ip inet default null)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  i public.payslip_batch_items;
  v_viewed boolean;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  select * into i from public.payslip_batch_items x where x.organization_id = p_org and x.id = p_item for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if i.status <> 'dispatched' or i.recipient_id is null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  select exists (
    select 1 from public.signature_links l
    where l.organization_id = p_org and l.recipient_id = i.recipient_id and l.viewed_at is not null
  ) into v_viewed;
  if v_reason is not null and length(v_reason) not between 3 and 500 then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  if v_viewed and v_reason is null then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  -- Same transition, lock, link revocation and audit as B6 (permission by recipient module).
  perform public.cancel_document(p_org, i.recipient_id, p_ip);
  if v_viewed then
    perform private.write_audit(p_org, 'payslip.misdelivered', 'payslip_batch', i.batch_id::text,
      jsonb_build_object('itemId', i.id, 'viewed', true, 'reasonLength', length(v_reason)), p_ip);
  end if;
  return v_viewed;
end;
$$;

revoke execute on function public.cancel_payslip_item(uuid, uuid, text, inet) from public, anon;
grant execute on function public.cancel_payslip_item(uuid, uuid, text, inet) to authenticated;

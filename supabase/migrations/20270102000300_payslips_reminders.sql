-- B15 T3: staggered payslip reminders and escalation to the leader (decisions 39, 42, 43).
-- Called by the cron job `payslips.reminders` (every 10 minutes) with the service role.

-- One reminder per step and recipient (key payslip_remind:<recipient>:<step>); when steps were
-- skipped (cron down) only the last due step goes out. Escalation: one mail per batch and leader
-- (key payslip_escalation:<batch>:<manager>), names read at render time.
create or replace function public.run_payslip_reminders(p_now timestamptz default now(), p_limit integer default 500)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_limit integer := least(greatest(coalesce(p_limit, 500), 1), 500);
  v_count integer := 0;
  b record;
  r record;
  v_today date;
  v_step integer;
  v_key text;
  v_outbox uuid;
  v_params jsonb;
begin
  for b in
    select pb.*, g.timezone, coalesce(s.send_hour_local, 10) as send_hour
    from public.payslip_batches pb
    join public.organizations g on g.id = pb.organization_id
    left join public.payslip_settings s on s.organization_id = pb.organization_id
    where pb.status in ('sending', 'sent')
      and (cardinality(pb.reminder_days) > 0 or pb.escalate_after_days is not null)
      and extract(hour from v_now at time zone g.timezone) = coalesce(s.send_hour_local, 10)
    order by pb.send_started_at
  loop
    exit when v_count >= v_limit;
    v_today := (v_now at time zone b.timezone)::date;

    -- Reminders: pending recipients with a live link (decision 43: never expired ones).
    for r in
      select dr.id, dr.employee_id, dr.document_id, l.id as link_id, l.signer_email,
             v_today - (i.dispatched_at at time zone b.timezone)::date as days
      from public.payslip_batch_items i
      join public.document_recipients dr on dr.organization_id = i.organization_id and dr.id = i.recipient_id
      join public.signature_links l on l.organization_id = dr.organization_id and l.recipient_id = dr.id
        and l.revoked_at is null and l.expires_at > v_now
      where i.organization_id = b.organization_id and i.batch_id = b.id and i.status = 'dispatched'
        and dr.status = 'pending'
      order by i.dispatched_at, i.id
    loop
      exit when v_count >= v_limit;
      select max(x.i) into v_step from unnest(b.reminder_days) with ordinality as x (d, i) where x.d <= r.days;
      continue when v_step is null;
      v_key := 'payslip_remind:' || r.id || ':' || v_step;
      -- This step or a later one already went out (only the last due step is sent). Exact keys
      -- (at most 5 steps) so the unique index on idempotency_key is used.
      continue when exists (
        select 1 from public.email_outbox o
        where o.idempotency_key = any (array(select 'payslip_remind:' || r.id || ':' || g
                                             from generate_series(v_step, 5) g)));
      v_params := jsonb_build_object('documentId', r.document_id, 'recipientId', r.id, 'payslip', true,
        'automatic', true, 'step', v_step);
      v_outbox := null;
      begin
        v_outbox := private.email_enqueue(b.organization_id, 'signature_reminder', 'signature_reminder', null,
          'employee', r.employee_id, r.signer_email::text, v_params, 'signature_links', r.link_id, 'signature',
          v_key, true);
      exception when sqlstate 'P0001' then
        -- Over the daily cap: record the step as suppressed so it is not retried every run.
        insert into public.email_outbox (organization_id, kind, template_key, recipient_type, recipient_id,
          to_address, params, status, last_error_code, idempotency_key)
        values (b.organization_id, 'signature_reminder', 'signature_reminder', 'employee', r.employee_id,
          r.signer_email, v_params, 'suppressed', 'quota', v_key)
        on conflict (idempotency_key) do nothing;
        v_count := v_count + 1;
        continue;
      end;
      update public.document_recipients set reminded_at = v_now where id = r.id;
      perform private.sig_event(b.organization_id, r.id, r.link_id, 'reminded', null, null, null,
        jsonb_build_object('outboxId', v_outbox, 'automatic', true, 'step', v_step));
      v_count := v_count + 1;
    end loop;

    -- Escalation to the direct leader (optional per batch, off by default).
    continue when b.escalate_after_days is null or b.send_started_at is null
      or v_today - (b.send_started_at at time zone b.timezone)::date < b.escalate_after_days;
    for r in
      select distinct m.id as manager_id, m.work_email
      from public.payslip_batch_items i
      join public.document_recipients dr on dr.organization_id = i.organization_id and dr.id = i.recipient_id
      join public.employees e on e.organization_id = i.organization_id and e.id = i.employee_id
      join public.employees m on m.organization_id = e.organization_id and m.id = e.manager_id
      where i.organization_id = b.organization_id and i.batch_id = b.id and i.status = 'dispatched'
        and dr.status = 'pending' and m.stage <> 'exited' and m.work_email is not null
    loop
      exit when v_count >= v_limit;
      v_key := 'payslip_escalation:' || b.id || ':' || r.manager_id;
      continue when exists (select 1 from public.email_outbox o where o.idempotency_key = v_key);
      v_params := jsonb_build_object('batchId', b.id, 'managerEmployeeId', r.manager_id);
      begin
        perform private.email_enqueue(b.organization_id, 'payslip_escalation', 'payslip_escalation', null,
          'employee', r.manager_id, r.work_email::text, v_params, null, null, null, v_key, true);
      exception when sqlstate 'P0001' then
        insert into public.email_outbox (organization_id, kind, template_key, recipient_type, recipient_id,
          to_address, params, status, last_error_code, idempotency_key)
        values (b.organization_id, 'payslip_escalation', 'payslip_escalation', 'employee', r.manager_id,
          r.work_email, v_params, 'suppressed', 'quota', v_key)
        on conflict (idempotency_key) do nothing;
      end;
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end;
$$;

-- Names of the leader's direct reports still pending in the batch, read at render time (B13
-- part C pattern). Only names: no amounts, no decline reasons. null = nothing pending.
create or replace function public.payslip_escalation_render_vars(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.email_outbox;
  b public.payslip_batches;
  v_names text[];
begin
  select * into o from public.email_outbox x where x.id = p_id and x.kind = 'payslip_escalation';
  if not found or not private.is_uuid(o.params ->> 'batchId') or not private.is_uuid(o.params ->> 'managerEmployeeId') then
    return null;
  end if;
  select * into b from public.payslip_batches x
  where x.organization_id = o.organization_id and x.id = (o.params ->> 'batchId')::uuid;
  if not found or b.status = 'cancelled' then
    return null;
  end if;
  select array_agg(e.full_name order by e.full_name) into v_names
  from public.payslip_batch_items i
  join public.document_recipients dr on dr.organization_id = i.organization_id and dr.id = i.recipient_id
  join public.employees e on e.organization_id = i.organization_id and e.id = i.employee_id
  where i.organization_id = b.organization_id and i.batch_id = b.id and i.status = 'dispatched'
    and dr.status = 'pending' and e.manager_id = (o.params ->> 'managerEmployeeId')::uuid;
  if v_names is null then
    return null;
  end if;
  return jsonb_build_object('documentName', b.document_name, 'label', b.label,
    'names', to_jsonb(v_names[1:30]), 'more', greatest(cardinality(v_names) - 30, 0));
end;
$$;

revoke all on function
  public.run_payslip_reminders(timestamptz, integer),
  public.payslip_escalation_render_vars(uuid)
  from public, anon, authenticated;
grant execute on function
  public.run_payslip_reminders(timestamptz, integer),
  public.payslip_escalation_render_vars(uuid)
  to service_role;

-- B15 security fixes (review of f671f45).
--
-- 1. Payslip uploads: the Worker reserves every object it uploads (file id, sha256, scan verdict)
--    with the service role before the upload; registering a payslip file consumes that
--    reservation and must declare the same hash and verdict. A path already queued in the object
--    trash can never be registered again, and the purge skips any path a file row references.
--    Reservations never consumed (rejected RPC, failed cleanup) move to the trash after an hour.
-- 2. The constancia and the paper scan of a payslip (IP and browser) need payslips:edit also
--    through the record (kind employee_file) and are hidden from view-only rows (decision 32).
-- 3. document_rows never returns payslip rows (they live in payslip_item_rows, without mails)
--    and sig_link_info hides the signer mail of a payslip below payslips:edit (decision 19).
-- 4. Link expiry of a payslip dispatched when the due date is (almost) over: link_days from
--    now instead of a link that dies within the hour.
-- 5. cancel_document refuses payslip recipients: cancel_payslip_item enforces the reason and
--    the misdelivery record (decision 54), and now also records the employee.
-- 6. Match oracle: every 2 HMACs (one DNI variant, types "" and "dni") count as one identifier.
--
-- Ordering rule: later than every migration in develop; each object starts from its current
-- definition (named in its comment).

-- ---------------------------------------------------------------------------
-- 1. Upload reservations
-- ---------------------------------------------------------------------------
create table private.payslip_upload_reservations (
  file_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  object_path text not null unique
    check (object_path ~ '^[0-9a-f-]{36}/payslips/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  scan_status public.file_scan_status not null,
  created_at timestamptz not null default now()
);
create index payslip_upload_reservations_created_idx on private.payslip_upload_reservations (created_at);
create index payslip_upload_reservations_org_idx on private.payslip_upload_reservations (organization_id);
alter table private.payslip_upload_reservations enable row level security;
alter table private.payslip_upload_reservations force row level security;
revoke all on private.payslip_upload_reservations from public, anon, authenticated, service_role;

-- Service role only: the Worker calls it with the admin client after its own permission check,
-- the B3 validation, the sha256 and the scanner, and before uploading the object.
create or replace function public.payslip_reserve_upload(p_org uuid, p_file_id uuid, p_sha256 text,
  p_scan_status public.file_scan_status)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_org is null or p_file_id is null or coalesce(p_sha256, '') !~ '^[0-9a-f]{64}$'
     or p_scan_status is null or p_scan_status = 'infected' then
    raise exception 'invalid reservation' using errcode = '22023';
  end if;
  if not exists (select 1 from public.organizations o where o.id = p_org) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into private.payslip_upload_reservations (file_id, organization_id, object_path, sha256, scan_status)
  values (p_file_id, p_org, p_org::text || '/payslips/' || p_file_id::text, p_sha256, p_scan_status);
exception when unique_violation then
  raise exception 'invalid reservation' using errcode = '22023';
end;
$$;

revoke all on function public.payslip_reserve_upload(uuid, uuid, text, public.file_scan_status)
  from public, anon, authenticated;
grant execute on function public.payslip_reserve_upload(uuid, uuid, text, public.file_scan_status) to service_role;

-- Same body as 20270102000100_payslips.sql plus the payslips reservation: the hash and the scan
-- verdict of a payslip come from what the Worker reserved, never from the caller alone.
create or replace function private.register_stored_file(
  p_org uuid,
  p_area public.file_area,
  p_employee uuid,
  p_file jsonb,
  p_via text,
  p_allowed_mimes text[]
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_path text;
  v_mime text;
  v_size bigint;
  v_scan public.file_scan_status;
  v_obj_size text;
  v_obj_mime text;
  v_res private.payslip_upload_reservations;
begin
  if p_file is null or jsonb_typeof(p_file) <> 'object' then
    raise exception 'file must be an object' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_file) k
             where k not in ('id', 'originalName', 'mimeType', 'sizeBytes', 'sha256', 'scanStatus', 'scanEngine')) then
    raise exception 'unknown file key' using errcode = '22023';
  end if;
  if not private.is_uuid(p_file ->> 'id') then
    raise exception 'invalid file id' using errcode = '22023';
  end if;
  v_id := (p_file ->> 'id')::uuid;
  v_mime := p_file ->> 'mimeType';
  if jsonb_typeof(p_file -> 'sizeBytes') is distinct from 'number' then
    raise exception 'invalid file size' using errcode = '22023';
  end if;
  v_size := (p_file ->> 'sizeBytes')::bigint;
  v_scan := coalesce(p_file ->> 'scanStatus', 'not_scanned')::public.file_scan_status;
  if v_scan = 'infected' then
    raise exception 'infected files are never stored' using errcode = '22023';
  end if;
  if v_mime is null or not (v_mime = any (p_allowed_mimes)) then
    raise exception 'file type not allowed here' using errcode = '22023';
  end if;

  v_path := case p_area
    when 'employees' then p_org::text || '/employees/' || p_employee::text || '/' || v_id::text
    when 'org_resources' then p_org::text || '/org_resources/' || v_id::text
    when 'payslips' then p_org::text || '/payslips/' || v_id::text
    else p_org::text || '/documents/' || v_id::text
  end;
  select o.metadata ->> 'size', o.metadata ->> 'mimetype' into v_obj_size, v_obj_mime
  from storage.objects o
  where o.bucket_id = 'org-files' and o.name = v_path;
  if not found or v_obj_size is null or v_obj_size !~ '^[0-9]{1,12}$'
     or v_obj_size::bigint <> v_size or v_obj_mime is distinct from v_mime then
    raise exception 'object_mismatch' using errcode = 'P0001';
  end if;

  if p_area = 'payslips' then
    -- A removed payslip's object is queued for deletion: it is never registered again.
    if exists (select 1 from private.payslip_object_trash t where t.object_path = v_path) then
      raise exception 'object_mismatch' using errcode = 'P0001';
    end if;
    delete from private.payslip_upload_reservations u
    where u.file_id = v_id and u.organization_id = p_org and u.object_path = v_path
    returning * into v_res;
    if v_res.file_id is null or (p_file ->> 'sha256') is distinct from v_res.sha256 or v_scan <> v_res.scan_status then
      raise exception 'object_mismatch' using errcode = 'P0001';
    end if;
  end if;

  insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type,
    size_bytes, sha256, scan_status, scanned_at, scan_engine, uploaded_by, uploaded_via)
  values (v_id, p_org, p_area, p_employee, v_path, p_file ->> 'originalName', v_mime, v_size, p_file ->> 'sha256',
    v_scan, case when v_scan in ('clean', 'skipped') then now() end, p_file ->> 'scanEngine',
    case when p_via = 'app' then (select auth.uid()) end, p_via);
  return v_id;
end;
$$;

-- Same signature as 20270102000100_payslips.sql. Stale reservations go to the trash first; a
-- trashed path that a file row references again is live and leaves the trash untouched.
create or replace function public.payslip_trash_pending(p_limit integer default 200)
returns table (id bigint, object_path text)
language plpgsql volatile security definer set search_path = ''
as $$
begin
  with stale as (
    delete from private.payslip_upload_reservations u
    where u.created_at < now() - interval '1 hour'
    returning u.organization_id, u.object_path
  )
  insert into private.payslip_object_trash (organization_id, object_path)
  select s.organization_id, s.object_path from stale s
  where not exists (select 1 from public.stored_files f where f.object_path = s.object_path)
  on conflict on constraint payslip_object_trash_object_path_key do nothing;

  delete from private.payslip_object_trash t
  where exists (select 1 from public.stored_files f where f.object_path = t.object_path);

  return query
  update private.payslip_object_trash t set attempts = least(t.attempts + 1, 32000)
  where t.id in (select x.id from private.payslip_object_trash x
                 order by x.attempts, x.created_at limit least(greatest(coalesce(p_limit, 200), 1), 200))
  returning t.id, t.object_path;
end;
$$;

revoke all on function public.payslip_trash_pending(integer) from public, anon, authenticated;
grant execute on function public.payslip_trash_pending(integer) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Constancia and paper scan of a payslip (latest: 20270102000200_payslips_b6.sql)
-- ---------------------------------------------------------------------------
create or replace function public.authorize_file_download(p_org uuid, p_kind text, p_id uuid, p_ip inet default null)
returns table (object_path text, download_name text, mime_type text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_file public.stored_files;
  v_category text;
  v_source text;
  v_recipient uuid;
begin
  if p_kind = 'employee_file' then
    perform private.require_access(p_org, array['records']::public.app_module[], 'view');
    select sf.* into v_file
    from public.employee_files ef
    join public.stored_files sf on sf.organization_id = ef.organization_id and sf.id = ef.file_id
    where ef.organization_id = p_org and ef.id = p_id;
    select ef.category, ef.source::text, ef.document_recipient_id into v_category, v_source, v_recipient
    from public.employee_files ef
    where ef.organization_id = p_org and ef.id = p_id;
    -- Decision 34: the Payslips folder also needs payslips:view.
    if v_category = 'payslips' then
      perform private.require_access(p_org, array['payslips']::public.app_module[], 'view');
    end if;
    -- Decision 32: the constancia and the paper scan of a payslip carry IP and browser.
    if v_source in ('signature_evidence', 'signature_offline')
       and (v_category = 'payslips' or private.recipient_module(p_org, v_recipient) = 'payslips') then
      perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
    end if;
  elsif p_kind = 'document_recipient' then
    perform private.require_access(p_org, array[private.recipient_module(p_org, p_id)], 'view');
    select sf.* into v_file
    from public.document_recipients r
    join public.documents d on d.organization_id = r.organization_id and d.id = r.document_id
    join public.stored_files sf on sf.organization_id = d.organization_id and sf.id = d.file_id
    where r.organization_id = p_org and r.id = p_id;
  elsif p_kind = 'signature_evidence' then
    perform private.require_access(p_org, array[private.recipient_module(p_org, p_id)], 'edit');
    select sf.* into v_file
    from public.document_recipients r
    join public.stored_files sf on sf.organization_id = r.organization_id and sf.id = r.evidence_file_id
    where r.organization_id = p_org and r.id = p_id;
  elsif p_kind = 'signature_offline' then
    perform private.require_access(p_org, array[private.recipient_module(p_org, p_id)], 'edit');
    select sf.* into v_file
    from public.document_recipients r
    join public.stored_files sf on sf.organization_id = r.organization_id and sf.id = r.offline_file_id
    where r.organization_id = p_org and r.id = p_id;
  else
    raise exception 'invalid kind' using errcode = '22023';
  end if;
  if v_file.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_file.scan_status = 'infected' then
    raise exception 'file_blocked' using errcode = 'P0001';
  end if;
  if v_file.scan_status = 'pending' then
    raise exception 'file_pending_scan' using errcode = 'P0001';
  end if;

  perform private.write_audit(p_org, 'file.downloaded', p_kind, p_id::text,
    jsonb_build_object('kind', p_kind, 'id', p_id, 'fileId', v_file.id), p_ip);
  return query select v_file.object_path, v_file.original_name, v_file.mime_type;
end;
$$;

-- Latest: 20270102000100_payslips.sql, plus decision 32 for the constancia and scan rows.
drop policy employee_files_select on public.employee_files;
create policy employee_files_select on public.employee_files for select to authenticated
  using (
    (select private.can_access(organization_id, 'records', 'view'))
    and (category is distinct from 'payslips' or (select private.can_access(organization_id, 'payslips', 'view')))
    and (category is distinct from 'payslips' or source not in ('signature_evidence', 'signature_offline')
         or (select private.can_access(organization_id, 'payslips', 'edit')))
  );

-- ---------------------------------------------------------------------------
-- 3. Mails of payslip recipients
-- ---------------------------------------------------------------------------
-- Same body as 20270102000200_payslips_b6.sql; the signer mail of a payslip (personal mail of
-- an exited employee) only at payslips:edit.
create or replace function private.sig_link_info(p_org uuid, p_recipient uuid)
returns table (expires_at timestamptz, signer_email text, viewed_at timestamptz, electronic boolean)
language sql stable security definer set search_path = ''
as $$
  select l.expires_at,
         case when private.recipient_module(p_org, p_recipient) <> 'payslips'
                   or private.can_access(p_org, 'payslips', 'edit')
              then l.signer_email::text end,
         l.viewed_at,
         exists (select 1 from public.signature_consents c where c.recipient_id = p_recipient)
  from (select 1) one
  left join lateral (
    select x.expires_at, x.signer_email, x.viewed_at from public.signature_links x
    where x.organization_id = p_org and x.recipient_id = p_recipient and x.revoked_at is null
    order by x.created_at desc limit 1
  ) l on true
  where private.can_access(p_org, private.recipient_module(p_org, p_recipient), 'view');
$$;

-- Same columns as 20270102000100_payslips.sql. Payslip documents (batch_id set) are read through
-- payslip_item_rows, which never returns mails; here they are left out.
create or replace view public.document_rows with (security_invoker = true) as
select
  r.id,
  r.organization_id,
  r.document_id,
  d.name,
  d.category,
  d.message,
  d.due_date,
  sf.id as file_id,
  sf.original_name,
  r.employee_id,
  e.full_name as recipient_name,
  e.work_email as recipient_email,
  r.status,
  case
    when r.status = 'pending'
         and (d.due_date < private.org_today(r.organization_id) or li.expires_at <= now()) then 'expired'
    when r.status = 'signed' and r.evidence_file_id is null and coalesce(li.electronic, false) then 'evidence_pending'
    else r.status::text
  end as display_status,
  r.sent_on,
  r.signed_on,
  r.reminded_at,
  r.created_at,
  d.signature_required,
  r.signed_at,
  r.declined_at,
  r.decline_reason,
  r.evidence_file_id,
  r.offline_file_id,
  li.expires_at as link_expires_at,
  li.signer_email,
  li.viewed_at as link_viewed_at,
  d.batch_id
from public.document_recipients r
join public.documents d on d.organization_id = r.organization_id and d.id = r.document_id
join public.employees e on e.organization_id = r.organization_id and e.id = r.employee_id
left join public.stored_files sf on sf.organization_id = d.organization_id and sf.id = d.file_id
left join lateral private.sig_link_info(r.organization_id, r.id) li on true
where d.batch_id is null;

-- ---------------------------------------------------------------------------
-- 4. Link expiry (latest: 20270102000200_payslips_b6.sql)
-- ---------------------------------------------------------------------------
-- link_days from now, clamped to the end of the due date (org timezone) only while that end is
-- more than a day away. A payslip added, retried or replaced later gets the full link_days.
create or replace function private.payslip_link_expiry(p_org uuid, p_batch public.payslip_batches, p_clamp boolean)
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select case when p_clamp and p_batch.due_date is not null
                   and ((p_batch.due_date + 1)::timestamp at time zone g.timezone) > now() + interval '1 day'
    then least(now() + make_interval(days => p_batch.link_days),
               ((p_batch.due_date + 1)::timestamp at time zone g.timezone))
    else now() + make_interval(days => p_batch.link_days) end
  from public.organizations g where g.id = p_org;
$$;

-- ---------------------------------------------------------------------------
-- 5. Cancelling a payslip (latest: 20270102000200_payslips_b6.sql, 20270102000500_payslips_panel.sql)
-- ---------------------------------------------------------------------------
-- Body of public.cancel_document without the permission check (callers check it).
create or replace function private.cancel_document_core(p_org uuid, p_recipient uuid, p_ip inet)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
begin
  v := private.lock_document_recipient(p_org, p_recipient);
  if v.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.document_recipients set status = 'cancelled', cancelled_at = now() where id = p_recipient;
  perform private.sig_revoke_live(p_org, p_recipient, 'cancelled', (select auth.uid()), p_ip);
  perform private.write_audit(p_org, 'document.cancelled', 'document_recipient', p_recipient::text,
    jsonb_build_object('documentId', v.document_id), p_ip);
end;
$$;

revoke all on function private.cancel_document_core(uuid, uuid, inet) from public, anon, authenticated;

create or replace function public.cancel_document(p_org uuid, p_recipient uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array[private.recipient_module(p_org, p_recipient)], 'edit');
  -- Decision 54: a payslip is cancelled with cancel_payslip_item (reason and misdelivery record).
  if private.recipient_module(p_org, p_recipient) = 'payslips' then
    raise exception 'use_cancel_payslip_item' using errcode = 'P0001';
  end if;
  perform private.cancel_document_core(p_org, p_recipient, p_ip);
end;
$$;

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
  -- Same transition, lock, link revocation and audit as B6.
  perform private.cancel_document_core(p_org, i.recipient_id, p_ip);
  if v_viewed then
    perform private.write_audit(p_org, 'payslip.misdelivered', 'payslip_batch', i.batch_id::text,
      jsonb_build_object('itemId', i.id, 'employeeId', i.employee_id, 'viewed', true,
                         'reasonLength', length(v_reason)), p_ip);
  end if;
  return v_viewed;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Match oracle (latest: 20270102000600_payslips_review_fixes.sql)
-- ---------------------------------------------------------------------------
-- Each DNI variant of a CUIL gives 2 HMACs (types "" and "dni"), so 2 HMACs are one identifier.
create or replace function public.payslip_match_candidates(
  p_org uuid,
  p_doc_hmacs text[],
  p_file_numbers integer[],
  p_period date
)
returns table (employee_id uuid, matched_hmac text, file_number integer, full_name text, department_name text,
               stage public.employee_stage, exit_date date, contract_type public.contract_type,
               has_email boolean, eligible boolean, has_cuil boolean)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_by_number boolean;
  v_n integer;
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  if p_period is null or extract(day from p_period) <> 1
     or coalesce(cardinality(p_doc_hmacs), 0) > 1000 or coalesce(cardinality(p_file_numbers), 0) > 1000
     or exists (select 1 from unnest(p_doc_hmacs) h where h is null or h !~ '^[0-9a-f]{64}$') then
    raise exception 'invalid match request' using errcode = '22023';
  end if;
  v_n := ceil(coalesce(cardinality(p_doc_hmacs), 0) / 2.0)::integer + coalesce(cardinality(p_file_numbers), 0);
  if not private.rate_limit_add('payslip:match:' || (select auth.uid())::text, v_n, 6000, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select coalesce(s.match_by_file_number, false) into v_by_number
  from public.payslip_settings s where s.organization_id = p_org;
  v_by_number := coalesce(v_by_number, false);

  perform private.write_audit(p_org, 'payslip.match_run', 'organization', p_org::text,
    jsonb_build_object('items', v_n), null);

  return query
  select e.id, case when s.document_hmac = any (coalesce(p_doc_hmacs, '{}')) then s.document_hmac end, e.file_number, e.full_name, dep.name, e.stage, e.exit_date, e.contract_type,
         private.employee_mail(p_org, e.id, e.stage = 'exited') is not null,
         private.payslip_eligible(p_org, e.id, p_period), s.cuil is not null
  from public.employees e
  left join public.employee_sensitive s on s.organization_id = e.organization_id and s.employee_id = e.id
  left join public.departments dep on dep.organization_id = e.organization_id and dep.id = e.department_id
  where e.organization_id = p_org
    and ((s.document_hmac is not null and s.document_hmac = any (coalesce(p_doc_hmacs, '{}')))
         or (v_by_number and e.file_number = any (coalesce(p_file_numbers, '{}'))));
end;
$$;

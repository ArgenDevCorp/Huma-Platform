-- B15 T1: payslip batches, items and server-side matching (contract: docs/B15-DESIGN.md).
--
-- Model: generic `document_batches` (owner: B15; kind 'payslip', 'generated' reserved for B16)
-- with `documents.batch_id`, and `payslip_batches` as its 1:1 extension. Shared objects redefined
-- here copy the latest body named in each comment and add the payslips change.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function private.valid_reminder_days(p smallint[])
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null
    and cardinality(p) <= 5
    and array_position(p, null) is null
    and not exists (
      select 1 from unnest(p) with ordinality as x (d, i)
      where x.d < 1 or x.d > 60
         or (x.i > 1 and x.d <= p[x.i - 1])
    );
$$;

-- No run of 7+ digits (CUIL, DNI) in names that come from the uploaded files (decision 17).
create or replace function private.payslip_no_digit_run(p text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is null or p !~ '([0-9][^0-9A-Za-z]?){6}[0-9]';
$$;

-- Last day of the month of a period (stored as the first day).
create or replace function private.payslip_period_end(p_period date)
returns date
language sql immutable set search_path = ''
as $$
  select (date_trunc('month', p_period) + interval '1 month - 1 day')::date;
$$;

-- Decision 5: hired by the end of the period and not exited more than 120 days before it.
create or replace function private.payslip_eligible(p_org uuid, p_employee uuid, p_period date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select e.hire_date <= private.payslip_period_end(p_period)
       and (e.stage <> 'exited' or e.exit_date >= private.payslip_period_end(p_period) - 120)
    from public.employees e
    where e.organization_id = p_org and e.id = p_employee
  ), false);
$$;

-- Adds n hits to a rate-limit bucket at once (the match oracle counts per identifier).
-- True = still under the limit after adding.
create or replace function private.rate_limit_add(p_bucket text, p_n integer, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into private.rate_limits as r (bucket, window_start, hits) values (p_bucket, v_start, greatest(p_n, 0))
  on conflict (bucket, window_start) do update set hits = r.hits + greatest(p_n, 0)
  returning r.hits into v_hits;
  return v_hits <= p_max;
end;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.document_batches (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind public.document_batch_kind not null,
  title text not null check (length(trim(title)) between 1 and 200 and title !~ '[\r\n]'),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index document_batches_org_created_idx on public.document_batches (organization_id, created_at desc);
create index document_batches_created_by_idx on public.document_batches (created_by);

create table public.payslip_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  link_days smallint not null default 30 check (link_days between 1 and 90),
  reminder_days smallint[] not null default '{3,7,14}' check (private.valid_reminder_days(reminder_days)),
  escalate_after_days smallint check (escalate_after_days between 1 and 60),
  send_hour_local smallint not null default 10 check (send_hour_local between 0 and 23),
  match_by_file_number boolean not null default false,
  file_number_labels text[] not null default '{Legajo,Leg.,Nro. Legajo,N° Legajo}'
    check (cardinality(file_number_labels) <= 10 and array_position(file_number_labels, null) is null),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index payslip_settings_updated_by_idx on public.payslip_settings (updated_by);

create table public.payslip_batches (
  id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  period date not null check (extract(day from period) = 1),
  kind public.payslip_batch_kind not null,
  label text not null check (length(trim(label)) between 1 and 80 and label !~ '[\r\n]'),
  document_name text not null check (length(trim(document_name)) between 1 and 200 and document_name !~ '[\r\n]'),
  message text check (length(message) <= 2000),
  due_date date,
  link_days smallint not null check (link_days between 1 and 90),
  reminder_days smallint[] not null check (private.valid_reminder_days(reminder_days)),
  escalate_after_days smallint check (escalate_after_days between 1 and 60),
  source_kind public.payslip_source_kind not null,
  source_name text check (length(source_name) <= 150 and private.payslip_no_digit_run(source_name)),
  source_sha256 text check (source_sha256 ~ '^[0-9a-f]{64}$'),
  source_pages integer check (source_pages between 1 and 3000),
  source_signed boolean not null default false,
  status public.payslip_batch_status not null default 'draft',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  send_started_at timestamptz,
  send_started_by uuid references auth.users (id) on delete set null,
  last_dispatch_at timestamptz,
  sent_at timestamptz,
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users (id) on delete set null,
  unique (organization_id, id),
  foreign key (organization_id, id) references public.document_batches (organization_id, id) on delete cascade,
  constraint payslip_batches_signed_not_split check (not (source_signed and source_kind = 'split_pdf')),
  constraint payslip_batches_cancelled_check check ((status = 'cancelled') = (cancelled_at is not null)),
  constraint payslip_batches_started_check check (status in ('draft', 'cancelled') or send_started_at is not null)
);
create index payslip_batches_org_period_idx on public.payslip_batches (organization_id, period desc, created_at desc);
create index payslip_batches_sending_idx on public.payslip_batches (last_dispatch_at nulls first) where status = 'sending';
create index payslip_batches_created_by_idx on public.payslip_batches (created_by);
create index payslip_batches_send_started_by_idx on public.payslip_batches (send_started_by);
create index payslip_batches_cancelled_by_idx on public.payslip_batches (cancelled_by);

alter table public.documents
  add column batch_id uuid,
  add constraint documents_batch_fkey foreign key (organization_id, batch_id)
    references public.document_batches (organization_id, id);
create index documents_org_batch_idx on public.documents (organization_id, batch_id) where batch_id is not null;

create table public.payslip_batch_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  batch_id uuid not null,
  employee_id uuid not null,
  file_id uuid not null,
  status public.payslip_item_status not null default 'ready',
  match_method public.payslip_match_method not null,
  match_source text check (match_source in ('text', 'file_name')),
  page_from smallint,
  page_to smallint,
  source_entry text check (length(source_entry) <= 150 and private.payslip_no_digit_run(source_entry)),
  replaces_item_id uuid,
  document_id uuid,
  recipient_id uuid,
  error_code text check (error_code in ('no_email', 'file_infected', 'employee_not_eligible', 'dispatch_failed',
    'scan_timeout')),
  void_reason text check (length(trim(void_reason)) between 3 and 500),
  voided_at timestamptz,
  voided_by uuid references auth.users (id) on delete set null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  dispatched_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, batch_id) references public.payslip_batches (organization_id, id) on delete cascade,
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, file_id) references public.stored_files (organization_id, id),
  foreign key (organization_id, replaces_item_id) references public.payslip_batch_items (organization_id, id),
  foreign key (organization_id, document_id) references public.documents (organization_id, id),
  foreign key (organization_id, recipient_id) references public.document_recipients (organization_id, id),
  constraint payslip_items_pages_check check (
    (page_from is null) = (page_to is null)
    and (page_from is null or (page_from between 1 and 3000 and page_to between 1 and 3000
                               and page_to >= page_from and page_to - page_from < 10))),
  constraint payslip_items_recipient_check
    check ((status in ('dispatched', 'replaced', 'voided')) = (recipient_id is not null)),
  constraint payslip_items_error_check check ((status = 'failed') = (error_code is not null)),
  constraint payslip_items_void_check
    check ((status = 'voided') = (voided_at is not null and void_reason is not null)),
  constraint payslip_items_file_key unique (organization_id, file_id)
);
create unique index payslip_items_one_active_idx on public.payslip_batch_items (batch_id, employee_id)
  where status in ('ready', 'dispatched', 'failed');
create unique index payslip_items_recipient_idx on public.payslip_batch_items (organization_id, recipient_id)
  where recipient_id is not null;
create index payslip_items_org_batch_status_idx on public.payslip_batch_items (organization_id, batch_id, status);
create index payslip_items_org_employee_idx on public.payslip_batch_items (organization_id, employee_id);
create index payslip_items_org_replaces_idx on public.payslip_batch_items (organization_id, replaces_item_id);
create index payslip_items_org_document_idx on public.payslip_batch_items (organization_id, document_id);
create index payslip_items_created_by_idx on public.payslip_batch_items (created_by);
create index payslip_items_voided_by_idx on public.payslip_batch_items (voided_by);

-- Objects of deleted payslip files waiting for removal from Storage (decision 48).
create table private.payslip_object_trash (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  object_path text not null unique
    check (object_path ~ '^[0-9a-f-]{36}/payslips/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'),
  created_at timestamptz not null default now(),
  attempts smallint not null default 0
);
create index payslip_object_trash_org_idx on private.payslip_object_trash (organization_id);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger document_batches_updated_at before update on public.document_batches
  for each row execute function private.set_updated_at();
create trigger document_batches_forbid_org_change before update on public.document_batches
  for each row execute function private.forbid_org_change();
create trigger payslip_batches_updated_at before update on public.payslip_batches
  for each row execute function private.set_updated_at();
create trigger payslip_batches_forbid_org_change before update on public.payslip_batches
  for each row execute function private.forbid_org_change();
create trigger payslip_settings_updated_at before update on public.payslip_settings
  for each row execute function private.set_updated_at();
create trigger payslip_items_forbid_org_change before update on public.payslip_batch_items
  for each row execute function private.forbid_org_change();

-- An item never changes employee, file or batch; a dispatched item never loses its recipient.
create or replace function private.payslip_items_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.batch_id <> old.batch_id or new.employee_id <> old.employee_id or new.file_id <> old.file_id
     or new.match_method <> old.match_method
     or (old.recipient_id is not null and new.recipient_id is distinct from old.recipient_id)
     or (old.document_id is not null and new.document_id is distinct from old.document_id) then
    raise exception 'payslip item identity is immutable' using errcode = '42501';
  end if;
  if old.status in ('replaced', 'voided') then
    raise exception 'payslip item is in a final state' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger payslip_items_guard before update on public.payslip_batch_items
  for each row execute function private.payslip_items_guard();

-- Same body as 20261219000100_signatures.sql plus batch_id (decision 50).
create or replace function private.documents_file_immutable()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.file_id is distinct from old.file_id or new.name is distinct from old.name
     or new.batch_id is distinct from old.batch_id
     or (new.signature_required is distinct from old.signature_required
         and not (not old.signature_required and new.signature_required and new.file_id is not null)) then
    raise exception 'sent documents are immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Files: payslips area (latest bodies from 20261222000100_buddy.sql)
-- ---------------------------------------------------------------------------
alter table public.stored_files drop constraint stored_files_object_path_layout;
alter table public.stored_files add constraint stored_files_object_path_layout check (
  object_path = case area
    when 'employees' then organization_id::text || '/employees/' || employee_id::text || '/' || id::text
    when 'org_resources' then organization_id::text || '/org_resources/' || id::text
    when 'payslips' then organization_id::text || '/payslips/' || id::text
    else organization_id::text || '/documents/' || id::text
  end
);

-- Same body as 20261222000100_buddy.sql plus the payslips path.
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

  insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type,
    size_bytes, sha256, scan_status, scanned_at, scan_engine, uploaded_by, uploaded_via)
  values (v_id, p_org, p_area, p_employee, v_path, p_file ->> 'originalName', v_mime, v_size, p_file ->> 'sha256',
    v_scan, case when v_scan in ('clean', 'skipped') then now() end, p_file ->> 'scanEngine',
    case when p_via = 'app' then (select auth.uid()) end, p_via);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Permissions: module matrix and people visibility (latest: 20261221100100_absences.sql)
-- ---------------------------------------------------------------------------
create or replace function private.matrix_modules()
returns public.app_module[]
language sql immutable set search_path = ''
as $$
  select array['home', 'onboarding', 'payroll', 'records', 'documents', 'payslips', 'offboarding',
               'calendar', 'analytics', 'surveys', 'templates', 'absences']::public.app_module[];
$$;

create or replace function private.valid_permission_matrix(p jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null
    and jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_each(p) as j
      where j.key not in ('home', 'onboarding', 'payroll', 'records', 'documents', 'payslips', 'offboarding',
                          'calendar', 'analytics', 'surveys', 'templates', 'absences')
        or jsonb_typeof(j.value) <> 'string'
        or (j.value #>> '{}') not in ('none', 'view', 'edit')
    );
$$;

create or replace function private.can_view_people(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org and m.user_id = (select auth.uid()) and m.status = 'active'
      and (
        (m.role in ('owner', 'admin') and private.mfa_satisfied(org))
        or (m.role not in ('owner', 'admin') and exists (
          select 1 from public.module_permissions p
          where p.membership_id = m.id
            and p.module in ('home', 'payroll', 'records', 'onboarding', 'offboarding', 'calendar',
                             'analytics', 'surveys', 'documents', 'templates', 'absences', 'payslips')
            and p.access >= 'view'
        ))
      )
  );
$$;

-- Module that governs a batch: payslip batches use `payslips`, everything else `documents`.
create or replace function private.batch_module(p_org uuid, p_batch uuid)
returns public.app_module
language sql stable security definer set search_path = ''
as $$
  select case when p_batch is not null and exists (
    select 1 from public.document_batches b
    where b.organization_id = p_org and b.id = p_batch and b.kind = 'payslip'
  ) then 'payslips'::public.app_module else 'documents'::public.app_module end;
$$;

-- ---------------------------------------------------------------------------
-- Views
-- ---------------------------------------------------------------------------
-- Same columns as 20261219000100_signatures.sql plus batch_id at the end.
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
left join lateral private.sig_link_info(r.organization_id, r.id) li on true;

-- One row per payslip item. `expired` only from the link (decision 28); `overdue` is separate.
-- Never mails nor CUIL.
create view public.payslip_item_rows with (security_invoker = true) as
select
  i.id,
  i.organization_id,
  i.batch_id,
  i.employee_id,
  e.full_name,
  e.file_number,
  e.department_id,
  dep.name as department_name,
  e.location_id,
  e.manager_id,
  e.stage as employee_stage,
  i.status as item_status,
  i.match_method,
  i.match_source,
  i.page_from,
  i.page_to,
  i.source_entry,
  i.error_code,
  i.replaces_item_id,
  i.file_id,
  sf.sha256 as file_sha256,
  sf.scan_status,
  i.document_id,
  i.recipient_id,
  i.created_at,
  i.dispatched_at,
  i.voided_at,
  i.void_reason,
  r.status as recipient_status,
  case
    when r.id is null then null
    when r.status = 'pending' and (li.expires_at is null or li.expires_at <= now()) then 'expired'
    when r.status = 'signed' and r.evidence_file_id is null and coalesce(li.electronic, false) then 'evidence_pending'
    else r.status::text
  end as display_status,
  coalesce(r.status = 'pending' and b.due_date < private.org_today(i.organization_id), false) as overdue,
  r.sent_on,
  r.signed_at,
  r.signed_on,
  r.declined_at,
  r.decline_reason,
  r.reminded_at,
  r.evidence_file_id is not null as has_evidence,
  r.offline_file_id is not null as has_offline,
  li.expires_at as link_expires_at,
  li.viewed_at as link_viewed_at
from public.payslip_batch_items i
join public.payslip_batches b on b.organization_id = i.organization_id and b.id = i.batch_id
join public.employees e on e.organization_id = i.organization_id and e.id = i.employee_id
left join public.departments dep on dep.organization_id = e.organization_id and dep.id = e.department_id
left join public.stored_files sf on sf.organization_id = i.organization_id and sf.id = i.file_id
left join public.document_recipients r on r.organization_id = i.organization_id and r.id = i.recipient_id
left join lateral private.sig_link_info(r.organization_id, r.id) li on r.id is not null;

-- ---------------------------------------------------------------------------
-- RPCs (authenticated)
-- ---------------------------------------------------------------------------
-- p_patch keys: linkDays, reminderDays, escalateAfterDays (null = off), sendHourLocal,
-- matchByFileNumber, fileNumberLabels.
create or replace function public.save_payslip_settings(p_org uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.payslip_settings;
  v_labels text[];
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) k
                where k not in ('linkDays', 'reminderDays', 'escalateAfterDays', 'sendHourLocal',
                                'matchByFileNumber', 'fileNumberLabels')) then
    raise exception 'invalid settings' using errcode = '22023';
  end if;
  select * into v from public.payslip_settings s where s.organization_id = p_org;
  if not found then
    v.organization_id := p_org;
    v.link_days := 30;
    v.reminder_days := '{3,7,14}';
    v.send_hour_local := 10;
    v.match_by_file_number := false;
    v.file_number_labels := '{Legajo,Leg.,Nro. Legajo,N° Legajo}';
  end if;
  begin
    if p_patch ? 'linkDays' then v.link_days := (p_patch ->> 'linkDays')::smallint; end if;
    if p_patch ? 'reminderDays' then
      v.reminder_days := array(select x::smallint from jsonb_array_elements_text(p_patch -> 'reminderDays') x);
    end if;
    if p_patch ? 'escalateAfterDays' then v.escalate_after_days := (p_patch ->> 'escalateAfterDays')::smallint; end if;
    if p_patch ? 'sendHourLocal' then v.send_hour_local := (p_patch ->> 'sendHourLocal')::smallint; end if;
    if p_patch ? 'matchByFileNumber' then v.match_by_file_number := (p_patch ->> 'matchByFileNumber')::boolean; end if;
    if p_patch ? 'fileNumberLabels' then
      v_labels := array(select trim(x) from jsonb_array_elements_text(p_patch -> 'fileNumberLabels') x);
      if exists (select 1 from unnest(v_labels) l where length(l) not between 1 and 30 or l ~ '[\r\n]') then
        raise exception 'invalid label' using errcode = '22023';
      end if;
      v.file_number_labels := v_labels;
    end if;
  exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
    raise exception 'invalid settings' using errcode = '22023';
  end;
  insert into public.payslip_settings as s (organization_id, link_days, reminder_days, escalate_after_days,
    send_hour_local, match_by_file_number, file_number_labels, updated_by)
  values (p_org, v.link_days, v.reminder_days, v.escalate_after_days, v.send_hour_local, v.match_by_file_number,
    v.file_number_labels, (select auth.uid()))
  on conflict (organization_id) do update set link_days = excluded.link_days,
    reminder_days = excluded.reminder_days, escalate_after_days = excluded.escalate_after_days,
    send_hour_local = excluded.send_hour_local, match_by_file_number = excluded.match_by_file_number,
    file_number_labels = excluded.file_number_labels, updated_by = excluded.updated_by;
  perform private.write_audit(p_org, 'payslip.settings_updated', 'organization', p_org::text,
    jsonb_build_object('keys', (select jsonb_agg(k) from jsonb_object_keys(p_patch) k)), p_ip);
exception when check_violation then
  raise exception 'invalid settings' using errcode = '22023';
end;
$$;

-- p_payload: {period, kind, label, documentName, message?, dueDate?, linkDays?, reminderDays?,
-- escalateAfterDays?, sourceKind, sourceName?, sourceSha256?, sourcePages?, sourceSigned?}.
create or replace function public.create_payslip_batch(p_org uuid, p_payload jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid := gen_random_uuid();
  v_set public.payslip_settings;
  v_period date;
  v_due date;
  v_days smallint[];
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_payload) k
                where k not in ('period', 'kind', 'label', 'documentName', 'message', 'dueDate', 'linkDays',
                                'reminderDays', 'escalateAfterDays', 'sourceKind', 'sourceName', 'sourceSha256',
                                'sourcePages', 'sourceSigned')) then
    raise exception 'invalid batch' using errcode = '22023';
  end if;
  select * into v_set from public.payslip_settings s where s.organization_id = p_org;
  begin
    v_period := (p_payload ->> 'period')::date;
    v_due := (p_payload ->> 'dueDate')::date;
    if p_payload ? 'reminderDays' then
      v_days := array(select x::smallint from jsonb_array_elements_text(p_payload -> 'reminderDays') x);
    else
      v_days := coalesce(v_set.reminder_days, '{3,7,14}');
    end if;
  exception when others then
    raise exception 'invalid batch' using errcode = '22023';
  end;
  if v_period is null or extract(day from v_period) <> 1 then
    raise exception 'invalid period' using errcode = '22023';
  end if;
  if v_due is not null and v_due < private.org_today(p_org) then
    raise exception 'due date in the past' using errcode = '22023';
  end if;
  if not private.valid_reminder_days(v_days) then
    raise exception 'invalid reminder days' using errcode = '22023';
  end if;

  insert into public.document_batches (id, organization_id, kind, title, created_by)
  values (v_id, p_org, 'payslip', trim(coalesce(p_payload ->> 'label', '')), (select auth.uid()));
  insert into public.payslip_batches (id, organization_id, period, kind, label, document_name, message, due_date,
    link_days, reminder_days, escalate_after_days, source_kind, source_name, source_sha256, source_pages,
    source_signed, created_by)
  values (v_id, p_org, v_period, (p_payload ->> 'kind')::public.payslip_batch_kind,
    trim(p_payload ->> 'label'), trim(p_payload ->> 'documentName'), nullif(p_payload ->> 'message', ''), v_due,
    coalesce((p_payload ->> 'linkDays')::smallint, v_set.link_days, 30), v_days,
    case when p_payload ? 'escalateAfterDays' then (p_payload ->> 'escalateAfterDays')::smallint
         else v_set.escalate_after_days end,
    (p_payload ->> 'sourceKind')::public.payslip_source_kind, nullif(p_payload ->> 'sourceName', ''),
    nullif(p_payload ->> 'sourceSha256', ''), (p_payload ->> 'sourcePages')::integer,
    coalesce((p_payload ->> 'sourceSigned')::boolean, false), (select auth.uid()));
  perform private.write_audit(p_org, 'payslip.batch_created', 'payslip_batch', v_id::text,
    jsonb_build_object('period', v_period, 'kind', p_payload ->> 'kind', 'sourceKind', p_payload ->> 'sourceKind'),
    p_ip);
  return v_id;
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
       or datetime_field_overflow or invalid_datetime_format then
    raise exception 'invalid batch' using errcode = '22023';
end;
$$;

-- draft: every field; sending/sent: only reminderDays and escalateAfterDays; cancelled: nothing.
create or replace function public.update_payslip_batch(p_org uuid, p_batch uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
  v_allowed text[];
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  select * into b from public.payslip_batches x where x.organization_id = p_org and x.id = p_batch for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_allowed := case b.status
    when 'draft' then array['label', 'documentName', 'message', 'dueDate', 'linkDays', 'reminderDays',
                            'escalateAfterDays', 'sourceName', 'sourceSha256', 'sourcePages']
    when 'cancelled' then array[]::text[]
    else array['reminderDays', 'escalateAfterDays'] end;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) k where not (k = any (v_allowed))) then
    raise exception 'batch_not_draft' using errcode = 'P0001';
  end if;
  if p_patch ? 'dueDate' and (p_patch ->> 'dueDate')::date < private.org_today(p_org) then
    raise exception 'due date in the past' using errcode = '22023';
  end if;
  update public.payslip_batches x set
    label = case when p_patch ? 'label' then trim(p_patch ->> 'label') else x.label end,
    document_name = case when p_patch ? 'documentName' then trim(p_patch ->> 'documentName') else x.document_name end,
    message = case when p_patch ? 'message' then nullif(p_patch ->> 'message', '') else x.message end,
    due_date = case when p_patch ? 'dueDate' then (p_patch ->> 'dueDate')::date else x.due_date end,
    link_days = case when p_patch ? 'linkDays' then (p_patch ->> 'linkDays')::smallint else x.link_days end,
    reminder_days = case when p_patch ? 'reminderDays'
      then array(select v::smallint from jsonb_array_elements_text(p_patch -> 'reminderDays') v)
      else x.reminder_days end,
    escalate_after_days = case when p_patch ? 'escalateAfterDays'
      then (p_patch ->> 'escalateAfterDays')::smallint else x.escalate_after_days end,
    source_name = case when p_patch ? 'sourceName' then nullif(p_patch ->> 'sourceName', '') else x.source_name end,
    source_sha256 = case when p_patch ? 'sourceSha256' then nullif(p_patch ->> 'sourceSha256', '') else x.source_sha256 end,
    source_pages = case when p_patch ? 'sourcePages' then (p_patch ->> 'sourcePages')::integer else x.source_pages end
  where x.organization_id = p_org and x.id = p_batch;
  if p_patch ? 'label' then
    update public.document_batches d set title = trim(p_patch ->> 'label')
    where d.organization_id = p_org and d.id = p_batch;
  end if;
  perform private.write_audit(p_org, 'payslip.batch_updated', 'payslip_batch', p_batch::text,
    jsonb_build_object('keys', (select jsonb_agg(k) from jsonb_object_keys(p_patch) k)), p_ip);
exception
  when check_violation or not_null_violation or invalid_text_representation or numeric_value_out_of_range
       or datetime_field_overflow or invalid_datetime_format then
    raise exception 'invalid batch' using errcode = '22023';
end;
$$;

-- Match oracle (decision 19). p_doc_hmacs: up to 4 HMACs per CUIL computed in the Worker;
-- returns only the input HMAC that matched (echo), never CUIL nor addresses.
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
  v_n := ceil(coalesce(cardinality(p_doc_hmacs), 0) / 4.0)::integer + coalesce(cardinality(p_file_numbers), 0);
  if not private.rate_limit_add('payslip:match:' || (select auth.uid())::text, v_n, 6000, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select coalesce(s.match_by_file_number, false) into v_by_number
  from public.payslip_settings s where s.organization_id = p_org;
  v_by_number := coalesce(v_by_number, false);

  perform private.write_audit(p_org, 'payslip.match_run', 'organization', p_org::text,
    jsonb_build_object('items', v_n), null);

  return query
  select e.id, s.document_hmac, e.file_number, e.full_name, dep.name, e.stage, e.exit_date, e.contract_type,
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

-- Fallback of decision 15: eligible employees with a CUIL that the HMAC search cannot reach.
create or replace function public.payslip_fallback_candidates(p_org uuid, p_period date, p_limit integer default 3000)
returns table (employee_id uuid)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  if p_period is null or p_limit is null or p_limit not between 1 and 3000 then
    raise exception 'invalid request' using errcode = '22023';
  end if;
  return query
  select e.id from public.employees e
  join public.employee_sensitive s on s.organization_id = e.organization_id and s.employee_id = e.id
  where e.organization_id = p_org and s.cuil is not null
    and (s.document_hmac is null or s.document_type in ('passport', 'other'))
    and private.payslip_eligible(p_org, e.id, p_period)
  order by e.file_number
  limit p_limit;
end;
$$;

-- Manual assignment picker.
create or replace function public.payslip_eligible_employees(p_org uuid, p_period date)
returns table (employee_id uuid, full_name text, file_number integer, department_name text,
               stage public.employee_stage, contract_type public.contract_type, has_email boolean, eligible boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  if p_period is null then
    raise exception 'invalid request' using errcode = '22023';
  end if;
  return query
  select e.id, e.full_name, e.file_number, dep.name, e.stage, e.contract_type,
         private.employee_mail(p_org, e.id, e.stage = 'exited') is not null,
         private.payslip_eligible(p_org, e.id, p_period)
  from public.employees e
  left join public.departments dep on dep.organization_id = e.organization_id and dep.id = e.department_id
  where e.organization_id = p_org
    and (e.stage <> 'exited' or e.exit_date >= private.payslip_period_end(p_period) - 120)
  order by e.full_name
  limit 5000;
end;
$$;

-- Eligible employees of the period without an active item in a live batch of the same period and kind.
create or replace function public.payslip_missing_employees(p_org uuid, p_batch uuid)
returns table (employee_id uuid, full_name text, file_number integer, department_name text,
               stage public.employee_stage, has_email boolean)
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
  return query
  select e.id, e.full_name, e.file_number, dep.name, e.stage,
         private.employee_mail(p_org, e.id, e.stage = 'exited') is not null
  from public.employees e
  left join public.departments dep on dep.organization_id = e.organization_id and dep.id = e.department_id
  where e.organization_id = p_org
    and private.payslip_eligible(p_org, e.id, b.period)
    and not exists (
      select 1 from public.payslip_batch_items i
      join public.payslip_batches ob on ob.organization_id = i.organization_id and ob.id = i.batch_id
      where i.organization_id = p_org and i.employee_id = e.id
        and i.status in ('ready', 'dispatched', 'failed')
        and ob.period = b.period and ob.kind = b.kind and ob.status <> 'cancelled')
  order by e.full_name;
end;
$$;

-- Validates p_match and checks the declared identifier 1:1 against the chosen employee
-- (decision 20). Returns true when it matches (or is manual). Mismatches are counted by the caller.
create or replace function private.payslip_check_match(p_org uuid, p_employee uuid, p_match jsonb)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_method public.payslip_match_method;
  v_hmac text;
  v_number integer;
  v_by_number boolean;
begin
  if p_match is null or jsonb_typeof(p_match) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_match) k
                where k not in ('method', 'docHmacs', 'fileNumber', 'source', 'pageFrom', 'pageTo', 'sourceEntry'))
     or (p_match ? 'docHmacs' and (jsonb_typeof(p_match -> 'docHmacs') <> 'array'
                                   or jsonb_array_length(p_match -> 'docHmacs') > 4
                                   or exists (select 1 from jsonb_array_elements(p_match -> 'docHmacs') h
                                              where jsonb_typeof(h) <> 'string' or (h #>> '{}') !~ '^[0-9a-f]{64}$')))
  then
    raise exception 'invalid match' using errcode = '22023';
  end if;
  v_method := (p_match ->> 'method')::public.payslip_match_method;
  if v_method is null then
    raise exception 'invalid match' using errcode = '22023';
  end if;
  if v_method = 'manual' then
    return true;
  end if;
  if v_method = 'file_number' then
    select coalesce(s.match_by_file_number, false) into v_by_number
    from public.payslip_settings s where s.organization_id = p_org;
    v_number := (p_match ->> 'fileNumber')::integer;
    return coalesce(v_by_number, false) and v_number is not null and exists (
      select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee and e.file_number = v_number);
  end if;
  select s.document_hmac into v_hmac from public.employee_sensitive s
  where s.organization_id = p_org and s.employee_id = p_employee;
  if v_method = 'cuil_dni' or v_hmac is not null then
    return v_hmac is not null and exists (
      select 1 from jsonb_array_elements_text(coalesce(p_match -> 'docHmacs', '[]')) h where h = v_hmac);
  end if;
  -- cuil_confirmed without a document HMAC: the Worker confirmed the decrypted CUIL itself
  -- (fallback of decision 15). Only valid when the employee has a CUIL and no indexed document.
  return exists (select 1 from public.employee_sensitive s
                 where s.organization_id = p_org and s.employee_id = p_employee and s.cuil is not null);
exception when invalid_text_representation or numeric_value_out_of_range then
  raise exception 'invalid match' using errcode = '22023';
end;
$$;

-- Inserts the item row (shared by add_payslip_item and replace_payslip_item).
create or replace function private.payslip_insert_item(
  p_org uuid, p_batch uuid, p_employee uuid, p_file uuid, p_match jsonb, p_replaces uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.payslip_batch_items (organization_id, batch_id, employee_id, file_id, match_method,
    match_source, page_from, page_to, source_entry, replaces_item_id, created_by)
  values (p_org, p_batch, p_employee, p_file, (p_match ->> 'method')::public.payslip_match_method,
    p_match ->> 'source', (p_match ->> 'pageFrom')::smallint, (p_match ->> 'pageTo')::smallint,
    nullif(p_match ->> 'sourceEntry', ''), p_replaces, (select auth.uid()))
  returning id into v_id;
  return v_id;
exception
  when unique_violation then
    raise exception 'duplicate_item' using errcode = 'P0001';
  when check_violation or invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid match' using errcode = '22023';
end;
$$;

-- Common checks before registering a payslip file for an employee. Returns false on an
-- identifier mismatch (counted and audited here; the caller returns null so the count persists).
create or replace function private.payslip_precheck(
  p_org uuid, p_batch public.payslip_batches, p_employee uuid, p_match jsonb, p_ip inet)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid text := coalesce((select auth.uid())::text, 'service');
begin
  if not private.payslip_eligible(p_org, p_employee, p_batch.period) then
    raise exception 'not_eligible' using errcode = 'P0001';
  end if;
  if coalesce(p_match ->> 'method', '') <> 'manual' then
    if not private.rate_limit_peek('payslip:mismatch:' || v_uid, 20, 3600)
       or not private.rate_limit_hit('payslip:verify:' || v_uid, 3000, 3600) then
      raise exception 'rate_limited' using errcode = 'P0001';
    end if;
  end if;
  if not private.payslip_check_match(p_org, p_employee, p_match) then
    perform private.rate_limit_hit('payslip:mismatch:' || v_uid, 20, 3600);
    perform private.write_audit(p_org, 'payslip.match_mismatch', 'payslip_batch', p_batch.id::text,
      jsonb_build_object('employeeId', p_employee, 'method', p_match ->> 'method'), p_ip);
    return false;
  end if;
  return true;
end;
$$;

-- Adds one payslip (decision 20 and 44). Returns the item id, or null on match_mismatch (the
-- server then removes the uploaded object and answers 409).
create or replace function public.add_payslip_item(
  p_org uuid,
  p_batch uuid,
  p_employee uuid,
  p_file jsonb,
  p_match jsonb,
  p_ip inet default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
  v_file uuid;
  v_item uuid;
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  select * into b from public.payslip_batches x where x.organization_id = p_org and x.id = p_batch for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if b.status = 'cancelled' then
    raise exception 'batch_closed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.payslip_batch_items i
             where i.batch_id = p_batch and i.employee_id = p_employee and i.status in ('ready', 'dispatched', 'failed')) then
    raise exception 'duplicate_item' using errcode = 'P0001';
  end if;
  if (select count(*) from public.payslip_batch_items i where i.batch_id = p_batch) >= 2000 then
    raise exception 'too_many_items' using errcode = 'P0001';
  end if;
  if not private.payslip_precheck(p_org, b, p_employee, p_match, p_ip) then
    return null;
  end if;

  v_file := private.register_stored_file(p_org, 'payslips', null, p_file, 'app', array['application/pdf']);
  v_item := private.payslip_insert_item(p_org, p_batch, p_employee, v_file, p_match, null);
  if b.status = 'sent' then
    update public.payslip_batches x set status = 'sending' where x.organization_id = p_org and x.id = p_batch;
  end if;
  perform private.write_audit(p_org, 'payslip.item_added', 'payslip_batch', p_batch::text,
    jsonb_build_object('itemId', v_item, 'employeeId', p_employee, 'fileId', v_file,
                       'sha256', p_file ->> 'sha256', 'method', p_match ->> 'method'), p_ip);
  return v_item;
end;
$$;

-- Deletes the file row of an unsent item and queues its object for removal. Returns the path.
create or replace function private.payslip_drop_file(p_org uuid, p_file uuid)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_path text;
begin
  delete from public.stored_files f
  where f.organization_id = p_org and f.id = p_file and f.area = 'payslips'
  returning f.object_path into v_path;
  if v_path is not null then
    insert into private.payslip_object_trash (organization_id, object_path) values (p_org, v_path)
    on conflict (object_path) do nothing;
  end if;
  return v_path;
end;
$$;

-- Only ready / failed items. Returns the object path for the server to remove now.
create or replace function public.remove_payslip_item(p_org uuid, p_item uuid, p_ip inet default null)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  i public.payslip_batch_items;
  v_sha text;
  v_path text;
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  select * into i from public.payslip_batch_items x where x.organization_id = p_org and x.id = p_item for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if i.status not in ('ready', 'failed') then
    raise exception 'item_not_removable' using errcode = 'P0001';
  end if;
  select f.sha256 into v_sha from public.stored_files f where f.organization_id = p_org and f.id = i.file_id;
  delete from public.payslip_batch_items x where x.id = i.id;
  v_path := private.payslip_drop_file(p_org, i.file_id);
  perform private.write_audit(p_org, 'payslip.item_removed', 'payslip_batch', i.batch_id::text,
    jsonb_build_object('itemId', i.id, 'employeeId', i.employee_id, 'sha256', v_sha), p_ip);
  return v_path;
end;
$$;

-- Dashboard counters per batch (decision 37), computed in the database.
create or replace function public.payslip_batch_stats(p_org uuid, p_batch_ids uuid[], p_from date, p_to date)
returns table (batch_id uuid, total integer, ready integer, waiting_scan integer, failed integer, pending integer,
               expired integer, overdue integer, viewed integer, signed integer, evidence_pending integer,
               declined integer, cancelled integer, signed_offline integer, replaced integer, voided integer)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'view');
  if coalesce(cardinality(p_batch_ids), 0) > 200 then
    raise exception 'invalid request' using errcode = '22023';
  end if;
  return query
  with items as (
    select i.batch_id, i.status, sf.scan_status, r.status as rstatus, r.evidence_file_id, b.due_date,
           l.expires_at, l.viewed_at,
           exists (select 1 from public.signature_consents c where c.recipient_id = r.id) as electronic
    from public.payslip_batch_items i
    join public.payslip_batches b on b.organization_id = i.organization_id and b.id = i.batch_id
    left join public.stored_files sf on sf.organization_id = i.organization_id and sf.id = i.file_id
    left join public.document_recipients r on r.organization_id = i.organization_id and r.id = i.recipient_id
    left join lateral (
      select x.expires_at, x.viewed_at from public.signature_links x
      where x.organization_id = i.organization_id and x.recipient_id = r.id and x.revoked_at is null
      order by x.created_at desc limit 1
    ) l on r.id is not null
    where i.organization_id = p_org
      and (p_batch_ids is null or i.batch_id = any (p_batch_ids))
      and (p_from is null or b.period >= p_from)
      and (p_to is null or b.period <= p_to)
  )
  select x.batch_id,
    count(*)::integer,
    count(*) filter (where x.status = 'ready')::integer,
    count(*) filter (where x.status = 'ready' and x.scan_status = 'pending')::integer,
    count(*) filter (where x.status = 'failed')::integer,
    count(*) filter (where x.status = 'dispatched' and x.rstatus = 'pending' and x.expires_at > now())::integer,
    count(*) filter (where x.status = 'dispatched' and x.rstatus = 'pending'
                     and (x.expires_at is null or x.expires_at <= now()))::integer,
    count(*) filter (where x.status = 'dispatched' and x.rstatus = 'pending'
                     and x.due_date < private.org_today(p_org))::integer,
    count(*) filter (where x.status = 'dispatched' and x.rstatus = 'pending' and x.viewed_at is not null)::integer,
    count(*) filter (where x.status = 'dispatched' and x.rstatus = 'signed')::integer,
    count(*) filter (where x.status = 'dispatched' and x.rstatus = 'signed' and x.evidence_file_id is null
                     and x.electronic)::integer,
    count(*) filter (where x.status = 'dispatched' and x.rstatus = 'declined')::integer,
    count(*) filter (where x.status = 'dispatched' and x.rstatus = 'cancelled')::integer,
    count(*) filter (where x.status = 'dispatched' and x.rstatus = 'signed_offline')::integer,
    count(*) filter (where x.status = 'replaced')::integer,
    count(*) filter (where x.status = 'voided')::integer
  from items x
  group by x.batch_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Service role (cron and server cleanup)
-- ---------------------------------------------------------------------------
create or replace function public.payslip_trash_pending(p_limit integer default 200)
returns table (id bigint, object_path text)
language sql volatile security definer set search_path = ''
as $$
  update private.payslip_object_trash t set attempts = least(t.attempts + 1, 32000)
  where t.id in (select x.id from private.payslip_object_trash x
                 order by x.attempts, x.created_at limit least(greatest(coalesce(p_limit, 200), 1), 200))
  returning t.id, t.object_path;
$$;

create or replace function public.payslip_trash_done(p_paths text[])
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from private.payslip_object_trash t where t.object_path = any (coalesce(p_paths, '{}'));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Drafts never sent and older than p_older_than: items and files go, the batch is cancelled.
create or replace function public.payslip_purge_drafts(p_older_than interval default '14 days', p_limit integer default 200)
returns table (object_path text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b record;
  i record;
  v_path text;
  v_n integer;
begin
  for b in
    select x.organization_id, x.id from public.payslip_batches x
    where x.status = 'draft' and x.send_started_at is null and x.created_at < now() - coalesce(p_older_than, '14 days')
    order by x.created_at
    limit least(greatest(coalesce(p_limit, 200), 1), 200)
    for update skip locked
  loop
    v_n := 0;
    for i in select it.id, it.file_id from public.payslip_batch_items it
             where it.organization_id = b.organization_id and it.batch_id = b.id loop
      delete from public.payslip_batch_items it where it.id = i.id;
      v_path := private.payslip_drop_file(b.organization_id, i.file_id);
      v_n := v_n + 1;
      if v_path is not null then
        object_path := v_path;
        return next;
      end if;
    end loop;
    update public.payslip_batches x set status = 'cancelled', cancelled_at = now(), cancelled_by = null
    where x.id = b.id;
    perform private.write_audit(b.organization_id, 'payslip.draft_purged', 'payslip_batch', b.id::text,
      jsonb_build_object('items', v_n), null, null);
  end loop;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on public.document_batches, public.payslip_settings, public.payslip_batches,
  public.payslip_batch_items, public.payslip_item_rows
  from public, anon, authenticated, service_role;
grant select on public.document_batches, public.payslip_settings, public.payslip_batches,
  public.payslip_batch_items, public.payslip_item_rows
  to authenticated, service_role;
revoke all on private.payslip_object_trash from public, anon, authenticated, service_role;

revoke all on function
  private.valid_reminder_days(smallint[]),
  private.payslip_no_digit_run(text),
  private.payslip_period_end(date),
  private.payslip_eligible(uuid, uuid, date),
  private.rate_limit_add(text, integer, integer, integer),
  private.payslip_items_guard(),
  private.batch_module(uuid, uuid),
  private.payslip_check_match(uuid, uuid, jsonb),
  private.payslip_insert_item(uuid, uuid, uuid, uuid, jsonb, uuid),
  private.payslip_precheck(uuid, public.payslip_batches, uuid, jsonb, inet),
  private.payslip_drop_file(uuid, uuid)
  from public, anon, authenticated;
-- Used inside table checks, policies and views evaluated as the caller.
grant execute on function
  private.valid_reminder_days(smallint[]),
  private.payslip_no_digit_run(text),
  private.payslip_period_end(date),
  private.batch_module(uuid, uuid)
  to authenticated, service_role;
grant execute on function private.payslip_eligible(uuid, uuid, date) to service_role;

revoke all on function
  public.save_payslip_settings(uuid, jsonb, inet),
  public.create_payslip_batch(uuid, jsonb, inet),
  public.update_payslip_batch(uuid, uuid, jsonb, inet),
  public.payslip_match_candidates(uuid, text[], integer[], date),
  public.payslip_fallback_candidates(uuid, date, integer),
  public.payslip_eligible_employees(uuid, date),
  public.payslip_missing_employees(uuid, uuid),
  public.add_payslip_item(uuid, uuid, uuid, jsonb, jsonb, inet),
  public.remove_payslip_item(uuid, uuid, inet),
  public.payslip_batch_stats(uuid, uuid[], date, date)
  from public, anon;
grant execute on function
  public.save_payslip_settings(uuid, jsonb, inet),
  public.create_payslip_batch(uuid, jsonb, inet),
  public.update_payslip_batch(uuid, uuid, jsonb, inet),
  public.payslip_match_candidates(uuid, text[], integer[], date),
  public.payslip_fallback_candidates(uuid, date, integer),
  public.payslip_eligible_employees(uuid, date),
  public.payslip_missing_employees(uuid, uuid),
  public.add_payslip_item(uuid, uuid, uuid, jsonb, jsonb, inet),
  public.remove_payslip_item(uuid, uuid, inet),
  public.payslip_batch_stats(uuid, uuid[], date, date)
  to authenticated, service_role;

revoke all on function
  public.payslip_trash_pending(integer),
  public.payslip_trash_done(text[]),
  public.payslip_purge_drafts(interval, integer)
  from public, anon, authenticated;
grant execute on function
  public.payslip_trash_pending(integer),
  public.payslip_trash_done(text[]),
  public.payslip_purge_drafts(interval, integer)
  to service_role;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.document_batches enable row level security;
alter table public.document_batches force row level security;
alter table public.payslip_settings enable row level security;
alter table public.payslip_settings force row level security;
alter table public.payslip_batches enable row level security;
alter table public.payslip_batches force row level security;
alter table public.payslip_batch_items enable row level security;
alter table public.payslip_batch_items force row level security;
alter table private.payslip_object_trash enable row level security;
alter table private.payslip_object_trash force row level security;

create policy document_batches_select on public.document_batches for select to authenticated
  using ((select private.can_access(organization_id,
    case when kind = 'payslip' then 'payslips'::public.app_module else 'documents'::public.app_module end, 'view')));
create policy payslip_settings_select on public.payslip_settings for select to authenticated
  using ((select private.can_access(organization_id, 'payslips', 'view')));
create policy payslip_batches_select on public.payslip_batches for select to authenticated
  using ((select private.can_access(organization_id, 'payslips', 'view')));
create policy payslip_batch_items_select on public.payslip_batch_items for select to authenticated
  using ((select private.can_access(organization_id, 'payslips', 'view')));

-- Latest: 20261206000000_files_preboarding.sql, plus the payslips area (decision 44).
drop policy stored_files_select on public.stored_files;
create policy stored_files_select on public.stored_files for select to authenticated
  using (
    (area = 'employees' and (select private.can_access(organization_id, 'records', 'view')))
    or (area = 'documents' and (
      (select private.can_access(organization_id, 'documents', 'view'))
      or (select private.can_access(organization_id, 'records', 'view'))
    ))
    or (area = 'payslips' and (select private.can_access(organization_id, 'payslips', 'view')))
  );

-- Decision 34 (default): the Payslips folder of the record also needs payslips:view.
drop policy employee_files_select on public.employee_files;
create policy employee_files_select on public.employee_files for select to authenticated
  using (
    (select private.can_access(organization_id, 'records', 'view'))
    and (category is distinct from 'payslips' or (select private.can_access(organization_id, 'payslips', 'view')))
  );

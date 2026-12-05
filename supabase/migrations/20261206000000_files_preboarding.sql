-- B3: employee files, documents sent for signature, real preboarding (docs/B3-DESIGN.md).
-- File bytes live in the private Storage bucket `org-files`; Postgres keeps the metadata.
-- Same write model as B2: `authenticated` reads through policies only, every write is a
-- security definer RPC that checks the module permission, mutates and writes audit_log in one
-- transaction. Preboarding RPCs are executable by service_role only and are authorised by the
-- token hash; they return a status instead of raising so rate-limit counters persist.

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.file_scan_status as enum ('not_scanned', 'pending', 'clean', 'infected', 'skipped');
create type public.file_area as enum ('employees', 'documents');
create type public.employee_file_source as enum ('record', 'signature', 'preboarding');
create type public.document_recipient_status as enum ('pending', 'signed', 'cancelled');
create type public.org_notification_kind as enum ('preboarding_submitted');

-- ---------------------------------------------------------------------------
-- Bucket (single source of truth; config.jsonc buckets stay commented)
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-files', 'org-files', false, 10485760, array[
  'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
])
on conflict (id) do update set public = false, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
-- One row per storage object. Object name = id (no extension); the original name lives here only.
create table public.stored_files (
  id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  area public.file_area not null,
  employee_id uuid,
  object_path text not null unique,
  original_name text not null check (length(original_name) between 1 and 150),
  mime_type text not null check (mime_type in (
    'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
  )),
  size_bytes integer not null check (size_bytes between 1 and 10485760),
  sha256 text not null check (sha256 ~ '^[0-9a-f]{64}$'),
  scan_status public.file_scan_status not null default 'not_scanned',
  scanned_at timestamptz,
  scan_engine text check (length(scan_engine) <= 60),
  uploaded_by uuid references auth.users (id) on delete set null,
  uploaded_via text not null check (uploaded_via in ('app', 'preboarding')),
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  check ((area = 'employees') = (employee_id is not null)),
  constraint stored_files_object_path_layout check (
    object_path = case area
      when 'employees' then organization_id::text || '/employees/' || employee_id::text || '/' || id::text
      else organization_id::text || '/documents/' || id::text
    end
  )
);
create index stored_files_org_employee_idx on public.stored_files (organization_id, employee_id);
create index stored_files_uploaded_by_idx on public.stored_files (uploaded_by);

-- Custom record folders (the ten default folders are code constants).
create table public.employee_folders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 60),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create unique index employee_folders_employee_name_key on public.employee_folders (employee_id, lower(name));
create index employee_folders_org_employee_idx on public.employee_folders (organization_id, employee_id);
create index employee_folders_created_by_idx on public.employee_folders (created_by);

-- One row per send.
create table public.documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 200),
  category text not null check (category in ('personal', 'employment', 'compensation', 'payslips', 'leave',
    'training', 'evaluations', 'benefits', 'offboarding', 'other')),
  message text check (length(message) <= 2000),
  due_date date,
  file_id uuid,
  external_ref text check (length(external_ref) <= 64),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  constraint documents_org_external_ref_key unique (organization_id, external_ref),
  foreign key (organization_id, file_id) references public.stored_files (organization_id, id)
);
create index documents_org_created_idx on public.documents (organization_id, created_at desc);
create index documents_org_file_idx on public.documents (organization_id, file_id);
create index documents_created_by_idx on public.documents (created_by);

create table public.document_recipients (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  document_id uuid not null,
  employee_id uuid not null,
  status public.document_recipient_status not null default 'pending',
  sent_on date not null,
  signed_on date,
  cancelled_at timestamptz,
  reminded_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (document_id, employee_id),
  unique (organization_id, id),
  foreign key (organization_id, document_id) references public.documents (organization_id, id) on delete cascade,
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  check ((status = 'signed') = (signed_on is not null)),
  check ((status = 'cancelled') = (cancelled_at is not null))
);
create index document_recipients_org_document_idx on public.document_recipients (organization_id, document_id);
create index document_recipients_org_employee_idx on public.document_recipients (organization_id, employee_id);

-- Record documents. Exactly one of category (default folder slug) / folder_id (custom folder).
-- A folder holding files cannot be deleted (folder deletion is not offered in B3).
create table public.employee_files (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  file_id uuid,
  name text not null check (length(trim(name)) between 1 and 200),
  category text check (category in ('personal', 'employment', 'compensation', 'payslips', 'leave',
    'training', 'evaluations', 'benefits', 'offboarding', 'other')),
  folder_id uuid,
  source public.employee_file_source not null,
  document_recipient_id uuid unique,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, file_id) references public.stored_files (organization_id, id),
  foreign key (organization_id, folder_id) references public.employee_folders (organization_id, id) on delete restrict,
  foreign key (organization_id, document_recipient_id) references public.document_recipients (organization_id, id) on delete cascade,
  check ((category is null) <> (folder_id is null)),
  check ((source = 'signature') = (document_recipient_id is not null))
);
create index employee_files_org_employee_idx on public.employee_files (organization_id, employee_id, created_at);
create index employee_files_org_file_idx on public.employee_files (organization_id, file_id);
create index employee_files_org_folder_idx on public.employee_files (organization_id, folder_id);
create index employee_files_created_by_idx on public.employee_files (created_by);

-- Preboarding link limits: 10 files, 50 MiB, one final submission.
alter table public.preboarding_links
  add column collect_sensitive boolean not null default false,
  add column completed_at timestamptz,
  add column upload_count smallint not null default 0 check (upload_count between 0 and 10),
  add column upload_bytes bigint not null default 0 check (upload_bytes between 0 and 52428800);

-- Consent proof (Ley 25.326) and submission record. Field names only, never values.
create table public.preboarding_submissions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  link_id uuid not null unique references public.preboarding_links (id) on delete cascade,
  consent_version text not null check (consent_version ~ '^[0-9]{4}-[0-9]{2}-v[0-9]+$'),
  consent_locale text not null check (consent_locale in ('es', 'en')),
  consent_text_sha256 text not null check (consent_text_sha256 ~ '^[0-9a-f]{64}$'),
  consent_org_name text not null check (length(consent_org_name) <= 200),
  consented_at timestamptz not null default now(),
  consent_ip inet,
  consent_user_agent text check (length(consent_user_agent) <= 300),
  submitted_at timestamptz,
  submit_ip inet,
  fields_submitted text[] not null default '{}',
  files_submitted smallint not null default 0 check (files_submitted between 0 and 10),
  created_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index preboarding_submissions_org_employee_idx on public.preboarding_submissions (organization_id, employee_id);

-- In-app notifications for HR. `module` decides who may see a row.
create table public.org_notifications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind public.org_notification_kind not null,
  module public.app_module not null,
  employee_id uuid,
  -- data, not rendered text; preboarding_submitted: {"employeeName", "files", "fields"}
  params jsonb not null default '{}'
    check (jsonb_typeof(params) = 'object' and pg_column_size(params) <= 2048),
  created_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index org_notifications_org_created_idx on public.org_notifications (organization_id, created_at desc);
create index org_notifications_org_employee_idx on public.org_notifications (organization_id, employee_id);

create table public.org_notification_states (
  notification_id uuid not null references public.org_notifications (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  read_at timestamptz,
  dismissed_at timestamptz,
  primary key (notification_id, user_id)
);
create index org_notification_states_user_idx on public.org_notification_states (user_id);

-- Fixed-window counters for the public preboarding flow. Buckets hold hashed IPs / token hashes.
create table private.rate_limits (
  bucket text not null check (length(bucket) <= 200),
  window_start timestamptz not null,
  hits integer not null default 0,
  primary key (bucket, window_start)
);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger stored_files_forbid_org_change before update on public.stored_files
  for each row execute function private.forbid_org_change();
create trigger employee_folders_forbid_org_change before update on public.employee_folders
  for each row execute function private.forbid_org_change();
create trigger documents_forbid_org_change before update on public.documents
  for each row execute function private.forbid_org_change();
create trigger document_recipients_forbid_org_change before update on public.document_recipients
  for each row execute function private.forbid_org_change();
create trigger employee_files_forbid_org_change before update on public.employee_files
  for each row execute function private.forbid_org_change();
create trigger preboarding_submissions_forbid_org_change before update on public.preboarding_submissions
  for each row execute function private.forbid_org_change();
create trigger org_notifications_forbid_org_change before update on public.org_notifications
  for each row execute function private.forbid_org_change();

create trigger document_recipients_set_updated_at before update on public.document_recipients
  for each row execute function private.set_updated_at();

-- Only the scan columns of a stored file ever change (future scanner, service role).
create or replace function private.stored_files_guard()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if (to_jsonb(new) - array['scan_status', 'scanned_at', 'scan_engine'])
     is distinct from (to_jsonb(old) - array['scan_status', 'scanned_at', 'scan_engine']) then
    raise exception 'stored_files metadata is immutable' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger stored_files_guard before update on public.stored_files
  for each row execute function private.stored_files_guard();

-- Consent rows are proof: identity columns never change, consent columns change only together
-- with a new consent version (re-consent before submitting), and the row is frozen once
-- submitted. Deletes only through the cascade of a deleted employee / organization.
create or replace function private.preboarding_submissions_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'preboarding_submissions cannot be truncated' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.organizations o where o.id = old.organization_id)
       or not exists (
         select 1 from public.employees e where e.organization_id = old.organization_id and e.id = old.employee_id
       ) then
      return old;
    end if;
    raise exception 'preboarding_submissions rows cannot be deleted' using errcode = '42501';
  end if;
  if old.submitted_at is not null then
    raise exception 'preboarding submission is final' using errcode = '42501';
  end if;
  if new.id <> old.id or new.employee_id <> old.employee_id or new.link_id <> old.link_id
     or new.created_at <> old.created_at then
    raise exception 'preboarding submission identity cannot change' using errcode = '42501';
  end if;
  if new.consent_version = old.consent_version
     and (new.consent_locale, new.consent_text_sha256, new.consent_org_name, new.consented_at,
          new.consent_ip, new.consent_user_agent)
         is distinct from
         (old.consent_locale, old.consent_text_sha256, old.consent_org_name, old.consented_at,
          old.consent_ip, old.consent_user_agent) then
    raise exception 'consent cannot change without a new version' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger preboarding_submissions_guard before update or delete on public.preboarding_submissions
  for each row execute function private.preboarding_submissions_guard();
create trigger preboarding_submissions_no_truncate before truncate on public.preboarding_submissions
  for each statement execute function private.preboarding_submissions_guard();

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------
create or replace function private.is_uuid(p text)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null and p ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
$$;

-- Validates `p_file` ({id, originalName, mimeType, sizeBytes, sha256, scanStatus, scanEngine?}),
-- proves the storage object exists with the same size and mime type, and inserts the
-- stored_files row. Raises object_mismatch (P0001) when the object is missing or differs.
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

-- Fixed-window rate limiter. True = this hit is within the limit.
create or replace function private.rate_limit_hit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_start timestamptz := to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds);
  v_hits integer;
begin
  insert into private.rate_limits as r (bucket, window_start, hits) values (p_bucket, v_start, 1)
  on conflict (bucket, window_start) do update set hits = r.hits + 1
  returning r.hits into v_hits;
  if random() < 0.01 then
    delete from private.rate_limits r where r.window_start < now() - interval '1 day';
  end if;
  return v_hits <= p_max;
end;
$$;

-- Reads the current window without counting. True = under the limit.
create or replace function private.rate_limit_peek(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select r.hits from private.rate_limits r
    where r.bucket = p_bucket
      and r.window_start = to_timestamp(floor(extract(epoch from now()) / p_window_seconds) * p_window_seconds)
  ), 0) < p_max;
$$;

-- Rate-limit bucket for a client IP (hashed; null = 'unknown'). IPv6 counts per /64: one
-- subscriber usually holds a whole /64, so per-address buckets would be free to rotate.
-- IPv4 and IPv4-mapped IPv6 (::ffff:a.b.c.d) count per address.
create or replace function private.pb_ip_bucket(p_action text, p_ip inet)
returns text
language sql immutable set search_path = ''
as $$
  select 'pb:' || p_action || ':ip:'
    || coalesce(encode(extensions.digest(
         case when family(p_ip) = 6 and not (p_ip <<= '::ffff:0.0.0.0/96'::inet)
              then host(network(set_masklen(p_ip, 64))) || '/64'
              else host(p_ip) end, 'sha256'), 'hex'), 'unknown');
$$;

-- 'ok' | 'invalid' | 'completed' for a (possibly missing) link row.
create or replace function private.pb_link_status(p_link public.preboarding_links)
returns text
language sql stable set search_path = ''
as $$
  select case
    when p_link.id is null or p_link.revoked_at is not null or p_link.expires_at <= now() then 'invalid'
    when p_link.completed_at is not null then 'completed'
    else 'ok'
  end;
$$;

-- Applies a personal-data patch restricted to `p_allowed` and records a profile_updated event.
-- Returns the changed column names (empty = nothing changed). The caller locks the employee
-- and writes audit.
create or replace function private.apply_personal_patch(
  p_org uuid,
  p_employee uuid,
  p_patch jsonb,
  p_allowed text[],
  p_actor uuid,
  p_source text
)
returns text[]
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_stage public.employee_stage;
  v_old public.employee_personal;
  v_new public.employee_personal;
  v_cols jsonb;
  v_fields text[];
begin
  select e.stage into v_stage from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_cols := private.patch_to_columns(p_patch, p_allowed);

  insert into public.employee_personal (employee_id, organization_id) values (p_employee, p_org)
  on conflict (employee_id) do nothing;
  select * into v_old from public.employee_personal ep where ep.employee_id = p_employee for update;
  v_new := jsonb_populate_record(v_old, v_cols);

  select coalesce(array_agg(k.key order by k.key), '{}') into v_fields
  from jsonb_each(v_cols) as k
  where to_jsonb(v_new) -> k.key is distinct from to_jsonb(v_old) -> k.key;
  if cardinality(v_fields) = 0 then
    return v_fields;
  end if;

  update public.employee_personal set
    personal_email = v_new.personal_email, phone = v_new.phone, nationality = v_new.nationality,
    residence_country = v_new.residence_country, has_children = v_new.has_children,
    children_count = v_new.children_count, native_language = v_new.native_language,
    secondary_languages = v_new.secondary_languages, has_university = v_new.has_university, career = v_new.career
  where employee_id = p_employee;

  insert into public.employment_lifecycle_events
    (organization_id, employee_id, event_type, effective_date, from_stage, to_stage, changes, actor_user_id)
  values (p_org, p_employee, 'profile_updated', private.org_today(p_org), v_stage, v_stage,
    case when p_source is null then jsonb_build_object('fields', to_jsonb(v_fields))
         else jsonb_build_object('source', p_source, 'fields', to_jsonb(v_fields)) end,
    p_actor);
  return v_fields;
end;
$$;

-- Same for employee_sensitive (sensitive_updated event, field names only).
create or replace function private.apply_sensitive_patch(
  p_org uuid,
  p_employee uuid,
  p_patch jsonb,
  p_allowed text[],
  p_actor uuid,
  p_source text
)
returns text[]
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_stage public.employee_stage;
  v_old public.employee_sensitive;
  v_new public.employee_sensitive;
  v_cols jsonb;
  v_fields text[];
begin
  select e.stage into v_stage from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_cols := private.patch_to_columns(p_patch, p_allowed);

  insert into public.employee_sensitive (employee_id, organization_id) values (p_employee, p_org)
  on conflict (employee_id) do nothing;
  select * into v_old from public.employee_sensitive es where es.employee_id = p_employee for update;
  v_new := jsonb_populate_record(v_old, v_cols);
  v_new.emergency_contacts := coalesce(v_new.emergency_contacts, '[]'::jsonb);

  select coalesce(array_agg(k.key order by k.key), '{}') into v_fields
  from jsonb_each(v_cols) as k
  where to_jsonb(v_new) -> k.key is distinct from to_jsonb(v_old) -> k.key;
  if cardinality(v_fields) = 0 then
    return v_fields;
  end if;

  update public.employee_sensitive set
    document_type = v_new.document_type, document_number = v_new.document_number, cuil = v_new.cuil,
    tax_id = v_new.tax_id, bank_name = v_new.bank_name, bank_account = v_new.bank_account,
    bank_alias = v_new.bank_alias, emergency_contacts = v_new.emergency_contacts
  where employee_id = p_employee;

  insert into public.employment_lifecycle_events
    (organization_id, employee_id, event_type, effective_date, from_stage, to_stage, changes, actor_user_id)
  values (p_org, p_employee, 'sensitive_updated', private.org_today(p_org), v_stage, v_stage,
    case when p_source is null then jsonb_build_object('fields', to_jsonb(v_fields))
         else jsonb_build_object('source', p_source, 'fields', to_jsonb(v_fields)) end,
    p_actor);
  return v_fields;
end;
$$;

-- ---------------------------------------------------------------------------
-- B2 refactor (no behaviour change): bodies moved to the private patch helpers.
-- ---------------------------------------------------------------------------
create or replace function public.update_employee_personal(p_org uuid, p_employee uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_fields text[];
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  perform private.lock_employee(p_org, p_employee);
  v_fields := private.apply_personal_patch(p_org, p_employee, p_patch,
    array['personal_email', 'phone', 'nationality', 'residence_country', 'has_children', 'children_count',
          'native_language', 'secondary_languages', 'has_university', 'career'],
    (select auth.uid()), null);
  if cardinality(v_fields) = 0 then
    return;
  end if;
  perform private.write_audit(p_org, 'employee_personal.updated', 'employee', p_employee::text,
    jsonb_build_object('fields', to_jsonb(v_fields)), p_ip);
end;
$$;

-- Events and audit carry field names only, never values.
create or replace function public.update_employee_sensitive(p_org uuid, p_employee uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_fields text[];
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  perform private.lock_employee(p_org, p_employee);
  v_fields := private.apply_sensitive_patch(p_org, p_employee, p_patch,
    array['document_type', 'document_number', 'cuil', 'tax_id', 'bank_name', 'bank_account', 'bank_alias',
          'emergency_contacts'],
    (select auth.uid()), null);
  if cardinality(v_fields) = 0 then
    return;
  end if;
  perform private.write_audit(p_org, 'employee_sensitive.updated', 'employee', p_employee::text,
    jsonb_build_object('fields', to_jsonb(v_fields)), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Views (security invoker: base-table RLS applies to the caller)
-- ---------------------------------------------------------------------------
create view public.employee_file_rows with (security_invoker = true) as
select
  ef.id,
  ef.organization_id,
  ef.employee_id,
  ef.name,
  ef.category,
  ef.folder_id,
  f.name as folder_name,
  ef.source,
  ef.document_recipient_id,
  ef.created_at,
  sf.id as file_id,
  sf.original_name,
  sf.mime_type,
  sf.size_bytes,
  sf.scan_status
from public.employee_files ef
left join public.stored_files sf on sf.organization_id = ef.organization_id and sf.id = ef.file_id
left join public.employee_folders f on f.organization_id = ef.organization_id and f.id = ef.folder_id;

create view public.document_rows with (security_invoker = true) as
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
    when r.status = 'pending' and d.due_date < private.org_today(r.organization_id) then 'expired'
    else r.status::text
  end as display_status,
  r.sent_on,
  r.signed_on,
  r.reminded_at,
  r.created_at
from public.document_recipients r
join public.documents d on d.organization_id = r.organization_id and d.id = r.document_id
join public.employees e on e.organization_id = r.organization_id and e.id = r.employee_id
left join public.stored_files sf on sf.organization_id = d.organization_id and sf.id = d.file_id;

-- ---------------------------------------------------------------------------
-- RPCs (authenticated)
-- ---------------------------------------------------------------------------
-- p_file = {id, originalName, mimeType, sizeBytes, sha256, scanStatus} or null (metadata-only).
create or replace function public.create_employee_file(
  p_org uuid,
  p_employee uuid,
  p_file jsonb,
  p_name text,
  p_category text,
  p_folder uuid,
  p_ip inet default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_file_id uuid;
  v_id uuid;
begin
  perform private.require_access(p_org, array['records', 'payroll']::public.app_module[], 'edit');
  perform private.lock_employee(p_org, p_employee);
  if p_folder is not null and not exists (
    select 1 from public.employee_folders f
    where f.organization_id = p_org and f.employee_id = p_employee and f.id = p_folder
  ) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if p_file is not null then
    v_file_id := private.register_stored_file(p_org, 'employees', p_employee, p_file, 'app',
      array['application/pdf', 'image/png', 'image/jpeg', 'image/webp',
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
  end if;

  insert into public.employee_files (organization_id, employee_id, file_id, name, category, folder_id, source, created_by)
  values (p_org, p_employee, v_file_id, trim(p_name), p_category, p_folder, 'record', (select auth.uid()))
  returning id into v_id;

  perform private.write_audit(p_org, 'employee_file.uploaded', 'employee', p_employee::text,
    jsonb_build_object('employeeFileId', v_id, 'fileId', v_file_id,
      'mime', p_file ->> 'mimeType', 'size', (p_file ->> 'sizeBytes')::bigint), p_ip);
  return v_id;
end;
$$;

create or replace function public.create_employee_folder(p_org uuid, p_employee uuid, p_name text, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  perform private.lock_employee(p_org, p_employee);
  insert into public.employee_folders (organization_id, employee_id, name, created_by)
  values (p_org, p_employee, trim(p_name), (select auth.uid()))
  returning id into v_id;
  perform private.write_audit(p_org, 'employee_folder.created', 'employee', p_employee::text,
    jsonb_build_object('folderId', v_id), p_ip);
  return v_id;
end;
$$;

-- p_document = {name, category, message?, dueDate?}; p_file: PDF only, path {org}/documents/{id}.
create or replace function public.create_document(
  p_org uuid,
  p_document jsonb,
  p_recipients uuid[],
  p_file jsonb,
  p_ip inet default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_recipients uuid[];
  v_today date;
  v_due date;
  v_file_id uuid;
  v_id uuid;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  if p_document is null or jsonb_typeof(p_document) <> 'object' then
    raise exception 'document is required' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_document) k where k not in ('name', 'category', 'message', 'dueDate')) then
    raise exception 'unknown document key' using errcode = '22023';
  end if;

  select coalesce(array_agg(distinct r), '{}') into v_recipients from unnest(p_recipients) r where r is not null;
  if cardinality(v_recipients) not between 1 and 200 then
    raise exception 'between 1 and 200 recipients' using errcode = '22023';
  end if;
  if (select count(*) from public.employees e where e.organization_id = p_org and e.id = any (v_recipients))
     <> cardinality(v_recipients) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  v_today := private.org_today(p_org);
  v_due := (p_document ->> 'dueDate')::date;
  if v_due is not null and v_due < v_today then
    raise exception 'due date in the past' using errcode = '22023';
  end if;

  if p_file is not null then
    v_file_id := private.register_stored_file(p_org, 'documents', null, p_file, 'app', array['application/pdf']);
  end if;

  insert into public.documents (organization_id, name, category, message, due_date, file_id, created_by)
  values (p_org, trim(p_document ->> 'name'), p_document ->> 'category', nullif(p_document ->> 'message', ''),
    v_due, v_file_id, (select auth.uid()))
  returning id into v_id;

  insert into public.document_recipients (organization_id, document_id, employee_id, status, sent_on)
  select p_org, v_id, r, 'pending', v_today from unnest(v_recipients) r;

  perform private.write_audit(p_org, 'document.created', 'document', v_id::text,
    jsonb_build_object('recipients', cardinality(v_recipients), 'hasFile', v_file_id is not null), p_ip);
  return v_id;
end;
$$;

-- Loads and locks a recipient row of `org`; raises not_found otherwise.
create or replace function private.lock_document_recipient(org uuid, recipient uuid)
returns public.document_recipients
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
begin
  select * into v from public.document_recipients r
  where r.id = recipient and r.organization_id = org
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

create or replace function public.remind_document(p_org uuid, p_recipient uuid, p_ip inet default null)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
  v_now timestamptz := now();
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  v := private.lock_document_recipient(p_org, p_recipient);
  if v.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.document_recipients set reminded_at = v_now where id = p_recipient;
  perform private.write_audit(p_org, 'document.reminded', 'document_recipient', p_recipient::text,
    jsonb_build_object('documentId', v.document_id), p_ip);
  return v_now;
end;
$$;

create or replace function public.cancel_document(p_org uuid, p_recipient uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  v := private.lock_document_recipient(p_org, p_recipient);
  if v.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.document_recipients set status = 'cancelled', cancelled_at = now() where id = p_recipient;
  perform private.write_audit(p_org, 'document.cancelled', 'document_recipient', p_recipient::text,
    jsonb_build_object('documentId', v.document_id), p_ip);
end;
$$;

-- pending (including derived expired) -> signed; files the signed document in the employee's
-- record (reference to the same stored file, not a copy).
create or replace function public.mark_document_signed(p_org uuid, p_recipient uuid, p_ip inet default null)
returns date
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
  v_doc public.documents;
  v_today date;
  v_name text;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  v := private.lock_document_recipient(p_org, p_recipient);
  if v.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  select * into v_doc from public.documents d where d.organization_id = p_org and d.id = v.document_id;
  v_today := private.org_today(p_org);
  v_name := coalesce(nullif(trim(regexp_replace(v_doc.name, '\.pdf$', '', 'i')), ''), v_doc.name);

  update public.document_recipients set status = 'signed', signed_on = v_today where id = p_recipient;
  insert into public.employee_files
    (organization_id, employee_id, file_id, name, category, source, document_recipient_id, created_by)
  values (p_org, v.employee_id, v_doc.file_id, v_name, v_doc.category, 'signature', p_recipient, (select auth.uid()));

  perform private.write_audit(p_org, 'document.signed', 'document_recipient', p_recipient::text,
    jsonb_build_object('documentId', v.document_id, 'employeeId', v.employee_id), p_ip);
  return v_today;
end;
$$;

-- Authorises a download of the row the user clicked and audits it in the same transaction.
-- The server then signs a 60 s URL for object_path with the admin client.
create or replace function public.authorize_file_download(p_org uuid, p_kind text, p_id uuid, p_ip inet default null)
returns table (object_path text, download_name text, mime_type text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_file public.stored_files;
begin
  if p_kind = 'employee_file' then
    perform private.require_access(p_org, array['records']::public.app_module[], 'view');
    select sf.* into v_file
    from public.employee_files ef
    join public.stored_files sf on sf.organization_id = ef.organization_id and sf.id = ef.file_id
    where ef.organization_id = p_org and ef.id = p_id;
  elsif p_kind = 'document_recipient' then
    perform private.require_access(p_org, array['documents']::public.app_module[], 'view');
    select sf.* into v_file
    from public.document_recipients r
    join public.documents d on d.organization_id = r.organization_id and d.id = r.document_id
    join public.stored_files sf on sf.organization_id = d.organization_id and sf.id = d.file_id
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

  perform private.write_audit(p_org, 'file.downloaded', p_kind, p_id::text,
    jsonb_build_object('kind', p_kind, 'id', p_id, 'fileId', v_file.id), p_ip);
  return query select v_file.object_path, v_file.original_name, v_file.mime_type;
end;
$$;

-- p_ids null = every notification of p_org visible to the caller. Own state rows only. No audit.
create or replace function public.mark_org_notifications(p_org uuid, p_ids uuid[], p_action text)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_count integer;
begin
  if v_uid is null or p_org is null or not private.is_member(p_org) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('read', 'dismiss') then
    raise exception 'invalid action' using errcode = '22023';
  end if;

  insert into public.org_notification_states as s (notification_id, user_id, read_at, dismissed_at)
  select n.id, v_uid, now(), case when p_action = 'dismiss' then now() end
  from public.org_notifications n
  where n.organization_id = p_org
    and (p_ids is null or n.id = any (p_ids))
    and private.can_access(n.organization_id, n.module, 'view')
  on conflict (notification_id, user_id) do update set
    read_at = coalesce(s.read_at, excluded.read_at),
    dismissed_at = coalesce(s.dismissed_at, excluded.dismissed_at);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Replaces the B2 5-argument version (dropped so there is no overload). p_collect_sensitive
-- (document / CUIL / emergency contacts in the public form) also requires records:edit.
drop function public.issue_preboarding_link(uuid, uuid, text, timestamptz, inet);

create or replace function public.issue_preboarding_link(
  p_org uuid,
  p_employee uuid,
  p_token_hash text,
  p_expires_at timestamptz,
  p_ip inet default null,
  p_collect_sensitive boolean default false
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_sensitive boolean := coalesce(p_collect_sensitive, false);
begin
  perform private.require_access(p_org, array['onboarding', 'payroll']::public.app_module[], 'edit');
  if v_sensitive then
    perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  end if;
  perform private.lock_employee(p_org, p_employee);
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '30 days' then
    raise exception 'invalid expiry' using errcode = '22023';
  end if;

  insert into public.preboarding_links
    (organization_id, employee_id, token_hash, expires_at, collect_sensitive, created_by, created_at)
  values (p_org, p_employee, p_token_hash, p_expires_at, v_sensitive, (select auth.uid()), clock_timestamp())
  returning id into v_id;

  update public.preboarding_links set revoked_at = now()
  where id in (
    select pl.id from public.preboarding_links pl
    where pl.organization_id = p_org and pl.employee_id = p_employee
      and pl.revoked_at is null and pl.expires_at > now()
    order by pl.created_at desc, pl.id
    offset 5
  );

  perform private.write_audit(p_org, 'preboarding_link.issued', 'employee', p_employee::text,
    jsonb_build_object('linkId', v_id, 'expiresAt', p_expires_at, 'collectSensitive', v_sensitive), p_ip);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs (preboarding, service_role only)
-- ---------------------------------------------------------------------------
-- Limits (docs/B3-DESIGN.md 5.3). The shared `invalid` bucket counts per IP the calls whose
-- token is unknown / expired / revoked, on every preboarding RPC; once over the limit the IP is
-- blocked for the window even for valid tokens.
create or replace function private.pb_invalid_ok(p_ip inet)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.rate_limit_peek(private.pb_ip_bucket('invalid', p_ip), 20, 600);
$$;

create or replace function private.pb_count_invalid(p_ip inet)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.rate_limit_hit(private.pb_ip_bucket('invalid', p_ip), 20, 600);
end;
$$;

create or replace function public.preboarding_resolve(p_token_hash text, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link public.preboarding_links;
  v_status text;
  v_ok boolean;
  v_ip_ok boolean;
  v_tok_ok boolean;
  v_first text;
  v_org_name text;
  v_consent text;
begin
  v_ok := private.pb_invalid_ok(p_ip);
  v_ip_ok := private.rate_limit_hit(private.pb_ip_bucket('resolve', p_ip), 60, 600);
  if not (v_ok and v_ip_ok) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into v_link from public.preboarding_links pl where pl.token_hash = p_token_hash;
  end if;
  -- Per-token counter only for hashes that name a link: random hashes never create rows.
  if v_link.id is not null then
    v_tok_ok := private.rate_limit_hit('pb:resolve:tok:' || v_link.token_hash, 120, 3600);
    if not v_tok_ok then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;
  v_status := private.pb_link_status(v_link);
  if v_status = 'invalid' then
    perform private.pb_count_invalid(p_ip);
  end if;
  if v_status <> 'ok' then
    return jsonb_build_object('status', v_status);
  end if;

  select e.first_name into v_first from public.employees e
  where e.organization_id = v_link.organization_id and e.id = v_link.employee_id;
  select o.name into v_org_name from public.organizations o where o.id = v_link.organization_id;
  select s.consent_version into v_consent from public.preboarding_submissions s where s.link_id = v_link.id;
  return jsonb_build_object(
    'status', 'ok',
    'firstName', v_first,
    'orgName', v_org_name,
    'collectSensitive', v_link.collect_sensitive,
    'consented', v_consent is not null,
    'consentVersion', v_consent,
    'uploadsRemaining', 10 - v_link.upload_count,
    'bytesRemaining', 52428800 - v_link.upload_bytes
  );
end;
$$;

create or replace function public.preboarding_consent(
  p_token_hash text,
  p_consent_version text,
  p_consent_locale text,
  p_consent_text_sha256 text,
  p_user_agent text,
  p_ip inet
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link public.preboarding_links;
  v_status text;
  v_ok boolean;
  v_ip_ok boolean;
  v_tok_ok boolean;
  v_old_version text;
  v_changed boolean := false;
begin
  v_ok := private.pb_invalid_ok(p_ip);
  v_ip_ok := private.rate_limit_hit(private.pb_ip_bucket('consent', p_ip), 20, 3600);
  if not (v_ok and v_ip_ok) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into v_link from public.preboarding_links pl where pl.token_hash = p_token_hash for update;
  end if;
  if v_link.id is not null then
    v_tok_ok := private.rate_limit_hit('pb:consent:tok:' || v_link.token_hash, 10, 3600);
    if not v_tok_ok then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;
  v_status := private.pb_link_status(v_link);
  if v_status = 'invalid' then
    perform private.pb_count_invalid(p_ip);
  end if;
  if v_status <> 'ok' then
    return jsonb_build_object('status', v_status);
  end if;

  begin
    select s.consent_version into v_old_version from public.preboarding_submissions s where s.link_id = v_link.id;
    if not found then
      insert into public.preboarding_submissions (organization_id, employee_id, link_id, consent_version,
        consent_locale, consent_text_sha256, consent_org_name, consent_ip, consent_user_agent)
      select v_link.organization_id, v_link.employee_id, v_link.id, p_consent_version, p_consent_locale,
        p_consent_text_sha256, left(o.name, 200), p_ip, left(p_user_agent, 300)
      from public.organizations o where o.id = v_link.organization_id;
      v_changed := true;
    elsif v_old_version is distinct from p_consent_version then
      update public.preboarding_submissions s set
        consent_version = p_consent_version, consent_locale = p_consent_locale,
        consent_text_sha256 = p_consent_text_sha256,
        consent_org_name = (select left(o.name, 200) from public.organizations o where o.id = v_link.organization_id),
        consented_at = now(), consent_ip = p_ip, consent_user_agent = left(p_user_agent, 300)
      where s.link_id = v_link.id;
      v_changed := true;
    end if;
    if v_changed then
      perform private.write_audit(v_link.organization_id, 'preboarding.consented', 'employee',
        v_link.employee_id::text, jsonb_build_object('linkId', v_link.id, 'consentVersion', p_consent_version,
          'locale', p_consent_locale), p_ip);
    end if;
  exception when sqlstate '22000' or sqlstate '22001' or sqlstate '22007' or sqlstate '22008'
      or sqlstate '22023' or sqlstate '22P02' or sqlstate '23502' or sqlstate '23514' then
    return jsonb_build_object('status', 'invalid');
  end;
  return jsonb_build_object('status', 'ok');
end;
$$;

create or replace function public.preboarding_reserve_upload(p_token_hash text, p_size_bytes integer, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link public.preboarding_links;
  v_status text;
  v_ok boolean;
  v_ip_ok boolean;
  v_tok_ok boolean;
begin
  v_ok := private.pb_invalid_ok(p_ip);
  v_ip_ok := private.rate_limit_hit(private.pb_ip_bucket('upload', p_ip), 40, 3600);
  if not (v_ok and v_ip_ok) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into v_link from public.preboarding_links pl where pl.token_hash = p_token_hash for update;
  end if;
  if v_link.id is not null then
    v_tok_ok := private.rate_limit_hit('pb:upload:tok:' || v_link.token_hash, 20, 3600);
    if not v_tok_ok then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;
  v_status := private.pb_link_status(v_link);
  if v_status = 'invalid' then
    perform private.pb_count_invalid(p_ip);
  end if;
  if v_status <> 'ok' then
    return jsonb_build_object('status', v_status);
  end if;
  if not exists (select 1 from public.preboarding_submissions s where s.link_id = v_link.id) then
    return jsonb_build_object('status', 'consent_required');
  end if;
  if p_size_bytes is null or p_size_bytes not between 1 and 10485760 then
    return jsonb_build_object('status', 'invalid');
  end if;
  if v_link.upload_count + 1 > 10 or v_link.upload_bytes + p_size_bytes > 52428800 then
    return jsonb_build_object('status', 'quota_exceeded');
  end if;

  update public.preboarding_links set upload_count = upload_count + 1, upload_bytes = upload_bytes + p_size_bytes
  where id = v_link.id;
  return jsonb_build_object('status', 'ok', 'organizationId', v_link.organization_id, 'employeeId', v_link.employee_id);
end;
$$;

create or replace function public.preboarding_commit_upload(
  p_token_hash text,
  p_file jsonb,
  p_name text,
  p_category text,
  p_ip inet
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link public.preboarding_links;
  v_status text;
  v_sub public.preboarding_submissions;
  v_file_id uuid;
  v_id uuid;
begin
  if not private.pb_invalid_ok(p_ip) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into v_link from public.preboarding_links pl where pl.token_hash = p_token_hash for update;
  end if;
  v_status := private.pb_link_status(v_link);
  if v_status = 'invalid' then
    perform private.pb_count_invalid(p_ip);
  end if;
  if v_status <> 'ok' then
    return jsonb_build_object('status', v_status);
  end if;
  select * into v_sub from public.preboarding_submissions s where s.link_id = v_link.id;
  if not found then
    return jsonb_build_object('status', 'consent_required');
  end if;
  -- Every commit needs an earlier reservation.
  if v_sub.files_submitted + 1 > v_link.upload_count then
    return jsonb_build_object('status', 'quota_exceeded');
  end if;

  begin
    v_file_id := private.register_stored_file(v_link.organization_id, 'employees', v_link.employee_id, p_file,
      'preboarding', array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
    insert into public.employee_files (organization_id, employee_id, file_id, name, category, source)
    values (v_link.organization_id, v_link.employee_id, v_file_id, trim(p_name), coalesce(p_category, 'personal'),
      'preboarding')
    returning id into v_id;
    update public.preboarding_submissions set files_submitted = files_submitted + 1 where id = v_sub.id;
    perform private.write_audit(v_link.organization_id, 'preboarding.file_uploaded', 'employee',
      v_link.employee_id::text, jsonb_build_object('linkId', v_link.id, 'employeeFileId', v_id, 'fileId', v_file_id,
        'mime', p_file ->> 'mimeType', 'size', (p_file ->> 'sizeBytes')::bigint), p_ip);
  exception
    when sqlstate 'P0001' then
      if sqlerrm = 'object_mismatch' then
        return jsonb_build_object('status', 'object_mismatch');
      end if;
      raise;
    when sqlstate '22000' or sqlstate '22001' or sqlstate '22003' or sqlstate '22007' or sqlstate '22008'
      or sqlstate '22023' or sqlstate '22P02' or sqlstate '23502' or sqlstate '23505' or sqlstate '23514' then
      return jsonb_build_object('status', 'invalid');
  end;
  return jsonb_build_object('status', 'ok', 'fileId', v_file_id);
end;
$$;

-- Applies the allowlisted personal / sensitive fields, closes the link, revokes the employee's
-- other active links and notifies HR, all in one transaction.
create or replace function public.preboarding_submit(p_token_hash text, p_personal jsonb, p_sensitive jsonb, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link public.preboarding_links;
  v_status text;
  v_ok boolean;
  v_ip_ok boolean;
  v_tok_ok boolean;
  v_sub public.preboarding_submissions;
  v_personal jsonb := coalesce(p_personal, '{}'::jsonb);
  v_sensitive jsonb := coalesce(p_sensitive, '{}'::jsonb);
  v_personal_allowed text[] := array['personal_email', 'phone', 'nationality', 'residence_country', 'has_children',
    'children_count', 'native_language', 'secondary_languages', 'has_university', 'career'];
  v_sensitive_allowed text[] := array['document_type', 'document_number', 'cuil', 'emergency_contacts'];
  v_fields text[];
  v_name text;
  v_constraint text;
begin
  v_ok := private.pb_invalid_ok(p_ip);
  v_ip_ok := private.rate_limit_hit(private.pb_ip_bucket('submit', p_ip), 20, 3600);
  if not (v_ok and v_ip_ok) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into v_link from public.preboarding_links pl where pl.token_hash = p_token_hash for update;
  end if;
  if v_link.id is not null then
    v_tok_ok := private.rate_limit_hit('pb:submit:tok:' || v_link.token_hash, 10, 3600);
    if not v_tok_ok then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;
  v_status := private.pb_link_status(v_link);
  if v_status = 'invalid' then
    perform private.pb_count_invalid(p_ip);
  end if;
  if v_status <> 'ok' then
    return jsonb_build_object('status', v_status);
  end if;
  select * into v_sub from public.preboarding_submissions s where s.link_id = v_link.id for update;
  if not found then
    return jsonb_build_object('status', 'consent_required');
  end if;

  begin
    if jsonb_typeof(v_personal) <> 'object' or jsonb_typeof(v_sensitive) <> 'object' then
      raise exception 'patches must be objects' using errcode = '22023';
    end if;
    if v_sensitive <> '{}'::jsonb and not v_link.collect_sensitive then
      raise exception 'sensitive data not collected by this link' using errcode = '22023';
    end if;
    -- Column names of the submitted keys (validates them against the allowlists).
    select coalesce(array_agg(k order by k), '{}') into v_fields
    from (
      select jsonb_object_keys(private.patch_to_columns(v_personal, v_personal_allowed)) k
      union
      select jsonb_object_keys(private.patch_to_columns(v_sensitive, v_sensitive_allowed))
    ) f;
    if cardinality(v_fields) = 0 and v_sub.files_submitted = 0 then
      raise exception 'nothing to submit' using errcode = '22023';
    end if;

    if v_personal <> '{}'::jsonb then
      perform private.apply_personal_patch(v_link.organization_id, v_link.employee_id, v_personal,
        v_personal_allowed, null, 'preboarding');
    end if;
    if v_sensitive <> '{}'::jsonb then
      perform private.apply_sensitive_patch(v_link.organization_id, v_link.employee_id, v_sensitive,
        v_sensitive_allowed, null, 'preboarding');
    end if;

    update public.preboarding_submissions set submitted_at = now(), submit_ip = p_ip, fields_submitted = v_fields
    where id = v_sub.id;
    update public.preboarding_links set completed_at = now() where id = v_link.id;
    update public.preboarding_links set revoked_at = now()
    where organization_id = v_link.organization_id and employee_id = v_link.employee_id
      and id <> v_link.id and revoked_at is null and completed_at is null and expires_at > now();

    select e.full_name into v_name from public.employees e
    where e.organization_id = v_link.organization_id and e.id = v_link.employee_id;
    insert into public.org_notifications (organization_id, kind, module, employee_id, params)
    values (v_link.organization_id, 'preboarding_submitted', 'onboarding', v_link.employee_id,
      jsonb_build_object('employeeName', v_name, 'files', v_sub.files_submitted, 'fields', cardinality(v_fields)));

    perform private.write_audit(v_link.organization_id, 'preboarding.submitted', 'employee',
      v_link.employee_id::text, jsonb_build_object('linkId', v_link.id, 'fields', to_jsonb(v_fields),
        'files', v_sub.files_submitted), p_ip);
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'employee_sensitive_org_document_key' then
        return jsonb_build_object('status', 'duplicate_document');
      end if;
      return jsonb_build_object('status', 'invalid');
    when sqlstate '22000' or sqlstate '22001' or sqlstate '22003' or sqlstate '22007' or sqlstate '22008'
      or sqlstate '22023' or sqlstate '22P02' or sqlstate '23502' or sqlstate '23514' or sqlstate '2202E' then
      return jsonb_build_object('status', 'invalid');
  end;
  return jsonb_build_object('status', 'ok');
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on public.stored_files, public.employee_folders, public.employee_files, public.documents,
  public.document_recipients, public.preboarding_submissions, public.org_notifications,
  public.org_notification_states, public.employee_file_rows, public.document_rows
  from public, anon, authenticated, service_role;
revoke all on private.rate_limits from public, anon, authenticated, service_role;

grant select on public.stored_files, public.employee_folders, public.employee_files, public.documents,
  public.document_recipients, public.preboarding_submissions, public.org_notifications,
  public.org_notification_states, public.employee_file_rows, public.document_rows
  to authenticated, service_role;
-- Future scanner updates verdicts; the seed inserts metadata-only records and demo documents.
grant update (scan_status, scanned_at, scan_engine) on public.stored_files to service_role;
grant insert on public.employee_files, public.documents, public.document_recipients to service_role;

revoke all on function
  private.stored_files_guard(),
  private.preboarding_submissions_guard(),
  private.is_uuid(text),
  private.register_stored_file(uuid, public.file_area, uuid, jsonb, text, text[]),
  private.rate_limit_hit(text, integer, integer),
  private.rate_limit_peek(text, integer, integer),
  private.pb_ip_bucket(text, inet),
  private.pb_link_status(public.preboarding_links),
  private.apply_personal_patch(uuid, uuid, jsonb, text[], uuid, text),
  private.apply_sensitive_patch(uuid, uuid, jsonb, text[], uuid, text),
  private.lock_document_recipient(uuid, uuid),
  private.pb_invalid_ok(inet),
  private.pb_count_invalid(inet)
  from public, anon, authenticated, service_role;

revoke all on function
  public.create_employee_file(uuid, uuid, jsonb, text, text, uuid, inet),
  public.create_employee_folder(uuid, uuid, text, inet),
  public.create_document(uuid, jsonb, uuid[], jsonb, inet),
  public.remind_document(uuid, uuid, inet),
  public.cancel_document(uuid, uuid, inet),
  public.mark_document_signed(uuid, uuid, inet),
  public.authorize_file_download(uuid, text, uuid, inet),
  public.mark_org_notifications(uuid, uuid[], text),
  public.issue_preboarding_link(uuid, uuid, text, timestamptz, inet, boolean)
  from public, anon, service_role;
grant execute on function
  public.create_employee_file(uuid, uuid, jsonb, text, text, uuid, inet),
  public.create_employee_folder(uuid, uuid, text, inet),
  public.create_document(uuid, jsonb, uuid[], jsonb, inet),
  public.remind_document(uuid, uuid, inet),
  public.cancel_document(uuid, uuid, inet),
  public.mark_document_signed(uuid, uuid, inet),
  public.authorize_file_download(uuid, text, uuid, inet),
  public.mark_org_notifications(uuid, uuid[], text),
  public.issue_preboarding_link(uuid, uuid, text, timestamptz, inet, boolean)
  to authenticated;

revoke all on function
  public.preboarding_resolve(text, inet),
  public.preboarding_consent(text, text, text, text, text, inet),
  public.preboarding_reserve_upload(text, integer, inet),
  public.preboarding_commit_upload(text, jsonb, text, text, inet),
  public.preboarding_submit(text, jsonb, jsonb, inet)
  from public, anon, authenticated;
grant execute on function
  public.preboarding_resolve(text, inet),
  public.preboarding_consent(text, text, text, text, text, inet),
  public.preboarding_reserve_upload(text, integer, inet),
  public.preboarding_commit_upload(text, jsonb, text, text, inet),
  public.preboarding_submit(text, jsonb, jsonb, inet)
  to service_role;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.stored_files enable row level security;
alter table public.stored_files force row level security;
alter table public.employee_folders enable row level security;
alter table public.employee_folders force row level security;
alter table public.employee_files enable row level security;
alter table public.employee_files force row level security;
alter table public.documents enable row level security;
alter table public.documents force row level security;
alter table public.document_recipients enable row level security;
alter table public.document_recipients force row level security;
alter table public.preboarding_submissions enable row level security;
alter table public.preboarding_submissions force row level security;
alter table public.org_notifications enable row level security;
alter table public.org_notifications force row level security;
alter table public.org_notification_states enable row level security;
alter table public.org_notification_states force row level security;
-- No policies: only the definer rate-limit functions use it.
alter table private.rate_limits enable row level security;
alter table private.rate_limits force row level security;

-- SELECT only; no write policies (and no write grants) for authenticated.
create policy stored_files_select on public.stored_files for select to authenticated
  using (
    (area = 'employees' and (select private.can_access(organization_id, 'records', 'view')))
    or (area = 'documents' and (
      (select private.can_access(organization_id, 'documents', 'view'))
      or (select private.can_access(organization_id, 'records', 'view'))
    ))
  );
create policy employee_folders_select on public.employee_folders for select to authenticated
  using ((select private.can_access(organization_id, 'records', 'view')));
create policy employee_files_select on public.employee_files for select to authenticated
  using ((select private.can_access(organization_id, 'records', 'view')));
create policy documents_select on public.documents for select to authenticated
  using ((select private.can_access(organization_id, 'documents', 'view')));
create policy document_recipients_select on public.document_recipients for select to authenticated
  using ((select private.can_access(organization_id, 'documents', 'view')));
create policy preboarding_submissions_select on public.preboarding_submissions for select to authenticated
  using (
    (select private.can_access(organization_id, 'onboarding', 'view'))
    or (select private.can_access(organization_id, 'records', 'view'))
  );
create policy org_notifications_select on public.org_notifications for select to authenticated
  using ((select private.can_access(organization_id, module, 'view')));
create policy org_notification_states_select on public.org_notification_states for select to authenticated
  using (user_id = (select auth.uid()));

-- storage.objects (bucket org-files): deliberately NO policy for anon or authenticated. Only the
-- server (secret key) reads or writes objects, after its own validation (magic bytes, size,
-- name) and permission check, and every object is then bound to metadata by an RPC that
-- re-checks the module permission. A policy for authenticated would let a member holding their
-- own access token (the raw JWT sits in their HttpOnly cookie) bypass the server: upload bytes
-- that were never sniffed, list the org's objects, or self-sign a URL valid for years that
-- survives suspension and skips audit and the infected-file block (docs/B3-DESIGN.md 2.2).

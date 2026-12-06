-- B16 parts A to E: document templates with versions, company blocks, PDF generation records
-- and generation jobs (docs/plan/B16-documentos-pdf-firma.md, docs/B16-DESIGN.md).
--
-- Forced RLS with select policies only; every write goes through a security definer RPC that
-- checks the permission first (literal private.require_access, lint check 6), reads the rows
-- inside the organization, writes and appends audit_log in the same transaction.
--
-- Not touched: public.send_document_for_signature and the rest of B6 (called as is),
-- private.register_stored_file, the stored_files.uploaded_via check and the
-- employee_files.document_recipient_id check. Only the enum value `generated` is used.
--
-- User columns of immutable tables (published_by, created_by) keep the uuid without a foreign
-- key (historical value): an `on delete set null` would be an update the immutable trigger
-- rejects, and deleting an Auth user would fail.

-- ---------------------------------------------------------------------------
-- Variable catalog (decision 10). Twin of src/lib/doc-templates/variables.ts.
-- ---------------------------------------------------------------------------
create or replace function private.doc_template_variable_class(p_key text)
returns text
language sql immutable set search_path = ''
as $$
  select case
    when p_key in ('nombre', 'apellido', 'nombre_completo', 'legajo', 'puesto', 'area', 'ubicacion',
                   'modalidad', 'tipo_contrato', 'jornada', 'fecha_ingreso', 'fecha_egreso', 'antiguedad',
                   'jefe', 'mail_laboral', 'empresa', 'razon_social', 'cuit_empresa', 'fecha_hoy') then 'basic'
    when p_key in ('fecha_nacimiento', 'nacionalidad', 'mail_personal', 'telefono') then 'personal'
    when p_key in ('tipo_documento', 'numero_documento', 'cuil') then 'sensitive'
    when p_key ~ '^campo_[a-z_]{1,34}$' then 'custom'
    else 'unknown'
  end;
$$;

create or replace function private.doc_template_sensitive_variables()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['tipo_documento', 'numero_documento', 'cuil']::text[];
$$;

-- Company blocks only accept company variables (decision 33, allowlist).
create or replace function private.template_block_variables()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['empresa', 'razon_social', 'cuit_empresa']::text[];
$$;

-- Variable keys written literally as {{key}} (entities like &#123; never count).
create or replace function private.doc_template_vars(p_text text)
returns text[]
language sql immutable set search_path = ''
as $$
  select coalesce(array_agg(distinct m[1] order by m[1]), '{}'::text[])
  from regexp_matches(coalesce(p_text, ''), '\{\{\s*([a-z_]+)\s*\}\}', 'g') as m;
$$;

create or replace function private.doc_template_uses(p_text text, p_keys text[])
returns boolean
language sql immutable set search_path = ''
as $$
  select private.doc_template_vars(p_text) && coalesce(p_keys, '{}'::text[]);
$$;

-- Raises 22023 with unknown_variables / restricted_variables_in_title / undeclared_field.
create or replace function private.doc_template_check_text(p_title text, p_body text, p_fields jsonb)
returns void
language plpgsql immutable set search_path = ''
as $$
declare
  v_key text;
  v_declared text[];
begin
  select coalesce(array_agg(f ->> 'key'), '{}'::text[]) into v_declared
  from jsonb_array_elements(coalesce(p_fields, '[]'::jsonb)) f;
  foreach v_key in array private.doc_template_vars(p_title) || private.doc_template_vars(p_body) loop
    if private.doc_template_variable_class(v_key) = 'unknown' then
      raise exception 'unknown_variables' using errcode = '22023', detail = v_key;
    end if;
  end loop;
  foreach v_key in array private.doc_template_vars(p_title) loop
    if private.doc_template_variable_class(v_key) <> 'basic' then
      raise exception 'restricted_variables_in_title' using errcode = '22023', detail = v_key;
    end if;
  end loop;
  foreach v_key in array private.doc_template_vars(p_body) loop
    if private.doc_template_variable_class(v_key) = 'custom' and not (v_key = any (v_declared)) then
      raise exception 'undeclared_field' using errcode = '22023', detail = v_key;
    end if;
  end loop;
end;
$$;

-- Page settings (decision 19).
create or replace function private.doc_template_settings_valid(p jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null and jsonb_typeof(p) = 'object'
    and not exists (select 1 from jsonb_object_keys(p) k
                    where k not in ('pageSize', 'margins', 'font', 'fontSize', 'header', 'footer', 'acknowledgementNotice'))
    and coalesce(p ->> 'pageSize', 'A4') in ('A4', 'LETTER', 'LEGAL')
    and coalesce(p ->> 'margins', 'normal') in ('normal', 'narrow', 'wide')
    and coalesce(p ->> 'font', 'sans') in ('sans', 'serif')
    and coalesce(p ->> 'fontSize', '11') in ('10', '11', '12')
    and (p -> 'acknowledgementNotice' is null or jsonb_typeof(p -> 'acknowledgementNotice') = 'boolean')
    and (p -> 'header' is null or (
      jsonb_typeof(p -> 'header') = 'object'
      and not exists (select 1 from jsonb_object_keys(p -> 'header') k where k not in ('logo', 'blockKey', 'firstPageOnly'))
      and (p -> 'header' -> 'logo' is null or jsonb_typeof(p -> 'header' -> 'logo') = 'boolean')
      and (p -> 'header' -> 'firstPageOnly' is null or jsonb_typeof(p -> 'header' -> 'firstPageOnly') = 'boolean')
      and (p -> 'header' -> 'blockKey' is null or jsonb_typeof(p -> 'header' -> 'blockKey') = 'null'
           or (p -> 'header' ->> 'blockKey') ~ '^[a-z][a-z_]{1,39}$')))
    and (p -> 'footer' is null or (
      jsonb_typeof(p -> 'footer') = 'object'
      and not exists (select 1 from jsonb_object_keys(p -> 'footer') k where k not in ('blockKey', 'pageNumbers', 'reference'))
      and coalesce(p -> 'footer' ->> 'pageNumbers', 'right') in ('left', 'center', 'right', 'none')
      and (p -> 'footer' -> 'reference' is null or jsonb_typeof(p -> 'footer' -> 'reference') = 'boolean')
      and (p -> 'footer' -> 'blockKey' is null or jsonb_typeof(p -> 'footer' -> 'blockKey') = 'null'
           or (p -> 'footer' ->> 'blockKey') ~ '^[a-z][a-z_]{1,39}$')));
$$;

-- Fields to fill in at generation time (decision 13), up to 20.
create or replace function private.doc_template_fields_valid(p jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null and jsonb_typeof(p) = 'array' and jsonb_array_length(p) <= 20
    and not exists (
      select 1 from jsonb_array_elements(p) f
      where jsonb_typeof(f) <> 'object'
         or exists (select 1 from jsonb_object_keys(f) k where k not in ('key', 'label', 'type', 'required', 'currency'))
         or jsonb_typeof(f -> 'key') is distinct from 'string'
         or (f ->> 'key') !~ '^campo_[a-z_]{1,34}$'
         or jsonb_typeof(f -> 'label') is distinct from 'string'
         or length(trim(f ->> 'label')) not between 1 and 80
         or (f ->> 'label') ~ '[\r\n]'
         or coalesce(f ->> 'type', '') not in ('text', 'long_text', 'date', 'number', 'money')
         or jsonb_typeof(f -> 'required') is distinct from 'boolean'
         or ((f ->> 'type') = 'money') <> (f -> 'currency' is not null and jsonb_typeof(f -> 'currency') = 'string')
         or (f -> 'currency' is not null and jsonb_typeof(f -> 'currency') = 'string' and (f ->> 'currency') !~ '^[A-Z]{3}$'))
    and (select count(distinct f ->> 'key') from jsonb_array_elements(p) f) = jsonb_array_length(p);
$$;

create or replace function private.doc_template_default_settings()
returns jsonb
language sql immutable set search_path = ''
as $$
  select '{"pageSize": "A4", "margins": "normal", "font": "sans", "fontSize": 11,
           "header": {"logo": true, "blockKey": null, "firstPageOnly": false},
           "footer": {"blockKey": null, "pageNumbers": "right", "reference": true},
           "acknowledgementNotice": true}'::jsonb;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.template_blocks (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  key text not null check (key ~ '^[a-z][a-z_]{1,39}$'),
  kind public.template_block_kind not null,
  name text not null check (length(trim(name)) between 1 and 80 and name !~ '[\r\n]'),
  body text not null check (length(body) between 1 and 10000),
  body_format text not null default 'html' check (body_format = 'html'),
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, key)
);
create index template_blocks_created_by_idx on public.template_blocks (created_by);
create index template_blocks_updated_by_idx on public.template_blocks (updated_by);

create table public.document_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  source_key text check (source_key ~ '^[a-z0-9_.-]{1,64}$'),
  name text not null check (length(trim(name)) between 1 and 120 and name !~ '[\r\n]'),
  description text check (length(description) <= 500),
  category text not null check (category in ('personal', 'employment', 'compensation', 'payslips', 'leave',
    'training', 'evaluations', 'benefits', 'offboarding', 'other')),
  default_locale text not null default 'es' check (default_locale in ('es', 'en')),
  current_version_id uuid,
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index document_templates_org_idx on public.document_templates (organization_id, archived_at, updated_at desc);
create index document_templates_created_by_idx on public.document_templates (created_by);

create table public.document_template_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  template_id uuid not null,
  -- null = the draft
  version_no integer check (version_no > 0),
  revision integer not null default 1 check (revision > 0),
  settings jsonb not null check (private.doc_template_settings_valid(settings)),
  custom_fields jsonb not null default '[]'::jsonb check (private.doc_template_fields_valid(custom_fields)),
  uses_sensitive boolean not null default false,
  published_at timestamptz,
  published_by uuid,
  created_by uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (template_id, version_no),
  check ((version_no is null) = (published_at is null)),
  foreign key (organization_id, template_id) references public.document_templates (organization_id, id) on delete cascade
);
create unique index document_template_versions_one_draft_idx on public.document_template_versions (template_id)
  where published_at is null;
create index document_template_versions_org_template_idx on public.document_template_versions (organization_id, template_id);

alter table public.document_templates
  add constraint document_templates_current_version_fkey foreign key (organization_id, current_version_id)
    references public.document_template_versions (organization_id, id);
create index document_templates_org_current_idx on public.document_templates (organization_id, current_version_id);

create table public.document_template_contents (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  version_id uuid not null,
  locale text not null check (locale in ('es', 'en')),
  title text not null check (length(trim(title)) between 1 and 200 and title !~ '[\r\n]'),
  body text not null default '' check (length(body) <= 50000),
  body_format text not null default 'html' check (body_format = 'html'),
  primary key (version_id, locale),
  foreign key (organization_id, version_id) references public.document_template_versions (organization_id, id) on delete cascade
);
create index document_template_contents_org_idx on public.document_template_contents (organization_id, version_id);

create table public.document_generation_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  template_id uuid not null,
  version_id uuid not null,
  locale text not null check (locale in ('es', 'en')),
  mode public.doc_generation_mode not null,
  status public.doc_generation_job_status not null default 'open',
  total smallint not null check (total between 1 and 200),
  sign_options jsonb check (sign_options is null
    or (jsonb_typeof(sign_options) = 'object' and pg_column_size(sign_options) <= 4096)),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  cancelled_at timestamptz,
  unique (organization_id, id),
  check ((mode = 'sign') = (sign_options is not null)),
  foreign key (organization_id, template_id) references public.document_templates (organization_id, id) on delete cascade,
  foreign key (organization_id, version_id) references public.document_template_versions (organization_id, id)
);
create index document_generation_jobs_org_idx on public.document_generation_jobs (organization_id, created_at desc);
create index document_generation_jobs_org_version_idx on public.document_generation_jobs (organization_id, version_id);
create index document_generation_jobs_org_template_idx on public.document_generation_jobs (organization_id, template_id);
create index document_generation_jobs_created_by_idx on public.document_generation_jobs (created_by);

create table public.document_generation_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  job_id uuid not null,
  employee_id uuid not null,
  status public.doc_generation_item_status not null default 'pending',
  error_code text check (error_code ~ '^[a-z_]{1,40}$'),
  attempts smallint not null default 0 check (attempts between 0 and 5),
  updated_at timestamptz not null default now(),
  unique (job_id, employee_id),
  unique (organization_id, id),
  foreign key (organization_id, job_id) references public.document_generation_jobs (organization_id, id) on delete cascade,
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index document_generation_items_org_job_idx on public.document_generation_items (organization_id, job_id, status);
create index document_generation_items_org_employee_idx on public.document_generation_items (organization_id, employee_id);

-- employee_files has no (organization_id, id) key yet: generated_documents points at it.
alter table public.employee_files add constraint employee_files_org_id_key unique (organization_id, id);

create table public.generated_documents (
  -- known before drawing (printed reference): the dialog's requestId or a server uuid
  id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  template_id uuid not null,
  version_id uuid not null,
  locale text not null check (locale in ('es', 'en')),
  employee_id uuid not null,
  mode public.doc_generation_mode not null,
  title text not null check (length(trim(title)) between 1 and 200 and title !~ '[\r\n]'),
  file_id uuid not null,
  employee_file_id uuid,
  document_id uuid,
  recipient_id uuid,
  job_id uuid,
  job_item_id uuid unique,
  uses_sensitive boolean not null,
  variables text[] not null default '{}'::text[] check (cardinality(variables) <= 60),
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  check ((mode = 'save') = (employee_file_id is not null)),
  check ((mode = 'sign') = (document_id is not null and recipient_id is not null)),
  foreign key (organization_id, template_id) references public.document_templates (organization_id, id),
  foreign key (organization_id, version_id) references public.document_template_versions (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id),
  foreign key (organization_id, file_id) references public.stored_files (organization_id, id),
  foreign key (organization_id, employee_file_id) references public.employee_files (organization_id, id),
  foreign key (organization_id, document_id) references public.documents (organization_id, id),
  foreign key (organization_id, recipient_id) references public.document_recipients (organization_id, id),
  foreign key (organization_id, job_id) references public.document_generation_jobs (organization_id, id),
  foreign key (organization_id, job_item_id) references public.document_generation_items (organization_id, id)
);
create index generated_documents_org_template_idx on public.generated_documents (organization_id, template_id, created_at desc);
create index generated_documents_org_employee_idx on public.generated_documents (organization_id, employee_id, created_at desc);
create index generated_documents_org_version_idx on public.generated_documents (organization_id, version_id);
create index generated_documents_org_file_idx on public.generated_documents (organization_id, file_id);
create index generated_documents_org_employee_file_idx on public.generated_documents (organization_id, employee_file_id);
create index generated_documents_org_document_idx on public.generated_documents (organization_id, document_id);
create index generated_documents_org_recipient_idx on public.generated_documents (organization_id, recipient_id);
create index generated_documents_org_job_idx on public.generated_documents (organization_id, job_id);

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create trigger template_blocks_updated_at before update on public.template_blocks
  for each row execute function private.set_updated_at();
create trigger document_templates_updated_at before update on public.document_templates
  for each row execute function private.set_updated_at();
create trigger document_template_versions_updated_at before update on public.document_template_versions
  for each row execute function private.set_updated_at();
create trigger document_generation_items_updated_at before update on public.document_generation_items
  for each row execute function private.set_updated_at();

create or replace function private.doc_same_org()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.organization_id <> old.organization_id then
    raise exception 'organization cannot change' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger template_blocks_same_org before update on public.template_blocks
  for each row execute function private.doc_same_org();
create trigger document_templates_same_org before update on public.document_templates
  for each row execute function private.doc_same_org();
create trigger document_template_versions_same_org before update on public.document_template_versions
  for each row execute function private.doc_same_org();
create trigger document_template_contents_same_org before update on public.document_template_contents
  for each row execute function private.doc_same_org();
create trigger document_generation_jobs_same_org before update on public.document_generation_jobs
  for each row execute function private.doc_same_org();
create trigger document_generation_items_same_org before update on public.document_generation_items
  for each row execute function private.doc_same_org();

-- Published versions, their contents and generated documents are immutable. Deletes only pass
-- when the organization no longer exists (state-based, like private.signature_evidence_immutable;
-- nothing the caller can set). Truncate is always blocked.
create or replace function private.doc_immutable()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception '% is immutable', tg_table_name using errcode = '42501';
  end if;
  if tg_op = 'DELETE' and not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;

  if tg_table_name = 'document_template_versions' then
    if old.published_at is null then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
  elsif tg_table_name = 'document_template_contents' then
    if tg_op = 'INSERT' then
      if not exists (select 1 from public.document_template_versions v
                     where v.id = new.version_id and v.published_at is not null) then
        return new;
      end if;
    elsif not exists (select 1 from public.document_template_versions v
                      where v.id = old.version_id and v.published_at is not null)
          and (tg_op = 'DELETE' or not exists (select 1 from public.document_template_versions v
                                               where v.id = new.version_id and v.published_at is not null)) then
      return case when tg_op = 'DELETE' then old else new end;
    end if;
  end if;
  raise exception '% is immutable', tg_table_name using errcode = '42501';
end;
$$;

create trigger document_template_versions_immutable before update or delete on public.document_template_versions
  for each row execute function private.doc_immutable();
create trigger document_template_versions_no_truncate before truncate on public.document_template_versions
  for each statement execute function private.doc_immutable();
create trigger document_template_contents_immutable before insert or update or delete on public.document_template_contents
  for each row execute function private.doc_immutable();
create trigger document_template_contents_no_truncate before truncate on public.document_template_contents
  for each statement execute function private.doc_immutable();
create trigger generated_documents_immutable before update or delete on public.generated_documents
  for each row execute function private.doc_immutable();
create trigger generated_documents_no_truncate before truncate on public.generated_documents
  for each statement execute function private.doc_immutable();

-- ---------------------------------------------------------------------------
-- Private helpers for the RPCs
-- ---------------------------------------------------------------------------
-- Validates p_draft = {settings, customFields, contents: [{locale, title, body}]}.
create or replace function private.doc_draft_valid(p jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null and jsonb_typeof(p) = 'object'
    and not exists (select 1 from jsonb_object_keys(p) k where k not in ('settings', 'customFields', 'contents'))
    and private.doc_template_settings_valid(p -> 'settings')
    and private.doc_template_fields_valid(coalesce(p -> 'customFields', '[]'::jsonb))
    and jsonb_typeof(p -> 'contents') = 'array'
    and jsonb_array_length(p -> 'contents') between 1 and 2
    and not exists (
      select 1 from jsonb_array_elements(p -> 'contents') c
      where jsonb_typeof(c) <> 'object'
         or exists (select 1 from jsonb_object_keys(c) k where k not in ('locale', 'title', 'body'))
         or coalesce(c ->> 'locale', '') not in ('es', 'en')
         or jsonb_typeof(c -> 'title') is distinct from 'string'
         or jsonb_typeof(c -> 'body') is distinct from 'string'
         or length(c ->> 'body') > 50000)
    and (select count(distinct c ->> 'locale') from jsonb_array_elements(p -> 'contents') c)
        = jsonb_array_length(p -> 'contents');
$$;

-- Recomputes uses_sensitive from the stored contents of a version.
create or replace function private.doc_version_uses_sensitive(p_version uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce(bool_or(private.doc_template_uses(c.title || ' ' || c.body, private.doc_template_sensitive_variables())), false)
  from public.document_template_contents c where c.version_id = p_version;
$$;

-- The template row, locked, inside the organization.
create or replace function private.doc_lock_template(p_org uuid, p_template uuid)
returns public.document_templates
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_templates;
begin
  select * into v from public.document_templates t
  where t.id = p_template and t.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

-- Generation permission (decisions 2 and 11). Returns the version row (for share).
-- p_mode null = no write to the record (preview). With p_job_version, the caller already checked
-- that p_version is the job's version: it only needs to be published on a live template.
create or replace function private.require_doc_generation(
  p_org uuid,
  p_version uuid,
  p_mode public.doc_generation_mode,
  p_job_version boolean default false
)
returns public.document_template_versions
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_template_versions;
  v_tpl public.document_templates;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  if p_mode = 'save' then
    perform private.require_access(p_org, array['records', 'payroll']::public.app_module[], 'edit');
  end if;
  select * into v from public.document_template_versions x
  where x.id = p_version and x.organization_id = p_org for share;
  if not found or v.published_at is null then
    raise exception 'not_published' using errcode = 'P0001';
  end if;
  select * into v_tpl from public.document_templates t where t.organization_id = p_org and t.id = v.template_id;
  if v_tpl.archived_at is not null then
    raise exception 'template_archived' using errcode = 'P0001';
  end if;
  if not coalesce(p_job_version, false) and v_tpl.current_version_id is distinct from v.id then
    raise exception 'not_published' using errcode = 'P0001';
  end if;
  if v.uses_sensitive then
    perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  end if;
  return v;
end;
$$;

-- Locks a job item first (decision 29) and checks it against the request. Returns the job.
create or replace function private.doc_lock_item(
  p_org uuid,
  p_item uuid,
  p_version uuid,
  p_locale text,
  p_employee uuid,
  p_mode public.doc_generation_mode
)
returns public.document_generation_jobs
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_item public.document_generation_items;
  v_job public.document_generation_jobs;
begin
  select * into v_item from public.document_generation_items i
  where i.id = p_item and i.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_job from public.document_generation_jobs j
  where j.organization_id = p_org and j.id = v_item.job_id;
  if v_job.version_id <> p_version or v_job.locale <> p_locale or v_job.mode <> p_mode
     or v_item.employee_id <> p_employee then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  if v_item.status <> 'pending' then
    raise exception 'already_done' using errcode = 'P0001';
  end if;
  if v_job.status <> 'open' then
    raise exception 'job_closed' using errcode = 'P0001';
  end if;
  if v_job.created_at < now() - interval '7 days' then
    raise exception 'job_expired' using errcode = 'P0001';
  end if;
  return v_job;
end;
$$;

-- Item done: status, and the job closes when nothing is pending.
create or replace function private.doc_item_done(p_org uuid, p_item uuid, p_status public.doc_generation_item_status)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_job uuid;
begin
  update public.document_generation_items set status = p_status, error_code = null
  where organization_id = p_org and id = p_item
  returning job_id into v_job;
  if not exists (select 1 from public.document_generation_items i
                 where i.organization_id = p_org and i.job_id = v_job and i.status = 'pending') then
    update public.document_generation_jobs set status = 'done', finished_at = now()
    where organization_id = p_org and id = v_job and status = 'open';
  end if;
end;
$$;

-- An open job of the organization, locked, not expired.
create or replace function private.doc_open_job(p_org uuid, p_job uuid)
returns public.document_generation_jobs
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_generation_jobs;
begin
  select * into v from public.document_generation_jobs j
  where j.id = p_job and j.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.status <> 'open' then
    raise exception 'job_closed' using errcode = 'P0001';
  end if;
  if v.created_at < now() - interval '7 days' then
    raise exception 'job_expired' using errcode = 'P0001';
  end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs: templates (templates:edit)
-- ---------------------------------------------------------------------------
-- p_fields = {name, description?, category, defaultLocale}; creates the empty draft.
create or replace function public.create_document_template(p_org uuid, p_fields jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_version uuid;
  v_locale text;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_fields is null or jsonb_typeof(p_fields) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('name', 'description', 'category', 'defaultLocale')) then
    raise exception 'invalid fields' using errcode = '22023';
  end if;
  v_locale := coalesce(p_fields ->> 'defaultLocale', 'es');
  insert into public.document_templates (organization_id, name, description, category, default_locale, created_by)
  values (p_org, trim(p_fields ->> 'name'), nullif(trim(p_fields ->> 'description'), ''),
    p_fields ->> 'category', v_locale, (select auth.uid()))
  returning id into v_id;
  insert into public.document_template_versions (organization_id, template_id, settings, created_by)
  values (p_org, v_id, private.doc_template_default_settings(), (select auth.uid()))
  returning id into v_version;
  insert into public.document_template_contents (organization_id, version_id, locale, title, body)
  values (p_org, v_version, v_locale, trim(p_fields ->> 'name'), '');
  perform private.write_audit(p_org, 'document_template.created', 'document_template', v_id::text, '{}'::jsonb, p_ip);
  return v_id;
end;
$$;

-- Adopts a catalog model. p_payload = {name, description?, category, defaultLocale, draft}
-- (the server sends it sanitized, like copy_email_template).
create or replace function public.copy_document_template(p_org uuid, p_source_key text, p_payload jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_version uuid;
  v_draft jsonb;
  c jsonb;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_source_key is null or p_source_key !~ '^[a-z0-9_.-]{1,64}$' then
    raise exception 'invalid source key' using errcode = '22023';
  end if;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_payload) k
                where k not in ('name', 'description', 'category', 'defaultLocale', 'draft')) then
    raise exception 'invalid payload' using errcode = '22023';
  end if;
  v_draft := p_payload -> 'draft';
  if not private.doc_draft_valid(v_draft) then
    raise exception 'invalid draft' using errcode = '22023';
  end if;
  for c in select value from jsonb_array_elements(v_draft -> 'contents') loop
    perform private.doc_template_check_text(c ->> 'title', c ->> 'body', coalesce(v_draft -> 'customFields', '[]'::jsonb));
  end loop;
  insert into public.document_templates (organization_id, source_key, name, description, category, default_locale, created_by)
  values (p_org, p_source_key, trim(p_payload ->> 'name'), nullif(trim(p_payload ->> 'description'), ''),
    p_payload ->> 'category', coalesce(p_payload ->> 'defaultLocale', 'es'), (select auth.uid()))
  returning id into v_id;
  insert into public.document_template_versions (organization_id, template_id, settings, custom_fields, created_by)
  values (p_org, v_id, v_draft -> 'settings', coalesce(v_draft -> 'customFields', '[]'::jsonb), (select auth.uid()))
  returning id into v_version;
  insert into public.document_template_contents (organization_id, version_id, locale, title, body)
  select p_org, v_version, x ->> 'locale', trim(x ->> 'title'), x ->> 'body'
  from jsonb_array_elements(v_draft -> 'contents') x;
  update public.document_template_versions set uses_sensitive = private.doc_version_uses_sensitive(v_version)
  where id = v_version;
  perform private.write_audit(p_org, 'document_template.copied', 'document_template', v_id::text,
    jsonb_build_object('sourceKey', p_source_key), p_ip);
  return v_id;
end;
$$;

-- Metadata (not versioned): name, description, category, defaultLocale.
create or replace function public.update_document_template(p_org uuid, p_template uuid, p_fields jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_templates;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_fields is null or jsonb_typeof(p_fields) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('name', 'description', 'category', 'defaultLocale')) then
    raise exception 'invalid fields' using errcode = '22023';
  end if;
  v := private.doc_lock_template(p_org, p_template);
  update public.document_templates set
    name = case when p_fields ? 'name' then trim(p_fields ->> 'name') else name end,
    description = case when p_fields ? 'description' then nullif(trim(p_fields ->> 'description'), '') else description end,
    category = case when p_fields ? 'category' then p_fields ->> 'category' else category end,
    default_locale = case when p_fields ? 'defaultLocale' then p_fields ->> 'defaultLocale' else default_locale end
  where id = v.id;
  perform private.write_audit(p_org, 'document_template.updated', 'document_template', v.id::text,
    jsonb_build_object('fields', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(p_fields) k)),
    p_ip);
end;
$$;

-- Creates the draft if missing (from the current version, or empty), replaces its contents and
-- returns the new revision. p_expected_revision: the draft's revision the editor loaded (null
-- when there was no draft).
create or replace function public.save_document_template_draft(
  p_org uuid,
  p_template uuid,
  p_draft jsonb,
  p_expected_revision integer,
  p_ip inet default null
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_tpl public.document_templates;
  v_draft public.document_template_versions;
  c jsonb;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if not private.doc_draft_valid(p_draft) then
    raise exception 'invalid draft' using errcode = '22023';
  end if;
  v_tpl := private.doc_lock_template(p_org, p_template);
  for c in select value from jsonb_array_elements(p_draft -> 'contents') loop
    perform private.doc_template_check_text(c ->> 'title', c ->> 'body', coalesce(p_draft -> 'customFields', '[]'::jsonb));
  end loop;
  select * into v_draft from public.document_template_versions v
  where v.organization_id = p_org and v.template_id = v_tpl.id and v.published_at is null for update;
  if found then
    if p_expected_revision is distinct from v_draft.revision then
      raise exception 'stale_revision' using errcode = 'P0001';
    end if;
    update public.document_template_versions set settings = p_draft -> 'settings',
      custom_fields = coalesce(p_draft -> 'customFields', '[]'::jsonb), revision = revision + 1
    where id = v_draft.id
    returning * into v_draft;
  else
    if p_expected_revision is not null then
      raise exception 'stale_revision' using errcode = 'P0001';
    end if;
    insert into public.document_template_versions (organization_id, template_id, settings, custom_fields, created_by)
    values (p_org, v_tpl.id, p_draft -> 'settings', coalesce(p_draft -> 'customFields', '[]'::jsonb), (select auth.uid()))
    returning * into v_draft;
  end if;
  delete from public.document_template_contents where version_id = v_draft.id;
  insert into public.document_template_contents (organization_id, version_id, locale, title, body)
  select p_org, v_draft.id, x ->> 'locale', trim(x ->> 'title'), x ->> 'body'
  from jsonb_array_elements(p_draft -> 'contents') x;
  update public.document_template_versions set uses_sensitive = private.doc_version_uses_sensitive(v_draft.id)
  where id = v_draft.id;
  perform private.write_audit(p_org, 'document_template.draft_saved', 'document_template', v_tpl.id::text,
    jsonb_build_object('revision', v_draft.revision,
      'locales', (select jsonb_agg(x ->> 'locale' order by x ->> 'locale') from jsonb_array_elements(p_draft -> 'contents') x)),
    p_ip);
  return v_draft.revision;
end;
$$;

-- Freezes the draft as version N+1 and makes it current. Returns the version number.
create or replace function public.publish_document_template(
  p_org uuid,
  p_template uuid,
  p_expected_revision integer,
  p_ip inet default null
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_tpl public.document_templates;
  v_draft public.document_template_versions;
  v_no integer;
  c public.document_template_contents;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  v_tpl := private.doc_lock_template(p_org, p_template);
  if v_tpl.archived_at is not null then
    raise exception 'template_archived' using errcode = 'P0001';
  end if;
  select * into v_draft from public.document_template_versions v
  where v.organization_id = p_org and v.template_id = v_tpl.id and v.published_at is null for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_expected_revision is distinct from v_draft.revision then
    raise exception 'stale_revision' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.document_template_contents x
                 where x.version_id = v_draft.id and x.locale = v_tpl.default_locale and length(trim(x.body)) > 0) then
    raise exception 'missing_default_body' using errcode = '22023';
  end if;
  for c in select * from public.document_template_contents x where x.version_id = v_draft.id loop
    perform private.doc_template_check_text(c.title, c.body, v_draft.custom_fields);
  end loop;
  select coalesce(max(v.version_no), 0) + 1 into v_no
  from public.document_template_versions v where v.template_id = v_tpl.id;
  update public.document_template_versions set version_no = v_no, published_at = now(),
    published_by = (select auth.uid()), uses_sensitive = private.doc_version_uses_sensitive(v_draft.id)
  where id = v_draft.id;
  update public.document_templates set current_version_id = v_draft.id where id = v_tpl.id;
  perform private.write_audit(p_org, 'document_template.published', 'document_template', v_tpl.id::text,
    jsonb_build_object('versionId', v_draft.id, 'versionNo', v_no), p_ip);
  return v_no;
end;
$$;

-- Drops the draft. A template that was never published keeps an empty draft (never 0 versions).
create or replace function public.discard_document_template_draft(p_org uuid, p_template uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_tpl public.document_templates;
  v_draft uuid;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  v_tpl := private.doc_lock_template(p_org, p_template);
  select v.id into v_draft from public.document_template_versions v
  where v.organization_id = p_org and v.template_id = v_tpl.id and v.published_at is null for update;
  if v_draft is null then
    return;
  end if;
  if v_tpl.current_version_id is null then
    delete from public.document_template_contents where version_id = v_draft;
    insert into public.document_template_contents (organization_id, version_id, locale, title, body)
    values (p_org, v_draft, v_tpl.default_locale, v_tpl.name, '');
    update public.document_template_versions set settings = private.doc_template_default_settings(),
      custom_fields = '[]'::jsonb, uses_sensitive = false, revision = revision + 1
    where id = v_draft;
  else
    delete from public.document_template_versions where id = v_draft;
  end if;
  perform private.write_audit(p_org, 'document_template.draft_discarded', 'document_template', v_tpl.id::text, '{}'::jsonb, p_ip);
end;
$$;

-- Copies a published version into the draft (creating or replacing it). Returns the revision.
create or replace function public.restore_document_template_version(
  p_org uuid,
  p_template uuid,
  p_version uuid,
  p_expected_revision integer,
  p_ip inet default null
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_tpl public.document_templates;
  v_src public.document_template_versions;
  v_draft public.document_template_versions;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  v_tpl := private.doc_lock_template(p_org, p_template);
  select * into v_src from public.document_template_versions v
  where v.id = p_version and v.organization_id = p_org and v.template_id = v_tpl.id and v.published_at is not null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_draft from public.document_template_versions v
  where v.organization_id = p_org and v.template_id = v_tpl.id and v.published_at is null for update;
  if found then
    if p_expected_revision is distinct from v_draft.revision then
      raise exception 'stale_revision' using errcode = 'P0001';
    end if;
    update public.document_template_versions set settings = v_src.settings, custom_fields = v_src.custom_fields,
      uses_sensitive = v_src.uses_sensitive, revision = revision + 1
    where id = v_draft.id
    returning * into v_draft;
  else
    if p_expected_revision is not null then
      raise exception 'stale_revision' using errcode = 'P0001';
    end if;
    insert into public.document_template_versions (organization_id, template_id, settings, custom_fields,
      uses_sensitive, created_by)
    values (p_org, v_tpl.id, v_src.settings, v_src.custom_fields, v_src.uses_sensitive, (select auth.uid()))
    returning * into v_draft;
  end if;
  delete from public.document_template_contents where version_id = v_draft.id;
  insert into public.document_template_contents (organization_id, version_id, locale, title, body)
  select p_org, v_draft.id, c.locale, c.title, c.body
  from public.document_template_contents c where c.version_id = v_src.id;
  perform private.write_audit(p_org, 'document_template.version_restored', 'document_template', v_tpl.id::text,
    jsonb_build_object('versionId', v_src.id, 'versionNo', v_src.version_no), p_ip);
  return v_draft.revision;
end;
$$;

create or replace function public.archive_document_template(p_org uuid, p_template uuid, p_archived boolean, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_templates;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_archived is null then
    raise exception 'archived required' using errcode = '22023';
  end if;
  v := private.doc_lock_template(p_org, p_template);
  update public.document_templates set archived_at = case when p_archived then coalesce(archived_at, now()) end
  where id = v.id;
  perform private.write_audit(p_org,
    case when p_archived then 'document_template.archived' else 'document_template.restored' end,
    'document_template', v.id::text, '{}'::jsonb, p_ip);
end;
$$;

-- p_payload = {key, kind, name, body}. The key never changes after creation. Company variables
-- only, and no block inside a block (decision 33).
create or replace function public.upsert_template_block(p_org uuid, p_id uuid, p_payload jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.template_blocks;
  v_id uuid;
  v_key text;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_payload) k where k not in ('key', 'kind', 'name', 'body'))
     or jsonb_typeof(p_payload -> 'body') is distinct from 'string'
     or jsonb_typeof(p_payload -> 'name') is distinct from 'string' then
    raise exception 'invalid payload' using errcode = '22023';
  end if;
  if (p_payload ->> 'body') ~* 'data-block' then
    raise exception 'nested_block' using errcode = '22023';
  end if;
  foreach v_key in array private.doc_template_vars(p_payload ->> 'body') loop
    if not (v_key = any (private.template_block_variables())) then
      raise exception 'block_variables' using errcode = '22023', detail = v_key;
    end if;
  end loop;
  if p_id is null then
    insert into public.template_blocks (organization_id, key, kind, name, body, created_by, updated_by)
    values (p_org, p_payload ->> 'key', (p_payload ->> 'kind')::public.template_block_kind,
      trim(p_payload ->> 'name'), p_payload ->> 'body', (select auth.uid()), (select auth.uid()))
    returning id into v_id;
    perform private.write_audit(p_org, 'template_block.created', 'template_block', v_id::text,
      jsonb_build_object('key', p_payload ->> 'key'), p_ip);
  else
    select * into v from public.template_blocks b where b.id = p_id and b.organization_id = p_org for update;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if p_payload ? 'key' and (p_payload ->> 'key') is distinct from v.key then
      raise exception 'key cannot change' using errcode = '22023';
    end if;
    update public.template_blocks set
      kind = coalesce((p_payload ->> 'kind')::public.template_block_kind, kind),
      name = trim(p_payload ->> 'name'), body = p_payload ->> 'body', updated_by = (select auth.uid())
    where id = v.id;
    v_id := v.id;
    perform private.write_audit(p_org, 'template_block.updated', 'template_block', v_id::text,
      jsonb_build_object('key', v.key), p_ip);
  end if;
  return v_id;
end;
$$;

create or replace function public.archive_template_block(p_org uuid, p_id uuid, p_archived boolean, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.template_blocks;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_archived is null then
    raise exception 'archived required' using errcode = '22023';
  end if;
  select * into v from public.template_blocks b where b.id = p_id and b.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.template_blocks set archived_at = case when p_archived then coalesce(archived_at, now()) end,
    updated_by = (select auth.uid())
  where id = v.id;
  perform private.write_audit(p_org, case when p_archived then 'template_block.archived' else 'template_block.restored' end,
    'template_block', v.id::text, jsonb_build_object('key', v.key), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs: generation (documents:edit first, then private.require_doc_generation)
-- ---------------------------------------------------------------------------
-- Audits a PDF preview with real data. p_version may be the draft (templates:edit also needed).
create or replace function public.log_document_preview(p_org uuid, p_version uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_template_versions;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  select * into v from public.document_template_versions x where x.id = p_version and x.organization_id = p_org;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.published_at is null then
    perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  else
    v := private.require_doc_generation(p_org, p_version, null, true);
  end if;
  if v.uses_sensitive then
    perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  end if;
  if not exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'document_template.previewed', 'document_template', v.template_id::text,
    jsonb_build_object('versionId', v.id, 'employeeId', p_employee, 'usesSensitive', v.uses_sensitive), p_ip);
end;
$$;

-- p_sign_options = {expiresInDays, dueDate?, message?} (sign mode only).
create or replace function private.doc_sign_options_valid(p jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null and jsonb_typeof(p) = 'object'
    and not exists (select 1 from jsonb_object_keys(p) k where k not in ('expiresInDays', 'dueDate', 'message'))
    and jsonb_typeof(p -> 'expiresInDays') = 'number'
    and (p ->> 'expiresInDays') ~ '^[0-9]{1,2}$'
    and (p ->> 'expiresInDays')::integer between 2 and 90
    and (p -> 'dueDate' is null or jsonb_typeof(p -> 'dueDate') = 'null'
         or (jsonb_typeof(p -> 'dueDate') = 'string' and (p ->> 'dueDate') ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'))
    and (p -> 'message' is null or jsonb_typeof(p -> 'message') = 'null'
         or (jsonb_typeof(p -> 'message') = 'string' and length(p ->> 'message') <= 2000));
$$;

-- generated_documents.variables is readable and immutable: only catalog keys or field keys,
-- never free text from the caller.
create or replace function private.doc_variable_keys_valid(p text[])
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(cardinality(p), 0) <= 60
    and not exists (select 1 from unnest(coalesce(p, '{}'::text[])) x
                    where x is null or private.doc_template_variable_class(x) = 'unknown');
$$;

create or replace function public.create_generation_job(
  p_org uuid,
  p_version uuid,
  p_locale text,
  p_mode public.doc_generation_mode,
  p_employees uuid[],
  p_sign_options jsonb,
  p_ip inet default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_template_versions;
  v_id uuid;
  v_count integer;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  if p_mode is null then
    raise exception 'mode required' using errcode = '22023';
  end if;
  v := private.require_doc_generation(p_org, p_version, p_mode, false);
  if p_locale is null or not exists (select 1 from public.document_template_contents c
                                     where c.version_id = v.id and c.locale = p_locale and length(trim(c.body)) > 0) then
    raise exception 'invalid locale' using errcode = '22023';
  end if;
  v_count := coalesce(cardinality(p_employees), 0);
  if v_count not between 1 and 200 or (select count(distinct x) from unnest(p_employees) x) <> v_count then
    raise exception 'invalid employees' using errcode = '22023';
  end if;
  if (select count(*) from public.employees e where e.organization_id = p_org and e.id = any (p_employees)
      and (p_mode = 'save' or e.stage <> 'exited')) <> v_count then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_mode = 'sign' and not private.doc_sign_options_valid(p_sign_options) then
    raise exception 'invalid sign options' using errcode = '22023';
  end if;
  if p_mode = 'save' and p_sign_options is not null then
    raise exception 'invalid sign options' using errcode = '22023';
  end if;
  if not private.rate_limit_hit('docgen:jobs:' || p_org, 10, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  insert into public.document_generation_jobs (organization_id, template_id, version_id, locale, mode, total,
    sign_options, created_by)
  values (p_org, v.template_id, v.id, p_locale, p_mode, v_count, p_sign_options, (select auth.uid()))
  returning id into v_id;
  insert into public.document_generation_items (organization_id, job_id, employee_id)
  select p_org, v_id, x from unnest(p_employees) x;
  perform private.write_audit(p_org, 'document_generation_job.created', 'document_generation_job', v_id::text,
    jsonb_build_object('versionId', v.id, 'mode', p_mode, 'total', v_count, 'usesSensitive', v.uses_sensitive), p_ip);
  return v_id;
end;
$$;

create or replace function public.cancel_generation_job(p_org uuid, p_job uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_generation_jobs;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  v := private.doc_open_job(p_org, p_job);
  update public.document_generation_items set status = 'skipped'
  where organization_id = p_org and job_id = v.id and status = 'pending';
  update public.document_generation_jobs set status = 'cancelled', cancelled_at = now() where id = v.id;
  perform private.write_audit(p_org, 'document_generation_job.cancelled', 'document_generation_job', v.id::text, '{}'::jsonb, p_ip);
end;
$$;

create or replace function public.retry_generation_items(p_org uuid, p_job uuid, p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_generation_jobs;
  v_count integer;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  select * into v from public.document_generation_jobs j where j.id = p_job and j.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.status = 'cancelled' then
    raise exception 'job_closed' using errcode = 'P0001';
  end if;
  if v.created_at < now() - interval '7 days' then
    raise exception 'job_expired' using errcode = 'P0001';
  end if;
  update public.document_generation_items set status = 'pending', error_code = null
  where organization_id = p_org and job_id = v.id and status = 'failed' and attempts < 5;
  get diagnostics v_count = row_count;
  if v_count > 0 and v.status = 'done' then
    update public.document_generation_jobs set status = 'open', finished_at = null where id = v.id;
  end if;
  perform private.write_audit(p_org, 'document_generation_job.retried', 'document_generation_job', v.id::text,
    jsonb_build_object('items', v_count), p_ip);
  return v_count;
end;
$$;

create or replace function public.mark_generation_item_failed(p_org uuid, p_item uuid, p_code text, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_item public.document_generation_items;
  v_job public.document_generation_jobs;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  if p_code is null or p_code !~ '^[a-z_]{1,40}$' then
    raise exception 'invalid code' using errcode = '22023';
  end if;
  select * into v_item from public.document_generation_items i
  where i.id = p_item and i.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_job := private.doc_open_job(p_org, v_item.job_id);
  if v_item.status <> 'pending' then
    raise exception 'already_done' using errcode = 'P0001';
  end if;
  update public.document_generation_items set status = 'failed', error_code = p_code,
    attempts = least(attempts + 1, 5)
  where id = v_item.id;
  if not exists (select 1 from public.document_generation_items i
                 where i.organization_id = p_org and i.job_id = v_job.id and i.status = 'pending') then
    update public.document_generation_jobs set status = 'done', finished_at = now() where id = v_job.id;
  end if;
  perform private.write_audit(p_org, 'document_generation_item.failed', 'document_generation_job', v_job.id::text,
    jsonb_build_object('itemId', v_item.id, 'code', p_code), p_ip);
end;
$$;

-- Save mode: the PDF goes to the employee's record (source `generated`).
create or replace function public.register_generated_document(
  p_org uuid,
  p_id uuid,
  p_version uuid,
  p_locale text,
  p_employee uuid,
  p_title text,
  p_variables text[],
  p_file jsonb,
  p_job_item uuid,
  p_ip inet default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_template_versions;
  v_tpl public.document_templates;
  v_job public.document_generation_jobs;
  v_file uuid;
  v_ef uuid;
  v_sha text;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  if p_job_item is not null then
    v_job := private.doc_lock_item(p_org, p_job_item, p_version, p_locale, p_employee, 'save');
  end if;
  v := private.require_doc_generation(p_org, p_version, 'save', p_job_item is not null);
  if p_id is null or p_title is null or p_locale is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if not private.doc_variable_keys_valid(p_variables) then
    raise exception 'invalid variables' using errcode = '22023';
  end if;
  if exists (select 1 from public.generated_documents g where g.id = p_id) then
    raise exception 'already_done' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.document_template_contents c where c.version_id = v.id and c.locale = p_locale) then
    raise exception 'invalid locale' using errcode = '22023';
  end if;
  perform private.lock_employee(p_org, p_employee);
  select * into v_tpl from public.document_templates t where t.organization_id = p_org and t.id = v.template_id;
  v_file := private.register_stored_file(p_org, 'employees', p_employee, p_file, 'app', array['application/pdf']);
  select sf.sha256 into v_sha from public.stored_files sf where sf.organization_id = p_org and sf.id = v_file;
  insert into public.employee_files (organization_id, employee_id, file_id, name, category, source, created_by)
  values (p_org, p_employee, v_file, trim(p_title), v_tpl.category, 'generated', (select auth.uid()))
  returning id into v_ef;
  insert into public.generated_documents (id, organization_id, template_id, version_id, locale, employee_id, mode,
    title, file_id, employee_file_id, job_id, job_item_id, uses_sensitive, variables, created_by)
  values (p_id, p_org, v.template_id, v.id, p_locale, p_employee, 'save', trim(p_title), v_file, v_ef,
    v_job.id, p_job_item, v.uses_sensitive, coalesce(p_variables, '{}'::text[]), (select auth.uid()));
  if p_job_item is not null then
    perform private.doc_item_done(p_org, p_job_item, 'generated');
  end if;
  perform private.write_audit(p_org, 'document.generated', 'generated_document', p_id::text,
    jsonb_build_object('templateId', v.template_id, 'versionNo', v.version_no, 'employeeId', p_employee,
      'fileId', v_file, 'sha256', v_sha, 'mode', 'save', 'usesSensitive', v.uses_sensitive), p_ip);
  return p_id;
end;
$$;

-- Sign mode: one B6 document per employee through public.send_document_for_signature (unchanged).
-- p_link = {tokenNonce, tokenHash}; p_sign = {expiresInDays, dueDate?, message?} (null with a job
-- item: the job's options apply).
create or replace function public.send_generated_document_for_signature(
  p_org uuid,
  p_id uuid,
  p_version uuid,
  p_locale text,
  p_employee uuid,
  p_title text,
  p_variables text[],
  p_file jsonb,
  p_link jsonb,
  p_sign jsonb,
  p_job_item uuid,
  p_ip inet default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_template_versions;
  v_tpl public.document_templates;
  v_job public.document_generation_jobs;
  v_sign jsonb := p_sign;
  v_due date;
  v_res jsonb;
  v_doc uuid;
  v_rec uuid;
  v_file uuid;
  v_sha text;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  if p_job_item is not null then
    v_job := private.doc_lock_item(p_org, p_job_item, p_version, p_locale, p_employee, 'sign');
    if p_sign is not null then
      raise exception 'sign options come from the job' using errcode = '22023';
    end if;
    v_sign := v_job.sign_options;
  end if;
  v := private.require_doc_generation(p_org, p_version, 'sign', p_job_item is not null);
  if p_id is null or p_title is null or p_locale is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if not private.doc_variable_keys_valid(p_variables) then
    raise exception 'invalid variables' using errcode = '22023';
  end if;
  if not private.doc_sign_options_valid(v_sign) then
    raise exception 'invalid sign options' using errcode = '22023';
  end if;
  if p_link is null or jsonb_typeof(p_link) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_link) k where k not in ('tokenNonce', 'tokenHash')) then
    raise exception 'invalid link' using errcode = '22023';
  end if;
  if exists (select 1 from public.generated_documents g where g.id = p_id) then
    raise exception 'already_done' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.document_template_contents c where c.version_id = v.id and c.locale = p_locale) then
    raise exception 'invalid locale' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee and e.stage = 'exited') then
    raise exception 'employee_exited' using errcode = 'P0001';
  end if;
  v_due := nullif(v_sign ->> 'dueDate', '')::date;
  if v_due is not null and v_due < private.org_today(p_org) then
    raise exception 'due_date_past' using errcode = 'P0001';
  end if;
  if not private.rate_limit_hit('docgen:sign:' || p_org, 300, 86400) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select * into v_tpl from public.document_templates t where t.organization_id = p_org and t.id = v.template_id;
  v_res := public.send_document_for_signature(p_org,
    jsonb_build_object('name', trim(p_title), 'category', v_tpl.category,
      'message', nullif(v_sign ->> 'message', ''), 'dueDate', v_due),
    p_file,
    jsonb_build_array(jsonb_build_object('employeeId', p_employee,
      'tokenNonce', p_link ->> 'tokenNonce', 'tokenHash', p_link ->> 'tokenHash')),
    now() + make_interval(days => (v_sign ->> 'expiresInDays')::integer),
    p_ip);
  v_doc := (v_res ->> 'documentId')::uuid;
  select r.id into v_rec from public.document_recipients r where r.organization_id = p_org and r.document_id = v_doc;
  select d.file_id into v_file from public.documents d where d.organization_id = p_org and d.id = v_doc;
  select sf.sha256 into v_sha from public.stored_files sf where sf.organization_id = p_org and sf.id = v_file;
  insert into public.generated_documents (id, organization_id, template_id, version_id, locale, employee_id, mode,
    title, file_id, document_id, recipient_id, job_id, job_item_id, uses_sensitive, variables, created_by)
  values (p_id, p_org, v.template_id, v.id, p_locale, p_employee, 'sign', trim(p_title), v_file, v_doc, v_rec,
    v_job.id, p_job_item, v.uses_sensitive, coalesce(p_variables, '{}'::text[]), (select auth.uid()));
  if p_job_item is not null then
    perform private.doc_item_done(p_org, p_job_item, 'sent');
  end if;
  perform private.write_audit(p_org, 'document.generated', 'generated_document', p_id::text,
    jsonb_build_object('templateId', v.template_id, 'versionNo', v.version_no, 'employeeId', p_employee,
      'fileId', v_file, 'sha256', v_sha, 'mode', 'sign', 'usesSensitive', v.uses_sensitive,
      'documentId', v_doc), p_ip);
  return jsonb_build_object('documentId', v_doc, 'recipientId', v_rec, 'outboxIds', coalesce(v_res -> 'outboxIds', '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.template_blocks, public.document_templates, public.document_template_versions,
  public.document_template_contents, public.generated_documents, public.document_generation_jobs,
  public.document_generation_items from public, anon, authenticated, service_role;
grant select on public.template_blocks, public.document_templates, public.document_template_versions,
  public.document_template_contents, public.generated_documents, public.document_generation_jobs,
  public.document_generation_items to authenticated, service_role;

revoke all on function
  private.doc_template_variable_class(text),
  private.doc_template_sensitive_variables(),
  private.template_block_variables(),
  private.doc_template_vars(text),
  private.doc_template_uses(text, text[]),
  private.doc_template_check_text(text, text, jsonb),
  private.doc_template_settings_valid(jsonb),
  private.doc_template_fields_valid(jsonb),
  private.doc_template_default_settings(),
  private.doc_same_org(),
  private.doc_immutable(),
  private.doc_draft_valid(jsonb),
  private.doc_version_uses_sensitive(uuid),
  private.doc_lock_template(uuid, uuid),
  private.require_doc_generation(uuid, uuid, public.doc_generation_mode, boolean),
  private.doc_lock_item(uuid, uuid, uuid, text, uuid, public.doc_generation_mode),
  private.doc_item_done(uuid, uuid, public.doc_generation_item_status),
  private.doc_open_job(uuid, uuid),
  private.doc_sign_options_valid(jsonb),
  private.doc_variable_keys_valid(text[])
  from public, anon, authenticated, service_role;
-- The check constraints run as the writer (the definer RPCs) and as pgTAP: keep the pure
-- validators executable for authenticated / service_role.
grant execute on function
  private.doc_template_variable_class(text),
  private.doc_template_sensitive_variables(),
  private.template_block_variables(),
  private.doc_template_vars(text),
  private.doc_template_uses(text, text[]),
  private.doc_template_settings_valid(jsonb),
  private.doc_template_fields_valid(jsonb)
  to authenticated, service_role;

revoke all on function
  public.create_document_template(uuid, jsonb, inet),
  public.copy_document_template(uuid, text, jsonb, inet),
  public.update_document_template(uuid, uuid, jsonb, inet),
  public.save_document_template_draft(uuid, uuid, jsonb, integer, inet),
  public.publish_document_template(uuid, uuid, integer, inet),
  public.discard_document_template_draft(uuid, uuid, inet),
  public.restore_document_template_version(uuid, uuid, uuid, integer, inet),
  public.archive_document_template(uuid, uuid, boolean, inet),
  public.upsert_template_block(uuid, uuid, jsonb, inet),
  public.archive_template_block(uuid, uuid, boolean, inet),
  public.log_document_preview(uuid, uuid, uuid, inet),
  public.create_generation_job(uuid, uuid, text, public.doc_generation_mode, uuid[], jsonb, inet),
  public.cancel_generation_job(uuid, uuid, inet),
  public.retry_generation_items(uuid, uuid, inet),
  public.mark_generation_item_failed(uuid, uuid, text, inet),
  public.register_generated_document(uuid, uuid, uuid, text, uuid, text, text[], jsonb, uuid, inet),
  public.send_generated_document_for_signature(uuid, uuid, uuid, text, uuid, text, text[], jsonb, jsonb, jsonb, uuid, inet)
  from public, anon, service_role;
grant execute on function
  public.create_document_template(uuid, jsonb, inet),
  public.copy_document_template(uuid, text, jsonb, inet),
  public.update_document_template(uuid, uuid, jsonb, inet),
  public.save_document_template_draft(uuid, uuid, jsonb, integer, inet),
  public.publish_document_template(uuid, uuid, integer, inet),
  public.discard_document_template_draft(uuid, uuid, inet),
  public.restore_document_template_version(uuid, uuid, uuid, integer, inet),
  public.archive_document_template(uuid, uuid, boolean, inet),
  public.upsert_template_block(uuid, uuid, jsonb, inet),
  public.archive_template_block(uuid, uuid, boolean, inet),
  public.log_document_preview(uuid, uuid, uuid, inet),
  public.create_generation_job(uuid, uuid, text, public.doc_generation_mode, uuid[], jsonb, inet),
  public.cancel_generation_job(uuid, uuid, inet),
  public.retry_generation_items(uuid, uuid, inet),
  public.mark_generation_item_failed(uuid, uuid, text, inet),
  public.register_generated_document(uuid, uuid, uuid, text, uuid, text, text[], jsonb, uuid, inet),
  public.send_generated_document_for_signature(uuid, uuid, uuid, text, uuid, text, text[], jsonb, jsonb, jsonb, uuid, inet)
  to authenticated;

alter table public.template_blocks enable row level security;
alter table public.template_blocks force row level security;
alter table public.document_templates enable row level security;
alter table public.document_templates force row level security;
alter table public.document_template_versions enable row level security;
alter table public.document_template_versions force row level security;
alter table public.document_template_contents enable row level security;
alter table public.document_template_contents force row level security;
alter table public.generated_documents enable row level security;
alter table public.generated_documents force row level security;
alter table public.document_generation_jobs enable row level security;
alter table public.document_generation_jobs force row level security;
alter table public.document_generation_items enable row level security;
alter table public.document_generation_items force row level security;

create policy template_blocks_select on public.template_blocks for select to authenticated
  using ((select private.can_access(organization_id, 'templates', 'view'))
         or (select private.can_access(organization_id, 'documents', 'edit')));
create policy document_templates_select on public.document_templates for select to authenticated
  using ((select private.can_access(organization_id, 'templates', 'view'))
         or (select private.can_access(organization_id, 'documents', 'edit')));
create policy document_template_versions_select on public.document_template_versions for select to authenticated
  using ((select private.can_access(organization_id, 'templates', 'view'))
         or (published_at is not null and (select private.can_access(organization_id, 'documents', 'edit'))));
create policy document_template_contents_select on public.document_template_contents for select to authenticated
  using ((select private.can_access(organization_id, 'templates', 'view'))
         or ((select private.can_access(organization_id, 'documents', 'edit'))
             and exists (select 1 from public.document_template_versions v
                         where v.organization_id = document_template_contents.organization_id
                           and v.id = document_template_contents.version_id and v.published_at is not null)));
create policy generated_documents_select on public.generated_documents for select to authenticated
  using ((select private.can_access(organization_id, 'records', 'view'))
         or (mode = 'sign' and (select private.can_access(organization_id, 'documents', 'view'))));
create policy document_generation_jobs_select on public.document_generation_jobs for select to authenticated
  using ((select private.can_access(organization_id, 'documents', 'view')));
create policy document_generation_items_select on public.document_generation_items for select to authenticated
  using ((select private.can_access(organization_id, 'documents', 'view')));

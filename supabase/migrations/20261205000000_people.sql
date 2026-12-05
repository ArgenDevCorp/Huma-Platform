-- B2: people roster and employment lifecycle (docs/B2-DESIGN.md, section 1).
-- Every table carries organization_id, has RLS enabled and forced, and is read-only for
-- `authenticated`. All writes go through the security definer RPCs at the end of this file,
-- which check the module permission, mutate, append a lifecycle event and write audit_log
-- in one transaction.

-- ---------------------------------------------------------------------------
-- Organization timezone
-- ---------------------------------------------------------------------------
alter table public.organizations
  add column timezone text not null default 'America/Argentina/Buenos_Aires';

create or replace function private.validate_org_timezone()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  -- Named IANA zones only. `at time zone` alone also accepts POSIX specs such as 'XYZ-167'
  -- (167 hours), which would move "today" by days and break Intl on the client.
  if new.timezone is null
     or not exists (select 1 from pg_catalog.pg_timezone_names z where z.name = new.timezone) then
    raise exception 'invalid timezone' using errcode = '22023';
  end if;
  return new;
end;
$$;

create trigger organizations_validate_timezone before insert or update of timezone on public.organizations
  for each row execute function private.validate_org_timezone();

-- "Today" in the organization's timezone. Single source for stage decisions and the view.
create or replace function private.org_today(org uuid)
returns date
language sql stable security definer set search_path = ''
as $$
  select (now() at time zone o.timezone)::date from public.organizations o where o.id = org;
$$;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.employee_stage as enum ('upcoming_hire', 'onboarding', 'active', 'offboarding', 'exited');
create type public.work_modality as enum ('on_site', 'hybrid', 'remote');
create type public.contract_type as enum ('employee', 'contractor', 'fixed_term', 'internship', 'other');
create type public.work_schedule as enum ('full_time', 'part_time');
create type public.gender as enum ('female', 'male', 'non_binary', 'prefer_not_to_say', 'other');
create type public.document_type as enum ('dni', 'passport', 'other');
create type public.exit_type as enum ('resignation', 'termination');
create type public.exit_status as enum ('in_progress', 'completed', 'cancelled');
create type public.checklist_kind as enum ('onboarding', 'offboarding');
create type public.lifecycle_event_type as enum (
  'hired', 'onboarding_started', 'onboarding_completed', 'offboarding_started',
  'exit_cancelled', 'exit_completed', 'reactivated',
  'position_changed', 'department_changed', 'location_changed', 'manager_changed',
  'profile_updated', 'sensitive_updated'
);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.departments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, name),
  unique (organization_id, id)
);

-- Work location: country + city ('' = no office).
create table public.locations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  country text not null check (length(trim(country)) between 1 and 100),
  city text not null default '' check (length(city) <= 100),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, country, city),
  unique (organization_id, id)
);

-- Directory data, readable by every people-reading module.
create table public.employees (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  file_number integer not null check (file_number > 0),
  external_ref text check (length(external_ref) <= 64),
  first_name text not null check (length(trim(first_name)) between 1 and 100),
  last_name text not null default '' check (length(last_name) <= 100),
  full_name text generated always as (trim(first_name || ' ' || last_name)) stored,
  work_email extensions.citext check (work_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  position text check (length(position) <= 120),
  department_id uuid not null,
  location_id uuid,
  manager_id uuid,
  modality public.work_modality not null default 'remote',
  contract_type public.contract_type,
  work_schedule public.work_schedule,
  gender public.gender,
  gender_other text check (length(gender_other) <= 60),
  birth_date date,
  hire_date date not null,
  exit_date date,
  stage public.employee_stage not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  constraint employees_org_file_number_key unique (organization_id, file_number),
  constraint employees_org_external_ref_key unique (organization_id, external_ref),
  constraint employees_org_work_email_key unique (organization_id, work_email),
  foreign key (organization_id, department_id) references public.departments (organization_id, id),
  foreign key (organization_id, location_id) references public.locations (organization_id, id),
  foreign key (organization_id, manager_id) references public.employees (organization_id, id),
  check (manager_id is null or manager_id <> id),
  check ((stage in ('offboarding', 'exited')) = (exit_date is not null)),
  check (exit_date is null or exit_date >= hire_date),
  check (birth_date is null or birth_date < hire_date),
  check ((gender = 'other') or gender_other is null)
);
create index employees_org_stage_idx on public.employees (organization_id, stage);
create index employees_org_department_idx on public.employees (organization_id, department_id);
create index employees_org_manager_idx on public.employees (organization_id, manager_id);
create index employees_org_hire_date_idx on public.employees (organization_id, hire_date);
create index employees_org_location_idx on public.employees (organization_id, location_id);
create index employees_created_by_idx on public.employees (created_by);

-- Per-org file number counter. Only the definer trigger touches it.
create table private.employee_file_counters (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  last_value integer not null default 0
);

-- Contact / personal profile (1:1).
create table public.employee_personal (
  employee_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  personal_email extensions.citext check (personal_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$'),
  phone text check (length(phone) <= 40),
  nationality text check (length(nationality) <= 60),
  residence_country text check (length(residence_country) <= 60),
  has_children boolean not null default false,
  children_count smallint check (children_count between 1 and 30),
  native_language text check (native_language in ('es', 'en', 'pt', 'fr', 'de', 'it')),
  secondary_languages text[] not null default '{}'
    check (secondary_languages <@ array['es', 'en', 'pt', 'fr', 'de', 'it']),
  has_university boolean not null default false,
  career text check (length(career) <= 120),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  check (has_children or children_count is null),
  check (has_university or career is null)
);
create index employee_personal_org_idx on public.employee_personal (organization_id, employee_id);

-- Identifiers, bank and emergency contacts (1:1). Health data is never stored.
-- Encryption at rest beyond Postgres/Supabase defaults is deferred (see docs/AUTH.md).
create table public.employee_sensitive (
  employee_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  document_type public.document_type,
  document_number text check (document_number ~ '^[A-Za-z0-9.-]{5,15}$'),
  cuil text check (cuil ~ '^\d{2}-?\d{7,8}-?\d$'),
  tax_id text check (length(tax_id) <= 30),
  bank_name text check (length(bank_name) <= 80),
  bank_account text check (bank_account ~ '^\d{22}$'),
  bank_alias text check (bank_alias ~ '^[A-Za-z0-9.-]{6,20}$'),
  -- items: {"name": text, "relation": mother|father|partner|sibling|child|friend|other, "phone": text}
  emergency_contacts jsonb not null default '[]'
    check (jsonb_typeof(emergency_contacts) = 'array' and jsonb_array_length(emergency_contacts) <= 5),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  constraint employee_sensitive_org_document_key unique (organization_id, document_type, document_number)
);

-- One row per exit process.
create table public.exit_details (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  exit_date date not null,
  exit_type public.exit_type not null,
  reason text not null check (length(trim(reason)) between 1 and 200),
  rehire_eligible boolean,
  notes text check (length(notes) <= 2000),
  status public.exit_status not null default 'in_progress',
  cancelled_at timestamptz,
  completed_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create unique index exit_details_one_open on public.exit_details (employee_id) where status = 'in_progress';
create index exit_details_org_employee_idx on public.exit_details (organization_id, employee_id, created_at);
create index exit_details_created_by_idx on public.exit_details (created_by);

-- Append-only employment history.
create table public.employment_lifecycle_events (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  event_type public.lifecycle_event_type not null,
  effective_date date not null,
  from_stage public.employee_stage,
  to_stage public.employee_stage,
  -- {"from": {...}, "to": {...}}; sensitive events carry field names only.
  changes jsonb not null default '{}',
  -- No FK, like audit_log; null = seed/system.
  actor_user_id uuid,
  created_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index employment_lifecycle_events_org_employee_idx
  on public.employment_lifecycle_events (organization_id, employee_id, created_at);

-- Onboarding / offboarding checklist progress. No row = client default checklist.
create table public.employee_checklists (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  kind public.checklist_kind not null,
  -- {"phases": OnbPhase[], "hiddenStepIds": number[], "hiddenPhaseIds": string[]}
  state jsonb not null check (jsonb_typeof(state) = 'object' and pg_column_size(state) <= 65536),
  version integer not null default 1,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (employee_id, kind),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index employee_checklists_org_kind_idx on public.employee_checklists (organization_id, kind);
create index employee_checklists_updated_by_idx on public.employee_checklists (updated_by);

-- New-hire wizard drafts (wizard form minus file blobs). No file number.
create table public.employee_drafts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 32768),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index employee_drafts_org_idx on public.employee_drafts (organization_id, created_at);
create index employee_drafts_created_by_idx on public.employee_drafts (created_by);

-- Preboarding links; only the SHA-256 of the token is stored.
create table public.preboarding_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index preboarding_links_org_employee_idx on public.preboarding_links (organization_id, employee_id, created_at);
create index preboarding_links_created_by_idx on public.preboarding_links (created_by);

-- ---------------------------------------------------------------------------
-- Helper functions
-- ---------------------------------------------------------------------------
-- service_role, or a direct DB session without JWT claims (migrations, psql, seed).
create or replace function private.is_trusted_caller()
returns boolean
language sql stable set search_path = ''
as $$
  select (select auth.role()) = 'service_role'
    or ((select auth.role()) is null and (select auth.uid()) is null);
$$;

-- Owner/admin, or view access to any people-reading module.
create or replace function private.can_view_people(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org and m.user_id = (select auth.uid()) and m.status = 'active'
      and (
        m.role in ('owner', 'admin')
        or exists (
          select 1 from public.module_permissions p
          where p.membership_id = m.id
            and p.module in ('home', 'payroll', 'records', 'onboarding', 'offboarding', 'calendar',
                             'analytics', 'surveys', 'documents', 'templates')
            and p.access >= 'view'
        )
      )
  );
$$;

-- Raises 42501 unless the caller has `level` on at least one of `modules` in `org`.
create or replace function private.require_access(org uuid, modules public.app_module[], level public.access_level)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if org is null or not exists (
    select 1 from unnest(modules) as m (module) where private.can_access(org, m.module, level)
  ) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

-- Loads and locks an employee of `org`; raises not_found otherwise.
create or replace function private.lock_employee(org uuid, employee uuid)
returns public.employees
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.employees;
begin
  select * into v from public.employees e
  where e.id = employee and e.organization_id = org
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

-- Converts a camelCase (or snake_case) jsonb patch to column names, rejecting any key
-- outside `allowed`. Keys present with null clear the column; absent keys are untouched.
create or replace function private.patch_to_columns(patch jsonb, allowed text[])
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_out jsonb := '{}'::jsonb;
  v_key text;
  v_value jsonb;
  v_col text;
begin
  if patch is null then
    return v_out;
  end if;
  if jsonb_typeof(patch) <> 'object' then
    raise exception 'patch must be an object' using errcode = '22023';
  end if;
  for v_key, v_value in select j.key, j.value from jsonb_each(patch) as j loop
    v_col := lower(regexp_replace(v_key, '([A-Z])', '_\1', 'g'));
    if not (v_col = any (allowed)) then
      raise exception 'field % is not allowed', v_key using errcode = '22023';
    end if;
    v_out := v_out || jsonb_build_object(v_col, v_value);
  end loop;
  return v_out;
end;
$$;

create or replace function private.resolve_department(org uuid, dept_name text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text := trim(dept_name);
  v_id uuid;
begin
  if v_name is null or v_name = '' then
    raise exception 'department is required' using errcode = '22023';
  end if;
  insert into public.departments (organization_id, name) values (org, v_name)
  on conflict (organization_id, name) do nothing;
  select d.id into v_id from public.departments d where d.organization_id = org and d.name = v_name;
  return v_id;
end;
$$;

-- Null when no country is given.
create or replace function private.resolve_location(org uuid, loc_country text, loc_city text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_country text := nullif(trim(loc_country), '');
  v_city text := coalesce(trim(loc_city), '');
  v_id uuid;
begin
  if v_country is null then
    return null;
  end if;
  insert into public.locations (organization_id, country, city) values (org, v_country, v_city)
  on conflict (organization_id, country, city) do nothing;
  select l.id into v_id from public.locations l
  where l.organization_id = org and l.country = v_country and l.city = v_city;
  return v_id;
end;
$$;

-- A manager must be another employee of the same organization.
create or replace function private.check_manager(org uuid, employee uuid, manager uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if manager is null then
    return;
  end if;
  if manager = employee
     or not exists (select 1 from public.employees e where e.id = manager and e.organization_id = org) then
    raise exception 'invalid manager' using errcode = '22023';
  end if;
end;
$$;

create or replace function private.add_lifecycle_event(
  org uuid,
  employee uuid,
  event public.lifecycle_event_type,
  effective date,
  from_stage public.employee_stage,
  to_stage public.employee_stage,
  changes jsonb default '{}'::jsonb
)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.employment_lifecycle_events
    (organization_id, employee_id, event_type, effective_date, from_stage, to_stage, changes, actor_user_id)
  values (org, employee, event, effective, from_stage, to_stage, coalesce(changes, '{}'::jsonb), (select auth.uid()));
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create or replace function private.forbid_org_change()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'organization_id cannot change' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger departments_forbid_org_change before update on public.departments
  for each row execute function private.forbid_org_change();
create trigger locations_forbid_org_change before update on public.locations
  for each row execute function private.forbid_org_change();
create trigger employees_forbid_org_change before update on public.employees
  for each row execute function private.forbid_org_change();
create trigger employee_personal_forbid_org_change before update on public.employee_personal
  for each row execute function private.forbid_org_change();
create trigger employee_sensitive_forbid_org_change before update on public.employee_sensitive
  for each row execute function private.forbid_org_change();
create trigger exit_details_forbid_org_change before update on public.exit_details
  for each row execute function private.forbid_org_change();
create trigger employee_checklists_forbid_org_change before update on public.employee_checklists
  for each row execute function private.forbid_org_change();
create trigger employee_drafts_forbid_org_change before update on public.employee_drafts
  for each row execute function private.forbid_org_change();
create trigger preboarding_links_forbid_org_change before update on public.preboarding_links
  for each row execute function private.forbid_org_change();

create trigger departments_set_updated_at before update on public.departments
  for each row execute function private.set_updated_at();
create trigger locations_set_updated_at before update on public.locations
  for each row execute function private.set_updated_at();
create trigger employees_set_updated_at before update on public.employees
  for each row execute function private.set_updated_at();
create trigger employee_personal_set_updated_at before update on public.employee_personal
  for each row execute function private.set_updated_at();
create trigger employee_sensitive_set_updated_at before update on public.employee_sensitive
  for each row execute function private.set_updated_at();
create trigger exit_details_set_updated_at before update on public.exit_details
  for each row execute function private.set_updated_at();
create trigger employee_checklists_set_updated_at before update on public.employee_checklists
  for each row execute function private.set_updated_at();
create trigger employee_drafts_set_updated_at before update on public.employee_drafts
  for each row execute function private.set_updated_at();

-- File numbers are assigned per organization. Trusted callers (seed) may preset one; the
-- counter then moves to at least that value. Everyone else always gets counter + 1; the
-- counter row lock serializes concurrent hires of the same organization.
create or replace function private.assign_file_number()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if private.is_trusted_caller() and new.file_number is not null then
    insert into private.employee_file_counters as c (organization_id, last_value)
    values (new.organization_id, new.file_number)
    on conflict (organization_id) do update set last_value = greatest(c.last_value, excluded.last_value);
  else
    insert into private.employee_file_counters as c (organization_id, last_value)
    values (new.organization_id, 1)
    on conflict (organization_id) do update set last_value = c.last_value + 1
    returning c.last_value into new.file_number;
  end if;
  return new;
end;
$$;

create trigger employees_assign_file_number before insert on public.employees
  for each row execute function private.assign_file_number();

-- A file number never changes. Raising one past the counter would also make every later
-- hire of the organization collide with it (the counter rolls back with the failed insert).
create or replace function private.forbid_file_number_change()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'file_number cannot change' using errcode = '42501';
end;
$$;

create trigger employees_forbid_file_number_change before update of file_number on public.employees
  for each row when (new.file_number is distinct from old.file_number)
  execute function private.forbid_file_number_change();

-- Lifecycle events are append-only for everyone. Deletes are allowed only while the owning
-- organization is being deleted (cascade), same approach as ensure_owner_remains.
create or replace function private.lifecycle_events_immutable()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     and not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;
  raise exception 'employment_lifecycle_events is append-only' using errcode = '42501';
end;
$$;

create trigger employment_lifecycle_events_no_update before update or delete on public.employment_lifecycle_events
  for each row execute function private.lifecycle_events_immutable();
create trigger employment_lifecycle_events_no_truncate before truncate on public.employment_lifecycle_events
  for each statement execute function private.lifecycle_events_immutable();

-- ---------------------------------------------------------------------------
-- Roster view (security invoker: base-table RLS applies to the caller)
-- ---------------------------------------------------------------------------
create view public.employee_roster with (security_invoker = true) as
select
  e.id,
  e.organization_id,
  e.file_number,
  e.external_ref,
  e.first_name,
  e.last_name,
  e.full_name,
  e.work_email,
  e.position,
  e.department_id,
  d.name as department_name,
  e.location_id,
  l.country,
  l.city,
  e.manager_id,
  mgr.full_name as manager_name,
  e.modality,
  e.contract_type,
  e.work_schedule,
  e.gender,
  e.gender_other,
  e.birth_date,
  e.hire_date,
  e.exit_date,
  e.stage,
  p.personal_email,
  x.exit_type,
  x.reason as exit_reason,
  x.rehire_eligible,
  x.status as exit_status,
  case
    when e.exit_date is not null then case when e.exit_date > t.today then 'leaving' else 'exited' end
    when e.hire_date > t.today and e.stage <> 'active' then 'upcoming'
    else 'active'
  end as lifecycle,
  lower(
    e.full_name || ' ' || coalesce(e.position, '') || ' ' || d.name || ' ' || coalesce(l.country, '')
    || ' ' || coalesce(l.city, '') || ' ' || coalesce(e.work_email::text, '') || ' ' || e.file_number::text
  ) as search_text
from public.employees e
join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
left join public.locations l on l.organization_id = e.organization_id and l.id = e.location_id
left join public.employees mgr on mgr.organization_id = e.organization_id and mgr.id = e.manager_id
left join public.employee_personal p on p.organization_id = e.organization_id and p.employee_id = e.id
left join lateral (
  select xd.exit_type, xd.reason, xd.rehire_eligible, xd.status
  from public.exit_details xd
  where e.exit_date is not null
    and xd.organization_id = e.organization_id and xd.employee_id = e.id and xd.status <> 'cancelled'
  order by xd.created_at desc
  limit 1
) x on true
cross join lateral (select private.org_today(e.organization_id) as today) t;

-- ---------------------------------------------------------------------------
-- RPCs (all writes)
-- ---------------------------------------------------------------------------
-- p_employee / p_personal / p_sensitive use the camelCase keys of HireInput.
create or replace function public.hire_employee(
  p_org uuid,
  p_employee jsonb,
  p_personal jsonb,
  p_sensitive jsonb,
  p_start_onboarding boolean,
  p_draft_id uuid,
  p_ip inet default null
)
returns table (id uuid, file_number integer)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_emp public.employees;
  v_personal public.employee_personal;
  v_sensitive public.employee_sensitive;
  v_today date;
  v_stage public.employee_stage;
  v_initial public.employee_stage;
  v_id uuid;
  v_file integer;
  v_has_sensitive boolean := p_sensitive is not null and p_sensitive <> '{}'::jsonb
    and jsonb_typeof(p_sensitive) = 'object';
begin
  perform private.require_access(p_org, array['payroll', 'records']::public.app_module[], 'edit');
  if v_has_sensitive then
    perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  end if;
  if p_employee is null or jsonb_typeof(p_employee) <> 'object' then
    raise exception 'employee is required' using errcode = '22023';
  end if;

  v_emp := jsonb_populate_record(null::public.employees, private.patch_to_columns(
    p_employee - 'departmentName' - 'country' - 'city',
    array['first_name', 'last_name', 'work_email', 'position', 'manager_id', 'modality', 'contract_type',
          'work_schedule', 'gender', 'gender_other', 'birth_date', 'hire_date']));
  if v_emp.first_name is null or v_emp.hire_date is null then
    raise exception 'first name and hire date are required' using errcode = '22023';
  end if;
  perform private.check_manager(p_org, null, v_emp.manager_id);

  v_today := private.org_today(p_org);
  v_initial := case when v_emp.hire_date > v_today then 'upcoming_hire'::public.employee_stage else 'active'::public.employee_stage end;
  v_stage := case when coalesce(p_start_onboarding, false) then 'onboarding' else v_initial end;

  insert into public.employees as e (
    organization_id, first_name, last_name, work_email, position, department_id, location_id, manager_id,
    modality, contract_type, work_schedule, gender, gender_other, birth_date, hire_date, stage, created_by
  ) values (
    p_org, v_emp.first_name, coalesce(v_emp.last_name, ''), v_emp.work_email, v_emp.position,
    private.resolve_department(p_org, p_employee ->> 'departmentName'),
    private.resolve_location(p_org, p_employee ->> 'country', p_employee ->> 'city'),
    v_emp.manager_id, coalesce(v_emp.modality, 'remote'), v_emp.contract_type, v_emp.work_schedule,
    v_emp.gender, v_emp.gender_other, v_emp.birth_date, v_emp.hire_date, v_stage, (select auth.uid())
  )
  returning e.id, e.file_number into v_id, v_file;

  v_personal := jsonb_populate_record(null::public.employee_personal, private.patch_to_columns(p_personal,
    array['personal_email', 'phone', 'nationality', 'residence_country', 'has_children', 'children_count',
          'native_language', 'secondary_languages', 'has_university', 'career']));
  insert into public.employee_personal (
    employee_id, organization_id, personal_email, phone, nationality, residence_country, has_children,
    children_count, native_language, secondary_languages, has_university, career
  ) values (
    v_id, p_org, v_personal.personal_email, v_personal.phone, v_personal.nationality,
    v_personal.residence_country, coalesce(v_personal.has_children, false), v_personal.children_count,
    v_personal.native_language, coalesce(v_personal.secondary_languages, '{}'),
    coalesce(v_personal.has_university, false), v_personal.career
  );

  if v_has_sensitive then
    v_sensitive := jsonb_populate_record(null::public.employee_sensitive, private.patch_to_columns(p_sensitive,
      array['document_type', 'document_number', 'cuil', 'tax_id', 'bank_name', 'bank_account', 'bank_alias',
            'emergency_contacts']));
    insert into public.employee_sensitive (
      employee_id, organization_id, document_type, document_number, cuil, tax_id, bank_name, bank_account,
      bank_alias, emergency_contacts
    ) values (
      v_id, p_org, v_sensitive.document_type, v_sensitive.document_number, v_sensitive.cuil, v_sensitive.tax_id,
      v_sensitive.bank_name, v_sensitive.bank_account, v_sensitive.bank_alias,
      coalesce(v_sensitive.emergency_contacts, '[]'::jsonb)
    );
  end if;

  perform private.add_lifecycle_event(p_org, v_id, 'hired', v_emp.hire_date, null, v_initial,
    jsonb_build_object('to', jsonb_build_object('stage', v_initial)));
  if v_stage = 'onboarding' then
    perform private.add_lifecycle_event(p_org, v_id, 'onboarding_started', v_today, v_initial, 'onboarding');
  end if;

  if p_draft_id is not null then
    delete from public.employee_drafts d where d.id = p_draft_id and d.organization_id = p_org;
  end if;

  perform private.write_audit(p_org, 'employee.hired', 'employee', v_id::text,
    jsonb_build_object('fileNumber', v_file, 'stage', v_stage, 'withSensitive', v_has_sensitive), p_ip);

  return query select v_id, v_file;
end;
$$;

create or replace function public.start_onboarding(p_org uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
  v_today date;
begin
  perform private.require_access(p_org, array['payroll', 'onboarding']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if v_old.stage not in ('upcoming_hire', 'active', 'exited', 'offboarding') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  -- Leaving offboarding cancels the exit (cancel_exit) and leaving exited reactivates the
  -- person (reactivate_employee): onboarding:edit alone must not do either.
  if v_old.stage = 'offboarding' then
    perform private.require_access(p_org, array['payroll', 'offboarding']::public.app_module[], 'edit');
  elsif v_old.stage = 'exited' then
    perform private.require_access(p_org, array['payroll']::public.app_module[], 'edit');
  end if;
  v_today := private.org_today(p_org);

  -- An open exit is cancelled; a completed exit (stage exited) stays completed.
  update public.exit_details set status = 'cancelled', cancelled_at = now()
  where organization_id = p_org and employee_id = p_employee and status = 'in_progress';
  update public.employees set stage = 'onboarding', exit_date = null where id = p_employee;

  if v_old.stage = 'offboarding' then
    perform private.add_lifecycle_event(p_org, p_employee, 'exit_cancelled', v_today, 'offboarding', 'onboarding',
      jsonb_build_object('from', jsonb_build_object('exitDate', v_old.exit_date)));
  elsif v_old.stage = 'exited' then
    perform private.add_lifecycle_event(p_org, p_employee, 'reactivated', v_today, 'exited', 'onboarding',
      jsonb_build_object('from', jsonb_build_object('exitDate', v_old.exit_date)));
  end if;
  perform private.add_lifecycle_event(p_org, p_employee, 'onboarding_started', v_today, v_old.stage, 'onboarding');

  perform private.write_audit(p_org, 'employee.onboarding_started', 'employee', p_employee::text,
    jsonb_build_object('fromStage', v_old.stage), p_ip);
end;
$$;

create or replace function public.complete_onboarding(p_org uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if v_old.stage <> 'onboarding' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  update public.employees set stage = 'active' where id = p_employee;
  perform private.add_lifecycle_event(p_org, p_employee, 'onboarding_completed', private.org_today(p_org),
    'onboarding', 'active');
  perform private.write_audit(p_org, 'employee.onboarding_completed', 'employee', p_employee::text, '{}'::jsonb, p_ip);
end;
$$;

create or replace function public.start_offboarding(
  p_org uuid,
  p_employee uuid,
  p_exit_date date,
  p_exit_type public.exit_type,
  p_reason text,
  p_rehire_eligible boolean,
  p_personal_email text,
  p_notes text,
  p_ip inet default null
)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
  v_email text := nullif(trim(p_personal_email), '');
begin
  perform private.require_access(p_org, array['payroll', 'offboarding']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if v_old.stage not in ('upcoming_hire', 'onboarding', 'active') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if p_exit_date is null or p_exit_type is null or p_exit_date < v_old.hire_date then
    raise exception 'exit date must be on or after the hire date' using errcode = '22023';
  end if;

  update public.employees set stage = 'offboarding', exit_date = p_exit_date where id = p_employee;
  insert into public.exit_details
    (organization_id, employee_id, exit_date, exit_type, reason, rehire_eligible, notes, status, created_by, created_at)
  values
    (p_org, p_employee, p_exit_date, p_exit_type, p_reason, p_rehire_eligible, nullif(p_notes, ''), 'in_progress',
     (select auth.uid()), clock_timestamp());
  if v_email is not null then
    insert into public.employee_personal (employee_id, organization_id, personal_email)
    values (p_employee, p_org, v_email)
    on conflict (employee_id) do update set personal_email = excluded.personal_email;
  end if;

  perform private.add_lifecycle_event(p_org, p_employee, 'offboarding_started', p_exit_date, v_old.stage,
    'offboarding', jsonb_build_object('to', jsonb_build_object('exitDate', p_exit_date, 'exitType', p_exit_type)));
  perform private.write_audit(p_org, 'employee.offboarding_started', 'employee', p_employee::text,
    jsonb_build_object('exitDate', p_exit_date, 'exitType', p_exit_type), p_ip);
end;
$$;

create or replace function public.cancel_exit(p_org uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
begin
  perform private.require_access(p_org, array['payroll', 'offboarding']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if v_old.stage <> 'offboarding' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  update public.exit_details set status = 'cancelled', cancelled_at = now()
  where organization_id = p_org and employee_id = p_employee and status = 'in_progress';
  update public.employees set stage = 'active', exit_date = null where id = p_employee;

  perform private.add_lifecycle_event(p_org, p_employee, 'exit_cancelled', private.org_today(p_org),
    'offboarding', 'active', jsonb_build_object('from', jsonb_build_object('exitDate', v_old.exit_date)));
  perform private.write_audit(p_org, 'employee.exit_cancelled', 'employee', p_employee::text,
    jsonb_build_object('exitDate', v_old.exit_date), p_ip);
end;
$$;

create or replace function public.complete_offboarding(p_org uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
begin
  perform private.require_access(p_org, array['offboarding']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if v_old.stage <> 'offboarding' or v_old.exit_date > private.org_today(p_org) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  update public.exit_details set status = 'completed', completed_at = now()
  where organization_id = p_org and employee_id = p_employee and status = 'in_progress';
  update public.employees set stage = 'exited' where id = p_employee;

  perform private.add_lifecycle_event(p_org, p_employee, 'exit_completed', v_old.exit_date, 'offboarding', 'exited');
  perform private.write_audit(p_org, 'employee.exit_completed', 'employee', p_employee::text,
    jsonb_build_object('exitDate', v_old.exit_date), p_ip);
end;
$$;

create or replace function public.reactivate_employee(p_org uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
begin
  perform private.require_access(p_org, array['payroll']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if not (v_old.stage = 'exited'
          or (v_old.stage = 'offboarding' and v_old.exit_date <= private.org_today(p_org))) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  update public.exit_details set status = 'completed', completed_at = now()
  where organization_id = p_org and employee_id = p_employee and status = 'in_progress';
  update public.employees set stage = 'active', exit_date = null where id = p_employee;

  perform private.add_lifecycle_event(p_org, p_employee, 'reactivated', private.org_today(p_org), v_old.stage,
    'active', jsonb_build_object('from', jsonb_build_object('exitDate', v_old.exit_date)));
  perform private.write_audit(p_org, 'employee.reactivated', 'employee', p_employee::text,
    jsonb_build_object('fromStage', v_old.stage, 'exitDate', v_old.exit_date), p_ip);
end;
$$;

-- p_patch keys (camelCase or snake_case): firstName, lastName, workEmail, position, departmentName,
-- country, city, managerId, modality, contractType, workSchedule, gender, genderOther, birthDate,
-- hireDate (hireDate only while stage is upcoming_hire or onboarding).
create or replace function public.update_employee(p_org uuid, p_employee uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
  v_new public.employees;
  v_old_j jsonb;
  v_new_j jsonb;
  v_today date;
  v_field text;
  v_from jsonb := '{}'::jsonb;
  v_to jsonb := '{}'::jsonb;
  v_fields text[] := '{}'::text[];
  v_country text;
  v_city text;
begin
  perform private.require_access(p_org, array['records', 'payroll']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'patch must be an object' using errcode = '22023';
  end if;

  v_new := jsonb_populate_record(v_old, private.patch_to_columns(
    p_patch - 'departmentName' - 'department_name' - 'country' - 'city',
    array['first_name', 'last_name', 'work_email', 'position', 'manager_id', 'modality', 'contract_type',
          'work_schedule', 'gender', 'gender_other', 'birth_date', 'hire_date']));
  v_new.last_name := coalesce(v_new.last_name, '');
  v_new.modality := coalesce(v_new.modality, 'remote');
  if v_new.gender is distinct from 'other' then
    v_new.gender_other := null;
  end if;

  if p_patch ? 'departmentName' or p_patch ? 'department_name' then
    v_new.department_id := private.resolve_department(p_org,
      coalesce(p_patch ->> 'departmentName', p_patch ->> 'department_name'));
  end if;
  if p_patch ? 'country' or p_patch ? 'city' then
    select l.country, l.city into v_country, v_city from public.locations l where l.id = v_old.location_id;
    v_new.location_id := private.resolve_location(p_org,
      case when p_patch ? 'country' then p_patch ->> 'country' else v_country end,
      case when p_patch ? 'city' then p_patch ->> 'city' else v_city end);
  end if;

  if v_new.manager_id is distinct from v_old.manager_id then
    perform private.check_manager(p_org, p_employee, v_new.manager_id);
  end if;
  if v_new.hire_date is distinct from v_old.hire_date and v_old.stage not in ('upcoming_hire', 'onboarding') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  v_old_j := to_jsonb(v_old);
  v_new_j := to_jsonb(v_new);
  if v_old_j = v_new_j then
    return;
  end if;

  update public.employees set
    first_name = v_new.first_name, last_name = v_new.last_name, work_email = v_new.work_email,
    position = v_new.position, department_id = v_new.department_id, location_id = v_new.location_id,
    manager_id = v_new.manager_id, modality = v_new.modality, contract_type = v_new.contract_type,
    work_schedule = v_new.work_schedule, gender = v_new.gender, gender_other = v_new.gender_other,
    birth_date = v_new.birth_date, hire_date = v_new.hire_date
  where id = p_employee;

  v_today := private.org_today(p_org);
  if v_new.position is distinct from v_old.position then
    v_fields := array_append(v_fields, 'position');
    perform private.add_lifecycle_event(p_org, p_employee, 'position_changed', v_today, v_old.stage, v_old.stage,
      jsonb_build_object('from', jsonb_build_object('position', v_old.position),
                         'to', jsonb_build_object('position', v_new.position)));
  end if;
  if v_new.department_id is distinct from v_old.department_id then
    v_fields := array_append(v_fields, 'department');
    perform private.add_lifecycle_event(p_org, p_employee, 'department_changed', v_today, v_old.stage, v_old.stage,
      jsonb_build_object(
        'from', jsonb_build_object('department', (select d.name from public.departments d where d.id = v_old.department_id)),
        'to', jsonb_build_object('department', (select d.name from public.departments d where d.id = v_new.department_id))));
  end if;
  if v_new.location_id is distinct from v_old.location_id then
    v_fields := array_append(v_fields, 'location');
    perform private.add_lifecycle_event(p_org, p_employee, 'location_changed', v_today, v_old.stage, v_old.stage,
      jsonb_build_object(
        'from', (select jsonb_build_object('country', l.country, 'city', l.city) from public.locations l where l.id = v_old.location_id),
        'to', (select jsonb_build_object('country', l.country, 'city', l.city) from public.locations l where l.id = v_new.location_id)));
  end if;
  if v_new.manager_id is distinct from v_old.manager_id then
    v_fields := array_append(v_fields, 'manager');
    perform private.add_lifecycle_event(p_org, p_employee, 'manager_changed', v_today, v_old.stage, v_old.stage,
      jsonb_build_object('from', jsonb_build_object('managerId', v_old.manager_id),
                         'to', jsonb_build_object('managerId', v_new.manager_id)));
  end if;

  foreach v_field in array array['first_name', 'last_name', 'work_email', 'modality', 'contract_type',
    'work_schedule', 'gender', 'gender_other', 'birth_date', 'hire_date'] loop
    if v_new_j -> v_field is distinct from v_old_j -> v_field then
      v_fields := array_append(v_fields, v_field);
      v_from := v_from || jsonb_build_object(v_field, v_old_j -> v_field);
      v_to := v_to || jsonb_build_object(v_field, v_new_j -> v_field);
    end if;
  end loop;
  if v_from <> '{}'::jsonb then
    perform private.add_lifecycle_event(p_org, p_employee, 'profile_updated', v_today, v_old.stage, v_old.stage,
      jsonb_build_object('from', v_from, 'to', v_to));
  end if;

  perform private.write_audit(p_org, 'employee.updated', 'employee', p_employee::text,
    jsonb_build_object('fields', to_jsonb(v_fields)), p_ip);
end;
$$;

create or replace function public.update_employee_personal(p_org uuid, p_employee uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_old public.employee_personal;
  v_new public.employee_personal;
  v_cols jsonb;
  v_fields text[];
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  v_emp := private.lock_employee(p_org, p_employee);
  v_cols := private.patch_to_columns(p_patch,
    array['personal_email', 'phone', 'nationality', 'residence_country', 'has_children', 'children_count',
          'native_language', 'secondary_languages', 'has_university', 'career']);

  insert into public.employee_personal (employee_id, organization_id) values (p_employee, p_org)
  on conflict (employee_id) do nothing;
  select * into v_old from public.employee_personal ep where ep.employee_id = p_employee for update;
  v_new := jsonb_populate_record(v_old, v_cols);

  select coalesce(array_agg(k.key order by k.key), '{}') into v_fields
  from jsonb_each(v_cols) as k
  where to_jsonb(v_new) -> k.key is distinct from to_jsonb(v_old) -> k.key;
  if cardinality(v_fields) = 0 then
    return;
  end if;

  update public.employee_personal set
    personal_email = v_new.personal_email, phone = v_new.phone, nationality = v_new.nationality,
    residence_country = v_new.residence_country, has_children = v_new.has_children,
    children_count = v_new.children_count, native_language = v_new.native_language,
    secondary_languages = v_new.secondary_languages, has_university = v_new.has_university, career = v_new.career
  where employee_id = p_employee;

  perform private.add_lifecycle_event(p_org, p_employee, 'profile_updated', private.org_today(p_org),
    v_emp.stage, v_emp.stage, jsonb_build_object('fields', to_jsonb(v_fields)));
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
  v_emp public.employees;
  v_old public.employee_sensitive;
  v_new public.employee_sensitive;
  v_cols jsonb;
  v_fields text[];
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  v_emp := private.lock_employee(p_org, p_employee);
  v_cols := private.patch_to_columns(p_patch,
    array['document_type', 'document_number', 'cuil', 'tax_id', 'bank_name', 'bank_account', 'bank_alias',
          'emergency_contacts']);

  insert into public.employee_sensitive (employee_id, organization_id) values (p_employee, p_org)
  on conflict (employee_id) do nothing;
  select * into v_old from public.employee_sensitive es where es.employee_id = p_employee for update;
  v_new := jsonb_populate_record(v_old, v_cols);
  v_new.emergency_contacts := coalesce(v_new.emergency_contacts, '[]'::jsonb);

  select coalesce(array_agg(k.key order by k.key), '{}') into v_fields
  from jsonb_each(v_cols) as k
  where to_jsonb(v_new) -> k.key is distinct from to_jsonb(v_old) -> k.key;
  if cardinality(v_fields) = 0 then
    return;
  end if;

  update public.employee_sensitive set
    document_type = v_new.document_type, document_number = v_new.document_number, cuil = v_new.cuil,
    tax_id = v_new.tax_id, bank_name = v_new.bank_name, bank_account = v_new.bank_account,
    bank_alias = v_new.bank_alias, emergency_contacts = v_new.emergency_contacts
  where employee_id = p_employee;

  perform private.add_lifecycle_event(p_org, p_employee, 'sensitive_updated', private.org_today(p_org),
    v_emp.stage, v_emp.stage, jsonb_build_object('fields', to_jsonb(v_fields)));
  perform private.write_audit(p_org, 'employee_sensitive.updated', 'employee', p_employee::text,
    jsonb_build_object('fields', to_jsonb(v_fields)), p_ip);
end;
$$;

-- Wizard keys of a draft payload that hold sensitive data. Keep in sync with
-- SENSITIVE_DRAFT_KEYS in src/lib/people/schemas.ts.
create or replace function private.sensitive_draft_keys()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['docType', 'docNumber', 'cuil', 'emergency'];
$$;

-- `payload` is not readable by `authenticated` (column grant below): drafts are read here,
-- without the sensitive keys unless the caller has records:edit.
create or replace function public.list_employee_drafts(p_org uuid)
returns table (id uuid, payload jsonb, created_at timestamptz, updated_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_sensitive boolean;
begin
  perform private.require_access(p_org, array['payroll', 'records']::public.app_module[], 'edit');
  v_sensitive := private.can_access(p_org, 'records', 'edit');
  return query
    select d.id,
           case when v_sensitive then d.payload else d.payload - private.sensitive_draft_keys() end,
           d.created_at, d.updated_at
    from public.employee_drafts d
    where d.organization_id = p_org
    order by d.updated_at desc, d.id;
end;
$$;

-- Callers without records:edit cannot write the sensitive keys; when they update a draft,
-- the sensitive keys a records editor stored are kept.
create or replace function public.save_employee_draft(p_org uuid, p_id uuid, p_payload jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_payload jsonb := p_payload;
  v_kept jsonb;
begin
  perform private.require_access(p_org, array['payroll', 'records']::public.app_module[], 'edit');
  if p_payload is null or jsonb_typeof(p_payload) <> 'object' then
    raise exception 'payload must be an object' using errcode = '22023';
  end if;
  if not private.can_access(p_org, 'records', 'edit') then
    v_payload := p_payload - private.sensitive_draft_keys();
  end if;
  if p_id is null then
    insert into public.employee_drafts (organization_id, payload, created_by)
    values (p_org, v_payload, (select auth.uid()))
    returning id into v_id;
  else
    if not private.can_access(p_org, 'records', 'edit') then
      select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb) into v_kept
      from public.employee_drafts d, jsonb_each(d.payload) as k
      where d.id = p_id and d.organization_id = p_org and k.key = any (private.sensitive_draft_keys());
      v_payload := v_payload || v_kept;
    end if;
    update public.employee_drafts set payload = v_payload
    where id = p_id and organization_id = p_org
    returning id into v_id;
    if v_id is null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  end if;
  perform private.write_audit(p_org, 'employee_draft.saved', 'employee_draft', v_id::text, '{}'::jsonb, p_ip);
  return v_id;
end;
$$;

create or replace function public.delete_employee_draft(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['payroll', 'records']::public.app_module[], 'edit');
  delete from public.employee_drafts where id = p_id and organization_id = p_org;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'employee_draft.deleted', 'employee_draft', p_id::text, '{}'::jsonb, p_ip);
end;
$$;

-- Optimistic concurrency: expected version 0 = no row yet. No event and no audit (high frequency).
create or replace function public.save_employee_checklist(
  p_org uuid,
  p_employee uuid,
  p_kind public.checklist_kind,
  p_state jsonb,
  p_expected_version integer
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_version integer;
begin
  if p_kind is null then
    raise exception 'kind is required' using errcode = '22023';
  end if;
  perform private.require_access(p_org, array[p_kind::text::public.app_module], 'edit');
  if not exists (select 1 from public.employees e where e.id = p_employee and e.organization_id = p_org) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select c.version into v_version from public.employee_checklists c
  where c.employee_id = p_employee and c.kind = p_kind
  for update;
  if not found then
    insert into public.employee_checklists as c (organization_id, employee_id, kind, state, version, updated_by)
    values (p_org, p_employee, p_kind, p_state, 1, (select auth.uid()))
    on conflict (employee_id, kind) do nothing
    returning c.version into v_version;
    if v_version is null then
      -- A concurrent save created the row first.
      raise exception 'stale_version' using errcode = 'P0001';
    end if;
    return v_version;
  end if;

  if v_version is distinct from p_expected_version then
    raise exception 'stale_version' using errcode = 'P0001';
  end if;
  update public.employee_checklists as c
  set state = p_state, version = c.version + 1, updated_by = (select auth.uid())
  where c.employee_id = p_employee and c.kind = p_kind
  returning c.version into v_version;
  return v_version;
end;
$$;

-- Older unexpired links stay valid; at most 5 active links per employee (oldest revoked).
create or replace function public.issue_preboarding_link(
  p_org uuid,
  p_employee uuid,
  p_token_hash text,
  p_expires_at timestamptz,
  p_ip inet default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_access(p_org, array['onboarding', 'payroll']::public.app_module[], 'edit');
  perform private.lock_employee(p_org, p_employee);
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '30 days' then
    raise exception 'invalid expiry' using errcode = '22023';
  end if;

  insert into public.preboarding_links (organization_id, employee_id, token_hash, expires_at, created_by, created_at)
  values (p_org, p_employee, p_token_hash, p_expires_at, (select auth.uid()), clock_timestamp())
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
    jsonb_build_object('linkId', v_id, 'expiresAt', p_expires_at), p_ip);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on public.departments, public.locations, public.employees, public.employee_personal,
  public.employee_sensitive, public.exit_details, public.employment_lifecycle_events,
  public.employee_checklists, public.employee_drafts, public.preboarding_links, public.employee_roster
  from public, anon, authenticated, service_role;
revoke all on private.employee_file_counters from public, anon, authenticated, service_role;
revoke all on sequence public.employment_lifecycle_events_id_seq from public, anon, authenticated;

grant select on public.departments, public.locations, public.employees, public.employee_personal,
  public.employee_sensitive, public.employment_lifecycle_events,
  public.employee_checklists, public.preboarding_links, public.employee_roster
  to authenticated;
-- Column grants. exit_details.notes (free-text termination notes) is not shown anywhere in
-- the app and is readable by no end user. employee_drafts.payload is read only through
-- list_employee_drafts, which strips the sensitive keys for callers without records:edit.
grant select (id, organization_id, employee_id, exit_date, exit_type, reason, rehire_eligible, status,
  cancelled_at, completed_at, created_by, created_at, updated_at)
  on public.exit_details to authenticated;
grant select (id, organization_id, created_by, created_at, updated_at)
  on public.employee_drafts to authenticated;
grant select, insert, update on public.departments, public.locations, public.employees, public.employee_personal,
  public.employee_sensitive, public.exit_details, public.employee_checklists, public.employee_drafts,
  public.preboarding_links
  to service_role;
-- Append-only, like audit_log: the seed may insert history, nobody updates it.
grant select, insert on public.employment_lifecycle_events to service_role;
grant select on public.employee_roster to service_role;

-- Private helpers: only what RLS policies and the view need is executable by end users.
revoke all on function
  private.validate_org_timezone(),
  private.org_today(uuid),
  private.is_trusted_caller(),
  private.can_view_people(uuid),
  private.require_access(uuid, public.app_module[], public.access_level),
  private.lock_employee(uuid, uuid),
  private.patch_to_columns(jsonb, text[]),
  private.resolve_department(uuid, text),
  private.resolve_location(uuid, text, text),
  private.check_manager(uuid, uuid, uuid),
  private.add_lifecycle_event(uuid, uuid, public.lifecycle_event_type, date, public.employee_stage, public.employee_stage, jsonb),
  private.sensitive_draft_keys(),
  private.forbid_org_change(),
  private.assign_file_number(),
  private.forbid_file_number_change(),
  private.lifecycle_events_immutable()
  from public, anon, authenticated, service_role;
grant execute on function private.org_today(uuid) to authenticated, service_role;
grant execute on function private.can_view_people(uuid) to authenticated, service_role;

-- RPCs: authenticated only.
revoke all on function
  public.hire_employee(uuid, jsonb, jsonb, jsonb, boolean, uuid, inet),
  public.start_onboarding(uuid, uuid, inet),
  public.complete_onboarding(uuid, uuid, inet),
  public.start_offboarding(uuid, uuid, date, public.exit_type, text, boolean, text, text, inet),
  public.cancel_exit(uuid, uuid, inet),
  public.complete_offboarding(uuid, uuid, inet),
  public.reactivate_employee(uuid, uuid, inet),
  public.update_employee(uuid, uuid, jsonb, inet),
  public.update_employee_personal(uuid, uuid, jsonb, inet),
  public.update_employee_sensitive(uuid, uuid, jsonb, inet),
  public.list_employee_drafts(uuid),
  public.save_employee_draft(uuid, uuid, jsonb, inet),
  public.delete_employee_draft(uuid, uuid, inet),
  public.save_employee_checklist(uuid, uuid, public.checklist_kind, jsonb, integer),
  public.issue_preboarding_link(uuid, uuid, text, timestamptz, inet)
  from public, anon, service_role;
grant execute on function
  public.hire_employee(uuid, jsonb, jsonb, jsonb, boolean, uuid, inet),
  public.start_onboarding(uuid, uuid, inet),
  public.complete_onboarding(uuid, uuid, inet),
  public.start_offboarding(uuid, uuid, date, public.exit_type, text, boolean, text, text, inet),
  public.cancel_exit(uuid, uuid, inet),
  public.complete_offboarding(uuid, uuid, inet),
  public.reactivate_employee(uuid, uuid, inet),
  public.update_employee(uuid, uuid, jsonb, inet),
  public.update_employee_personal(uuid, uuid, jsonb, inet),
  public.update_employee_sensitive(uuid, uuid, jsonb, inet),
  public.list_employee_drafts(uuid),
  public.save_employee_draft(uuid, uuid, jsonb, inet),
  public.delete_employee_draft(uuid, uuid, inet),
  public.save_employee_checklist(uuid, uuid, public.checklist_kind, jsonb, integer),
  public.issue_preboarding_link(uuid, uuid, text, timestamptz, inet)
  to authenticated;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.departments enable row level security;
alter table public.departments force row level security;
alter table public.locations enable row level security;
alter table public.locations force row level security;
alter table public.employees enable row level security;
alter table public.employees force row level security;
alter table public.employee_personal enable row level security;
alter table public.employee_personal force row level security;
alter table public.employee_sensitive enable row level security;
alter table public.employee_sensitive force row level security;
alter table public.exit_details enable row level security;
alter table public.exit_details force row level security;
alter table public.employment_lifecycle_events enable row level security;
alter table public.employment_lifecycle_events force row level security;
alter table public.employee_checklists enable row level security;
alter table public.employee_checklists force row level security;
alter table public.employee_drafts enable row level security;
alter table public.employee_drafts force row level security;
alter table public.preboarding_links enable row level security;
alter table public.preboarding_links force row level security;
-- No policies: only the definer trigger (table owner, bypasses RLS) uses it.
alter table private.employee_file_counters enable row level security;
alter table private.employee_file_counters force row level security;

-- SELECT only; there are no write policies (and no write grants) for authenticated.
create policy departments_select on public.departments for select to authenticated
  using ((select private.can_view_people(organization_id)));
create policy locations_select on public.locations for select to authenticated
  using ((select private.can_view_people(organization_id)));
create policy employees_select on public.employees for select to authenticated
  using ((select private.can_view_people(organization_id)));
create policy employee_personal_select on public.employee_personal for select to authenticated
  using (
    (select private.can_access(organization_id, 'records', 'view'))
    or (select private.can_access(organization_id, 'payroll', 'view'))
    or (select private.can_access(organization_id, 'onboarding', 'view'))
    or (select private.can_access(organization_id, 'offboarding', 'view'))
  );
create policy employee_sensitive_select on public.employee_sensitive for select to authenticated
  using ((select private.can_access(organization_id, 'records', 'edit')));
create policy exit_details_select on public.exit_details for select to authenticated
  using (
    (select private.can_access(organization_id, 'payroll', 'view'))
    or (select private.can_access(organization_id, 'offboarding', 'view'))
    or (select private.can_access(organization_id, 'analytics', 'view'))
    or (select private.can_access(organization_id, 'records', 'view'))
  );
create policy employment_lifecycle_events_select on public.employment_lifecycle_events for select to authenticated
  using (
    (select private.can_access(organization_id, 'records', 'view'))
    or (select private.can_access(organization_id, 'payroll', 'view'))
  );
create policy employee_checklists_select on public.employee_checklists for select to authenticated
  using (
    (kind = 'onboarding' and (select private.can_access(organization_id, 'onboarding', 'view')))
    or (kind = 'offboarding' and (select private.can_access(organization_id, 'offboarding', 'view')))
  );
create policy employee_drafts_select on public.employee_drafts for select to authenticated
  using (
    (select private.can_access(organization_id, 'payroll', 'edit'))
    or (select private.can_access(organization_id, 'records', 'edit'))
  );
create policy preboarding_links_select on public.preboarding_links for select to authenticated
  using (
    (select private.can_access(organization_id, 'onboarding', 'edit'))
    or (select private.can_access(organization_id, 'payroll', 'edit'))
  );

-- B13 part D: absences (docs/plan/B13-personas.md, decisions 17 to 25).
-- Absence types per organization, absences, manual vacation balance adjustments and the
-- minimal-visibility read used by the Calendar and Inicio. Forced RLS with select policies
-- only; every write goes through a security definer RPC that checks the permission, reads the
-- row inside the organization, writes and appends audit_log in the same transaction.
-- Health data minimization: there is no diagnosis field; notes are never returned outside the
-- module nor written to audit_log; a proof file lives in the record (B3) and is downloadable
-- only with records:view.

create extension if not exists btree_gist with schema extensions;

create type public.absence_half_day as enum ('none', 'start', 'end', 'both');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.absence_types (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- Seeded types carry an English key (label by i18n); custom types have key null and a name.
  key text check (key is null or key ~ '^[a-z_]{1,32}$'),
  name text not null check (length(trim(name)) between 1 and 60),
  color text not null default '#94a3b8' check (color ~ '^#[0-9a-f]{6}$'),
  paid boolean not null default true,
  counts_against_balance boolean not null default false,
  -- Informational only: the form shows that a proof is expected.
  requires_proof boolean not null default false,
  sort_order smallint not null default 100 check (sort_order between 0 and 1000),
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  constraint absence_types_org_key unique (organization_id, key)
);
create index absence_types_org_sort_idx on public.absence_types (organization_id, sort_order);

create trigger absence_types_updated_at before update on public.absence_types
  for each row execute function private.set_updated_at();

-- Composite FK target for the proof file (also pins the proof to the absence's employee).
alter table public.employee_files
  add constraint employee_files_org_employee_id_key unique (organization_id, employee_id, id);

create table public.absences (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  type_id uuid not null,
  start_on date not null,
  end_on date not null,
  half_day public.absence_half_day not null default 'none',
  notes text check (notes is null or length(notes) <= 500),
  proof_file_id uuid,
  version integer not null default 1,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users (id) on delete set null,
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, type_id) references public.absence_types (organization_id, id),
  foreign key (organization_id, employee_id, proof_file_id)
    references public.employee_files (organization_id, employee_id, id) on delete set null (proof_file_id),
  constraint absences_range check (end_on >= start_on and end_on - start_on <= 366),
  constraint absences_half_day_single check (half_day <> 'both' or end_on > start_on),
  constraint absences_no_overlap exclude using gist (
    organization_id with =,
    employee_id with =,
    daterange(start_on, end_on, '[]') with &&
  ) where (cancelled_at is null)
);
create index absences_org_employee_idx on public.absences (organization_id, employee_id, start_on);
create index absences_org_start_idx on public.absences (organization_id, start_on);
create index absences_org_type_idx on public.absences (organization_id, type_id);
create index absences_proof_idx on public.absences (organization_id, employee_id, proof_file_id);
create index absences_created_by_idx on public.absences (created_by);
create index absences_updated_by_idx on public.absences (updated_by);
create index absences_cancelled_by_idx on public.absences (cancelled_by);

create trigger absences_updated_at before update on public.absences
  for each row execute function private.set_updated_at();

create table public.absence_balance_adjustments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  year smallint not null check (year between 2000 and 2100),
  days numeric(5, 1) not null check (days <> 0 and days between -365 and 365),
  reason text not null check (length(trim(reason)) between 1 and 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index absence_adjustments_org_employee_idx
  on public.absence_balance_adjustments (organization_id, employee_id, year);
create index absence_adjustments_created_by_idx on public.absence_balance_adjustments (created_by);

-- Rows never move between organizations.
create or replace function private.absences_same_org()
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
create trigger absence_types_same_org before update on public.absence_types
  for each row execute function private.absences_same_org();
create trigger absences_same_org before update on public.absences
  for each row execute function private.absences_same_org();

-- ---------------------------------------------------------------------------
-- Seed: default types for new organizations (trigger) and existing ones (below).
-- ---------------------------------------------------------------------------
create or replace function private.seed_absence_types(p_org uuid)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.absence_types (organization_id, key, name, color, paid, counts_against_balance,
    requires_proof, sort_order)
  values
    (p_org, 'vacation', 'Vacaciones', '#4f9d69', true, true, false, 10),
    (p_org, 'sick', 'Enfermedad', '#e07a5f', true, false, true, 20),
    (p_org, 'study', 'Estudio', '#5b8def', true, false, true, 30),
    (p_org, 'parental', 'Licencia parental', '#c77dff', true, false, true, 40),
    (p_org, 'moving', 'Mudanza', '#f2a541', true, false, false, 50),
    (p_org, 'other', 'Otra', '#94a3b8', false, false, false, 60)
  on conflict (organization_id, key) do nothing;
$$;

create or replace function private.organizations_seed_absence_types()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.seed_absence_types(new.id);
  return new;
end;
$$;
create trigger organizations_seed_absence_types after insert on public.organizations
  for each row execute function private.organizations_seed_absence_types();

select private.seed_absence_types(o.id) from public.organizations o;

-- ---------------------------------------------------------------------------
-- Permissions: the new module joins the matrix and the people-reading helper.
-- ---------------------------------------------------------------------------
create or replace function private.matrix_modules()
returns public.app_module[]
language sql immutable set search_path = ''
as $$
  select array['home', 'onboarding', 'payroll', 'records', 'documents', 'offboarding',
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
      where j.key not in ('home', 'onboarding', 'payroll', 'records', 'documents', 'offboarding',
                          'calendar', 'analytics', 'surveys', 'templates', 'absences')
        or jsonb_typeof(j.value) <> 'string'
        or (j.value #>> '{}') not in ('none', 'view', 'edit')
    );
$$;

-- Same as 20261213000000_mfa.sql plus 'absences' (an absences viewer needs the names).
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
                             'analytics', 'surveys', 'documents', 'templates', 'absences')
            and p.access >= 'view'
        ))
      )
  );
$$;

-- ---------------------------------------------------------------------------
-- Validation helpers (camelCase payloads). Raise 22023 on anything invalid.
-- ---------------------------------------------------------------------------
create or replace function private.json_date(p jsonb, p_key text)
returns date
language plpgsql stable set search_path = ''
as $$
declare
  v text := nullif(p ->> p_key, '');
begin
  if v is null then
    return null;
  end if;
  if v !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'invalid date' using errcode = '22023';
  end if;
  return v::date;
exception
  when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then
    raise exception 'invalid date' using errcode = '22023';
end;
$$;

-- p = {employeeId, typeId, startOn, endOn, halfDay?, notes?}; returns a normalized row.
-- p_current_type: on update, the absence's current type may stay even if archived since.
create or replace function private.absence_from_json(p_org uuid, p jsonb, p_current_type uuid default null)
returns public.absences
language plpgsql stable security definer set search_path = ''
as $$
declare
  v public.absences;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'invalid absence' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p) k
             where k not in ('employeeId', 'typeId', 'startOn', 'endOn', 'halfDay', 'notes')) then
    raise exception 'unknown absence key' using errcode = '22023';
  end if;
  if not private.is_uuid(p ->> 'employeeId') or not private.is_uuid(p ->> 'typeId') then
    raise exception 'invalid ids' using errcode = '22023';
  end if;
  v.organization_id := p_org;
  v.employee_id := (p ->> 'employeeId')::uuid;
  v.type_id := (p ->> 'typeId')::uuid;
  v.start_on := private.json_date(p, 'startOn');
  v.end_on := coalesce(private.json_date(p, 'endOn'), v.start_on);
  if v.start_on is null or v.end_on < v.start_on or v.end_on - v.start_on > 366 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  begin
    v.half_day := coalesce(nullif(p ->> 'halfDay', ''), 'none')::public.absence_half_day;
  exception when invalid_text_representation then
    raise exception 'invalid half day' using errcode = '22023';
  end;
  if v.half_day = 'both' and v.end_on = v.start_on then
    raise exception 'invalid half day' using errcode = '22023';
  end if;
  v.notes := nullif(trim(p ->> 'notes'), '');
  if length(v.notes) > 500 then
    raise exception 'notes too long' using errcode = '22023';
  end if;

  if not exists (
    select 1 from public.employees e where e.organization_id = p_org and e.id = v.employee_id
  ) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not exists (
    select 1 from public.absence_types t
    where t.organization_id = p_org and t.id = v.type_id
      and (t.archived_at is null or t.id = p_current_type)
  ) then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- Audit metadata: ids, dates and the half-day flag only (never notes).
create or replace function private.absence_audit(v public.absences)
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('employeeId', v.employee_id, 'typeId', v.type_id, 'startOn', v.start_on,
    'endOn', v.end_on, 'halfDay', v.half_day, 'hasProof', v.proof_file_id is not null);
$$;

-- ---------------------------------------------------------------------------
-- Absence types
-- ---------------------------------------------------------------------------
-- p_id null creates a custom type. p = {name, color, paid, countsAgainstBalance, requiresProof,
-- sortOrder}. Seeded types keep their key (their label comes from i18n).
create or replace function public.upsert_absence_type(p_org uuid, p_id uuid, p_type jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absence_types;
  v_name text;
  v_color text;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if p_type is null or jsonb_typeof(p_type) <> 'object' then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_type) k
             where k not in ('name', 'color', 'paid', 'countsAgainstBalance', 'requiresProof', 'sortOrder')) then
    raise exception 'unknown type key' using errcode = '22023';
  end if;
  v_name := nullif(trim(p_type ->> 'name'), '');
  v_color := lower(coalesce(p_type ->> 'color', '#94a3b8'));
  if v_name is null or length(v_name) > 60 or v_color !~ '^#[0-9a-f]{6}$' then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  begin
    v.paid := coalesce((p_type ->> 'paid')::boolean, true);
    v.counts_against_balance := coalesce((p_type ->> 'countsAgainstBalance')::boolean, false);
    v.requires_proof := coalesce((p_type ->> 'requiresProof')::boolean, false);
    v.sort_order := coalesce((p_type ->> 'sortOrder')::smallint, 100);
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid type' using errcode = '22023';
  end;
  if v.sort_order not between 0 and 1000 then
    raise exception 'invalid type' using errcode = '22023';
  end if;

  if p_id is null then
    if (select count(*) from public.absence_types t where t.organization_id = p_org) >= 50 then
      raise exception 'too many types' using errcode = '22023';
    end if;
    insert into public.absence_types (organization_id, name, color, paid, counts_against_balance,
      requires_proof, sort_order)
    values (p_org, v_name, v_color, v.paid, v.counts_against_balance, v.requires_proof, v.sort_order)
    returning * into v;
    perform private.write_audit(p_org, 'absence_type.created', 'absence_type', v.id::text,
      jsonb_build_object('paid', v.paid, 'countsAgainstBalance', v.counts_against_balance), p_ip);
  else
    update public.absence_types t
       set name = v_name, color = v_color, paid = v.paid, counts_against_balance = v.counts_against_balance,
           requires_proof = v.requires_proof, sort_order = v.sort_order
     where t.organization_id = p_org and t.id = p_id
    returning * into v;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    perform private.write_audit(p_org, 'absence_type.updated', 'absence_type', p_id::text,
      jsonb_build_object('paid', v.paid, 'countsAgainstBalance', v.counts_against_balance,
        'archived', v.archived_at is not null), p_ip);
  end if;
  return v.id;
end;
$$;

-- Archive (or restore with p_archived = false). Archived types stay on past absences.
create or replace function public.archive_absence_type(p_org uuid, p_id uuid, p_archived boolean default true,
  p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  update public.absence_types t
     set archived_at = case when coalesce(p_archived, true) then coalesce(t.archived_at, now()) else null end
   where t.organization_id = p_org and t.id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org,
    case when coalesce(p_archived, true) then 'absence_type.archived' else 'absence_type.restored' end,
    'absence_type', p_id::text, '{}'::jsonb, p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Absences
-- ---------------------------------------------------------------------------
-- Writers of absences (create, update, cancel, proof): the module editors plus HR (records or
-- payroll edit), decision 17.
create or replace function public.create_absence(p_org uuid, p_absence jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absences;
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  v := private.absence_from_json(p_org, p_absence);
  perform private.lock_employee(p_org, v.employee_id);
  begin
    insert into public.absences (organization_id, employee_id, type_id, start_on, end_on, half_day, notes,
      created_by, updated_by)
    values (p_org, v.employee_id, v.type_id, v.start_on, v.end_on, v.half_day, v.notes,
      (select auth.uid()), (select auth.uid()))
    returning * into v;
  exception when exclusion_violation then
    raise exception 'absence_overlap' using errcode = 'P0001';
  end;
  perform private.write_audit(p_org, 'absence.created', 'absence', v.id::text, private.absence_audit(v), p_ip);
  return v.id;
end;
$$;

-- Optimistic version: a stale p_version raises P0001 stale_version. The employee cannot change.
create or replace function public.update_absence(p_org uuid, p_id uuid, p_absence jsonb, p_version integer,
  p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absences;
  v_new public.absences;
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  select * into v from public.absences a
  where a.organization_id = p_org and a.id = p_id
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.cancelled_at is not null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if p_version is distinct from v.version then
    raise exception 'stale_version' using errcode = 'P0001';
  end if;
  v_new := private.absence_from_json(p_org, p_absence, v.type_id);
  if v_new.employee_id <> v.employee_id then
    raise exception 'employee cannot change' using errcode = '22023';
  end if;
  begin
    update public.absences a
       set type_id = v_new.type_id, start_on = v_new.start_on, end_on = v_new.end_on,
           half_day = v_new.half_day, notes = v_new.notes, version = a.version + 1,
           updated_by = (select auth.uid())
     where a.organization_id = p_org and a.id = p_id
    returning * into v_new;
  exception when exclusion_violation then
    raise exception 'absence_overlap' using errcode = 'P0001';
  end;
  perform private.write_audit(p_org, 'absence.updated', 'absence', p_id::text,
    jsonb_build_object('before', private.absence_audit(v), 'after', private.absence_audit(v_new)), p_ip);
  return v_new.version;
end;
$$;

create or replace function public.cancel_absence(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absences;
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  update public.absences a
     set cancelled_at = now(), cancelled_by = (select auth.uid()), version = a.version + 1,
         updated_by = (select auth.uid())
   where a.organization_id = p_org and a.id = p_id and a.cancelled_at is null
  returning * into v;
  if not found then
    if exists (select 1 from public.absences a where a.organization_id = p_org and a.id = p_id) then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'absence.cancelled', 'absence', p_id::text, private.absence_audit(v), p_ip);
end;
$$;

-- Proof file (B3 layer): the object was uploaded by the server under the employee's area.
-- It becomes a record file (source 'absence', folder "leave"), readable only with records:view.
create or replace function public.attach_absence_proof(p_org uuid, p_id uuid, p_file jsonb, p_name text,
  p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absences;
  v_file_id uuid;
  v_ef uuid;
  v_name text := nullif(trim(p_name), '');
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  select * into v from public.absences a
  where a.organization_id = p_org and a.id = p_id
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.cancelled_at is not null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if v_name is null or length(v_name) > 200 then
    raise exception 'invalid name' using errcode = '22023';
  end if;
  v_file_id := private.register_stored_file(p_org, 'employees', v.employee_id, p_file, 'app',
    array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
  insert into public.employee_files (organization_id, employee_id, file_id, name, category, source, created_by)
  values (p_org, v.employee_id, v_file_id, v_name, 'leave', 'absence', (select auth.uid()))
  returning id into v_ef;
  update public.absences a
     set proof_file_id = v_ef, version = a.version + 1, updated_by = (select auth.uid())
   where a.organization_id = p_org and a.id = p_id;
  perform private.write_audit(p_org, 'absence.proof_attached', 'absence', p_id::text,
    jsonb_build_object('employeeId', v.employee_id, 'employeeFileId', v_ef, 'fileId', v_file_id,
      'mime', p_file ->> 'mimeType', 'size', (p_file ->> 'sizeBytes')::bigint), p_ip);
  return v_ef;
end;
$$;

-- Manual vacation balance entries (carry-over, corrections). Signed days, mandatory reason.
create or replace function public.add_absence_balance_adjustment(p_org uuid, p_employee uuid, p_year integer,
  p_days numeric, p_reason text, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_reason text := nullif(trim(p_reason), '');
begin
  perform private.require_access(p_org, array['absences', 'payroll']::public.app_module[], 'edit');
  perform private.lock_employee(p_org, p_employee);
  if p_year is null or p_year not between 2000 and 2100 or p_days is null or p_days = 0
     or p_days not between -365 and 365 or p_days * 2 <> trunc(p_days * 2)
     or v_reason is null or length(v_reason) > 200 then
    raise exception 'invalid adjustment' using errcode = '22023';
  end if;
  insert into public.absence_balance_adjustments (organization_id, employee_id, year, days, reason, created_by)
  values (p_org, p_employee, p_year, p_days, v_reason, (select auth.uid()))
  returning id into v_id;
  perform private.write_audit(p_org, 'absence_balance.adjusted', 'employee', p_employee::text,
    jsonb_build_object('adjustmentId', v_id, 'year', p_year, 'days', p_days), p_ip);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Minimal-visibility read (Calendar and Inicio), decision 22.
-- Callable with calendar or absences view (the Inicio panel also needs home:view, checked by
-- the app; home:view alone must not list who is absent, decisions 17 and 25). The type (key, name, color) comes back only
-- when the caller has absences:view; otherwise it is null and the UI shows "Ausente". Never
-- notes nor the proof. Exited employees are left out. At most 400 days per call.
-- ---------------------------------------------------------------------------
create or replace function public.absences_in_range(p_org uuid, p_from date, p_to date,
  p_department uuid default null)
returns table (
  absence_id uuid,
  employee_id uuid,
  employee_name text,
  department_id uuid,
  department_name text,
  start_on date,
  end_on date,
  half_day public.absence_half_day,
  type_id uuid,
  type_key text,
  type_name text,
  type_color text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_typed boolean;
begin
  perform private.require_access(p_org, array['calendar', 'absences']::public.app_module[], 'view');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  v_typed := private.can_access(p_org, 'absences', 'view');
  return query
  select a.id, e.id, e.full_name, d.id, d.name, a.start_on, a.end_on, a.half_day,
    case when v_typed then t.id end,
    case when v_typed then t.key end,
    case when v_typed then t.name end,
    case when v_typed then t.color end
  from public.absences a
  join public.employees e on e.organization_id = a.organization_id and e.id = a.employee_id
  join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
  join public.absence_types t on t.organization_id = a.organization_id and t.id = a.type_id
  where a.organization_id = p_org
    and a.cancelled_at is null
    and a.start_on <= p_to and a.end_on >= p_from
    and e.stage <> 'exited'
    and (p_department is null or e.department_id = p_department)
  order by a.start_on, e.full_name, a.id
  limit 5000;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.absence_types, public.absences, public.absence_balance_adjustments
  from public, anon, authenticated, service_role;
grant select on public.absence_types, public.absences, public.absence_balance_adjustments
  to authenticated, service_role;

revoke all on function
  private.seed_absence_types(uuid),
  private.organizations_seed_absence_types(),
  private.absences_same_org(),
  private.json_date(jsonb, text),
  private.absence_from_json(uuid, jsonb, uuid),
  private.absence_audit(public.absences)
  from public, anon, authenticated, service_role;

revoke all on function
  public.upsert_absence_type(uuid, uuid, jsonb, inet),
  public.archive_absence_type(uuid, uuid, boolean, inet),
  public.create_absence(uuid, jsonb, inet),
  public.update_absence(uuid, uuid, jsonb, integer, inet),
  public.cancel_absence(uuid, uuid, inet),
  public.attach_absence_proof(uuid, uuid, jsonb, text, inet),
  public.add_absence_balance_adjustment(uuid, uuid, integer, numeric, text, inet),
  public.absences_in_range(uuid, date, date, uuid)
  from public, anon, service_role;
grant execute on function
  public.upsert_absence_type(uuid, uuid, jsonb, inet),
  public.archive_absence_type(uuid, uuid, boolean, inet),
  public.create_absence(uuid, jsonb, inet),
  public.update_absence(uuid, uuid, jsonb, integer, inet),
  public.cancel_absence(uuid, uuid, inet),
  public.attach_absence_proof(uuid, uuid, jsonb, text, inet),
  public.add_absence_balance_adjustment(uuid, uuid, integer, numeric, text, inet),
  public.absences_in_range(uuid, date, date, uuid)
  to authenticated;

alter table public.absence_types enable row level security;
alter table public.absence_types force row level security;
alter table public.absences enable row level security;
alter table public.absences force row level security;
alter table public.absence_balance_adjustments enable row level security;
alter table public.absence_balance_adjustments force row level security;

create policy absence_types_select on public.absence_types for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view')));
create policy absences_select on public.absences for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view')));
create policy absence_balance_adjustments_select on public.absence_balance_adjustments for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view')));

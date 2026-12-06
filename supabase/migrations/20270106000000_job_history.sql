-- B19 part A: job history with an effective date (docs/plan/B19-legajo-timeline.md, decisions 1-9).
--
-- `employee_job_history` keeps one `baseline` row per employee (the 7 job fields, effective from
-- hire_date) plus delta rows (`change` from edits, `historical` loaded afterwards). The state on a
-- date D is, per field, the latest non-voided row with effective_from <= D that includes it
-- (order effective_from, seq), folded in TypeScript (src/lib/job-history/fold.ts).
-- Invariant: per field, the latest live row equals `employees` today.
-- Owner of `update_employee` since B19: whoever redefines it later copies this version in a
-- migration with a later timestamp (docs/plan/README.md, "Migraciones entre bloques").

create type public.job_history_kind as enum ('baseline', 'change', 'historical');
create type public.job_history_source as enum ('hire', 'backfill', 'seed', 'edit', 'manual');

create table public.employee_job_history (
  id uuid primary key default gen_random_uuid(),
  seq bigint generated always as identity unique,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  kind public.job_history_kind not null,
  source public.job_history_source not null,
  effective_from date not null,
  changed_fields text[] not null,
  position text check (length(position) <= 120),
  department_id uuid,
  location_id uuid,
  manager_id uuid,
  modality public.work_modality,
  contract_type public.contract_type,
  work_schedule public.work_schedule,
  reason text check (reason is null or length(trim(reason)) between 1 and 200),
  -- No FK to auth.users (decision 7): a set null would be an update the guard rejects.
  recorded_by uuid,
  recorded_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text check (void_reason is null or length(trim(void_reason)) between 1 and 200),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, department_id) references public.departments (organization_id, id),
  foreign key (organization_id, location_id) references public.locations (organization_id, id),
  -- No action (like employees.manager_id): a set null would be blocked by the guard.
  foreign key (organization_id, manager_id) references public.employees (organization_id, id),
  check ((kind = 'baseline' and source in ('hire', 'backfill', 'seed'))
      or (kind = 'change' and source in ('edit', 'seed'))
      or (kind = 'historical' and source in ('manual', 'seed'))),
  check (cardinality(changed_fields) >= 1 and changed_fields <@ array['position', 'department_id',
    'location_id', 'manager_id', 'modality', 'contract_type', 'work_schedule']),
  check (kind <> 'baseline' or changed_fields @> array['position', 'department_id', 'location_id',
    'manager_id', 'modality', 'contract_type', 'work_schedule']),
  check (manager_id is null or manager_id <> employee_id),
  check (not ('department_id' = any (changed_fields)) or department_id is not null),
  check (kind <> 'historical' or reason is not null),
  check ((voided_at is null) = (void_reason is null)),
  check (voided_at is not null or voided_by is null),
  check (kind <> 'baseline' or voided_at is null)
);
create unique index employee_job_history_one_baseline on public.employee_job_history (employee_id)
  where kind = 'baseline';
create index employee_job_history_emp_idx
  on public.employee_job_history (organization_id, employee_id, effective_from, seq);
create index employee_job_history_department_idx on public.employee_job_history (organization_id, department_id);
create index employee_job_history_location_idx on public.employee_job_history (organization_id, location_id);
create index employee_job_history_manager_idx on public.employee_job_history (organization_id, manager_id);

create trigger employee_job_history_forbid_org_change before update on public.employee_job_history
  for each row execute function private.forbid_org_change();

-- ---------------------------------------------------------------------------
-- Guard (decision 7): append-only. Only lets through
--   * voided_at / voided_by / void_reason from null to a value on non-baseline rows;
--   * effective_from and the values of the baseline with huma.job_history_internal = 'on';
--   * the delete cascade while the organization is being deleted.
-- ---------------------------------------------------------------------------
create or replace function private.job_history_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'employee_job_history is append-only' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.organizations o where o.id = old.organization_id) then
      return old;
    end if;
    raise exception 'employee_job_history is append-only' using errcode = '42501';
  end if;

  if new.id is distinct from old.id or new.seq is distinct from old.seq
     or new.employee_id is distinct from old.employee_id or new.kind is distinct from old.kind
     or new.source is distinct from old.source or new.changed_fields is distinct from old.changed_fields
     or new.reason is distinct from old.reason or new.recorded_by is distinct from old.recorded_by
     or new.recorded_at is distinct from old.recorded_at then
    raise exception 'employee_job_history is append-only' using errcode = '42501';
  end if;

  if old.kind = 'baseline' then
    if coalesce(current_setting('huma.job_history_internal', true), '') = 'on'
       and new.voided_at is null and new.voided_by is null and new.void_reason is null then
      return new;
    end if;
    raise exception 'employee_job_history is append-only' using errcode = '42501';
  end if;

  if old.voided_at is not null
     or new.voided_at is null
     or new.effective_from is distinct from old.effective_from
     or new.position is distinct from old.position
     or new.department_id is distinct from old.department_id
     or new.location_id is distinct from old.location_id
     or new.manager_id is distinct from old.manager_id
     or new.modality is distinct from old.modality
     or new.contract_type is distinct from old.contract_type
     or new.work_schedule is distinct from old.work_schedule then
    raise exception 'employee_job_history is append-only' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger employee_job_history_guard before update or delete on public.employee_job_history
  for each row execute function private.job_history_guard();
create trigger employee_job_history_no_truncate before truncate on public.employee_job_history
  for each statement execute function private.job_history_guard();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function private.can_view_job_history(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.can_access(org, 'records', 'view') or private.can_access(org, 'payroll', 'view');
$$;

-- Raises affects_current unless, for each of `fields`, the latest live row (effective_from <=
-- today) that includes it holds the same value as `employees` today (decisions 3, 6 and 7).
create or replace function private.job_history_assert_current(org uuid, employee uuid, fields text[])
returns void
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp jsonb;
  v_field text;
  v_row jsonb;
begin
  select to_jsonb(e) into v_emp from public.employees e where e.id = employee and e.organization_id = org;
  foreach v_field in array fields loop
    select to_jsonb(h) into v_row
    from public.employee_job_history h
    where h.organization_id = org and h.employee_id = employee and h.voided_at is null
      and v_field = any (h.changed_fields) and h.effective_from <= private.org_today(org)
    order by h.effective_from desc, h.seq desc
    limit 1;
    if v_row is null or (v_row -> v_field) is distinct from (v_emp -> v_field) then
      raise exception 'affects_current' using errcode = 'P0001';
    end if;
  end loop;
end;
$$;

-- One backfill baseline per employee without one (idempotent). Only the migration and pgTAP.
create or replace function private.job_history_backfill()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  insert into public.employee_job_history (organization_id, employee_id, kind, source, effective_from,
    changed_fields, position, department_id, location_id, manager_id, modality, contract_type, work_schedule)
  select e.organization_id, e.id, 'baseline', 'backfill', e.hire_date,
    array['position', 'department_id', 'location_id', 'manager_id', 'modality', 'contract_type', 'work_schedule'],
    e.position, e.department_id, e.location_id, e.manager_id, e.modality, e.contract_type, e.work_schedule
  from public.employees e
  where not exists (select 1 from public.employee_job_history h where h.employee_id = e.id and h.kind = 'baseline');
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers on employees (decision 4): cover every writer (RPCs, seed-demo, tests).
-- ---------------------------------------------------------------------------
create or replace function private.job_history_on_employee_insert()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.employee_job_history (organization_id, employee_id, kind, source, effective_from,
    changed_fields, position, department_id, location_id, manager_id, modality, contract_type, work_schedule,
    recorded_by)
  values (new.organization_id, new.id, 'baseline',
    case when private.is_trusted_caller() then 'seed' else 'hire' end::public.job_history_source,
    new.hire_date,
    array['position', 'department_id', 'location_id', 'manager_id', 'modality', 'contract_type', 'work_schedule'],
    new.position, new.department_id, new.location_id, new.manager_id, new.modality, new.contract_type,
    new.work_schedule, (select auth.uid()));
  return null;
end;
$$;

create or replace function private.job_history_on_employee_update()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_fields text[] := '{}'::text[];
  v_today date := private.org_today(new.organization_id);
  v_guc text := current_setting('huma.job_effective_on', true);
  v_trusted boolean := private.is_trusted_caller();
  v_has_deltas boolean;
  v_effective date;
begin
  if new.position is distinct from old.position then v_fields := v_fields || 'position'::text; end if;
  if new.department_id is distinct from old.department_id then v_fields := v_fields || 'department_id'::text; end if;
  if new.location_id is distinct from old.location_id then v_fields := v_fields || 'location_id'::text; end if;
  if new.manager_id is distinct from old.manager_id then v_fields := v_fields || 'manager_id'::text; end if;
  if new.modality is distinct from old.modality then v_fields := v_fields || 'modality'::text; end if;
  if new.contract_type is distinct from old.contract_type then v_fields := v_fields || 'contract_type'::text; end if;
  if new.work_schedule is distinct from old.work_schedule then v_fields := v_fields || 'work_schedule'::text; end if;

  if cardinality(v_fields) = 0 and new.hire_date is not distinct from old.hire_date then
    return null;
  end if;

  v_has_deltas := exists (
    select 1 from public.employee_job_history h
    where h.employee_id = new.id and h.kind <> 'baseline' and h.voided_at is null);

  perform set_config('huma.job_history_internal', 'on', true);

  if new.hire_date is distinct from old.hire_date then
    if exists (
      select 1 from public.employee_job_history h
      where h.employee_id = new.id and h.kind <> 'baseline' and h.voided_at is null
        and h.effective_from < new.hire_date) then
      perform set_config('huma.job_history_internal', '', true);
      raise exception 'job_history_before_hire' using errcode = '22023';
    end if;
    update public.employee_job_history set effective_from = new.hire_date
    where employee_id = new.id and kind = 'baseline';
  end if;

  if cardinality(v_fields) > 0 then
    if not v_has_deltas and (v_today < old.hire_date or v_today < new.hire_date or v_trusted) then
      -- Future hire or seed fix: correct the hire snapshot instead of adding a change.
      update public.employee_job_history set
        position = new.position, department_id = new.department_id, location_id = new.location_id,
        manager_id = new.manager_id, modality = new.modality, contract_type = new.contract_type,
        work_schedule = new.work_schedule
      where employee_id = new.id and kind = 'baseline';
    else
      v_effective := case when v_guc is null or v_guc = '' then v_today else v_guc::date end;
      if exists (
        select 1 from public.employee_job_history h
        where h.employee_id = new.id and h.voided_at is null
          and h.changed_fields && v_fields and h.effective_from > v_effective) then
        perform set_config('huma.job_history_internal', '', true);
        raise exception 'effective_before_last_change' using errcode = 'P0001';
      end if;
      insert into public.employee_job_history (organization_id, employee_id, kind, source, effective_from,
        changed_fields, position, department_id, location_id, manager_id, modality, contract_type,
        work_schedule, recorded_by)
      values (new.organization_id, new.id, 'change',
        case when v_trusted then 'seed' else 'edit' end::public.job_history_source,
        v_effective, v_fields,
        case when 'position' = any (v_fields) then new.position end,
        case when 'department_id' = any (v_fields) then new.department_id end,
        case when 'location_id' = any (v_fields) then new.location_id end,
        case when 'manager_id' = any (v_fields) then new.manager_id end,
        case when 'modality' = any (v_fields) then new.modality end,
        case when 'contract_type' = any (v_fields) then new.contract_type end,
        case when 'work_schedule' = any (v_fields) then new.work_schedule end,
        (select auth.uid()));
    end if;
  end if;

  perform set_config('huma.job_history_internal', '', true);
  return null;
end;
$$;

create trigger employees_job_history_insert after insert on public.employees
  for each row execute function private.job_history_on_employee_insert();
create trigger employees_job_history_update
  after update of position, department_id, location_id, manager_id, modality, contract_type, work_schedule,
    hire_date on public.employees
  for each row execute function private.job_history_on_employee_update();

-- ---------------------------------------------------------------------------
-- update_employee: copy of 20261205000000_people.sql plus effectiveOn (decision 5) and the
-- identity privacy rule for profile_updated (decision 9).
-- ---------------------------------------------------------------------------
-- p_patch keys (camelCase or snake_case): firstName, lastName, workEmail, position, departmentName,
-- country, city, managerId, modality, contractType, workSchedule, gender, genderOther, birthDate,
-- hireDate (hireDate only while stage is upcoming_hire or onboarding), effectiveOn (B19).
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
  v_effective date;
  v_effective_raw text;
  v_job_changed boolean;
  v_field text;
  v_from jsonb := '{}'::jsonb;
  v_to jsonb := '{}'::jsonb;
  v_fields text[] := '{}'::text[];
  v_event_fields text[] := '{}'::text[];
  v_identity boolean := false;
  v_country text;
  v_city text;
begin
  perform private.require_access(p_org, array['records', 'payroll']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'patch must be an object' using errcode = '22023';
  end if;
  v_effective_raw := coalesce(p_patch ->> 'effectiveOn', p_patch ->> 'effective_on');

  v_new := jsonb_populate_record(v_old, private.patch_to_columns(
    p_patch - 'departmentName' - 'department_name' - 'country' - 'city' - 'effectiveOn' - 'effective_on',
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

  v_today := private.org_today(p_org);
  v_effective := v_today;
  v_job_changed := v_new.position is distinct from v_old.position
    or v_new.department_id is distinct from v_old.department_id
    or v_new.location_id is distinct from v_old.location_id
    or v_new.manager_id is distinct from v_old.manager_id
    or v_new.modality is distinct from v_old.modality
    or v_new.contract_type is distinct from v_old.contract_type
    or v_new.work_schedule is distinct from v_old.work_schedule;
  -- Future hire: the edit corrects the hire snapshot (trigger), effectiveOn is ignored.
  if v_job_changed and v_today >= v_old.hire_date and v_today >= v_new.hire_date
     and v_effective_raw is not null then
    if v_effective_raw !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'invalid effectiveOn' using errcode = '22023';
    end if;
    begin
      v_effective := v_effective_raw::date;
    exception when others then
      raise exception 'invalid effectiveOn' using errcode = '22023';
    end;
    if v_effective > v_today or v_effective < v_new.hire_date then
      raise exception 'effectiveOn out of range' using errcode = '22023';
    end if;
    perform set_config('huma.job_effective_on', v_effective::text, true);
  end if;

  update public.employees set
    first_name = v_new.first_name, last_name = v_new.last_name, work_email = v_new.work_email,
    position = v_new.position, department_id = v_new.department_id, location_id = v_new.location_id,
    manager_id = v_new.manager_id, modality = v_new.modality, contract_type = v_new.contract_type,
    work_schedule = v_new.work_schedule, gender = v_new.gender, gender_other = v_new.gender_other,
    birth_date = v_new.birth_date, hire_date = v_new.hire_date
  where id = p_employee;
  perform set_config('huma.job_effective_on', '', true);

  if v_new.position is distinct from v_old.position then
    v_fields := array_append(v_fields, 'position');
    perform private.add_lifecycle_event(p_org, p_employee, 'position_changed', v_effective, v_old.stage, v_old.stage,
      jsonb_build_object('from', jsonb_build_object('position', v_old.position),
                         'to', jsonb_build_object('position', v_new.position)));
  end if;
  if v_new.department_id is distinct from v_old.department_id then
    v_fields := array_append(v_fields, 'department');
    perform private.add_lifecycle_event(p_org, p_employee, 'department_changed', v_effective, v_old.stage, v_old.stage,
      jsonb_build_object(
        'from', jsonb_build_object('department', (select d.name from public.departments d where d.id = v_old.department_id)),
        'to', jsonb_build_object('department', (select d.name from public.departments d where d.id = v_new.department_id))));
  end if;
  if v_new.location_id is distinct from v_old.location_id then
    v_fields := array_append(v_fields, 'location');
    perform private.add_lifecycle_event(p_org, p_employee, 'location_changed', v_effective, v_old.stage, v_old.stage,
      jsonb_build_object(
        'from', (select jsonb_build_object('country', l.country, 'city', l.city) from public.locations l where l.id = v_old.location_id),
        'to', (select jsonb_build_object('country', l.country, 'city', l.city) from public.locations l where l.id = v_new.location_id)));
  end if;
  if v_new.manager_id is distinct from v_old.manager_id then
    v_fields := array_append(v_fields, 'manager');
    perform private.add_lifecycle_event(p_org, p_employee, 'manager_changed', v_effective, v_old.stage, v_old.stage,
      jsonb_build_object('from', jsonb_build_object('managerId', v_old.manager_id),
                         'to', jsonb_build_object('managerId', v_new.manager_id)));
  end if;

  -- Decision 9: identity fields leave neither values nor field names in the event.
  foreach v_field in array array['first_name', 'last_name', 'work_email', 'modality', 'contract_type',
    'work_schedule', 'gender', 'gender_other', 'birth_date', 'hire_date'] loop
    if v_new_j -> v_field is distinct from v_old_j -> v_field then
      v_fields := array_append(v_fields, v_field);
      if v_field in ('first_name', 'last_name', 'work_email', 'gender', 'gender_other', 'birth_date') then
        v_identity := true;
      else
        v_event_fields := array_append(v_event_fields, v_field);
        v_from := v_from || jsonb_build_object(v_field, v_old_j -> v_field);
        v_to := v_to || jsonb_build_object(v_field, v_new_j -> v_field);
      end if;
    end if;
  end loop;
  if v_identity then
    v_event_fields := array_append(v_event_fields, 'identity');
  end if;
  if cardinality(v_event_fields) > 0 then
    perform private.add_lifecycle_event(p_org, p_employee, 'profile_updated', v_today, v_old.stage, v_old.stage,
      jsonb_build_object('from', v_from, 'to', v_to, 'fields', to_jsonb(v_event_fields)));
  end if;

  perform private.write_audit(p_org, 'employee.updated', 'employee', p_employee::text,
    jsonb_build_object('fields', to_jsonb(v_fields)), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Loading earlier history (decision 6) and voiding (decision 7).
-- ---------------------------------------------------------------------------
-- p_entry = {effectiveOn, reason, position?, departmentId?, locationId?, managerId?, modality?,
-- contractType?, workSchedule?}. Present keys are the changed fields (null clears the value).
create or replace function public.add_job_history_entry(p_org uuid, p_employee uuid, p_entry jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_key text;
  v_raw text;
  v_effective date;
  v_reason text;
  v_fields text[] := '{}'::text[];
  v_department uuid;
  v_location uuid;
  v_manager uuid;
  v_id uuid;
begin
  perform private.require_access(p_org, array['records', 'payroll']::public.app_module[], 'edit');
  v_emp := private.lock_employee(p_org, p_employee);
  if p_entry is null or jsonb_typeof(p_entry) <> 'object' then
    raise exception 'entry must be an object' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_entry) loop
    if v_key not in ('effectiveOn', 'reason', 'position', 'departmentId', 'locationId', 'managerId',
                     'modality', 'contractType', 'workSchedule') then
      raise exception 'unknown key %', v_key using errcode = '22023';
    end if;
  end loop;

  v_raw := p_entry ->> 'effectiveOn';
  if v_raw is null or v_raw !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'invalid effectiveOn' using errcode = '22023';
  end if;
  begin
    v_effective := v_raw::date;
  exception when others then
    raise exception 'invalid effectiveOn' using errcode = '22023';
  end;
  if v_effective < v_emp.hire_date or v_effective >= private.org_today(p_org) then
    raise exception 'effectiveOn out of range' using errcode = '22023';
  end if;
  v_reason := trim(p_entry ->> 'reason');
  if v_reason is null or length(v_reason) not between 1 and 200 then
    raise exception 'invalid reason' using errcode = '22023';
  end if;

  if p_entry ? 'position' then v_fields := v_fields || 'position'::text; end if;
  if p_entry ? 'departmentId' then
    v_fields := v_fields || 'department_id'::text;
    v_department := (p_entry ->> 'departmentId')::uuid;
    if v_department is null or not exists (
      select 1 from public.departments d where d.id = v_department and d.organization_id = p_org) then
      raise exception 'invalid department' using errcode = '22023';
    end if;
  end if;
  if p_entry ? 'locationId' then
    v_fields := v_fields || 'location_id'::text;
    v_location := (p_entry ->> 'locationId')::uuid;
    if v_location is not null and not exists (
      select 1 from public.locations l where l.id = v_location and l.organization_id = p_org) then
      raise exception 'invalid location' using errcode = '22023';
    end if;
  end if;
  if p_entry ? 'managerId' then
    v_fields := v_fields || 'manager_id'::text;
    v_manager := (p_entry ->> 'managerId')::uuid;
    if v_manager is not null and (v_manager = p_employee or not exists (
      select 1 from public.employees e where e.id = v_manager and e.organization_id = p_org)) then
      raise exception 'invalid manager' using errcode = '22023';
    end if;
  end if;
  if p_entry ? 'modality' then v_fields := v_fields || 'modality'::text; end if;
  if p_entry ? 'contractType' then v_fields := v_fields || 'contract_type'::text; end if;
  if p_entry ? 'workSchedule' then v_fields := v_fields || 'work_schedule'::text; end if;
  if cardinality(v_fields) = 0 then
    raise exception 'no fields' using errcode = '22023';
  end if;

  insert into public.employee_job_history (organization_id, employee_id, kind, source, effective_from,
    changed_fields, position, department_id, location_id, manager_id, modality, contract_type, work_schedule,
    reason, recorded_by)
  values (p_org, p_employee, 'historical',
    case when private.is_trusted_caller() then 'seed' else 'manual' end::public.job_history_source,
    v_effective, v_fields,
    nullif(trim(p_entry ->> 'position'), ''), v_department, v_location, v_manager,
    (p_entry ->> 'modality')::public.work_modality,
    (p_entry ->> 'contractType')::public.contract_type,
    (p_entry ->> 'workSchedule')::public.work_schedule,
    v_reason, (select auth.uid()))
  returning id into v_id;

  perform private.job_history_assert_current(p_org, p_employee, v_fields);

  perform private.write_audit(p_org, 'employee_job_history.added', 'employee', p_employee::text,
    jsonb_build_object('employeeId', p_employee, 'entryId', v_id, 'effectiveOn', v_effective,
      'fields', to_jsonb(v_fields)), p_ip);
  return v_id;
end;
$$;

create or replace function public.void_job_history_entry(p_org uuid, p_entry_id uuid, p_reason text, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row public.employee_job_history;
  v_reason text := trim(p_reason);
begin
  perform private.require_access(p_org, array['records', 'payroll']::public.app_module[], 'edit');
  select * into v_row from public.employee_job_history h where h.id = p_entry_id and h.organization_id = p_org;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.lock_employee(p_org, v_row.employee_id);
  select * into v_row from public.employee_job_history h where h.id = p_entry_id for update;
  if v_row.kind = 'baseline' then
    raise exception 'affects_current' using errcode = 'P0001';
  end if;
  if v_row.voided_at is not null then
    raise exception 'already_voided' using errcode = 'P0001';
  end if;
  if v_reason is null or length(v_reason) not between 1 and 200 then
    raise exception 'invalid reason' using errcode = '22023';
  end if;

  update public.employee_job_history set voided_at = now(), voided_by = (select auth.uid()), void_reason = v_reason
  where id = p_entry_id;

  perform private.job_history_assert_current(p_org, v_row.employee_id, v_row.changed_fields);

  perform private.write_audit(p_org, 'employee_job_history.voided', 'employee', v_row.employee_id::text,
    jsonb_build_object('employeeId', v_row.employee_id, 'entryId', p_entry_id,
      'fields', to_jsonb(v_row.changed_fields)), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Backfill (decision 4): one baseline per existing employee with the current values.
-- ---------------------------------------------------------------------------
select private.job_history_backfill();

-- ---------------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------------
alter table public.employee_job_history enable row level security;
alter table public.employee_job_history force row level security;
create policy employee_job_history_select on public.employee_job_history for select to authenticated
  using (private.can_view_job_history(organization_id));

revoke all on public.employee_job_history from public, anon, authenticated, service_role;
revoke all on sequence public.employee_job_history_seq_seq from public, anon, authenticated;
grant select on public.employee_job_history to authenticated;
-- Append-only, like employment_lifecycle_events: the demo seed inserts history directly.
grant select, insert on public.employee_job_history to service_role;

revoke all on function
  private.job_history_guard(),
  private.job_history_on_employee_insert(),
  private.job_history_on_employee_update(),
  private.job_history_backfill(),
  private.job_history_assert_current(uuid, uuid, text[]),
  private.can_view_job_history(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.can_view_job_history(uuid) to authenticated, service_role;

revoke all on function
  public.add_job_history_entry(uuid, uuid, jsonb, inet),
  public.void_job_history_entry(uuid, uuid, text, inet)
  from public, anon;
grant execute on function
  public.add_job_history_entry(uuid, uuid, jsonb, inet),
  public.void_job_history_entry(uuid, uuid, text, inet)
  to authenticated;

-- B17 part B: labor agreements (convenios) and vacation policies (docs/plan/B17-feriados-convenios.md,
-- decisions 11 to 27; contract in docs/B17-DESIGN.md).
--
-- * labor_agreements: one entity per company for the law (LCT), collective agreements and own
--   policies, created from code templates and copied into the base (editable).
-- * Assignment precedence: employee (with history) -> department -> location -> organization.
-- * Every company gets the LCT agreement (14/21/28/35 calendar days) as its default, so nobody's
--   numbers change on day one (decision 17).
-- * absence_types.counts_as_worked (art. 152) and absence_balance_adjustments.kind (decision 18).
-- * Same security pattern as B13: forced RLS with select policies only; writes through security
--   definer RPCs (permission first, row inside the company, write, audit_log); notes never go to
--   audit_log. Union membership is sensitive data (Ley 25.326) and is never stored.

create type public.labor_agreement_kind as enum ('law', 'cct', 'company');
create type public.labor_agreement_scope as enum ('organization', 'location', 'department');
create type public.vacation_start_rule as enum ('any', 'monday');

-- ---------------------------------------------------------------------------
-- Validation helpers
-- ---------------------------------------------------------------------------
-- 'MM-DD' of a non-leap year (02-29 is rejected: it does not exist every year).
create or replace function private.valid_month_day(p text)
returns boolean
language plpgsql immutable set search_path = ''
as $$
begin
  if p is null or p !~ '^\d{2}-\d{2}$' or p = '02-29' then
    return false;
  end if;
  perform make_date(2001, substr(p, 1, 2)::int, substr(p, 4, 2)::int);
  return true;
exception when others then
  return false;
end;
$$;

-- 1..10 tiers {minYears, days, unit}: minYears 0..60 strictly ascending starting at 0, days
-- 0.5..60 in steps of 0.5, unit calendar | business.
create or replace function private.valid_vacation_tiers(p jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  t jsonb;
  v_prev int := -1;
  v_years numeric;
  v_days numeric;
  i int := 0;
begin
  if p is null or jsonb_typeof(p) <> 'array' or jsonb_array_length(p) not between 1 and 10 then
    return false;
  end if;
  for t in select value from jsonb_array_elements(p) loop
    if jsonb_typeof(t) <> 'object'
       or exists (select 1 from jsonb_object_keys(t) k where k not in ('minYears', 'days', 'unit'))
       or jsonb_typeof(t -> 'minYears') <> 'number' or jsonb_typeof(t -> 'days') <> 'number'
       or coalesce(t ->> 'unit', '') not in ('calendar', 'business') then
      return false;
    end if;
    v_years := (t ->> 'minYears')::numeric;
    v_days := (t ->> 'days')::numeric;
    if v_years <> trunc(v_years) or v_years not between 0 and 60 or v_years <= v_prev
       or (i = 0 and v_years <> 0)
       or v_days not between 0.5 and 60 or v_days * 2 <> trunc(v_days * 2) then
      return false;
    end if;
    v_prev := v_years::int;
    i := i + 1;
  end loop;
  return true;
end;
$$;

-- ISO weekdays 1..7, unique, 1..7 elements.
create or replace function private.valid_weekdays(p smallint[])
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null and cardinality(p) between 1 and 7
    and (select bool_and(d between 1 and 7) and count(distinct d) = count(*) from unnest(p) d);
$$;

-- Read access to agreements: absences, payroll or records view. Used by the select policies, so
-- (like private.can_access) it is executable by authenticated.
create or replace function private.can_read_labor_agreements(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.can_access(org, 'absences', 'view') or private.can_access(org, 'payroll', 'view')
    or private.can_access(org, 'records', 'view');
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.labor_agreements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind public.labor_agreement_kind not null,
  name text not null check (length(trim(name)) between 1 and 120),
  code text check (code is null or length(code) between 1 and 30),
  template_key text check (template_key is null or template_key ~ '^[a-z0-9_]{1,40}$'),
  country_code text not null default 'AR' check (country_code ~ '^[A-Z]{2}$'),
  tiers jsonb not null check (private.valid_vacation_tiers(tiers)),
  seniority_cutoff text not null default '12-31' check (private.valid_month_day(seniority_cutoff)),
  proportional_divisor smallint default 20 check (proportional_divisor is null or proportional_divisor between 1 and 60),
  start_rule public.vacation_start_rule not null default 'monday',
  notice_days smallint not null default 30 check (notice_days between 0 and 180),
  window_start text not null default '10-01' check (private.valid_month_day(window_start)),
  window_end text not null default '04-30' check (private.valid_month_day(window_end)),
  min_fraction_days smallint not null default 7 check (min_fraction_days between 0 and 60),
  expires boolean not null default true,
  expiry_month_day text not null default '05-31' check (private.valid_month_day(expiry_month_day)),
  carryover_max_ratio numeric(5, 4) not null default 0.3333 check (carryover_max_ratio between 0 and 1),
  business_weekdays smallint[] not null default '{1,2,3,4,5}' check (private.valid_weekdays(business_weekdays)),
  non_working_days_off boolean,
  notes text check (notes is null or length(notes) <= 1000),
  version integer not null default 1,
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create unique index labor_agreements_org_name_key on public.labor_agreements (organization_id, lower(name));
create index labor_agreements_created_by_idx on public.labor_agreements (created_by);
create index labor_agreements_updated_by_idx on public.labor_agreements (updated_by);

create table public.labor_agreement_days (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  agreement_id uuid not null,
  on_date date not null check (on_date between '2000-01-01' and '2100-12-31'),
  name text not null check (length(trim(name)) between 1 and 120),
  kind public.holiday_kind not null default 'holiday',
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, agreement_id) references public.labor_agreements (organization_id, id) on delete cascade,
  unique (organization_id, agreement_id, on_date)
);
create index labor_agreement_days_org_date_idx on public.labor_agreement_days (organization_id, on_date);
create index labor_agreement_days_created_by_idx on public.labor_agreement_days (created_by);

create table public.employee_labor_agreements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  -- null = back to the default (department, location or company).
  agreement_id uuid,
  effective_from date not null check (effective_from between '2000-01-01' and '2100-12-31'),
  -- Agreement category (e.g. "Administrativo B"). Never union membership (decision 26).
  category text check (category is null or length(trim(category)) between 1 and 60),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, agreement_id) references public.labor_agreements (organization_id, id),
  unique (organization_id, employee_id, effective_from)
);
create index employee_labor_agreements_agreement_idx on public.employee_labor_agreements (organization_id, agreement_id);
create index employee_labor_agreements_created_by_idx on public.employee_labor_agreements (created_by);

create table public.labor_agreement_defaults (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  scope public.labor_agreement_scope not null,
  location_id uuid,
  department_id uuid,
  agreement_id uuid not null,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (organization_id, location_id) references public.locations (organization_id, id) on delete cascade,
  foreign key (organization_id, department_id) references public.departments (organization_id, id) on delete cascade,
  foreign key (organization_id, agreement_id) references public.labor_agreements (organization_id, id),
  constraint labor_agreement_defaults_target check (
    (scope = 'organization' and location_id is null and department_id is null)
    or (scope = 'location' and location_id is not null and department_id is null)
    or (scope = 'department' and department_id is not null and location_id is null))
);
create unique index labor_agreement_defaults_target_key on public.labor_agreement_defaults
  (organization_id, scope, coalesce(location_id, department_id, '00000000-0000-0000-0000-000000000000'));
create index labor_agreement_defaults_agreement_idx on public.labor_agreement_defaults (organization_id, agreement_id);
create index labor_agreement_defaults_location_idx on public.labor_agreement_defaults (organization_id, location_id);
create index labor_agreement_defaults_department_idx on public.labor_agreement_defaults (organization_id, department_id);
create index labor_agreement_defaults_updated_by_idx on public.labor_agreement_defaults (updated_by);

create trigger labor_agreements_updated_at before update on public.labor_agreements
  for each row execute function private.set_updated_at();
create trigger labor_agreement_defaults_updated_at before update on public.labor_agreement_defaults
  for each row execute function private.set_updated_at();
create trigger labor_agreements_same_org before update on public.labor_agreements
  for each row execute function private.absences_same_org();
create trigger labor_agreement_days_same_org before update on public.labor_agreement_days
  for each row execute function private.absences_same_org();
create trigger employee_labor_agreements_same_org before update on public.employee_labor_agreements
  for each row execute function private.absences_same_org();
create trigger labor_agreement_defaults_same_org before update on public.labor_agreement_defaults
  for each row execute function private.absences_same_org();

alter table public.absence_types add column counts_as_worked boolean not null default true;

alter table public.absence_balance_adjustments
  add column kind text not null default 'opening' check (kind in ('correction', 'carryover', 'opening'));
alter table public.absence_balance_adjustments alter column kind set default 'correction';

-- Audit metadata of an agreement: never notes.
create or replace function private.labor_agreement_audit(v public.labor_agreements)
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('name', v.name, 'kind', v.kind, 'code', v.code, 'templateKey', v.template_key,
    'tiers', v.tiers, 'version', v.version, 'archived', v.archived_at is not null);
$$;

-- ---------------------------------------------------------------------------
-- Seed: LCT agreement as the company default (decision 17)
-- ---------------------------------------------------------------------------
create or replace function private.seed_default_labor_agreement(p_org uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  if exists (select 1 from public.labor_agreement_defaults d where d.organization_id = p_org and d.scope = 'organization') then
    return;
  end if;
  insert into public.labor_agreements (organization_id, kind, name, code, template_key, tiers, notes)
  values (p_org, 'law', 'Ley de Contrato de Trabajo (régimen general)', 'LCT', 'ar_lct',
    '[{"minYears":0,"days":14,"unit":"calendar"},{"minYears":5,"days":21,"unit":"calendar"},'
    '{"minYears":10,"days":28,"unit":"calendar"},{"minYears":20,"days":35,"unit":"calendar"}]'::jsonb,
    'LCT arts. 150 a 157 y 164; art. 154 según Ley 27.802.')
  on conflict do nothing
  returning id into v_id;
  if v_id is null then
    select a.id into v_id from public.labor_agreements a
    where a.organization_id = p_org and lower(a.name) = lower('Ley de Contrato de Trabajo (régimen general)');
  end if;
  insert into public.labor_agreement_defaults (organization_id, scope, agreement_id)
  values (p_org, 'organization', v_id)
  on conflict do nothing;
end;
$$;

create or replace function private.organizations_seed_labor_agreement()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.seed_default_labor_agreement(new.id);
  return new;
end;
$$;
create trigger organizations_seed_labor_agreement after insert on public.organizations
  for each row execute function private.organizations_seed_labor_agreement();

select private.seed_default_labor_agreement(o.id) from public.organizations o;

-- ---------------------------------------------------------------------------
-- Resolution (decision 13) and days off with agreements (decision 24)
-- ---------------------------------------------------------------------------
-- Agreement of an employee on a date: the latest assignment with effective_from <= p_on (unless it
-- points back to the default), then department, location and company defaults. Another company's
-- employee returns null.
create or replace function private.employee_agreement(p_org uuid, p_employee uuid, p_on date)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select a.agreement_id from public.employee_labor_agreements a
     where a.organization_id = p_org and a.employee_id = e.id and a.effective_from <= p_on
     order by a.effective_from desc limit 1),
    (select d.agreement_id from public.labor_agreement_defaults d
     where d.organization_id = p_org and d.scope = 'department' and d.department_id = e.department_id),
    (select d.agreement_id from public.labor_agreement_defaults d
     where d.organization_id = p_org and d.scope = 'location' and d.location_id = e.location_id),
    (select d.agreement_id from public.labor_agreement_defaults d
     where d.organization_id = p_org and d.scope = 'organization'))
  from public.employees e
  where e.organization_id = p_org and e.id = p_employee;
$$;

-- Same as T3 plus the agreement days and non_working_days_off, each date with the agreement in
-- force on that date (resolved per candidate date, not per calendar day).
create or replace function private.employee_days_off(p_org uuid, p_employee uuid, p_from date, p_to date)
returns table (on_date date, kind public.holiday_kind, scope text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_emp public.employees;
  v_default uuid;
  v_country text;
  v_sub text;
  v_observe boolean;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from + 1 > 2200 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  select * into v_emp from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found then
    return;
  end if;
  select coalesce(
    (select d.agreement_id from public.labor_agreement_defaults d
     where d.organization_id = p_org and d.scope = 'department' and d.department_id = v_emp.department_id),
    (select d.agreement_id from public.labor_agreement_defaults d
     where d.organization_id = p_org and d.scope = 'location' and d.location_id = v_emp.location_id),
    (select d.agreement_id from public.labor_agreement_defaults d
     where d.organization_id = p_org and d.scope = 'organization'))
    into v_default;
  select r.country_code, r.subdivision_code into v_country, v_sub
  from private.location_region(p_org, v_emp.location_id) r;
  select coalesce((select s.observe_non_working from public.org_time_off_settings s where s.organization_id = p_org), true)
    into v_observe;

  return query
  with cand as (
    select h.on_date, h.kind, case when h.subdivision_code is null then 1 else 2 end as rank,
      null::uuid as agreement_id, o.observed
    from public.holidays h
    left join public.org_holiday_overrides o on o.organization_id = p_org and o.holiday_id = h.id
    where h.country_code = v_country
      and (h.subdivision_code is null or h.subdivision_code = v_sub)
      and h.on_date between p_from and p_to
    union all
    select oh.on_date, oh.kind, 3, null::uuid, null::boolean
    from public.org_holidays oh
    where oh.organization_id = p_org
      and (oh.location_id is null or oh.location_id = v_emp.location_id)
      and oh.on_date between p_from and p_to
    union all
    select ld.on_date, ld.kind, 4, ld.agreement_id, null::boolean
    from public.labor_agreement_days ld
    where ld.organization_id = p_org and ld.on_date between p_from and p_to
  ), with_agreement as (
    select c.*, coalesce(
      (select a.agreement_id from public.employee_labor_agreements a
       where a.organization_id = p_org and a.employee_id = p_employee and a.effective_from <= c.on_date
       order by a.effective_from desc limit 1),
      v_default) as in_force
    from cand c
  ), kept as (
    select w.on_date, w.kind, w.rank
    from with_agreement w
    left join public.labor_agreements la on la.organization_id = p_org and la.id = w.in_force
    where case
      when w.rank in (1, 2) then w.kind = 'holiday' or coalesce(la.non_working_days_off, w.observed, v_observe)
      when w.rank = 3 then true
      else w.agreement_id = w.in_force
    end
  ), ranked as (
    select k.on_date, k.kind, k.rank,
      row_number() over (partition by k.on_date order by (k.kind = 'holiday') desc, k.rank) as rn
    from kept k
  )
  select r.on_date, r.kind,
    case r.rank when 1 then 'national' when 2 then 'subdivision' when 3 then 'company' else 'agreement' end
  from ranked r
  where r.rn = 1
  order by r.on_date;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs: agreements
-- ---------------------------------------------------------------------------
-- p_id null creates; returns {id, version}. A stale p_version raises P0001 stale_version.
-- Keys (camelCase, all optional on update): name, code, kind, templateKey, notes, countryCode,
-- tiers, seniorityCutoff, proportionalDivisor, startRule, noticeDays, windowStart, windowEnd,
-- minFractionDays, expires, expiryMonthDay, carryoverMaxRatio, businessWeekdays, nonWorkingDaysOff.
create or replace function public.upsert_labor_agreement(p_org uuid, p_id uuid, p_agreement jsonb,
  p_version integer, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.labor_agreements;
  v_old public.labor_agreements;
  p jsonb := p_agreement;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if p is null or jsonb_typeof(p) <> 'object' or pg_column_size(p) > 16384 then
    raise exception 'invalid agreement' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p) k where k not in ('name', 'code', 'kind', 'templateKey', 'notes',
      'countryCode', 'tiers', 'seniorityCutoff', 'proportionalDivisor', 'startRule', 'noticeDays', 'windowStart',
      'windowEnd', 'minFractionDays', 'expires', 'expiryMonthDay', 'carryoverMaxRatio', 'businessWeekdays',
      'nonWorkingDaysOff')) then
    raise exception 'unknown agreement key' using errcode = '22023';
  end if;

  if p_id is null then
    v.organization_id := p_org;
    v.kind := 'company';
    v.country_code := 'AR';
    v.seniority_cutoff := '12-31';
    v.proportional_divisor := 20;
    v.start_rule := 'monday';
    v.notice_days := 30;
    v.window_start := '10-01';
    v.window_end := '04-30';
    v.min_fraction_days := 7;
    v.expires := true;
    v.expiry_month_day := '05-31';
    v.carryover_max_ratio := 0.3333;
    v.business_weekdays := '{1,2,3,4,5}';
  else
    select * into v_old from public.labor_agreements a where a.organization_id = p_org and a.id = p_id for update;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if p_version is distinct from v_old.version then
      raise exception 'stale_version' using errcode = 'P0001';
    end if;
    v := v_old;
  end if;

  begin
    if p ? 'name' then v.name := nullif(trim(p ->> 'name'), ''); end if;
    if p ? 'code' then v.code := nullif(trim(p ->> 'code'), ''); end if;
    if p ? 'kind' then v.kind := (p ->> 'kind')::public.labor_agreement_kind; end if;
    if p ? 'templateKey' then v.template_key := nullif(p ->> 'templateKey', ''); end if;
    if p ? 'notes' then v.notes := nullif(trim(p ->> 'notes'), ''); end if;
    if p ? 'countryCode' then v.country_code := p ->> 'countryCode'; end if;
    if p ? 'tiers' then v.tiers := p -> 'tiers'; end if;
    if p ? 'seniorityCutoff' then v.seniority_cutoff := p ->> 'seniorityCutoff'; end if;
    if p ? 'proportionalDivisor' then v.proportional_divisor := (p ->> 'proportionalDivisor')::smallint; end if;
    if p ? 'startRule' then v.start_rule := (p ->> 'startRule')::public.vacation_start_rule; end if;
    if p ? 'noticeDays' then v.notice_days := (p ->> 'noticeDays')::smallint; end if;
    if p ? 'windowStart' then v.window_start := p ->> 'windowStart'; end if;
    if p ? 'windowEnd' then v.window_end := p ->> 'windowEnd'; end if;
    if p ? 'minFractionDays' then v.min_fraction_days := (p ->> 'minFractionDays')::smallint; end if;
    if p ? 'expires' then v.expires := (p ->> 'expires')::boolean; end if;
    if p ? 'expiryMonthDay' then v.expiry_month_day := p ->> 'expiryMonthDay'; end if;
    if p ? 'carryoverMaxRatio' then v.carryover_max_ratio := (p ->> 'carryoverMaxRatio')::numeric; end if;
    if p ? 'businessWeekdays' then
      if jsonb_typeof(p -> 'businessWeekdays') <> 'array' or jsonb_array_length(p -> 'businessWeekdays') > 7 then
        raise exception 'invalid weekdays' using errcode = '22023';
      end if;
      v.business_weekdays := array(select (x #>> '{}')::smallint from jsonb_array_elements(p -> 'businessWeekdays') x);
    end if;
    if p ? 'nonWorkingDaysOff' then
      v.non_working_days_off := case when jsonb_typeof(p -> 'nonWorkingDaysOff') = 'null' then null
                                     else (p ->> 'nonWorkingDaysOff')::boolean end;
    end if;
  exception when invalid_text_representation or numeric_value_out_of_range or invalid_parameter_value then
    raise exception 'invalid agreement' using errcode = '22023';
  end;

  if v.name is null or length(v.name) > 120 or (v.code is not null and length(v.code) > 30)
     or (v.template_key is not null and v.template_key !~ '^[a-z0-9_]{1,40}$')
     or (v.notes is not null and length(v.notes) > 1000)
     or v.country_code is null or v.country_code !~ '^[A-Z]{2}$'
     or not private.valid_vacation_tiers(v.tiers)
     or not private.valid_month_day(v.seniority_cutoff) or not private.valid_month_day(v.window_start)
     or not private.valid_month_day(v.window_end) or not private.valid_month_day(v.expiry_month_day)
     or (v.proportional_divisor is not null and v.proportional_divisor not between 1 and 60)
     or v.notice_days is null or v.notice_days not between 0 and 180
     or v.min_fraction_days is null or v.min_fraction_days not between 0 and 60
     or v.expires is null or v.carryover_max_ratio is null or v.carryover_max_ratio not between 0 and 1
     or not private.valid_weekdays(v.business_weekdays) then
    raise exception 'invalid agreement' using errcode = '22023';
  end if;

  begin
    if p_id is null then
      if (select count(*) from public.labor_agreements a where a.organization_id = p_org) >= 50 then
        raise exception 'too many agreements' using errcode = '22023';
      end if;
      insert into public.labor_agreements (organization_id, kind, name, code, template_key, country_code, tiers,
        seniority_cutoff, proportional_divisor, start_rule, notice_days, window_start, window_end,
        min_fraction_days, expires, expiry_month_day, carryover_max_ratio, business_weekdays,
        non_working_days_off, notes, created_by, updated_by)
      values (p_org, v.kind, v.name, v.code, v.template_key, v.country_code, v.tiers, v.seniority_cutoff,
        v.proportional_divisor, v.start_rule, v.notice_days, v.window_start, v.window_end, v.min_fraction_days,
        v.expires, v.expiry_month_day, v.carryover_max_ratio, v.business_weekdays, v.non_working_days_off,
        v.notes, (select auth.uid()), (select auth.uid()))
      returning * into v;
      perform private.write_audit(p_org, 'labor_agreement.created', 'labor_agreement', v.id::text,
        private.labor_agreement_audit(v), p_ip);
    else
      update public.labor_agreements a
         set kind = v.kind, name = v.name, code = v.code, template_key = v.template_key,
             country_code = v.country_code, tiers = v.tiers, seniority_cutoff = v.seniority_cutoff,
             proportional_divisor = v.proportional_divisor, start_rule = v.start_rule,
             notice_days = v.notice_days, window_start = v.window_start, window_end = v.window_end,
             min_fraction_days = v.min_fraction_days, expires = v.expires, expiry_month_day = v.expiry_month_day,
             carryover_max_ratio = v.carryover_max_ratio, business_weekdays = v.business_weekdays,
             non_working_days_off = v.non_working_days_off, notes = v.notes, version = a.version + 1,
             updated_by = (select auth.uid())
       where a.organization_id = p_org and a.id = p_id
      returning * into v;
      perform private.write_audit(p_org, 'labor_agreement.updated', 'labor_agreement', v.id::text,
        jsonb_build_object('before', private.labor_agreement_audit(v_old), 'after', private.labor_agreement_audit(v)),
        p_ip);
    end if;
  exception when unique_violation then
    raise exception 'agreement_name_taken' using errcode = '23505';
  end;
  return jsonb_build_object('id', v.id, 'version', v.version);
end;
$$;

-- Archive (or restore). An agreement in use (a default, or the current or a future assignment of
-- an employee who is not exited) cannot be archived: P0001 agreement_in_use.
create or replace function public.archive_labor_agreement(p_org uuid, p_id uuid, p_archived boolean,
  p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.labor_agreements;
  v_archive boolean := coalesce(p_archived, true);
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  select * into v from public.labor_agreements a where a.organization_id = p_org and a.id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_archive and (
    exists (select 1 from public.labor_agreement_defaults d where d.organization_id = p_org and d.agreement_id = p_id)
    or exists (
      select 1 from public.employee_labor_agreements a
      join public.employees e on e.organization_id = a.organization_id and e.id = a.employee_id
      where a.organization_id = p_org and a.agreement_id = p_id and e.stage <> 'exited'
        and (a.effective_from > private.org_today(p_org)
             or a.effective_from = (select max(b.effective_from) from public.employee_labor_agreements b
                                    where b.organization_id = p_org and b.employee_id = a.employee_id
                                      and b.effective_from <= private.org_today(p_org))))
  ) then
    raise exception 'agreement_in_use' using errcode = 'P0001';
  end if;
  update public.labor_agreements a
     set archived_at = case when v_archive then coalesce(a.archived_at, now()) else null end,
         version = a.version + 1, updated_by = (select auth.uid())
   where a.organization_id = p_org and a.id = p_id;
  perform private.write_audit(p_org,
    case when v_archive then 'labor_agreement.archived' else 'labor_agreement.restored' end,
    'labor_agreement', p_id::text, jsonb_build_object('name', v.name), p_ip);
end;
$$;

-- Replaces the agreement days of one year: p_days = [{onDate, name, kind?}], at most 20, all in p_year.
create or replace function public.save_labor_agreement_days(p_org uuid, p_agreement uuid, p_year integer,
  p_days jsonb, p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  d jsonb;
  v_date date;
  v_name text;
  v_kind text;
  v_count int := 0;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if not exists (select 1 from public.labor_agreements a where a.organization_id = p_org and a.id = p_agreement) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_year is null or p_year not between 2000 and 2100 or p_days is null or jsonb_typeof(p_days) <> 'array'
     or jsonb_array_length(p_days) > 20 then
    raise exception 'invalid days' using errcode = '22023';
  end if;
  perform 1 from public.labor_agreements a where a.organization_id = p_org and a.id = p_agreement for update;
  delete from public.labor_agreement_days ld
   where ld.organization_id = p_org and ld.agreement_id = p_agreement
     and ld.on_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31);
  for d in select value from jsonb_array_elements(p_days) loop
    if jsonb_typeof(d) <> 'object'
       or exists (select 1 from jsonb_object_keys(d) k where k not in ('onDate', 'name', 'kind')) then
      raise exception 'invalid days' using errcode = '22023';
    end if;
    v_date := private.json_date(d, 'onDate');
    v_name := nullif(trim(d ->> 'name'), '');
    v_kind := coalesce(d ->> 'kind', 'holiday');
    if v_date is null or extract(year from v_date) <> p_year or v_name is null or length(v_name) > 120
       or v_kind not in ('holiday', 'non_working') then
      raise exception 'invalid days' using errcode = '22023';
    end if;
    begin
      insert into public.labor_agreement_days (organization_id, agreement_id, on_date, name, kind, created_by)
      values (p_org, p_agreement, v_date, v_name, v_kind::public.holiday_kind, (select auth.uid()));
    exception when unique_violation then
      raise exception 'duplicate date' using errcode = '22023';
    end;
    v_count := v_count + 1;
  end loop;
  perform private.write_audit(p_org, 'labor_agreement.days_saved', 'labor_agreement', p_agreement::text,
    jsonb_build_object('year', p_year, 'count', v_count), p_ip);
  return v_count;
end;
$$;

-- Assigns an agreement (or null = back to the default) to 1..500 employees from a date. All of
-- them must belong to the company (otherwise nothing is written: P0002). Upsert per
-- (employee, effective_from); one audit row per employee with from/to.
create or replace function public.assign_labor_agreement(p_org uuid, p_employees uuid[], p_agreement uuid,
  p_effective_from date, p_category text default null, p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_emp uuid;
  v_from uuid;
  v_category text := nullif(trim(p_category), '');
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  if p_employees is null or cardinality(p_employees) not between 1 and 500 then
    raise exception 'invalid employees' using errcode = '22023';
  end if;
  select array_agg(distinct x) into v_ids from unnest(p_employees) x where x is not null;
  if v_ids is null or (select count(*) from public.employees e
                       where e.organization_id = p_org and e.id = any (v_ids)) <> cardinality(v_ids) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_effective_from is null or p_effective_from < '2000-01-01'
     or p_effective_from > private.org_today(p_org) + 366 then
    raise exception 'invalid effective date' using errcode = '22023';
  end if;
  if v_category is not null and length(v_category) > 60 then
    raise exception 'invalid category' using errcode = '22023';
  end if;
  if p_agreement is not null and not exists (
    select 1 from public.labor_agreements a
    where a.organization_id = p_org and a.id = p_agreement and a.archived_at is null
  ) then
    raise exception 'invalid agreement' using errcode = '22023';
  end if;

  foreach v_emp in array v_ids loop
    perform private.lock_employee(p_org, v_emp);
    v_from := private.employee_agreement(p_org, v_emp, p_effective_from);
    insert into public.employee_labor_agreements (organization_id, employee_id, agreement_id, effective_from,
      category, created_by)
    values (p_org, v_emp, p_agreement, p_effective_from, v_category, (select auth.uid()))
    on conflict (organization_id, employee_id, effective_from)
      do update set agreement_id = excluded.agreement_id, category = excluded.category,
                    created_by = excluded.created_by, created_at = now();
    perform private.write_audit(p_org, 'labor_agreement.assigned', 'employee', v_emp::text,
      jsonb_build_object('effectiveFrom', p_effective_from, 'from', v_from, 'to', p_agreement,
        'resolvedTo', private.employee_agreement(p_org, v_emp, p_effective_from)), p_ip);
  end loop;
  return cardinality(v_ids);
end;
$$;

create or replace function public.delete_labor_agreement_assignment(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.employee_labor_agreements;
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  delete from public.employee_labor_agreements a where a.organization_id = p_org and a.id = p_id returning * into v;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'labor_agreement.assignment_deleted', 'employee', v.employee_id::text,
    jsonb_build_object('assignmentId', p_id, 'effectiveFrom', v.effective_from, 'agreementId', v.agreement_id), p_ip);
end;
$$;

-- Defaults: organization (p_target null, agreement required: it cannot be removed), location or
-- department (target of the company; p_agreement null removes that default).
create or replace function public.set_labor_agreement_default(p_org uuid, p_scope public.labor_agreement_scope,
  p_target uuid, p_agreement uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if p_scope is null then
    raise exception 'invalid scope' using errcode = '22023';
  end if;
  if p_scope = 'organization' and (p_target is not null or p_agreement is null) then
    raise exception 'invalid default' using errcode = '22023';
  end if;
  if p_scope = 'location' and not exists (
    select 1 from public.locations l where l.organization_id = p_org and l.id = p_target) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_scope = 'department' and not exists (
    select 1 from public.departments d where d.organization_id = p_org and d.id = p_target) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_agreement is not null and not exists (
    select 1 from public.labor_agreements a
    where a.organization_id = p_org and a.id = p_agreement and a.archived_at is null) then
    raise exception 'invalid agreement' using errcode = '22023';
  end if;

  if p_agreement is null then
    delete from public.labor_agreement_defaults d
     where d.organization_id = p_org and d.scope = p_scope
       and coalesce(d.location_id, d.department_id) = p_target;
  else
    insert into public.labor_agreement_defaults (organization_id, scope, location_id, department_id, agreement_id,
      updated_by)
    values (p_org, p_scope,
      case when p_scope = 'location' then p_target end,
      case when p_scope = 'department' then p_target end,
      p_agreement, (select auth.uid()))
    on conflict (organization_id, scope, coalesce(location_id, department_id, '00000000-0000-0000-0000-000000000000'))
      do update set agreement_id = excluded.agreement_id, updated_by = excluded.updated_by;
  end if;
  perform private.write_audit(p_org, 'labor_agreement.default_set', 'organization', p_org::text,
    jsonb_build_object('scope', p_scope, 'target', p_target, 'agreementId', p_agreement), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Replaced B13 RPCs
-- ---------------------------------------------------------------------------
-- upsert_absence_type: B13 version (20261221100100_absences.sql; B14 is not in develop yet) plus
-- the key countsAsWorked (decision 16).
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
             where k not in ('name', 'color', 'paid', 'countsAgainstBalance', 'requiresProof', 'sortOrder',
                             'countsAsWorked')) then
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
    v.counts_as_worked := (p_type ->> 'countsAsWorked')::boolean;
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
      requires_proof, sort_order, counts_as_worked)
    values (p_org, v_name, v_color, v.paid, v.counts_against_balance, v.requires_proof, v.sort_order,
      coalesce(v.counts_as_worked, true))
    returning * into v;
    perform private.write_audit(p_org, 'absence_type.created', 'absence_type', v.id::text,
      jsonb_build_object('paid', v.paid, 'countsAgainstBalance', v.counts_against_balance,
        'countsAsWorked', v.counts_as_worked), p_ip);
  else
    update public.absence_types t
       set name = v_name, color = v_color, paid = v.paid, counts_against_balance = v.counts_against_balance,
           requires_proof = v.requires_proof, sort_order = v.sort_order,
           counts_as_worked = coalesce(v.counts_as_worked, t.counts_as_worked)
     where t.organization_id = p_org and t.id = p_id
    returning * into v;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    perform private.write_audit(p_org, 'absence_type.updated', 'absence_type', p_id::text,
      jsonb_build_object('paid', v.paid, 'countsAgainstBalance', v.counts_against_balance,
        'countsAsWorked', v.counts_as_worked, 'archived', v.archived_at is not null), p_ip);
  end if;
  return v.id;
end;
$$;

-- add_absence_balance_adjustment: same checks plus p_kind (no overload left behind).
drop function public.add_absence_balance_adjustment(uuid, uuid, integer, numeric, text, inet);
create function public.add_absence_balance_adjustment(p_org uuid, p_employee uuid, p_year integer,
  p_days numeric, p_reason text, p_kind text default 'correction', p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_reason text := nullif(trim(p_reason), '');
  v_kind text := coalesce(p_kind, 'correction');
begin
  perform private.require_access(p_org, array['absences', 'payroll']::public.app_module[], 'edit');
  perform private.lock_employee(p_org, p_employee);
  if p_year is null or p_year not between 2000 and 2100 or p_days is null or p_days = 0
     or p_days not between -365 and 365 or p_days * 2 <> trunc(p_days * 2)
     or v_reason is null or length(v_reason) > 200
     or v_kind not in ('correction', 'carryover', 'opening') then
    raise exception 'invalid adjustment' using errcode = '22023';
  end if;
  insert into public.absence_balance_adjustments (organization_id, employee_id, year, days, reason, kind, created_by)
  values (p_org, p_employee, p_year, p_days, v_reason, v_kind, (select auth.uid()))
  returning id into v_id;
  perform private.write_audit(p_org, 'absence_balance.adjusted', 'employee', p_employee::text,
    jsonb_build_object('adjustmentId', v_id, 'year', p_year, 'days', p_days, 'kind', v_kind), p_ip);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.labor_agreements, public.labor_agreement_days, public.employee_labor_agreements,
  public.labor_agreement_defaults
  from public, anon, authenticated, service_role;
grant select on public.labor_agreements, public.labor_agreement_days, public.employee_labor_agreements,
  public.labor_agreement_defaults
  to authenticated, service_role;

revoke all on function
  private.valid_month_day(text),
  private.valid_vacation_tiers(jsonb),
  private.valid_weekdays(smallint[]),
  private.can_read_labor_agreements(uuid),
  private.labor_agreement_audit(public.labor_agreements),
  private.seed_default_labor_agreement(uuid),
  private.organizations_seed_labor_agreement(),
  private.employee_agreement(uuid, uuid, date),
  private.employee_days_off(uuid, uuid, date, date)
  from public, anon, authenticated, service_role;
-- Used by the select policies (evaluated with the caller's privileges), like private.can_access.
grant execute on function private.can_read_labor_agreements(uuid) to authenticated, service_role;

revoke all on function
  public.upsert_labor_agreement(uuid, uuid, jsonb, integer, inet),
  public.archive_labor_agreement(uuid, uuid, boolean, inet),
  public.save_labor_agreement_days(uuid, uuid, integer, jsonb, inet),
  public.assign_labor_agreement(uuid, uuid[], uuid, date, text, inet),
  public.delete_labor_agreement_assignment(uuid, uuid, inet),
  public.set_labor_agreement_default(uuid, public.labor_agreement_scope, uuid, uuid, inet),
  public.add_absence_balance_adjustment(uuid, uuid, integer, numeric, text, text, inet)
  from public, anon, service_role;
grant execute on function
  public.upsert_labor_agreement(uuid, uuid, jsonb, integer, inet),
  public.archive_labor_agreement(uuid, uuid, boolean, inet),
  public.save_labor_agreement_days(uuid, uuid, integer, jsonb, inet),
  public.assign_labor_agreement(uuid, uuid[], uuid, date, text, inet),
  public.delete_labor_agreement_assignment(uuid, uuid, inet),
  public.set_labor_agreement_default(uuid, public.labor_agreement_scope, uuid, uuid, inet),
  public.add_absence_balance_adjustment(uuid, uuid, integer, numeric, text, text, inet)
  to authenticated;

alter table public.labor_agreements enable row level security;
alter table public.labor_agreements force row level security;
alter table public.labor_agreement_days enable row level security;
alter table public.labor_agreement_days force row level security;
alter table public.employee_labor_agreements enable row level security;
alter table public.employee_labor_agreements force row level security;
alter table public.labor_agreement_defaults enable row level security;
alter table public.labor_agreement_defaults force row level security;

create policy labor_agreements_select on public.labor_agreements for select to authenticated
  using ((select private.can_read_labor_agreements(organization_id)));
-- The calendar shows the agreement day without revealing who has the agreement.
create policy labor_agreement_days_select on public.labor_agreement_days for select to authenticated
  using ((select private.is_member(organization_id)));
create policy employee_labor_agreements_select on public.employee_labor_agreements for select to authenticated
  using ((select private.can_read_labor_agreements(organization_id)));
create policy labor_agreement_defaults_select on public.labor_agreement_defaults for select to authenticated
  using ((select private.can_read_labor_agreements(organization_id)));

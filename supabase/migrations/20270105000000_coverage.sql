-- B18: team coverage (docs/plan/B18-cobertura-equipo.md, docs/B18-DESIGN.md).
-- Minimum coverage per department, key dates (blackouts) and the per-day coverage computation
-- (section A of the plan). Forced RLS with select policies only; every write goes through a
-- security definer RPC (permission -> rows inside the organization -> write -> audit_log).
-- Aggregates never split by absence type; notes of rules and key dates never reach audit_log.

create type public.coverage_blackout_mode as enum ('warn', 'block_requests');
create type public.coverage_group_kind as enum ('department', 'manager');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.coverage_rules (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  department_id uuid not null,
  min_available_pct smallint check (min_available_pct between 1 and 100),
  min_available_count smallint check (min_available_count between 1 and 1000),
  weekdays smallint[] not null default '{1,2,3,4,5}'
    check (cardinality(weekdays) between 1 and 7 and weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]),
  enabled boolean not null default true,
  note text check (note is null or length(note) <= 200),
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  constraint coverage_rules_org_department unique (organization_id, department_id),
  foreign key (organization_id, department_id) references public.departments (organization_id, id) on delete cascade,
  constraint coverage_rules_threshold check (min_available_pct is not null or min_available_count is not null)
);
create index coverage_rules_created_by_idx on public.coverage_rules (created_by);
create index coverage_rules_updated_by_idx on public.coverage_rules (updated_by);

create table public.coverage_blackouts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  name text not null check (length(trim(name)) between 1 and 120),
  note text check (note is null or length(note) <= 500),
  start_on date not null,
  end_on date not null,
  mode public.coverage_blackout_mode not null default 'warn',
  applies_to_all boolean not null default true,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  constraint coverage_blackouts_range check (end_on >= start_on and end_on - start_on <= 30)
);
create index coverage_blackouts_org_start_idx on public.coverage_blackouts (organization_id, start_on);
create index coverage_blackouts_created_by_idx on public.coverage_blackouts (created_by);
create index coverage_blackouts_updated_by_idx on public.coverage_blackouts (updated_by);

create table public.coverage_blackout_departments (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  blackout_id uuid not null,
  department_id uuid not null,
  primary key (organization_id, blackout_id, department_id),
  foreign key (organization_id, blackout_id) references public.coverage_blackouts (organization_id, id) on delete cascade,
  foreign key (organization_id, department_id) references public.departments (organization_id, id) on delete cascade
);
create index coverage_blackout_departments_dept_idx
  on public.coverage_blackout_departments (organization_id, department_id);

create trigger coverage_rules_updated_at before update on public.coverage_rules
  for each row execute function private.set_updated_at();
create trigger coverage_blackouts_updated_at before update on public.coverage_blackouts
  for each row execute function private.set_updated_at();
create trigger coverage_rules_same_org before update on public.coverage_rules
  for each row execute function private.absences_same_org();
create trigger coverage_blackouts_same_org before update on public.coverage_blackouts
  for each row execute function private.absences_same_org();
create trigger coverage_blackout_departments_same_org before update on public.coverage_blackout_departments
  for each row execute function private.absences_same_org();

-- ---------------------------------------------------------------------------
-- Private computation (no permission checks: only public RPCs, and B14's, call these)
-- ---------------------------------------------------------------------------
-- Non-working days per person (decision 29): at most one row per person and day; reason is
-- 'rest', 'holiday' or 'org_day_off', and 'rest' wins. v1: Saturday and Sunday for everyone.
-- 20270105000200_coverage_holidays.sql redefines it on top of B17.
create or replace function private.coverage_off_days(p_org uuid, p_from date, p_to date,
  p_employees uuid[] default null)
returns table (employee_id uuid, day date, reason text)
language sql stable security definer set search_path = ''
as $$
  select e.id, g.d::date, 'rest'::text
  from public.employees e
  cross join generate_series(p_from, p_to, interval '1 day') g (d)
  where e.organization_id = p_org
    and (p_employees is null or e.id = any (p_employees))
    and extract(isodow from g.d) in (6, 7);
$$;

-- Coverage per group and day (decisions 2 to 5 and 10). Groups without anyone planned on a day
-- return no row for that day.
create or replace function private.coverage_grid(p_org uuid, p_from date, p_to date,
  p_kind public.coverage_group_kind default 'department',
  p_department uuid default null, p_location uuid default null,
  p_manager uuid default null, p_exclude_absence uuid default null)
returns table (
  group_id uuid,
  group_name text,
  day date,
  planned integer,
  scheduled integer,
  holiday_off integer,
  not_started integer,
  absent numeric(7, 1),
  pending numeric(7, 1),
  available numeric(7, 1),
  pct numeric(5, 1),
  non_working text,
  rule_id uuid,
  rule_applies boolean,
  breached boolean
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_people uuid[];
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 366 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  select coalesce(array_agg(e.id), '{}') into v_people
  from public.employees e
  where e.organization_id = p_org
    and (e.exit_date is null or e.exit_date > p_from)
    and e.hire_date is not null
    and (p_department is null or e.department_id = p_department)
    and (p_location is null or e.location_id = p_location)
    and (p_manager is null or e.manager_id = p_manager)
    and (coalesce(p_kind, 'department') = 'department' or e.manager_id is not null);

  return query
  with days as (
    select g.d::date as day from generate_series(p_from, p_to, interval '1 day') g (d)
  ),
  people as (
    select e.id, e.hire_date, e.exit_date,
      case when coalesce(p_kind, 'department') = 'department' then e.department_id else e.manager_id end as group_id
    from public.employees e
    where e.organization_id = p_org and e.id = any (v_people)
  ),
  pd as (
    select p.id, p.group_id, p.hire_date, d.day
    from people p join days d on (p.exit_date is null or p.exit_date > d.day)
  ),
  off as (
    select o.employee_id, o.day, o.reason
    from private.coverage_off_days(p_org, p_from, p_to, v_people) o
  ),
  -- The ONLY place that decides which absence counts (decision 4). B14 requests never pass here.
  eff as (
    select a.employee_id, a.start_on, a.end_on, a.half_day
    from public.absences a
    where a.organization_id = p_org
      and a.cancelled_at is null
      and daterange(a.start_on, a.end_on, '[]') && daterange(p_from, p_to, '[]')
      and (p_exclude_absence is null or a.id <> p_exclude_absence)
      and a.employee_id = any (v_people)
  ),
  ad as (
    select x.employee_id, d.day,
      case when (x.half_day in ('start', 'both') and d.day = x.start_on)
             or (x.half_day in ('end', 'both') and d.day = x.end_on) then 0.5 else 1.0 end as w
    from eff x join days d on d.day between x.start_on and x.end_on
  ),
  st as (
    select pd.group_id, pd.day,
      case when o.reason = 'rest' then 'rest'
           when o.reason in ('holiday', 'org_day_off') then 'holiday'
           when pd.hire_date > pd.day then 'not_started'
           else 'working' end as status,
      coalesce(ad.w, 0) as w
    from pd
    left join off o on o.employee_id = pd.id and o.day = pd.day
    left join ad on ad.employee_id = pd.id and ad.day = pd.day
  ),
  agg as (
    select st.group_id, st.day,
      count(*)::integer as planned,
      (count(*) filter (where st.status <> 'rest'))::integer as scheduled,
      (count(*) filter (where st.status = 'holiday'))::integer as holiday_off,
      (count(*) filter (where st.status = 'not_started'))::integer as not_started,
      coalesce(sum(st.w) filter (where st.status = 'working'), 0)::numeric(7, 1) as absent
    from st
    group by st.group_id, st.day
  ),
  calc as (
    select a.*,
      (a.scheduled - a.holiday_off - a.not_started - a.absent)::numeric(7, 1) as available,
      case when a.scheduled = 0 then 'rest'
           when a.holiday_off > 0 and a.holiday_off + a.not_started = a.scheduled then 'holiday'
      end as non_working
    from agg a
  )
  select c.group_id,
    case when coalesce(p_kind, 'department') = 'department' then dep.name else mgr.full_name end,
    c.day, c.planned, c.scheduled, c.holiday_off, c.not_started, c.absent,
    0::numeric(7, 1),
    c.available,
    case when c.non_working is null then round(100 * c.available / c.scheduled, 1)::numeric(5, 1) end,
    c.non_working,
    r.id,
    coalesce(r.enabled and c.non_working is null and extract(isodow from c.day)::smallint = any (r.weekdays), false),
    coalesce(r.enabled and c.non_working is null and extract(isodow from c.day)::smallint = any (r.weekdays)
      and ((r.min_available_pct is not null and c.available * 100 < r.min_available_pct * c.scheduled)
        or (r.min_available_count is not null and c.available < r.min_available_count)), false)
  from calc c
  left join public.departments dep
    on coalesce(p_kind, 'department') = 'department' and dep.organization_id = p_org and dep.id = c.group_id
  left join public.employees mgr
    on p_kind = 'manager' and mgr.organization_id = p_org and mgr.id = c.group_id
  left join public.coverage_rules r
    on coalesce(p_kind, 'department') = 'department' and r.organization_id = p_org and r.department_id = c.group_id
  order by 2, c.group_id, c.day;
end;
$$;

-- Key dates of block_requests mode that overlap [p_start, p_end] for the employee's department
-- (or the whole company), only when the type counts against the balance; otherwise '{}'.
create or replace function private.coverage_blocking_blackouts(p_org uuid, p_employee uuid, p_type uuid,
  p_start date, p_end date)
returns uuid[]
language sql stable security definer set search_path = ''
as $$
  select coalesce(array_agg(b.id order by b.start_on, b.id), '{}')
  from public.coverage_blackouts b
  join public.employees e on e.organization_id = p_org and e.id = p_employee
  where b.organization_id = p_org
    and b.mode = 'block_requests'
    and b.start_on <= p_end and b.end_on >= p_start
    and exists (select 1 from public.absence_types t
                where t.organization_id = p_org and t.id = p_type and t.counts_against_balance)
    and (b.applies_to_all or exists (
      select 1 from public.coverage_blackout_departments bd
      where bd.organization_id = p_org and bd.blackout_id = b.id and bd.department_id = e.department_id));
$$;

-- What-if of one absence (decision 6). Shape in docs/B18-DESIGN.md.
create or replace function private.coverage_absence_impact(p_org uuid, p_employee uuid, p_start date, p_end date,
  p_half_day public.absence_half_day, p_type uuid default null, p_exclude_absence uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_half public.absence_half_day := coalesce(p_half_day, 'none');
  v_rule public.coverage_rules;
  v_dept_name text;
  v_days jsonb;
  v_team jsonb;
  v_blackouts jsonb;
  v_caused integer;
  v_worsened integer;
  v_own jsonb;
begin
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 366 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  select * into v_emp from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select d.name into v_dept_name from public.departments d
  where d.organization_id = p_org and d.id = v_emp.department_id;
  select * into v_rule from public.coverage_rules r
  where r.organization_id = p_org and r.department_id = v_emp.department_id;

  select jsonb_agg(jsonb_build_object('day', d.day, 'own',
    case when not (v_emp.exit_date is null or v_emp.exit_date > d.day) then 'not_planned'
         when o.reason = 'rest' then 'rest'
         when o.reason in ('holiday', 'org_day_off') then 'holiday'
         when v_emp.hire_date > d.day then 'not_started'
         when exists (select 1 from public.absences a
                      where a.organization_id = p_org and a.employee_id = p_employee
                        and a.cancelled_at is null
                        and (p_exclude_absence is null or a.id <> p_exclude_absence)
                        and d.day between a.start_on and a.end_on) then 'already_absent'
         else 'working' end,
    'w', case when (v_half in ('start', 'both') and d.day = p_start)
                or (v_half in ('end', 'both') and d.day = p_end) then 0.5 else 1.0 end))
  into v_own
  from (select g.d::date as day from generate_series(p_start, p_end, interval '1 day') g (d)) d
  left join private.coverage_off_days(p_org, p_start, p_end, array[p_employee]) o on o.day = d.day;

  with g as (
    select * from private.coverage_grid(p_org, p_start, p_end, 'department', v_emp.department_id,
      null, null, p_exclude_absence)
  ),
  x as (
    select o.day, o.own, g.scheduled, g.available as before, g.pending, g.non_working, g.rule_applies,
      case when o.own = 'working' then g.available - o.w else g.available end as after
    from jsonb_to_recordset(v_own) o (day date, own text, w numeric)
    left join g on g.day = o.day
  ),
  y as (
    select x.*,
      case when x.non_working is null and x.scheduled > 0 then round(100 * x.before / x.scheduled, 1) end as pct_before,
      case when x.non_working is null and x.scheduled > 0 then round(100 * x.after / x.scheduled, 1) end as pct_after,
      coalesce(x.rule_applies, false) and (
        (v_rule.min_available_pct is not null and x.before * 100 < v_rule.min_available_pct * x.scheduled)
        or (v_rule.min_available_count is not null and x.before < v_rule.min_available_count)) as below_before,
      coalesce(x.rule_applies, false) and (
        (v_rule.min_available_pct is not null and x.after * 100 < v_rule.min_available_pct * x.scheduled)
        or (v_rule.min_available_count is not null and x.after < v_rule.min_available_count)) as below_after
    from x
  ),
  z as (
    select y.*,
      case when not y.below_before and y.below_after then 'caused'
           when y.below_before and y.after < y.before then 'worsened' end as breach
    from y
  )
  select
    coalesce(jsonb_agg(jsonb_build_object(
      'day', z.day, 'scheduled', z.scheduled, 'before', z.before, 'after', z.after,
      'pctBefore', z.pct_before, 'pctAfter', z.pct_after, 'pending', coalesce(z.pending, 0),
      'nonWorking', z.non_working, 'own', z.own, 'ruleApplies', coalesce(z.rule_applies, false),
      'breach', z.breach) order by z.day), '[]'::jsonb),
    count(*) filter (where z.breach = 'caused'),
    count(*) filter (where z.breach = 'worsened')
  into v_days, v_caused, v_worsened
  from z;

  if v_emp.manager_id is not null then
    select jsonb_build_object(
      'managerId', m.id,
      'managerName', m.full_name,
      'days', coalesce((
        select jsonb_agg(jsonb_build_object('day', o.day, 'scheduled', t.scheduled, 'before', t.available,
          'after', case when o.own = 'working' then t.available - o.w else t.available end) order by o.day)
        from jsonb_to_recordset(v_own) o (day date, own text, w numeric)
        left join private.coverage_grid(p_org, p_start, p_end, 'manager', null, null, v_emp.manager_id,
          p_exclude_absence) t on t.day = o.day), '[]'::jsonb))
    into v_team
    from public.employees m
    where m.organization_id = p_org and m.id = v_emp.manager_id;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'id', b.id, 'name', b.name, 'startOn', b.start_on, 'endOn', b.end_on, 'mode', b.mode,
      'blocksThisType', b.mode = 'block_requests' and coalesce(t.counts_against_balance, false))
      order by b.start_on, b.id), '[]'::jsonb)
  into v_blackouts
  from public.coverage_blackouts b
  left join public.absence_types t on t.organization_id = p_org and t.id = p_type
  where b.organization_id = p_org
    and b.start_on <= p_end and b.end_on >= p_start
    and (b.applies_to_all or exists (
      select 1 from public.coverage_blackout_departments bd
      where bd.organization_id = p_org and bd.blackout_id = b.id and bd.department_id = v_emp.department_id));

  return jsonb_build_object(
    'departmentId', v_emp.department_id,
    'departmentName', v_dept_name,
    'rule', case when v_rule.id is null then null else jsonb_build_object(
      'minAvailablePct', v_rule.min_available_pct, 'minAvailableCount', v_rule.min_available_count,
      'weekdays', to_jsonb(v_rule.weekdays), 'enabled', v_rule.enabled) end,
    'days', v_days,
    'causedDays', v_caused,
    'worsenedDays', v_worsened,
    'team', v_team,
    'blackouts', v_blackouts,
    'blocked', exists (select 1 from jsonb_array_elements(v_blackouts) b where (b ->> 'blocksThisType')::boolean)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Configuration RPCs (absences:edit)
-- ---------------------------------------------------------------------------
-- p_rule = {minAvailablePct?, minAvailableCount?, weekdays, enabled, note?}.
create or replace function public.upsert_coverage_rule(p_org uuid, p_department uuid, p_rule jsonb,
  p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_existing public.coverage_rules;
  v_archived timestamptz;
  v_pct smallint;
  v_count smallint;
  v_weekdays smallint[];
  v_enabled boolean;
  v_note text;
  v_id uuid;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if p_rule is null or jsonb_typeof(p_rule) <> 'object' or p_department is null then
    raise exception 'invalid rule' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_rule) k
             where k not in ('minAvailablePct', 'minAvailableCount', 'weekdays', 'enabled', 'note')) then
    raise exception 'unknown rule key' using errcode = '22023';
  end if;
  begin
    v_pct := nullif(p_rule ->> 'minAvailablePct', '')::smallint;
    v_count := nullif(p_rule ->> 'minAvailableCount', '')::smallint;
    v_enabled := coalesce((p_rule ->> 'enabled')::boolean, true);
    if jsonb_typeof(p_rule -> 'weekdays') is distinct from 'array' then
      raise exception 'invalid weekdays' using errcode = '22023';
    end if;
    select coalesce(array_agg(distinct (x #>> '{}')::smallint order by (x #>> '{}')::smallint), '{}')
      into v_weekdays from jsonb_array_elements(p_rule -> 'weekdays') x;
  exception
    when invalid_text_representation or numeric_value_out_of_range then
      raise exception 'invalid rule' using errcode = '22023';
  end;
  if (v_pct is null and v_count is null)
     or (v_pct is not null and v_pct not between 1 and 100)
     or (v_count is not null and v_count not between 1 and 1000)
     or cardinality(v_weekdays) = 0
     or not (v_weekdays <@ '{1,2,3,4,5,6,7}'::smallint[]) then
    raise exception 'invalid rule' using errcode = '22023';
  end if;
  v_note := nullif(trim(p_rule ->> 'note'), '');
  if length(v_note) > 200 then
    raise exception 'note too long' using errcode = '22023';
  end if;

  select d.archived_at into v_archived from public.departments d
  where d.organization_id = p_org and d.id = p_department;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_existing from public.coverage_rules r
  where r.organization_id = p_org and r.department_id = p_department
  for update;
  if v_existing.id is null and v_archived is not null then
    raise exception 'department archived' using errcode = '22023';
  end if;

  if v_existing.id is null then
    insert into public.coverage_rules (organization_id, department_id, min_available_pct, min_available_count,
      weekdays, enabled, note, created_by, updated_by)
    values (p_org, p_department, v_pct, v_count, v_weekdays, v_enabled, v_note, auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.coverage_rules
       set min_available_pct = v_pct, min_available_count = v_count, weekdays = v_weekdays,
           enabled = v_enabled, note = v_note, updated_by = auth.uid()
     where id = v_existing.id
    returning id into v_id;
  end if;
  perform private.write_audit(p_org, 'coverage_rule.saved', 'coverage_rule', v_id::text,
    jsonb_build_object('departmentId', p_department, 'minAvailablePct', v_pct, 'minAvailableCount', v_count,
      'weekdays', to_jsonb(v_weekdays), 'enabled', v_enabled), p_ip);
  return v_id;
end;
$$;

create or replace function public.delete_coverage_rule(p_org uuid, p_department uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.coverage_rules;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  delete from public.coverage_rules r
  where r.organization_id = p_org and r.department_id = p_department
  returning * into v;
  if v.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'coverage_rule.deleted', 'coverage_rule', v.id::text,
    jsonb_build_object('departmentId', v.department_id, 'minAvailablePct', v.min_available_pct,
      'minAvailableCount', v.min_available_count, 'weekdays', to_jsonb(v.weekdays), 'enabled', v.enabled), p_ip);
end;
$$;

-- p_blackout = {name, note?, startOn, endOn, mode, departmentIds: uuid[]} (empty = whole company).
create or replace function public.upsert_coverage_blackout(p_org uuid, p_id uuid, p_blackout jsonb,
  p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text;
  v_note text;
  v_start date;
  v_end date;
  v_mode public.coverage_blackout_mode;
  v_depts uuid[];
  v_id uuid;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if p_blackout is null or jsonb_typeof(p_blackout) <> 'object' then
    raise exception 'invalid blackout' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_blackout) k
             where k not in ('name', 'note', 'startOn', 'endOn', 'mode', 'departmentIds')) then
    raise exception 'unknown blackout key' using errcode = '22023';
  end if;
  v_name := trim(coalesce(p_blackout ->> 'name', ''));
  v_note := nullif(trim(p_blackout ->> 'note'), '');
  if length(v_name) not between 1 and 120 or length(v_note) > 500 then
    raise exception 'invalid name' using errcode = '22023';
  end if;
  v_start := private.json_date(p_blackout, 'startOn');
  v_end := private.json_date(p_blackout, 'endOn');
  if v_start is null or v_end is null or v_end < v_start or v_end - v_start > 30 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  begin
    v_mode := coalesce(nullif(p_blackout ->> 'mode', ''), 'warn')::public.coverage_blackout_mode;
  exception when invalid_text_representation then
    raise exception 'invalid mode' using errcode = '22023';
  end;
  if p_blackout ? 'departmentIds' and jsonb_typeof(p_blackout -> 'departmentIds') <> 'array' then
    raise exception 'invalid departments' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_array_elements(coalesce(p_blackout -> 'departmentIds', '[]')) x
             where jsonb_typeof(x) <> 'string' or not private.is_uuid(x #>> '{}')) then
    raise exception 'invalid departments' using errcode = '22023';
  end if;
  select coalesce(array_agg(distinct (x #>> '{}')::uuid), '{}') into v_depts
  from jsonb_array_elements(coalesce(p_blackout -> 'departmentIds', '[]')) x;
  if cardinality(v_depts) > 100 then
    raise exception 'too many departments' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(v_depts) u (id)
             where not exists (select 1 from public.departments d where d.organization_id = p_org and d.id = u.id)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if p_id is null then
    if (select count(*) from public.coverage_blackouts b where b.organization_id = p_org) >= 500 then
      raise exception 'too many blackouts' using errcode = '22023';
    end if;
    insert into public.coverage_blackouts (organization_id, name, note, start_on, end_on, mode, applies_to_all,
      created_by, updated_by)
    values (p_org, v_name, v_note, v_start, v_end, v_mode, cardinality(v_depts) = 0, auth.uid(), auth.uid())
    returning id into v_id;
  else
    update public.coverage_blackouts
       set name = v_name, note = v_note, start_on = v_start, end_on = v_end, mode = v_mode,
           applies_to_all = cardinality(v_depts) = 0, updated_by = auth.uid()
     where organization_id = p_org and id = p_id
    returning id into v_id;
    if v_id is null then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    delete from public.coverage_blackout_departments bd where bd.organization_id = p_org and bd.blackout_id = v_id;
  end if;
  insert into public.coverage_blackout_departments (organization_id, blackout_id, department_id)
  select p_org, v_id, u.id from unnest(v_depts) u (id);

  perform private.write_audit(p_org,
    case when p_id is null then 'coverage_blackout.created' else 'coverage_blackout.updated' end,
    'coverage_blackout', v_id::text,
    jsonb_build_object('name', v_name, 'startOn', v_start, 'endOn', v_end, 'mode', v_mode,
      'departmentIds', to_jsonb(v_depts)), p_ip);
  return v_id;
end;
$$;

create or replace function public.delete_coverage_blackout(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.coverage_blackouts;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  delete from public.coverage_blackouts b where b.organization_id = p_org and b.id = p_id returning * into v;
  if v.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'coverage_blackout.deleted', 'coverage_blackout', v.id::text,
    jsonb_build_object('name', v.name, 'startOn', v.start_on, 'endOn', v.end_on), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Read RPCs (calendar:view | absences:view; the check also admits absence writers)
-- ---------------------------------------------------------------------------
-- One jsonb (decision 7): PostgREST cuts set-returning functions at max_rows (1000).
create or replace function public.coverage_by_day(p_org uuid, p_from date, p_to date,
  p_kind public.coverage_group_kind default 'department',
  p_department uuid default null, p_location uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_kind public.coverage_group_kind := coalesce(p_kind, 'department');
  v_groups integer;
  v_cells integer;
  v_result jsonb;
begin
  perform private.require_access(p_org, array['calendar', 'absences']::public.app_module[], 'view');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 61 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  select count(distinct case when v_kind = 'department' then e.department_id else e.manager_id end)
    into v_groups
  from public.employees e
  where e.organization_id = p_org
    and (e.exit_date is null or e.exit_date > p_from)
    and (p_department is null or e.department_id = p_department)
    and (p_location is null or e.location_id = p_location)
    and (v_kind = 'department' or e.manager_id is not null);
  v_cells := v_groups * (p_to - p_from + 1);
  -- Cap measured in T2 (Workers Free: 10 ms CPU): 6,000 cells, lower than the plan's 15,000.
  if v_cells > 6000 then
    return jsonb_build_object('from', p_from, 'to', p_to, 'kind', v_kind, 'tooLarge', true,
      'cellCount', v_cells, 'groups', '[]'::jsonb);
  end if;

  with g as (
    select * from private.coverage_grid(p_org, p_from, p_to, v_kind, p_department, p_location, null, null)
  ),
  grp as (
    select distinct g.group_id, g.group_name, g.rule_id from g
  ),
  days as (
    select g2.d::date as day from generate_series(p_from, p_to, interval '1 day') g2 (d)
  ),
  cells as (
    select grp.group_id,
      jsonb_agg(case when g.day is null then 'null'::jsonb else jsonb_build_array(
        g.planned, g.scheduled, g.holiday_off, g.not_started, g.absent, g.pending, g.available,
        g.pct, g.non_working, g.rule_applies, g.breached) end order by days.day) as cells
    from grp cross join days
    left join g on g.group_id = grp.group_id and g.day = days.day
    group by grp.group_id
  )
  select jsonb_build_object('from', p_from, 'to', p_to, 'kind', v_kind, 'tooLarge', false,
    'cellCount', v_cells,
    'groups', coalesce(jsonb_agg(jsonb_build_object('id', grp.group_id, 'name', grp.group_name,
      'ruleId', grp.rule_id, 'cells', c.cells) order by grp.group_name, grp.group_id), '[]'::jsonb))
  into v_result
  from grp join cells c on c.group_id = grp.group_id;
  return v_result;
end;
$$;

-- Unavailable people of one group on one day. Type only with absences:view; never notes or proof.
create or replace function public.coverage_day_detail(p_org uuid, p_day date, p_kind public.coverage_group_kind,
  p_group uuid)
returns table (
  employee_id uuid,
  employee_name text,
  status text,
  hire_date date,
  type_key text,
  type_name text,
  type_color text
)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_typed boolean;
  v_people uuid[];
begin
  perform private.require_access(p_org, array['calendar', 'absences']::public.app_module[], 'view');
  if p_day is null or p_group is null then
    raise exception 'invalid arguments' using errcode = '22023';
  end if;
  v_typed := private.can_access(p_org, 'absences', 'view');
  select coalesce(array_agg(e.id), '{}') into v_people
  from public.employees e
  where e.organization_id = p_org
    and (e.exit_date is null or e.exit_date > p_day)
    and case when coalesce(p_kind, 'department') = 'department' then e.department_id = p_group
             else e.manager_id = p_group end;

  return query
  with off as (
    select o.employee_id, o.reason from private.coverage_off_days(p_org, p_day, p_day, v_people) o
  ),
  x as (
    select e.id, e.full_name, e.hire_date, o.reason, a.half_day, a.start_on, a.end_on, t.key, t.name, t.color
    from public.employees e
    left join off o on o.employee_id = e.id
    left join public.absences a
      on a.organization_id = p_org and a.employee_id = e.id and a.cancelled_at is null
     and p_day between a.start_on and a.end_on
    left join public.absence_types t on t.organization_id = p_org and t.id = a.type_id
    where e.organization_id = p_org and e.id = any (v_people)
  ),
  y as (
    select x.*,
      case when x.reason = 'rest' then null
           when x.reason in ('holiday', 'org_day_off') then 'holiday'
           when x.hire_date > p_day then 'not_started'
           when x.start_on is not null and ((x.half_day in ('start', 'both') and p_day = x.start_on)
                or (x.half_day in ('end', 'both') and p_day = x.end_on)) then 'half_absent'
           when x.start_on is not null then 'absent'
      end as st
    from x
  )
  select y.id, y.full_name, y.st,
    case when y.st = 'not_started' then y.hire_date end,
    case when v_typed and y.st in ('absent', 'half_absent') then y.key end,
    case when v_typed and y.st in ('absent', 'half_absent') then y.name end,
    case when v_typed and y.st in ('absent', 'half_absent') then y.color end
  from y
  where y.st is not null
  order by y.full_name, y.id
  limit 1000;
end;
$$;

-- What-if for the absence dialog. pending stays 0 until B14 requests exist (T6a).
create or replace function public.check_absence_coverage(p_org uuid, p_employee uuid, p_start date, p_end date,
  p_half_day public.absence_half_day default 'none', p_type uuid default null,
  p_exclude_absence uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.can_access(p_org, 'absences', 'edit') or private.can_access(p_org, 'records', 'edit')
          or private.can_access(p_org, 'payroll', 'edit') or private.can_access(p_org, 'calendar', 'view')
          or private.can_access(p_org, 'absences', 'view')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_employee is null then
    raise exception 'invalid employee' using errcode = '22023';
  end if;
  if p_type is not null and not exists (
    select 1 from public.absence_types t where t.organization_id = p_org and t.id = p_type
  ) then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  if p_exclude_absence is not null and not exists (
    select 1 from public.absences a where a.organization_id = p_org and a.id = p_exclude_absence
  ) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return private.coverage_absence_impact(p_org, p_employee, p_start, p_end, p_half_day, p_type,
    p_exclude_absence);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.coverage_rules, public.coverage_blackouts, public.coverage_blackout_departments
  from public, anon, authenticated, service_role;
grant select on public.coverage_rules, public.coverage_blackouts, public.coverage_blackout_departments
  to authenticated, service_role;

revoke all on function
  private.coverage_off_days(uuid, date, date, uuid[]),
  private.coverage_grid(uuid, date, date, public.coverage_group_kind, uuid, uuid, uuid, uuid),
  private.coverage_blocking_blackouts(uuid, uuid, uuid, date, date),
  private.coverage_absence_impact(uuid, uuid, date, date, public.absence_half_day, uuid, uuid)
  from public, anon, authenticated, service_role;

revoke all on function
  public.upsert_coverage_rule(uuid, uuid, jsonb, inet),
  public.delete_coverage_rule(uuid, uuid, inet),
  public.upsert_coverage_blackout(uuid, uuid, jsonb, inet),
  public.delete_coverage_blackout(uuid, uuid, inet),
  public.coverage_by_day(uuid, date, date, public.coverage_group_kind, uuid, uuid),
  public.coverage_day_detail(uuid, date, public.coverage_group_kind, uuid),
  public.check_absence_coverage(uuid, uuid, date, date, public.absence_half_day, uuid, uuid)
  from public, anon, service_role;
grant execute on function
  public.upsert_coverage_rule(uuid, uuid, jsonb, inet),
  public.delete_coverage_rule(uuid, uuid, inet),
  public.upsert_coverage_blackout(uuid, uuid, jsonb, inet),
  public.delete_coverage_blackout(uuid, uuid, inet),
  public.coverage_by_day(uuid, date, date, public.coverage_group_kind, uuid, uuid),
  public.coverage_day_detail(uuid, date, public.coverage_group_kind, uuid),
  public.check_absence_coverage(uuid, uuid, date, date, public.absence_half_day, uuid, uuid)
  to authenticated;

alter table public.coverage_rules enable row level security;
alter table public.coverage_rules force row level security;
alter table public.coverage_blackouts enable row level security;
alter table public.coverage_blackouts force row level security;
alter table public.coverage_blackout_departments enable row level security;
alter table public.coverage_blackout_departments force row level security;

create policy coverage_rules_select on public.coverage_rules for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view'))
      or (select private.can_access(organization_id, 'calendar', 'view')));
create policy coverage_blackouts_select on public.coverage_blackouts for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view'))
      or (select private.can_access(organization_id, 'calendar', 'view')));
create policy coverage_blackout_departments_select on public.coverage_blackout_departments for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view'))
      or (select private.can_access(organization_id, 'calendar', 'view')));

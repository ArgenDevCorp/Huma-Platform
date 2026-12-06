-- B18 T6a: coverage with B14 absence requests (docs/plan/B18-cobertura-equipo.md, decision 30).
-- * private.coverage_grid and private.coverage_absence_impact fill `pending` from absence_requests
--   with status 'pending' (same half-day weight). The eff CTE does not change: a pending request is
--   not an absence and never enters `available`. In the impact, pending excludes the employee's own.
-- * coverage_by_day and check_absence_coverage return pending only for absences:view.
-- * New: coverage_for_request (approver or HR, bound to the request) and coverage_request_notice
--   (self-service notice, employee from private.current_employee, rate limited, no numbers).
-- * The blackout_blocked rejection is already wired by B14 (private.absence_request_validate calls
--   private.coverage_blocking_blackouts for both submit and update), so submit_absence_request and
--   update_absence_request are NOT redefined here (T6a, case 3 does not apply).
-- Only B18 functions are redefined; private.coverage_off_days stays in 20270105000200 (T7).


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
  -- B14 pending requests (decision 30): informative only, never part of available.
  preq as (
    select r.employee_id, r.start_on, r.end_on, r.half_day
    from public.absence_requests r
    where r.organization_id = p_org
      and r.status = 'pending'
      and daterange(r.start_on, r.end_on, '[]') && daterange(p_from, p_to, '[]')
      and r.employee_id = any (v_people)
  ),
  pq as (
    select x.employee_id, d.day,
      case when (x.half_day in ('start', 'both') and d.day = x.start_on)
             or (x.half_day in ('end', 'both') and d.day = x.end_on) then 0.5 else 1.0 end as w
    from preq x join days d on d.day between x.start_on and x.end_on
  ),
  st as (
    select pd.group_id, pd.day,
      case when o.reason = 'rest' then 'rest'
           when o.reason in ('holiday', 'org_day_off') then 'holiday'
           when pd.hire_date > pd.day then 'not_started'
           else 'working' end as status,
      coalesce(ad.w, 0) as w,
      coalesce(pq.w, 0) as pw
    from pd
    left join off o on o.employee_id = pd.id and o.day = pd.day
    left join ad on ad.employee_id = pd.id and ad.day = pd.day
    left join pq on pq.employee_id = pd.id and pq.day = pd.day
  ),
  agg as (
    select st.group_id, st.day,
      count(*)::integer as planned,
      (count(*) filter (where st.status <> 'rest'))::integer as scheduled,
      (count(*) filter (where st.status = 'holiday'))::integer as holiday_off,
      (count(*) filter (where st.status = 'not_started'))::integer as not_started,
      coalesce(sum(st.w) filter (where st.status = 'working'), 0)::numeric(7, 1) as absent,
      coalesce(sum(st.pw) filter (where st.status = 'working'), 0)::numeric(7, 1) as pending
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
    c.pending,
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
                or (v_half in ('end', 'both') and d.day = p_end) then 0.5 else 1.0 end,
    -- The employee's own pending request that day (the grid counts it; pending is for others).
    'pw', coalesce((select case when (r.half_day in ('start', 'both') and d.day = r.start_on)
                                  or (r.half_day in ('end', 'both') and d.day = r.end_on) then 0.5 else 1.0 end
                    from public.absence_requests r
                    where r.organization_id = p_org and r.employee_id = p_employee and r.status = 'pending'
                      and d.day between r.start_on and r.end_on
                    limit 1), 0)))
  into v_own
  from (select g.d::date as day from generate_series(p_start, p_end, interval '1 day') g (d)) d
  left join private.coverage_off_days(p_org, p_start, p_end, array[p_employee]) o on o.day = d.day;

  with g as (
    select * from private.coverage_grid(p_org, p_start, p_end, 'department', v_emp.department_id,
      null, null, p_exclude_absence)
  ),
  x as (
    select o.day, o.own, g.scheduled, g.available as before,
      greatest(coalesce(g.pending, 0) - case when o.own in ('working', 'already_absent') then o.pw else 0 end, 0)
        as pending,
      g.non_working, g.rule_applies,
      case when o.own = 'working' then g.available - o.w else g.available end as after
    from jsonb_to_recordset(v_own) o (day date, own text, w numeric, pw numeric)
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

-- Zeroes days[].pending of an impact (callers without absences:view that are not the approver).
create or replace function private.coverage_hide_pending(p jsonb)
returns jsonb
language sql immutable set search_path = ''
as $$
  select case when p is null or jsonb_typeof(p -> 'days') is distinct from 'array' then p
    else p || jsonb_build_object('days', coalesce((
      select jsonb_agg(x.d || '{"pending": 0}'::jsonb order by x.n)
      from jsonb_array_elements(p -> 'days') with ordinality x (d, n)), '[]'::jsonb)) end;
$$;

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
  v_pending boolean;
begin
  perform private.require_access(p_org, array['calendar', 'absences']::public.app_module[], 'view');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 61 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  -- Pending B14 requests only for absences:view (decision 30).
  v_pending := private.can_access(p_org, 'absences', 'view');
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
        g.planned, g.scheduled, g.holiday_off, g.not_started, g.absent, case when v_pending then g.pending else 0 end, g.available,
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


-- What-if for the absence dialog. pending only for absences:view (decision 30).
create or replace function public.check_absence_coverage(p_org uuid, p_employee uuid, p_start date, p_end date,
  p_half_day public.absence_half_day default 'none', p_type uuid default null,
  p_exclude_absence uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_impact jsonb;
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
  v_impact := private.coverage_absence_impact(p_org, p_employee, p_start, p_end, p_half_day, p_type,
    p_exclude_absence);
  if not private.can_access(p_org, 'absences', 'view') then
    v_impact := private.coverage_hide_pending(v_impact);
  end if;
  return v_impact;
end;
$$;

-- Impact of a pending B14 request for its approver or for HR. Employee, dates, half day and type
-- come from the request, never from parameters (decision 30).
create or replace function public.coverage_for_request(p_org uuid, p_request uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v_view boolean := private.can_access(p_org, 'absences', 'view');
  v_staff boolean;
  v_approver boolean := false;
  r public.absence_requests;
  v_impact jsonb;
begin
  v_staff := v_view or private.can_access(p_org, 'absences', 'edit') or private.can_access(p_org, 'records', 'edit')
    or private.can_access(p_org, 'payroll', 'edit');
  if v_emp is null and not v_staff then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_request;
  if not found then
    if v_staff then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_emp is not null then
    v_approver := exists (select 1 from public.absence_request_assignments a
                          where a.organization_id = p_org and a.request_id = r.id and a.ended_at is null
                            and a.approver_employee_id = v_emp);
  end if;
  if not (v_staff or v_approver) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if r.status <> 'pending' then
    raise exception 'not_pending' using errcode = '22023';
  end if;
  v_impact := private.coverage_absence_impact(p_org, r.employee_id, r.start_on, r.end_on, r.half_day, r.type_id,
    null);
  if not (v_view or v_approver) then
    v_impact := private.coverage_hide_pending(v_impact);
  end if;
  return v_impact;
end;
$$;

-- Self-service notice while asking (decision 23): key-date names, belowMinimum and blocked only.
-- No numbers, no names of other people, no notes. volatile because of the rate limit.
create or replace function public.coverage_request_notice(p_org uuid, p_type uuid, p_start date, p_end date,
  p_half_day public.absence_half_day default 'none')
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v_impact jsonb;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not private.rate_limit_hit('cov:notice:' || (select auth.uid())::text, 60, 600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if p_type is null or not exists (
    select 1 from public.absence_types t
    where t.organization_id = p_org and t.id = p_type and t.archived_at is null and t.self_service <> 'hr_only'
  ) then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 366 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  -- Only the window B14 accepts for a self-service request or notice (T9: belowMinimum is a
  -- boolean oracle; past dates would reveal colleagues' past absences without any use here).
  if p_start < private.org_today(p_org) - 7 or p_start > private.org_today(p_org) + 366 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  v_impact := private.coverage_absence_impact(p_org, v_emp, p_start, p_end, coalesce(p_half_day, 'none'), p_type,
    null);
  return jsonb_build_object(
    'blackouts', coalesce((select jsonb_agg(jsonb_build_object('name', x.b ->> 'name', 'startOn', x.b ->> 'startOn',
        'endOn', x.b ->> 'endOn', 'mode', x.b ->> 'mode') order by x.n)
      from jsonb_array_elements(v_impact -> 'blackouts') with ordinality x (b, n)), '[]'::jsonb),
    'belowMinimum', exists (select 1 from jsonb_array_elements(v_impact -> 'days') d (v)
                            where d.v ->> 'breach' in ('caused', 'worsened')),
    'blocked', coalesce((v_impact ->> 'blocked')::boolean, false));
end;
$$;

revoke all on function private.coverage_hide_pending(jsonb) from public, anon, authenticated, service_role;
revoke all on function
  private.coverage_grid(uuid, date, date, public.coverage_group_kind, uuid, uuid, uuid, uuid),
  private.coverage_absence_impact(uuid, uuid, date, date, public.absence_half_day, uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function
  public.coverage_for_request(uuid, uuid),
  public.coverage_request_notice(uuid, uuid, date, date, public.absence_half_day)
  from public, anon, service_role;
grant execute on function
  public.coverage_for_request(uuid, uuid),
  public.coverage_request_notice(uuid, uuid, date, date, public.absence_half_day)
  to authenticated;

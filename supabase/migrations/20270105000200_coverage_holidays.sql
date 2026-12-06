-- B18 T7: coverage non-working days on top of B17 (docs/plan/B18-cobertura-equipo.md, decision 29).
-- Redefines only private.coverage_off_days, delegating to B17:
--   * 'holiday' / 'org_day_off' come from private.employee_days_off (scope 'company' -> org_day_off);
--     location, province, company default country and agreement days are B17's resolution.
--   * 'rest' = ISO weekdays not in business_weekdays of the person's agreement, resolved once per
--     person at p_to (private.employee_agreement). Without an agreement, Saturday and Sunday.
--   * Performance: one B17 call per (department, location) for people without own assignments.
-- Contract kept: at most one row per person and day; 'rest' wins.
create or replace function private.coverage_off_days(p_org uuid, p_from date, p_to date,
  p_employees uuid[] default null)
returns table (employee_id uuid, day date, reason text)
language sql stable security definer set search_path = ''
as $$
  -- B17's per-person result depends only on the person's department, location and own agreement
  -- assignments. People without assignments share one call per (department, location); people
  -- with assignments get their own call. Same result as calling B17 once per person, far cheaper.
  with emp as (
    select e.id,
      case when exists (select 1 from public.employee_labor_agreements a
                        where a.organization_id = p_org and a.employee_id = e.id)
           then 'e:' || e.id::text
           else 'd:' || e.department_id::text || ':' || coalesce(e.location_id::text, '-') end as k
    from public.employees e
    where e.organization_id = p_org
      and (p_employees is null or e.id = any (p_employees))
  ),
  reps as (
    select distinct on (emp.k) emp.k, emp.id as rep from emp order by emp.k, emp.id
  ),
  rep_bw as (
    select r.k, coalesce(la.business_weekdays, '{1,2,3,4,5}'::smallint[]) as bw
    from reps r
    left join public.labor_agreements la
      on la.organization_id = p_org and la.id = private.employee_agreement(p_org, r.rep, p_to)
  ),
  rep_rest as (
    select b.k, g.d::date as day
    from rep_bw b cross join generate_series(p_from, p_to, interval '1 day') g (d)
    where not (extract(isodow from g.d)::smallint = any (b.bw))
  ),
  rep_hol as (
    select distinct on (r.k, o.on_date) r.k, o.on_date as day,
      case when o.scope = 'company' then 'org_day_off' else 'holiday' end as reason
    from reps r cross join lateral private.employee_days_off(p_org, r.rep, p_from, p_to) o
    order by r.k, o.on_date, (o.scope = 'company')
  ),
  rep_off as (
    select rr.k, rr.day, 'rest'::text as reason from rep_rest rr
    union all
    select h.k, h.day, h.reason from rep_hol h
    where not exists (select 1 from rep_rest rr where rr.k = h.k and rr.day = h.day)
  )
  select emp.id, o.day, o.reason
  from emp join rep_off o on o.k = emp.k;
$$;

revoke all on function private.coverage_off_days(uuid, date, date, uuid[])
  from public, anon, authenticated, service_role;

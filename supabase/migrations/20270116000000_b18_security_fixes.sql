-- B18 security fixes (review of the team coverage block).
--
-- 1. coverage_request_notice (self-service notice) stops being a day-by-day oracle of colleagues'
--    absences (decision 23 accepts "qué días su área está floja", never who):
--    * only when the company has self-service requests enabled (same check as
--      submit_absence_request: P0001 portal_disabled);
--    * only for self_service = 'request' types (the portal asks the notice for those only) and
--      only inside the window B14 accepts for them: start between org_today + min_notice_days and
--      org_today + 366, so past days (sick leave history) are out;
--    * at most 62 days per call (the longest ordinary request; the grid uses the same cap);
--    * belowMinimum only counts days where at least 5 people of the area (the caller and 4
--      colleagues) have started and are not on rest or holiday. In smaller areas it is always
--      false, because there the flag names the absent colleague;
--    * a second limit of 300 calls per day on top of 60 per 10 minutes.
-- 2. check_absence_coverage: callers that only hold records:edit or payroll:edit (no
--    calendar:view nor absences:view) get the what-if computed as if the employee were working
--    every day: no own = 'already_absent' and after = before - weight, so the employee's own
--    absent days no longer stand out per person. before (and breach/team, which follow it) is
--    still the area aggregate, which decisions 6/25 accept for writers.
--    coverage_for_request does the same for staff without those
--    permissions that are not the approver. The impact takes a new p_hide_own_absences argument
--    (the old signature is dropped).
-- 3. check_absence_coverage is rate limited per user (300 calls per 10 minutes); it becomes
--    volatile for that. The absence dialog ignores a failed check (it never blocks saving).
-- 4. coverage_blackout.deleted audits mode and departmentIds (decision 18).
-- 5. upsert_coverage_blackout takes a per-company advisory lock before the 500-per-company cap.
--
-- Ordering rule: later than every migration in develop; each object starts from its current
-- definition (named in its comment).

-- ---------------------------------------------------------------------------
-- 2. Impact with the employee's own absences hidden on demand
-- ---------------------------------------------------------------------------
-- From 20270105000100_coverage_requests.sql (+ p_hide_own_absences).
drop function private.coverage_absence_impact(uuid, uuid, date, date, public.absence_half_day, uuid, uuid);

create or replace function private.coverage_absence_impact(p_org uuid, p_employee uuid, p_start date, p_end date,
  p_half_day public.absence_half_day, p_type uuid default null, p_exclude_absence uuid default null,
  p_hide_own_absences boolean default false)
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
         when not coalesce(p_hide_own_absences, false) and exists (select 1 from public.absences a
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

revoke all on function
  private.coverage_absence_impact(uuid, uuid, date, date, public.absence_half_day, uuid, uuid, boolean)
  from public, anon, authenticated, service_role;

-- From 20270105000100_coverage_requests.sql. Writers only (records:edit, payroll:edit) get the
-- employee's own absences hidden; 300 calls per 10 minutes per user (volatile for the limit).
create or replace function public.check_absence_coverage(p_org uuid, p_employee uuid, p_start date, p_end date,
  p_half_day public.absence_half_day default 'none', p_type uuid default null,
  p_exclude_absence uuid default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_impact jsonb;
  v_view boolean := private.can_access(p_org, 'absences', 'view');
  v_reader boolean;
begin
  v_reader := v_view or private.can_access(p_org, 'calendar', 'view');
  if not (v_reader or private.can_access(p_org, 'absences', 'edit') or private.can_access(p_org, 'records', 'edit')
          or private.can_access(p_org, 'payroll', 'edit')) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not private.rate_limit_hit('cov:check:' || (select auth.uid())::text, 300, 600) then
    raise exception 'rate_limited' using errcode = 'P0001';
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
    p_exclude_absence, not v_reader);
  if not v_view then
    v_impact := private.coverage_hide_pending(v_impact);
  end if;
  return v_impact;
end;
$$;

-- From 20270105000100_coverage_requests.sql. Staff without absences:view (records:edit,
-- payroll:edit) that is not the approver gets the employee's own absences hidden, like check_absence_coverage.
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
    null, not (v_view or v_approver));
  if not (v_view or v_approver) then
    v_impact := private.coverage_hide_pending(v_impact);
  end if;
  return v_impact;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. Self-service notice
-- ---------------------------------------------------------------------------
-- From 20270105000100_coverage_requests.sql. Self-service notice while asking (decision 23):
-- key-date names, belowMinimum and blocked only. No numbers, no names of other people, no notes.
-- volatile because of the rate limit.
create or replace function public.coverage_request_notice(p_org uuid, p_type uuid, p_start date, p_end date,
  p_half_day public.absence_half_day default 'none')
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v_type public.absence_types;
  v_today date;
  v_impact jsonb;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not coalesce((select s.enabled from public.absence_request_settings s where s.organization_id = p_org), false) then
    raise exception 'portal_disabled' using errcode = 'P0001';
  end if;
  if not private.rate_limit_hit('cov:notice:' || (select auth.uid())::text, 60, 600)
     or not private.rate_limit_hit('cov:notice:day:' || (select auth.uid())::text, 300, 86400) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select * into v_type from public.absence_types t
  where t.organization_id = p_org and t.id = p_type and t.archived_at is null and t.self_service = 'request';
  if p_type is null or v_type.id is null then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  -- At most 62 days, like the grid.
  if p_start is null or p_end is null or p_end < p_start or p_end - p_start > 61 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  -- Only the window B14 accepts for a request (private.absence_request_validate): no past days.
  v_today := private.org_today(p_org);
  if p_start < v_today + v_type.min_notice_days or p_start > v_today + 366 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  v_impact := private.coverage_absence_impact(p_org, v_emp, p_start, p_end, coalesce(p_half_day, 'none'), p_type,
    null, false);
  return jsonb_build_object(
    'blackouts', coalesce((select jsonb_agg(jsonb_build_object('name', x.b ->> 'name', 'startOn', x.b ->> 'startOn',
        'endOn', x.b ->> 'endOn', 'mode', x.b ->> 'mode') order by x.n)
      from jsonb_array_elements(v_impact -> 'blackouts') with ordinality x (b, n)), '[]'::jsonb),
    -- k-anonymity: only days where at least 5 people of the area (the caller and 4 colleagues)
    -- would be available if nobody were absent (scheduled minus holiday and not started; never
    -- depends on absences). In smaller areas the flag would name the absent colleague.
    'belowMinimum', v_impact ->> 'departmentId' is not null and exists (
      select 1 from jsonb_array_elements(v_impact -> 'days') d (v)
      join private.coverage_grid(p_org, p_start, p_end, 'department', (v_impact ->> 'departmentId')::uuid,
        null, null, null) g on g.group_id = (v_impact ->> 'departmentId')::uuid and g.day = (d.v ->> 'day')::date
      where d.v ->> 'breach' in ('caused', 'worsened')
        and g.scheduled - g.holiday_off - g.not_started >= 5),
    'blocked', coalesce((v_impact ->> 'blocked')::boolean, false));
end;
$$;

-- ---------------------------------------------------------------------------
-- 4-5. Key dates
-- ---------------------------------------------------------------------------
-- From 20270105000000_coverage.sql (+ advisory lock before the cap).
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
    -- Serializes creations per company so two concurrent calls cannot both pass the cap.
    perform pg_advisory_xact_lock(hashtextextended('cov:blackouts:' || p_org::text, 0));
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

-- From 20270105000000_coverage.sql (+ mode and departmentIds in the audit, read before the
-- cascade removes them).
create or replace function public.delete_coverage_blackout(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.coverage_blackouts;
  v_depts uuid[];
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  select coalesce(array_agg(bd.department_id order by bd.department_id), '{}') into v_depts
  from public.coverage_blackout_departments bd
  where bd.organization_id = p_org and bd.blackout_id = p_id;
  delete from public.coverage_blackouts b where b.organization_id = p_org and b.id = p_id returning * into v;
  if v.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'coverage_blackout.deleted', 'coverage_blackout', v.id::text,
    jsonb_build_object('name', v.name, 'startOn', v.start_on, 'endOn', v.end_on, 'mode', v.mode,
      'departmentIds', to_jsonb(v_depts)), p_ip);
end;
$$;

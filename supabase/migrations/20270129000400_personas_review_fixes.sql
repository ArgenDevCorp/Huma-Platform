-- Personas backlog, review fixes. Each function is copied from its current definition with
-- one change:
--   - complete_onboarding (20261205000000_people.sql): refuses an onboarding whose hire date is
--     still ahead (PL-01; the Onboarding screen already waits for the first day).
--   - start_offboarding (20261205000000_people.sql): refuses exit type 'hire_cancelled', which
--     only cancel_hire may record (PL-04).
--   - onboarding_health (20270107000200_onboarding_health.sql): cancelled hires are not early
--     exits (PL-04).

create or replace function public.complete_onboarding(p_org uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  -- PL-01: finishing before the first day would count the person as active before they join.
  if v_old.stage <> 'onboarding' or v_old.hire_date > private.org_today(p_org) then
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
  -- PL-04: 'hire_cancelled' is written only by cancel_hire, never as an exit type.
  if p_exit_type = 'hire_cancelled' then
    raise exception 'invalid exit type' using errcode = '22023';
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

create or replace function public.onboarding_health(p_org uuid, p_department uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_edit boolean;
  v_today date;
  v_window integer;
  v_status jsonb;
  v_out jsonb;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'view');
  v_edit := private.can_access(p_org, 'onboarding', 'edit');
  v_today := private.org_today(p_org);
  select coalesce((select s.window_days from public.onboarding_pulse_settings s where s.organization_id = p_org), 90)
    into v_window;
  v_status := public.onboarding_pulse_status(p_org, null);

  with pop as (
    select e.id, e.full_name, e.first_name, e.hire_date, e.stage, e.department_id, e.work_email, d.name as dept_name
    from public.employees e
    left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
    where e.organization_id = p_org and e.stage <> 'exited'
      and e.hire_date between v_today - v_window and v_today + 14
      and (p_department is null or e.department_id = p_department)
  ),
  steps as (
    select p.id as emp, s.*
    from pop p cross join lateral private.checklist_steps(p_org, p.id) s
  ),
  overdue as (
    select s.* from steps s join pop p on p.id = s.emp
    where p.stage in ('upcoming_hire', 'onboarding') and not s.done and not s.hidden and s.due < v_today
  ),
  first_buddy as (
    select b.employee_id, min((b.assigned_at at time zone o.timezone)::date) as first_on
    from public.onboarding_buddies b join public.organizations o on o.id = b.organization_id
    where b.organization_id = p_org group by b.employee_id
  ),
  live_buddy as (
    select b.employee_id, b.buddy_employee_id, be.full_name as buddy_name
    from public.onboarding_buddies b
    join public.employees be on be.organization_id = b.organization_id and be.id = b.buddy_employee_id
    where b.organization_id = p_org and b.ended_at is null
  ),
  ttc as (
    select p.id, p.department_id, p.dept_name, to_char(p.hire_date, 'YYYY-MM') as cohort,
      private.onboarding_days_to_complete(p_org, p.id, p.hire_date) as days
    from pop p
  ),
  resp as (
    select r.employee_id, r.audience, r.stage, r.answers from public.onboarding_pulse_responses r
    where r.organization_id = p_org and r.employee_id in (select id from pop)
  ),
  autonomy as (
    select p.id,
      case
        when exists (select 1 from resp r where r.employee_id = p.id and r.stage = 'first_month'
                       and ((r.answers ->> 'bd_autonomy') ~ '^[45]$' or (r.answers ->> 'mg_autonomy') ~ '^[45]$')) then 'by30'
        when exists (select 1 from resp r where r.employee_id = p.id and r.stage = 'third_month'
                       and ((r.answers ->> 'nh_autonomy') ~ '^[45]$' or (r.answers ->> 'mg_autonomy') ~ '^[45]$'
                            or (r.answers ->> 'bd_autonomy') ~ '^[45]$')) then 'by90'
        when v_today - p.hire_date >= 90 and exists (select 1 from resp r where r.employee_id = p.id
                       and (r.answers ? 'nh_autonomy' or r.answers ? 'mg_autonomy' or r.answers ? 'bd_autonomy')) then 'notBy90'
        else 'noData' end as bucket
    from pop p where p.hire_date <= v_today
  ),
  inv as (
    select i.audience, i.responded_at from public.onboarding_pulse_invitations i
    where i.organization_id = p_org and i.employee_id in (select id from pop) and i.revoked_at is null
  ),
  areas as (
    select case when o.assignee = 'buddy' then '__buddy__'
                else lower(regexp_replace(coalesce(o.area, ''), '\s+', ' ', 'g')) end as k,
      min(case when o.assignee = 'buddy' then null else o.area end) as label,
      count(*)::int as n, count(distinct o.emp)::int as hires
    from overdue o group by 1
  ),
  areas_ranked as (
    select a.*, row_number() over (order by a.n desc, a.k) as rk from areas a
  ),
  buddy_ind as (
    select lb.buddy_employee_id, p.id as hire,
      (coalesce(fb.first_on <= p.hire_date, false))::int as on_time,
      (select case when count(*) = 0 then null else (bool_and(s.done and s.done_on is not null and s.done_on <= s.due))::int end
       from steps s where s.emp = p.id and s.assignee = 'buddy' and not s.hidden) as steps_ok,
      (select case when count(*) = 0 then null else (count(*) filter (where i.responded_at is not null) = count(*))::int end
       from public.onboarding_pulse_invitations i
       where i.organization_id = p_org and i.employee_id = p.id and i.audience = 'buddy' and i.revoked_at is null) as pulses_ok,
      -- Comes from answers: only with onboarding:edit (decision 5). Without it the percentage uses
      -- the process indicators only, so a buddy with one hire cannot reveal an answer.
      case when v_edit then
        (exists (select 1 from resp r where r.employee_id = p.id
                   and (r.answers -> 'bd_contact' = 'true'::jsonb or r.answers -> 'nh_buddy_contact' = 'true'::jsonb)))::int
      end as contact
    from live_buddy lb join pop p on p.id = lb.employee_id
    left join first_buddy fb on fb.employee_id = p.id
  ),
  exits as (
    select e.id, e.exit_date from public.employees e
    where e.organization_id = p_org and e.stage = 'exited'
      -- PL-04: a cancelled hire never joined, so it is not an early exit.
      and not e.hire_cancelled
      and e.hire_date between v_today - v_window and v_today
      and e.exit_date <= e.hire_date + v_window
      and (p_department is null or e.department_id = p_department)
  )
  select jsonb_build_object(
    'window', jsonb_build_object('from', v_today - v_window, 'to', v_today + 14, 'days', v_window),
    'kpis', jsonb_build_object(
      'hires', (select count(*) from pop),
      'hiresWithOverdue', (select count(distinct emp) from overdue),
      'overdueTasks', (select count(*) from overdue),
      'noWorkEmail', (select count(*) from pop where work_email is null),
      'responseRate', jsonb_build_object(
        'new_hire', (select round(100.0 * count(*) filter (where responded_at is not null) / nullif(count(*), 0)) from inv where audience = 'new_hire'),
        'buddy', (select round(100.0 * count(*) filter (where responded_at is not null) / nullif(count(*), 0)) from inv where audience = 'buddy'),
        'manager', (select round(100.0 * count(*) filter (where responded_at is not null) / nullif(count(*), 0)) from inv where audience = 'manager')),
      'buddyOnTimePct', (select round(100.0 * count(*) filter (where fb.first_on <= p.hire_date) / nullif(count(*), 0))
                         from pop p left join first_buddy fb on fb.employee_id = p.id where p.hire_date <= v_today),
      'medianDaysToComplete', (select percentile_cont(0.5) within group (order by days) from ttc where days is not null),
      'attention', case when v_edit then jsonb_build_object(
          'watch', (select count(*) from public.onboarding_risk_state rs join pop p on p.id = rs.employee_id
                    where rs.organization_id = p_org and rs.level = 'watch'),
          'atRisk', (select count(*) from public.onboarding_risk_state rs join pop p on p.id = rs.employee_id
                     where rs.organization_id = p_org and rs.level = 'at_risk')) end,
      'earlyExits', jsonb_build_object(
        'count', (select count(*) from exits),
        'flaggedBefore', case when v_edit then (select count(*) from exits x where exists (
            select 1 from public.onboarding_risk_events ev
            where ev.organization_id = p_org and ev.employee_id = x.id and ev.level in ('watch', 'at_risk')
              and ev.evaluated_on <= x.exit_date)) end)),
    'overdueByArea', coalesce((
      select jsonb_agg(x.o order by x.ord) from (
        select jsonb_build_object('area', ar.label, 'buddy', ar.k = '__buddy__', 'count', ar.n, 'hires', ar.hires) as o, ar.rk as ord
        from areas_ranked ar where ar.rk <= 10
        union all
        select jsonb_build_object('area', null, 'buddy', false, 'count', sum(ar.n), 'hires', sum(ar.hires)), 11
        from areas_ranked ar where ar.rk > 10 having count(*) > 0) x), '[]'::jsonb),
    'overdueByDepartment', coalesce((
      select jsonb_agg(jsonb_build_object('departmentId', t.department_id, 'name', t.dept_name, 'count', t.n, 'hires', t.hires)
             order by t.n desc, t.dept_name)
      from (select p.department_id, p.dept_name, count(*)::int as n, count(distinct o.emp)::int as hires
            from overdue o join pop p on p.id = o.emp group by 1, 2) t), '[]'::jsonb),
    'timeToComplete', jsonb_build_object(
      'byDepartment', coalesce((
        select jsonb_agg(jsonb_build_object('departmentId', t.department_id, 'name', t.dept_name, 'n', t.n, 'median', t.med)
               order by t.dept_name)
        from (select department_id, dept_name, count(*)::int as n, percentile_cont(0.5) within group (order by days) as med
              from ttc where days is not null group by 1, 2) t), '[]'::jsonb),
      'byCohort', coalesce((
        select jsonb_agg(jsonb_build_object('month', t.cohort, 'n', t.n, 'median', t.med) order by t.cohort)
        from (select cohort, count(*)::int as n, percentile_cont(0.5) within group (order by days) as med
              from ttc where days is not null group by 1) t), '[]'::jsonb)),
    'autonomy', case when v_edit then jsonb_build_object(
        'by30', (select count(*) from autonomy where bucket = 'by30'),
        'by90', (select count(*) from autonomy where bucket = 'by90'),
        'notBy90', (select count(*) from autonomy where bucket = 'notBy90'),
        'noData', (select count(*) from autonomy where bucket = 'noData')) end,
    'buddies', coalesce((
      select jsonb_agg(jsonb_build_object('buddyEmployeeId', t.buddy_employee_id, 'name', t.name, 'load', t.load,
               'compliancePct', t.pct) order by t.name)
      from (
        select bi.buddy_employee_id, be.full_name as name, count(*)::int as load,
          round(avg(100.0 * (bi.on_time + coalesce(bi.steps_ok, 0) + coalesce(bi.pulses_ok, 0) + coalesce(bi.contact, 0))
                / (1 + (bi.contact is not null)::int + (bi.steps_ok is not null)::int + (bi.pulses_ok is not null)::int))) as pct
        from buddy_ind bi
        join public.employees be on be.organization_id = p_org and be.id = bi.buddy_employee_id
        group by 1, 2) t), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
          'employeeId', p.id, 'name', p.full_name, 'departmentName', p.dept_name, 'hireDate', p.hire_date,
          'stage', p.stage, 'day', v_today - p.hire_date,
          'overdueCount', (select count(*) from overdue o where o.emp = p.id),
          'buddyName', lb.buddy_name,
          'buddyOnTime', case when fb.first_on is null then (case when p.hire_date <= v_today then false end)
                              else fb.first_on <= p.hire_date end,
          'pulses', coalesce((select jsonb_agg(jsonb_build_object('audience', x -> 'audience', 'offsetDays', x -> 'offsetDays',
                                'status', x -> 'status', 'invitationId', x -> 'invitationId'))
                              from jsonb_array_elements(v_status) s, jsonb_array_elements(s -> 'pulses') x
                              where s ->> 'employeeId' = p.id::text), '[]'::jsonb),
          'risk', case when v_edit then (select jsonb_build_object('level', rs.level, 'reasons', to_jsonb(rs.reasons), 'since', rs.since)
                                         from public.onboarding_risk_state rs
                                         where rs.organization_id = p_org and rs.employee_id = p.id) end)
        order by p.hire_date desc, p.full_name)
      from pop p
      left join live_buddy lb on lb.employee_id = p.id
      left join first_buddy fb on fb.employee_id = p.id), '[]'::jsonb),
    'canSeeSignal', v_edit)
  into v_out;
  return v_out;
end;
$$;

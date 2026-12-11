-- Personas backlog, PL-04 "Cancelar ingreso": an upcoming hire that does not happen is closed
-- softly and kept for audit, never deleted.
--
-- Representation (no new stage): stage 'exited', exit_date = hire_date, and an exit_details row
-- with exit_type 'hire_cancelled', status 'completed' and the reason. Every existing filter on
-- "stage <> 'exited'" or "stage in ('upcoming_hire', 'onboarding')" (mail automations, org chart,
-- buddy, pulses, checklist materialization, portal, documents) therefore drops the person, and
-- the reason lives where exit reasons are already protected (exit_details RLS, B22 decision 13).
-- The lifecycle event carries no reason.
--
-- The marker is employees.hire_cancelled, set only by cancel_hire (end users have no write grant
-- on employees and update_employee does not patch it). It is not sensitive (the lifecycle event
-- 'hire_cancelled' is already readable with records:view), so the roster exposes it to every
-- people viewer, unlike exit_type, which exit_details RLS and redactRosterRow hide.
--
-- On top of that:
--   - employee_roster.lifecycle: stage 'exited' is always 'exited' (a cancelled hire's exit_date
--     is the future hire date, which would otherwise read 'leaving'). complete_offboarding only
--     sets 'exited' when exit_date <= today, so nothing else changes.
--   - start_onboarding / reactivate_employee refuse a cancelled hire (invalid_transition).
--   - analytics_people leaves cancelled hires out (neither a hire nor an exit).
--   - Live preboarding links are revoked.
--   - reopen_cancelled_hire undoes a cancellation (back to upcoming_hire). The cancelled record
--     keeps its work email, external ref and document, which are unique per organization (and
--     payslips match people by the document's blind index), so hiring the same person again
--     means reopening this record, not loading a new one.

alter table public.employees add column hire_cancelled boolean not null default false;
comment on column public.employees.hire_cancelled is
  'PL-04: the hire was cancelled before it happened (cancel_hire); cleared by reopen_cancelled_hire.';

-- ---------------------------------------------------------------------------
-- Helper
-- ---------------------------------------------------------------------------
create or replace function private.is_cancelled_hire(org uuid, employee uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select e.hire_cancelled from public.employees e where e.organization_id = org and e.id = employee
  ), false);
$$;

-- ---------------------------------------------------------------------------
-- Roster view (lifecycle rule for cancelled hires; hire_cancelled appended at the end)
-- ---------------------------------------------------------------------------
create or replace view public.employee_roster with (security_invoker = true) as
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
    -- PL-04: a cancelled hire is exited at once, even while its exit_date (= hire_date) is ahead.
    when e.exit_date is not null then case when e.stage = 'exited' or e.exit_date <= t.today then 'exited' else 'leaving' end
    when e.hire_date > t.today and e.stage <> 'active' then 'upcoming'
    else 'active'
  end as lifecycle,
  lower(
    e.full_name || ' ' || coalesce(e.position, '') || ' ' || d.name || ' ' || coalesce(l.country, '')
    || ' ' || coalesce(l.city, '') || ' ' || coalesce(e.work_email::text, '') || ' ' || e.file_number::text
  ) as search_text,
  e.hire_cancelled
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
-- cancel_hire
-- ---------------------------------------------------------------------------
-- Allowed for stage upcoming_hire (any date: PL-02, the onboarding never started) and for stage
-- onboarding while the hire date is still ahead (preboarding started, the person never joined).
-- Same permission as hiring: payroll or records edit.
create or replace function public.cancel_hire(p_org uuid, p_employee uuid, p_reason text, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
  v_reason text := trim(coalesce(p_reason, ''));
  v_links integer;
begin
  perform private.require_access(p_org, array['payroll', 'records']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if not (v_old.stage = 'upcoming_hire'
          or (v_old.stage = 'onboarding' and v_old.hire_date > private.org_today(p_org))) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if length(v_reason) not between 1 and 200 then
    raise exception 'reason is required (1 to 200 characters)' using errcode = '22023';
  end if;

  update public.employees set stage = 'exited', exit_date = v_old.hire_date, hire_cancelled = true
  where id = p_employee;
  insert into public.exit_details
    (organization_id, employee_id, exit_date, exit_type, reason, rehire_eligible, status, completed_at,
     created_by, created_at)
  values
    (p_org, p_employee, v_old.hire_date, 'hire_cancelled', v_reason, null, 'completed', now(),
     (select auth.uid()), clock_timestamp());
  update public.preboarding_links set revoked_at = now()
  where organization_id = p_org and employee_id = p_employee and revoked_at is null;
  get diagnostics v_links = row_count;

  perform private.add_lifecycle_event(p_org, p_employee, 'hire_cancelled', private.org_today(p_org),
    v_old.stage, 'exited', jsonb_build_object('from', jsonb_build_object('hireDate', v_old.hire_date)));
  perform private.write_audit(p_org, 'employee.hire_cancelled', 'employee', p_employee::text,
    jsonb_build_object('fromStage', v_old.stage, 'hireDate', v_old.hire_date, 'revokedLinks', v_links), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- reopen_cancelled_hire
-- ---------------------------------------------------------------------------
-- Undoes cancel_hire (a mistaken cancellation, or the person finally joins): back to stage
-- upcoming_hire with the same hire date (editable afterwards), the cancellation's exit_details
-- row is marked cancelled. Revoked preboarding links stay revoked (issue a new one). Same
-- permission as cancelling.
create or replace function public.reopen_cancelled_hire(p_org uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.employees;
begin
  perform private.require_access(p_org, array['payroll', 'records']::public.app_module[], 'edit');
  v_old := private.lock_employee(p_org, p_employee);
  if not (v_old.stage = 'exited' and v_old.hire_cancelled) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;

  update public.exit_details set status = 'cancelled', cancelled_at = now()
  where organization_id = p_org and employee_id = p_employee
    and exit_type = 'hire_cancelled' and status = 'completed';
  update public.employees set stage = 'upcoming_hire', exit_date = null, hire_cancelled = false
  where id = p_employee;

  perform private.add_lifecycle_event(p_org, p_employee, 'hire_reopened', private.org_today(p_org),
    'exited', 'upcoming_hire', jsonb_build_object('to', jsonb_build_object('hireDate', v_old.hire_date)));
  perform private.write_audit(p_org, 'employee.hire_reopened', 'employee', p_employee::text,
    jsonb_build_object('hireDate', v_old.hire_date), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Lifecycle RPCs that must not reopen a cancelled hire
-- ---------------------------------------------------------------------------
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
    -- PL-04: a cancelled hire only comes back through reopen_cancelled_hire.
    if private.is_cancelled_hire(p_org, p_employee) then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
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
          or (v_old.stage = 'offboarding' and v_old.exit_date <= private.org_today(p_org)))
     or private.is_cancelled_hire(p_org, p_employee) then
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

-- ---------------------------------------------------------------------------
-- Analytics without cancelled hires
-- ---------------------------------------------------------------------------
create or replace function public.analytics_people(
  p_org uuid,
  p_from date,
  p_to date,
  p_area text default 'all',
  p_today date default null
)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_today date;
  v_area text := coalesce(nullif(p_area, ''), 'all');
  v_to date;
  v_span integer;
  v_prev_to date;
  v_prev_from date;
  v_ly_from date;
  v_ly_to date;
  v_to_m1 date;
  v_to_y1 date;
  v_year integer;
  v_people private.analytics_person[];
  v_hc_dates date[];
  v_ra date[];
  v_rb date[];
  v_last_q date;
  y integer;
  v_a date;
  v_b date;
  v_result jsonb;
begin
  if not private.can_access(p_org, 'analytics', 'view') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null then
    raise exception 'invalid period' using errcode = '22023';
  end if;

  v_today := coalesce(p_today, private.org_today(p_org));
  v_to := greatest(p_from, p_to);
  v_span := greatest(1, (v_to - p_from) + 1);
  v_prev_to := p_from - 1;
  v_prev_from := v_prev_to - (v_span - 1);
  v_ly_from := private.analytics_shift(p_from, -1, 0, 0);
  v_ly_to := private.analytics_shift(v_to, -1, 0, 0);
  v_to_m1 := private.analytics_shift(v_to, 0, -1, 0);
  v_to_y1 := v_ly_to;
  v_year := extract(year from v_to)::integer;

  -- Same rows and order (file number) as employee_roster, narrowed to the columns used here.
  select coalesce(array_agg(row(
      e.file_number, d.name, nullif(nullif(l.country, '—'), ''), e.hire_date, e.exit_date, x.exit_type,
      nullif(x.reason, ''), e.gender, e.birth_date, e.modality, e.full_name
    )::private.analytics_person order by e.file_number), '{}')
    into v_people
  from public.employees e
  join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
  left join public.locations l on l.organization_id = e.organization_id and l.id = e.location_id
  left join lateral (
    select xd.exit_type, xd.reason
    from public.exit_details xd
    where e.exit_date is not null
      and xd.organization_id = e.organization_id and xd.employee_id = e.id and xd.status <> 'cancelled'
    order by xd.created_at desc
    limit 1
  ) x on true
  where e.organization_id = p_org
    and not (e.exit_date is null and e.hire_date > v_today and e.stage <> 'active')
    -- PL-04: a cancelled hire never joined: neither a hire nor an exit.
    and not e.hire_cancelled
    and (v_area = 'all' or d.name = v_area);

  -- Dates where headcount is needed.
  v_hc_dates := array[p_from, v_to, v_prev_from, v_prev_to, v_ly_from, v_ly_to, v_to_m1];
  -- Ranges where hires / exits are needed.
  v_ra := array[p_from, v_prev_from, v_ly_from, v_to_y1];
  v_rb := array[v_to, v_prev_to, v_ly_to, v_to];
  foreach y in array array[v_year, v_year - 1] loop
    v_hc_dates := v_hc_dates || make_date(y, 1, 1);
    for m in 1..12 loop
      v_a := make_date(y, m, 1);
      v_b := private.analytics_shift(v_a, 0, 1, -1);
      v_hc_dates := v_hc_dates || v_b || least(v_b, v_today);
      v_ra := v_ra || v_a || make_date(y, 1, 1);
      v_rb := v_rb || v_b || v_b;
    end loop;
  end loop;
  for k in v_year - 4..v_year loop
    v_ra := v_ra || make_date(k, 1, 1);
    v_rb := v_rb || make_date(k, 12, 31);
  end loop;

  v_last_q := make_date(v_year, ((extract(month from v_to)::integer - 1) / 3) * 3 + 1, 1);

  with p as (select * from unnest(v_people)),
  active_now as (select * from p where p.hire <= v_to and (p.exit is null or p.exit > v_to)),
  period_exits as (
    select * from p where p.exit between p_from and v_to and p.exit <= v_today
  ),
  period_hires as (select * from p where p.hire between p_from and v_to),
  areas as (select p.dept as name, min(p.file_number) as first from p group by p.dept),
  countries as (
    select p.country as name, min(p.file_number) as first from p where p.country is not null group by p.country
  ),
  cohorts as (
    select k, private.analytics_shift(v_last_q, 0, -3 * k, 0) as qs from generate_series(0, 7) k
  )
  select jsonb_build_object(
    'today', v_today,
    'from', p_from,
    'to', v_to,
    'rosterCount', (select count(*) from public.employees e where e.organization_id = p_org),
    'hc', (
      select jsonb_object_agg(dt::text, (
        select count(*) from p where p.hire <= dt and (p.exit is null or p.exit > dt)))
      from (select distinct unnest(v_hc_dates) as dt) s
    ),
    -- [hires, exits, sum of days to exit, hires with 30+ days, exits before 182 days]
    'ranges', (
      select jsonb_object_agg(a::text || '_' || b::text, jsonb_build_array(
        (select count(*) from p where p.hire between a and b),
        (select count(*) from p where p.exit between a and b and p.exit <= v_today),
        (select coalesce(sum(greatest(0, p.exit - p.hire)), 0) from p
          where p.exit between a and b and p.exit <= v_today),
        (select count(*) from p where p.hire between a and b and greatest(0, v_today - p.hire) >= 30),
        (select count(*) from p where p.exit between a and b and p.exit <= v_today
          and greatest(0, p.exit - p.hire) < 182)
      ))
      from (select distinct a, b from unnest(v_ra, v_rb) r(a, b)) s
    ),
    -- [sum of tenure days, active count]
    'tenure', (
      select jsonb_object_agg(dt::text, jsonb_build_array(
        (select coalesce(sum(greatest(0, dt - p.hire)), 0) from p
          where p.hire <= dt and (p.exit is null or p.exit > dt)),
        (select count(*) from p where p.hire <= dt and (p.exit is null or p.exit > dt))))
      from unnest(array[v_to, v_to_m1, v_to_y1]) dt
    ),
    'allExits', (
      select jsonb_build_array(coalesce(sum(greatest(0, p.exit - p.hire)), 0), count(*))
      from p where p.exit <= v_today
    ),
    'areas', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', ar.name,
        'hcFrom', (select count(*) from p where p.dept = ar.name and p.hire <= p_from and (p.exit is null or p.exit > p_from)),
        'hcTo', (select count(*) from p where p.dept = ar.name and p.hire <= v_to and (p.exit is null or p.exit > v_to)),
        'hcYearAgo', (select count(*) from p where p.dept = ar.name and p.hire <= v_to_y1 and (p.exit is null or p.exit > v_to_y1)),
        'exits', (select count(*) from p where p.dept = ar.name and p.exit between p_from and v_to and p.exit <= v_today),
        'exits12', (select count(*) from p where p.dept = ar.name and p.exit between v_to_y1 and v_to and p.exit <= v_today)
      ) order by ar.first), '[]')
      from areas ar
    ),
    'countries', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', c.name,
        'hcFrom', (select count(*) from p where p.country = c.name and p.hire <= p_from and (p.exit is null or p.exit > p_from)),
        'hcTo', (select count(*) from p where p.country = c.name and p.hire <= v_to and (p.exit is null or p.exit > v_to)),
        'exits', (select count(*) from p where p.country = c.name and p.exit between p_from and v_to and p.exit <= v_today)
      ) order by c.first), '[]')
      from countries c
    ),
    'periodExits', jsonb_build_object(
      'byArea', (select coalesce(jsonb_object_agg(g.dept, g.n), '{}') from (
        select dept, count(*) as n from period_exits group by dept) g),
      'byTenure', (select coalesce(jsonb_object_agg(g.b, g.n), '{}') from (
        select case
            when greatest(0, exit - hire) < 91 then 'm0to3'
            when greatest(0, exit - hire) < 182 then 'm3to6'
            when greatest(0, exit - hire) < 365 then 'm6to12'
            when greatest(0, exit - hire) < 730 then 'y1to2'
            else 'y2plus' end as b, count(*) as n
        from period_exits group by 1) g),
      'early90', (select count(*) from period_exits where greatest(0, exit - hire) < 90),
      'voluntary', (select count(*) from period_exits where exit_type = 'resignation'),
      'involuntary', (select count(*) from period_exits where exit_type = 'termination'),
      'reasons', (select coalesce(jsonb_agg(jsonb_build_array(g.reason, g.n) order by g.n desc, g.first), '[]') from (
        select reason, count(*) as n, min(file_number) as first from period_exits
        where reason is not null group by reason) g)
    ),
    -- Hires of the period with at least 3, 5, 7, 30 and 35 days since joining.
    'funnel', (
      select jsonb_build_array(
        count(*) filter (where greatest(0, v_today - hire) >= 3),
        count(*) filter (where greatest(0, v_today - hire) >= 5),
        count(*) filter (where greatest(0, v_today - hire) >= 7),
        count(*) filter (where greatest(0, v_today - hire) >= 30),
        count(*) filter (where greatest(0, v_today - hire) >= 35))
      from period_hires
    ),
    'cohorts', (
      select jsonb_agg(jsonb_build_object(
        'start', c.qs,
        'end', private.analytics_shift(c.qs, 0, 3, -1),
        'hires', (select count(*) from p where p.hire between c.qs and private.analytics_shift(c.qs, 0, 3, -1)),
        'stayed', jsonb_build_array(
          (select count(*) from p where p.hire between c.qs and private.analytics_shift(c.qs, 0, 3, -1)
            and (p.exit is null or p.exit > private.analytics_shift(p.hire, 0, 3, 0))),
          (select count(*) from p where p.hire between c.qs and private.analytics_shift(c.qs, 0, 3, -1)
            and (p.exit is null or p.exit > private.analytics_shift(p.hire, 0, 6, 0))),
          (select count(*) from p where p.hire between c.qs and private.analytics_shift(c.qs, 0, 3, -1)
            and (p.exit is null or p.exit > private.analytics_shift(p.hire, 0, 12, 0))))
      ) order by c.k desc)
      from cohorts c
    ),
    -- Composition of the people active on `to`; `first` keeps the roster order for ties.
    'composition', jsonb_build_object(
      'gender', (select coalesce(jsonb_agg(jsonb_build_array(g.k, g.n) order by g.n desc, g.first), '[]') from (
        select case gender when 'female' then 'women' when 'male' then 'men'
            when 'non_binary' then 'nonBinary' else 'notReported' end as k,
          count(*) as n, min(file_number) as first
        from active_now group by 1) g),
      'modality', (select coalesce(jsonb_agg(jsonb_build_array(g.modality, g.n) order by g.n desc, g.first), '[]') from (
        select modality, count(*) as n, min(file_number) as first from active_now group by modality) g),
      'area', (select coalesce(jsonb_agg(jsonb_build_array(g.dept, g.n, g.days) order by g.n desc, g.first), '[]') from (
        select dept, count(*) as n, min(file_number) as first, sum(greatest(0, v_to - hire)) as days
        from active_now group by dept) g),
      'country', (select coalesce(jsonb_agg(jsonb_build_array(g.country, g.n) order by g.n desc, g.first), '[]') from (
        select country, count(*) as n, min(file_number) as first from active_now group by country) g),
      'age', (select coalesce(jsonb_object_agg(g.b, g.n), '{}') from (
        select case
            when floor(greatest(0, v_to - birth) / 365.25) <= 25 then '18-25'
            when floor(greatest(0, v_to - birth) / 365.25) <= 35 then '26-35'
            when floor(greatest(0, v_to - birth) / 365.25) <= 45 then '36-45'
            else '46+' end as b, count(*) as n
        from active_now where birth is not null group by 1) g),
      'tenure', (select coalesce(jsonb_object_agg(g.b, g.n), '{}') from (
        select case
            when greatest(0, v_to - hire) < 91 then 'm0to3'
            when greatest(0, v_to - hire) < 182 then 'm3to6'
            when greatest(0, v_to - hire) < 365 then 'm6to12'
            when greatest(0, v_to - hire) < 730 then 'y1to2'
            else 'y2plus' end as b, count(*) as n
        from active_now group by 1) g),
      'birthMonth', (select coalesce(jsonb_object_agg(g.mo, g.n), '{}') from (
        select extract(month from birth)::integer as mo, count(*) as n
        from active_now where birth is not null group by 1) g)
    ),
    -- Next work anniversaries within 60 days of today (people active today).
    'anniversaries', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', s.full_name, 'area', s.dept, 'years', s.years, 'when', s.nxt
      ) order by s.nxt, s.file_number), '[]')
      from (
        select r.*
        from (
          select q.*,
            extract(year from q.nxt_date)::integer - extract(year from q.hire)::integer as years
          from (
            select t.*,
              -- Same as the UI: "YYYY" + "-MM-DD" of the hire date; Feb 29 of a common year
              -- counts as Mar 1 for the distance but keeps its label.
              private.analytics_shift(make_date(t.y, 1, 1), 0,
                extract(month from t.hire)::integer - 1, extract(day from t.hire)::integer - 1) as nxt_date,
              t.y::text || to_char(t.hire, '-MM-DD') as nxt
            from (
              select p.full_name, p.dept, p.hire, p.file_number,
                case when extract(year from v_today)::integer::text || to_char(p.hire, '-MM-DD') < v_today::text
                  then extract(year from v_today)::integer + 1
                  else extract(year from v_today)::integer end as y
              from p
              where p.hire <= v_today and (p.exit is null or p.exit > v_today)
            ) t
          ) q
        ) r
        where r.years > 0 and greatest(0, r.nxt_date - v_today) <= 60
        order by r.nxt, r.file_number
        limit 4
      ) s
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function private.is_cancelled_hire(uuid, uuid) from public, anon, authenticated;
revoke all on function public.cancel_hire(uuid, uuid, text, inet), public.reopen_cancelled_hire(uuid, uuid, inet)
  from public, anon;
grant execute on function public.cancel_hire(uuid, uuid, text, inet), public.reopen_cancelled_hire(uuid, uuid, inet)
  to authenticated;

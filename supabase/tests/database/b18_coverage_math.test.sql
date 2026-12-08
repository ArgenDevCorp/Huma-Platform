-- B18: coverage computation (docs/plan/B18-cobertura-equipo.md, section A and T1 table).
-- Week of Monday 1 March 2027 (no Argentine holidays). private.coverage_grid is called as
-- postgres; one case compares a coverage_by_day cell with the grid row to pin the tuple order.
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@cm-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 're-' || current_setting('test.run') || '@cm-one.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'cm-one-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member');
-- a4 also holds calendar:view: a writer only (records:edit alone) gets the employee's own
-- absences hidden (b18_security_fixes), and the math below checks already_absent.
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'calendar', 'view');

-- Departments A..F and S (simulation), ten people each: employee id 5000..00<dept><nn>.
insert into public.departments (id, organization_id, name)
select ('40000000-0000-0000-0000-0000000000' || d)::uuid, '10000000-0000-0000-0000-000000000001', 'Dept ' || d
from unnest(array['0a', '0b', '0c', '0d', '0e', '0f', '05']) d;

insert into public.locations (id, organization_id, country, city) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Argentina', 'Rosario');

insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, hire_date, stage)
select ('50000000-0000-0000-0000-00000000' || d || lpad(n::text, 2, '0'))::uuid,
  '10000000-0000-0000-0000-000000000001', row_number() over (), 'P' || d || n, 'Test',
  ('40000000-0000-0000-0000-0000000000' || d)::uuid, '2020-01-01', 'active'
from unnest(array['0a', '0b', '0c', '0d', '0e', '0f', '05']) d, generate_series(1, 10) n;

create or replace function pg_temp.emp(d text, n int) returns uuid language sql as $$
  select ('50000000-0000-0000-0000-00000000' || d || lpad(n::text, 2, '0'))::uuid;
$$;
create or replace function pg_temp.dept(d text) returns uuid language sql as $$
  select ('40000000-0000-0000-0000-0000000000' || d)::uuid;
$$;
create or replace function pg_temp.type_id(k text) returns uuid language sql as $$
  select id from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' and key = k;
$$;
create or replace function pg_temp.absence(e uuid, s date, f date, h public.absence_half_day default 'none',
  k text default 'vacation') returns uuid language sql as $$
  insert into public.absences (organization_id, employee_id, type_id, start_on, end_on, half_day)
  values ('10000000-0000-0000-0000-000000000001', e, pg_temp.type_id(k), s, f, h) returning id;
$$;
create or replace function pg_temp.g(d text, day date, p_exclude uuid default null)
returns table (planned int, scheduled int, holiday_off int, not_started int, absent numeric, available numeric,
  pct numeric, non_working text, rule_applies boolean, breached boolean)
language sql as $$
  select planned, scheduled, holiday_off, not_started, absent, available, pct, non_working, rule_applies, breached
  from private.coverage_grid('10000000-0000-0000-0000-000000000001', day, day, 'department', pg_temp.dept(d),
    null, null, p_exclude);
$$;

-- A: Tue full absence (a1), Wed half day 'start' (a2).
select set_config('test.a_tue', pg_temp.absence(pg_temp.emp('0a', 1), '2027-03-02', '2027-03-02')::text, true);
select pg_temp.absence(pg_temp.emp('0a', 2), '2027-03-03', '2027-03-03', 'start');
-- B: Mon-Wed 'both' (b1); Fri-Mon (b2); cancelled Thu (b3); rule 90 % all week.
select pg_temp.absence(pg_temp.emp('0b', 1), '2027-03-01', '2027-03-03', 'both');
select pg_temp.absence(pg_temp.emp('0b', 2), '2027-03-05', '2027-03-08');
select set_config('test.b_cancel', pg_temp.absence(pg_temp.emp('0b', 3), '2027-03-04', '2027-03-04')::text, true);
update public.absences set cancelled_at = now() where id = current_setting('test.b_cancel')::uuid;
insert into public.coverage_rules (organization_id, department_id, min_available_pct, weekdays)
values ('10000000-0000-0000-0000-000000000001', pg_temp.dept('0b'), 90, '{1,2,3,4,5,6,7}');
-- C: c1 hired 3 March; c2 leaves 2 March.
update public.employees set hire_date = '2027-03-03' where id = pg_temp.emp('0c', 1);
update public.employees set exit_date = '2027-03-02', stage = 'exited' where id = pg_temp.emp('0c', 2);
-- D: Mon 1.5 absent (8.5 available); rule changes along the test.
select pg_temp.absence(pg_temp.emp('0d', 1), '2027-03-01', '2027-03-01');
select pg_temp.absence(pg_temp.emp('0d', 2), '2027-03-01', '2027-03-01', 'end');
insert into public.coverage_rules (organization_id, department_id, min_available_pct, weekdays)
values ('10000000-0000-0000-0000-000000000001', pg_temp.dept('0d'), 90, '{1,2,3,4,5}');
-- E: manager e1 with three reports; e5, e6 at a location.
update public.employees set manager_id = pg_temp.emp('0e', 1) where id in (pg_temp.emp('0e', 2), pg_temp.emp('0e', 3), pg_temp.emp('0e', 4));
update public.employees set location_id = '30000000-0000-0000-0000-000000000001' where id in (pg_temp.emp('0e', 5), pg_temp.emp('0e', 6));
-- F: f10 starts in June (holiday + not_started case).
update public.employees set hire_date = '2027-06-01' where id = pg_temp.emp('0f', 10);

select plan(44);

-- ---------------------------------------------------------------- A
select results_eq($$select available, pct from pg_temp.g('0a', '2027-03-01')$$,
  $$values (10.0::numeric, 100.0::numeric)$$, 'business day without absences: 10/10, 100');
select results_eq($$select available, pct from pg_temp.g('0a', '2027-03-02')$$,
  $$values (9.0::numeric, 90.0::numeric)$$, 'one full-day absence: 9, 90.0');
select results_eq($$select absent, available, pct from pg_temp.g('0a', '2027-03-03')$$,
  $$values (0.5::numeric, 9.5::numeric, 95.0::numeric)$$, 'single half day: 0.5, 9.5, 95.0');
select results_eq($$select available from pg_temp.g('0a', '2027-03-02', current_setting('test.a_tue')::uuid)$$,
  $$values (10.0::numeric)$$, 'p_exclude_absence removes the absence');

-- ---------------------------------------------------------------- B
select results_eq($$select absent from pg_temp.g('0b', '2027-03-01') union all select absent from pg_temp.g('0b', '2027-03-02')
  union all select absent from pg_temp.g('0b', '2027-03-03')$$,
  $$values (0.5::numeric), (1.0), (0.5)$$, 'Mon-Wed with half_day both: 0.5 / 1 / 0.5');
select results_eq($$select scheduled, non_working, pct, breached from pg_temp.g('0b', '2027-03-06')$$,
  $$values (0, 'rest'::text, null::numeric, false)$$, 'Saturday: scheduled 0, rest, pct null, no breach even with day 6 in the rule');
select results_eq($$select absent from pg_temp.g('0b', '2027-03-07')$$, $$values (0.0::numeric)$$,
  'Fri-Mon absence: Sunday has no effect');
select results_eq($$select absent from pg_temp.g('0b', '2027-03-05')$$, $$values (1.0::numeric)$$,
  'Fri-Mon absence counts on Friday');
select results_eq($$select absent from pg_temp.g('0b', '2027-03-04')$$, $$values (0.0::numeric)$$,
  'a cancelled absence does not count');

-- ---------------------------------------------------------------- C
select results_eq($$select planned, not_started, available from pg_temp.g('0c', '2027-03-01')$$,
  $$values (10, 1, 9.0::numeric)$$, 'hire on 3 March: not_started on 1 March');
select results_eq($$select planned, not_started, available from pg_temp.g('0c', '2027-03-02')$$,
  $$values (9, 1, 8.0::numeric)$$, 'exit on 2 March: not planned on the 2nd');
select results_eq($$select planned, not_started, available from pg_temp.g('0c', '2027-03-03')$$,
  $$values (9, 0, 9.0::numeric)$$, 'from the hire date the person is available');

-- ---------------------------------------------------------------- D (rules)
select results_eq($$select available, rule_applies, breached from pg_temp.g('0d', '2027-03-01')$$,
  $$values (8.5::numeric, true, true)$$, 'rule 90 % with 8.5 available: breached');
update public.coverage_rules set min_available_pct = 85 where department_id = pg_temp.dept('0d');
select results_eq($$select breached from pg_temp.g('0d', '2027-03-01')$$, $$values (false)$$,
  'rule 85 % with 8.5: not breached (exact equality)');
update public.coverage_rules set min_available_pct = null, min_available_count = 9 where department_id = pg_temp.dept('0d');
select results_eq($$select breached from pg_temp.g('0d', '2027-03-01')$$, $$values (true)$$,
  'min_available_count 9 with 8.5: breached');
update public.coverage_rules set weekdays = '{1,2,3}' where department_id = pg_temp.dept('0d');
select results_eq($$select rule_applies from pg_temp.g('0d', '2027-03-04')$$, $$values (false)$$,
  'weekdays {1,2,3}: Thursday does not apply');
update public.coverage_rules set enabled = false where department_id = pg_temp.dept('0d');
select results_eq($$select rule_applies, breached from pg_temp.g('0d', '2027-03-01')$$, $$values (false, false)$$,
  'disabled rule does not apply');
select is((select count(*)::int from private.coverage_grid('10000000-0000-0000-0000-000000000001', '2027-03-01', '2027-03-01')
  where rule_id is not null), 2, 'rule_id only for departments with a rule');

-- ---------------------------------------------------------------- E (manager, location)
select results_eq($$select group_name, planned from private.coverage_grid('10000000-0000-0000-0000-000000000001',
  '2027-03-01', '2027-03-01', 'manager')$$, $$values ('P0e1 Test'::text, 3)$$,
  'group by manager: the manager name, people without a manager do not appear');
select is((select rule_id from private.coverage_grid('10000000-0000-0000-0000-000000000001', '2027-03-01', '2027-03-01',
  'manager')), null, 'manager groups have no rule');
select results_eq($$select planned from private.coverage_grid('10000000-0000-0000-0000-000000000001',
  '2027-03-01', '2027-03-01', 'department', null, '30000000-0000-0000-0000-000000000001')$$, $$values (2)$$,
  'location filter counts only that location');
select throws_ok($$select * from private.coverage_grid('10000000-0000-0000-0000-000000000001', '2027-03-02', '2027-03-01')$$,
  '22023', null, 'grid rejects p_to < p_from');
select throws_ok($$select * from private.coverage_grid('10000000-0000-0000-0000-000000000001', '2027-01-01', '2028-01-03')$$,
  '22023', null, 'grid rejects more than 367 days');

-- ---------------------------------------------------------------- coverage_off_days (B17 seam)
select ok((select count(*) = count(distinct (employee_id, day)) and bool_and(extract(isodow from day) in (6, 7)) and count(*) = 8
  from private.coverage_off_days('10000000-0000-0000-0000-000000000001', '2027-03-01', '2027-03-14',
    array[pg_temp.emp('0a', 1), pg_temp.emp('0a', 2)])),
  'coverage_off_days: one row per person and day, only Saturdays and Sundays (default agreement, no holidays)');

-- ---------------------------------------------------------------- tuple order
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is(
  (select g -> 'cells' -> 1 from jsonb_array_elements(public.coverage_by_day('10000000-0000-0000-0000-000000000001',
     '2027-03-01', '2027-03-07', 'department', pg_temp.dept('0b')) -> 'groups') g),
  '[10, 10, 0, 0, 1.0, 0.0, 9.0, 90.0, null, true, false]'::jsonb,
  'coverage_by_day tuple: planned, scheduled, holidayOff, notStarted, absent, pending, available, pct, nonWorking, ruleApplies, breached');
select is(
  (select jsonb_array_length(g -> 'cells') from jsonb_array_elements(public.coverage_by_day('10000000-0000-0000-0000-000000000001',
     '2027-03-01', '2027-03-07', 'department', pg_temp.dept('0b')) -> 'groups') g), 7, 'one entry per day');

-- ---------------------------------------------------------------- simulation (records:edit writer)
reset role;
insert into public.coverage_rules (organization_id, department_id, min_available_pct, weekdays)
values ('10000000-0000-0000-0000-000000000001', pg_temp.dept('05'), 90, '{1,2,3,4,5}');
select pg_temp.absence(pg_temp.emp('05', 2), '2027-03-02', '2027-03-03');
select pg_temp.absence(pg_temp.emp('05', 3), '2027-03-03', '2027-03-03');
select set_config('test.own_thu', pg_temp.absence(pg_temp.emp('05', 1), '2027-03-04', '2027-03-04', 'none', 'sick')::text, true);
update public.employees set manager_id = pg_temp.emp('05', 10) where id in (pg_temp.emp('05', 1), pg_temp.emp('05', 2), pg_temp.emp('05', 3));
insert into public.coverage_blackouts (id, organization_id, name, start_on, end_on, mode, applies_to_all) values
  ('70000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Cierre', '2027-03-01', '2027-03-03', 'warn', true),
  ('70000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Otra área', '2027-03-01', '2027-03-03', 'block_requests', false),
  ('70000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Temporada', '2027-03-05', '2027-03-05', 'block_requests', true);
insert into public.coverage_blackout_departments (organization_id, blackout_id, department_id) values
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000002', pg_temp.dept('0a'));

select set_config('test.vac', pg_temp.type_id('vacation')::text, true);
select set_config('test.sick', pg_temp.type_id('sick')::text, true);
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select set_config('test.imp', public.check_absence_coverage('10000000-0000-0000-0000-000000000001', pg_temp.emp('05', 1),
  '2027-03-01', '2027-03-06', 'none', current_setting('test.vac')::uuid)::text, true);
create or replace function pg_temp.day(i int) returns jsonb language sql as $$
  select (current_setting('test.imp')::jsonb -> 'days') -> i;
$$;
select results_eq($$select (pg_temp.day(0) ->> 'before')::numeric, (pg_temp.day(0) ->> 'after')::numeric, pg_temp.day(0) ->> 'breach'$$,
  $$values (10.0::numeric, 9.0::numeric, null::text)$$, 'Monday 10 -> 9 stays at the minimum');
select results_eq($$select (pg_temp.day(1) ->> 'before')::numeric, (pg_temp.day(1) ->> 'after')::numeric, pg_temp.day(1) ->> 'breach'$$,
  $$values (9.0::numeric, 8.0::numeric, 'caused'::text)$$, 'Tuesday 9 -> 8: caused');
select is(pg_temp.day(2) ->> 'breach', 'worsened', 'a day already at 80 %: worsened');
select results_eq($$select pg_temp.day(3) ->> 'own', (pg_temp.day(3) ->> 'before') = (pg_temp.day(3) ->> 'after')$$,
  $$values ('already_absent'::text, true)$$, 'overlap with an own absence: already_absent, no impact');
select results_eq($$select pg_temp.day(5) ->> 'own', pg_temp.day(5) ->> 'breach'$$,
  $$values ('rest'::text, null::text)$$, 'Saturday: own rest, no impact');
select is((current_setting('test.imp')::jsonb ->> 'causedDays')::int, 1, 'causedDays');
select is((current_setting('test.imp')::jsonb -> 'team' ->> 'managerName'), 'P0510 Test', 'team of the same manager');
select is((current_setting('test.imp')::jsonb -> 'team' -> 'days' -> 0 ->> 'scheduled')::int, 3, 'team counts the direct reports');
select is((select string_agg(b ->> 'name', ',' order by b ->> 'name') from jsonb_array_elements(current_setting('test.imp')::jsonb -> 'blackouts') b),
  'Cierre,Temporada', 'company-wide key dates appear; another department''s do not');
select is((current_setting('test.imp')::jsonb ->> 'blocked')::boolean, true, 'block_requests with vacation: blocked');
select is((public.check_absence_coverage('10000000-0000-0000-0000-000000000001', pg_temp.emp('05', 1),
  '2027-03-01', '2027-03-06', 'none', current_setting('test.sick')::uuid) ->> 'blocked')::boolean, false, 'with sick: not blocked');
select is((select bool_and((d ->> 'pending')::numeric = 0) from jsonb_array_elements(current_setting('test.imp')::jsonb -> 'days') d),
  true, 'pending is 0 for every day');
select is((public.check_absence_coverage('10000000-0000-0000-0000-000000000001', pg_temp.emp('05', 1),
  '2027-03-05', '2027-03-05', 'start') -> 'days' -> 0 ->> 'after')::numeric, 9.5, 'half day subtracts 0.5');
select is((public.check_absence_coverage('10000000-0000-0000-0000-000000000001', pg_temp.emp('05', 1),
  '2027-03-04', '2027-03-04', 'none', null, current_setting('test.own_thu')::uuid) -> 'days' -> 0 ->> 'own'), 'working',
  'p_exclude_absence: the edited absence is not counted twice');
reset role;
select is(private.coverage_blocking_blackouts('10000000-0000-0000-0000-000000000001', pg_temp.emp('05', 1),
  pg_temp.type_id('vacation'), '2027-03-01', '2027-03-06'), array['70000000-0000-0000-0000-000000000003'::uuid],
  'coverage_blocking_blackouts returns the same ids');

-- ---------------------------------------------------------------- holidays (seam redefined in the transaction)
create or replace function private.coverage_off_days(p_org uuid, p_from date, p_to date, p_employees uuid[] default null)
returns table (employee_id uuid, day date, reason text)
language sql stable security definer set search_path = ''
as $$
  select e.id, g.d::date,
    case when extract(isodow from g.d) in (6, 7) then 'rest' else 'holiday' end
  from public.employees e
  cross join generate_series(p_from, p_to, interval '1 day') g (d)
  where e.organization_id = p_org and (p_employees is null or e.id = any (p_employees))
    and (extract(isodow from g.d) in (6, 7)
      or (g.d::date = '2027-03-04' and (e.first_name in ('P0a1', 'P0a2', 'P0a3') or (e.first_name like 'P0f%' and e.first_name <> 'P0f10')))
      or (g.d::date = '2027-03-05' and e.first_name like 'P0a%'));
$$;
select results_eq($$select holiday_off, available, pct from pg_temp.g('0a', '2027-03-04')$$,
  $$values (3, 7.0::numeric, 70.0::numeric)$$, 'partial holiday: 7/10, 70.0');
select results_eq($$select non_working, pct from pg_temp.g('0a', '2027-03-05')$$,
  $$values ('holiday'::text, null::numeric)$$, 'full holiday: non_working holiday');
select results_eq($$select non_working, pct, breached from pg_temp.g('0f', '2027-03-04')$$,
  $$values ('holiday'::text, null::numeric, false)$$, '9 on holiday + 1 not started: holiday, pct null, no breach');

select * from finish();
rollback;

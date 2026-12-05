-- People analytics (public.analytics_people): permission, tenant isolation, RLS and pinned
-- figures over a small fixture with a fixed "today".
begin;

create extension if not exists pgtap with schema extensions;

select plan(25);

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000e0a1', ('anview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000e0a2', ('payview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000e0a3', ('noperm-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000e0b1', ('anview2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-00000000e001', 'Analytics One', 'an-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-00000000e002', 'Analytics Two', 'an-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-00000000e0a1', '10000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000e0a1', 'member'),
  ('20000000-0000-0000-0000-00000000e0a2', '10000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000e0a2', 'member'),
  ('20000000-0000-0000-0000-00000000e0a3', '10000000-0000-0000-0000-00000000e001', '00000000-0000-0000-0000-00000000e0a3', 'member'),
  ('20000000-0000-0000-0000-00000000e0b1', '10000000-0000-0000-0000-00000000e002', '00000000-0000-0000-0000-00000000e0b1', 'member');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-00000000e0a1', 'analytics', 'view'),
  ('20000000-0000-0000-0000-00000000e0a2', 'payroll', 'view'),
  ('20000000-0000-0000-0000-00000000e0b1', 'analytics', 'view');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-00000000e0a1', '10000000-0000-0000-0000-00000000e001', 'Engineering'),
  ('40000000-0000-0000-0000-00000000e0a2', '10000000-0000-0000-0000-00000000e001', 'Sales'),
  ('40000000-0000-0000-0000-00000000e0b1', '10000000-0000-0000-0000-00000000e002', 'Engineering');
insert into public.locations (id, organization_id, country, city) values
  ('41000000-0000-0000-0000-00000000e0a1', '10000000-0000-0000-0000-00000000e001', 'Argentina', 'CABA'),
  ('41000000-0000-0000-0000-00000000e0a2', '10000000-0000-0000-0000-00000000e001', 'Uruguay', 'Montevideo');

-- Org one, today = 2026-10-30, period 2026-01-01 .. 2026-10-30:
--   1 Ana    Engineering AR  hired 2020-05-10, active, female, born 1990
--   2 Beto   Engineering AR  hired 2026-02-01, exited 2026-04-15 (resignation, "Better offer")
--   3 Carla  Sales       UY  hired 2026-10-20 (10 days: in onboarding), non_binary
--   4 Dani   Sales       --  hired 2024-11-15, leaving 2026-12-31 (not an exit yet)
--   5 Eva    Sales       UY  upcoming hire 2026-11-10 (excluded)
--   6 Fede   Sales       UY  hired 2025-01-10, exited 2026-08-31 (termination, "Performance")
insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, location_id,
  modality, gender, birth_date, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-00000000e0a1', '10000000-0000-0000-0000-00000000e001', 1, 'Ana', 'Uno',
   '40000000-0000-0000-0000-00000000e0a1', '41000000-0000-0000-0000-00000000e0a1', 'remote', 'female', '1990-01-01', '2020-05-10', null, 'active'),
  ('50000000-0000-0000-0000-00000000e0a2', '10000000-0000-0000-0000-00000000e001', 2, 'Beto', 'Dos',
   '40000000-0000-0000-0000-00000000e0a1', '41000000-0000-0000-0000-00000000e0a1', 'hybrid', 'male', '1995-01-01', '2026-02-01', '2026-04-15', 'exited'),
  ('50000000-0000-0000-0000-00000000e0a3', '10000000-0000-0000-0000-00000000e001', 3, 'Carla', 'Tres',
   '40000000-0000-0000-0000-00000000e0a2', '41000000-0000-0000-0000-00000000e0a2', 'on_site', 'non_binary', null, '2026-10-20', null, 'onboarding'),
  ('50000000-0000-0000-0000-00000000e0a4', '10000000-0000-0000-0000-00000000e001', 4, 'Dani', 'Cuatro',
   '40000000-0000-0000-0000-00000000e0a2', null, 'remote', null, null, '2024-11-15', '2026-12-31', 'offboarding'),
  ('50000000-0000-0000-0000-00000000e0a5', '10000000-0000-0000-0000-00000000e001', 5, 'Eva', 'Cinco',
   '40000000-0000-0000-0000-00000000e0a2', '41000000-0000-0000-0000-00000000e0a2', 'remote', null, null, '2026-11-10', null, 'upcoming_hire'),
  ('50000000-0000-0000-0000-00000000e0a6', '10000000-0000-0000-0000-00000000e001', 6, 'Fede', 'Seis',
   '40000000-0000-0000-0000-00000000e0a2', '41000000-0000-0000-0000-00000000e0a2', 'remote', 'male', '1985-06-01', '2025-01-10', '2026-08-31', 'exited'),
  -- Org two: one active person that must never show up in org one.
  ('50000000-0000-0000-0000-00000000e0b1', '10000000-0000-0000-0000-00000000e002', 1, 'Otra', 'Org',
   '40000000-0000-0000-0000-00000000e0b1', null, 'remote', null, null, '2021-01-01', null, 'active');

insert into public.exit_details (organization_id, employee_id, exit_date, exit_type, reason, status) values
  ('10000000-0000-0000-0000-00000000e001', '50000000-0000-0000-0000-00000000e0a2', '2026-04-15', 'resignation', 'Better offer', 'completed'),
  ('10000000-0000-0000-0000-00000000e001', '50000000-0000-0000-0000-00000000e0a4', '2026-12-31', 'resignation', 'Relocation', 'in_progress'),
  ('10000000-0000-0000-0000-00000000e001', '50000000-0000-0000-0000-00000000e0a6', '2026-08-31', 'termination', 'Performance', 'completed');

-- ---------------------------------------------------------------------------------------------
-- Date helper mirrors JavaScript Date overflow.
select is(private.analytics_shift('2026-03-31', 0, -1, 0), '2026-03-03'::date, 'shift: Mar 31 minus a month overflows like JS');
select is(private.analytics_shift('2024-02-29', -1, 0, 0), '2023-03-01'::date, 'shift: Feb 29 minus a year is Mar 1');
select is(private.analytics_shift('2026-01-01', 0, 1, -1), '2026-01-31'::date, 'shift: month end');

-- Grants.
select ok(not has_function_privilege('anon', 'public.analytics_people(uuid, date, date, text, date)', 'execute'),
  'anon cannot execute analytics_people');
select ok(has_function_privilege('authenticated', 'public.analytics_people(uuid, date, date, text, date)', 'execute'),
  'authenticated can execute analytics_people');

-- Permission.
select pg_temp.login('00000000-0000-0000-0000-00000000e0a2');
select throws_ok($$ select public.analytics_people('10000000-0000-0000-0000-00000000e001', '2026-01-01', '2026-10-30') $$,
  '42501', null, 'payroll:view without analytics:view is rejected');
select pg_temp.login('00000000-0000-0000-0000-00000000e0a3');
select throws_ok($$ select public.analytics_people('10000000-0000-0000-0000-00000000e001', '2026-01-01', '2026-10-30') $$,
  '42501', null, 'a member without permissions is rejected');

-- Tenant isolation: an analytics viewer of org two cannot read org one.
select pg_temp.login('00000000-0000-0000-0000-00000000e0b1');
select throws_ok($$ select public.analytics_people('10000000-0000-0000-0000-00000000e001', '2026-01-01', '2026-10-30') $$,
  '42501', null, 'analytics viewer of another org is rejected');
select is((public.analytics_people('10000000-0000-0000-0000-00000000e002', '2026-01-01', '2026-10-30', 'all', '2026-10-30')->>'rosterCount')::int,
  1, 'org two only sees its own roster');

-- Pinned figures for org one.
select pg_temp.login('00000000-0000-0000-0000-00000000e0a1');
create temporary table r on commit drop as
  select public.analytics_people('10000000-0000-0000-0000-00000000e001', '2026-01-01', '2026-10-30', 'all', '2026-10-30') as j;

select is((select (j->>'rosterCount')::int from r), 6, 'roster count includes upcoming hires (as the roster did)');
select is((select (j->'hc'->>'2026-10-30')::int from r), 3, 'headcount on to: Ana, Carla, Dani');
select is((select (j->'hc'->>'2026-01-01')::int from r), 3, 'headcount on from: Ana, Dani, Fede');
select is((select j->'ranges'->'2026-01-01_2026-10-30' from r), '[2, 2, 671, 1, 1]'::jsonb,
  'period: 2 hires, 2 exits, 671 days to exit, 1 hire past 30 days, 1 early exit');
select is((select j->'periodExits'->'reasons' from r), '[["Better offer", 1], ["Performance", 1]]'::jsonb,
  'exit reasons of the period, leaving people excluded');
select is((select (j->'periodExits'->>'voluntary')::int + (j->'periodExits'->>'involuntary')::int * 10 from r), 11,
  'one voluntary and one involuntary exit');
select is((select j->'composition'->'gender' from r), '[["women", 1], ["nonBinary", 1], ["notReported", 1]]'::jsonb,
  'gender composition of active people in roster order for ties');
select is((select j->'composition'->'country' from r), '[["Argentina", 1], ["Uruguay", 1], [null, 1]]'::jsonb,
  'country composition, no country as null');
select is((select j->'funnel' from r), '[2, 2, 2, 1, 1]'::jsonb, 'funnel: Carla (10 days) is past 7 but not 30 days');
select is((select jsonb_array_length(j->'areas') from r), 2, 'two areas in the population');

-- Area filter.
select is((public.analytics_people('10000000-0000-0000-0000-00000000e001', '2026-01-01', '2026-10-30', 'Sales', '2026-10-30')->'hc'->>'2026-10-30')::int,
  2, 'area filter: Sales headcount on to');

-- Area is a bound parameter, never SQL: an injection-shaped value matches no department.
select is((public.analytics_people('10000000-0000-0000-0000-00000000e001', '2026-01-01', '2026-10-30',
    $a$x' or '1'='1$a$, '2026-10-30')->'hc'->>'2026-10-30')::int,
  0, 'area filter: injection-shaped value returns no people');
-- No individual data from another org leaks into names (anniversaries) of org one.
select ok(not exists (
    select 1 from r, jsonb_array_elements(j->'anniversaries') a where a->>'name' like 'Otra%'),
  'anniversaries never include people of another org');

-- RLS still applies under the function (security invoker): with analytics revoked, nothing.
select pg_temp.logout();
delete from public.module_permissions where membership_id = '20000000-0000-0000-0000-00000000e0a1';
select pg_temp.login('00000000-0000-0000-0000-00000000e0a1');
select throws_ok($$ select public.analytics_people('10000000-0000-0000-0000-00000000e001', '2026-01-01', '2026-10-30') $$,
  '42501', null, 'revoking analytics:view takes effect immediately');

-- A suspended member with analytics:view is rejected.
select pg_temp.logout();
update public.memberships set status = 'suspended' where id = '20000000-0000-0000-0000-00000000e0b1';
select pg_temp.login('00000000-0000-0000-0000-00000000e0b1');
select throws_ok($$ select public.analytics_people('10000000-0000-0000-0000-00000000e002', '2026-01-01', '2026-10-30') $$,
  '42501', null, 'a suspended member is rejected');

select pg_temp.logout();
select is((select prosecdef from pg_proc where oid = 'public.analytics_people(uuid, date, date, text, date)'::regprocedure),
  false, 'analytics_people is security invoker (RLS of the caller applies)');

select * from finish();
rollback;

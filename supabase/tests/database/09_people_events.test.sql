-- B2: lifecycle events are append-only for every role, org deletion cascades, org
-- timezone drives "today", and the roster lifecycle follows rule 1.6 at the boundaries.
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

-- Per-run suffix for slugs and mails, so the file does not depend on an empty database.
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
  ('00000000-0000-0000-0000-0000000000a1', ('owner1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', ('owner2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'org-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'org-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');

-- Rule 1.6 boundary fixture, relative to org one's "today".
create temp table t (today date) on commit drop;
insert into t select private.org_today('10000000-0000-0000-0000-000000000001');

insert into public.employees (id, organization_id, first_name, department_id, hire_date, stage, exit_date)
select v.id::uuid, '10000000-0000-0000-0000-000000000001', v.name, '40000000-0000-0000-0000-0000000000a1',
  t.today + v.hire_offset, v.stage::public.employee_stage, t.today + v.exit_offset
from t, (values
  ('50000000-0000-0000-0000-000000000001', 'ExitToday', -100, 'offboarding', 0),
  ('50000000-0000-0000-0000-000000000002', 'ExitTomorrow', -100, 'offboarding', 1),
  ('50000000-0000-0000-0000-000000000003', 'ExitedYesterday', -100, 'exited', -1),
  ('50000000-0000-0000-0000-000000000004', 'HireTodayUpcoming', 0, 'upcoming_hire', null),
  ('50000000-0000-0000-0000-000000000005', 'HireTomorrowActive', 1, 'active', null),
  ('50000000-0000-0000-0000-000000000006', 'HireTomorrowUpcoming', 1, 'upcoming_hire', null),
  ('50000000-0000-0000-0000-000000000007', 'HireTomorrowOnboarding', 1, 'onboarding', null)
) as v (id, name, hire_offset, stage, exit_offset);

insert into public.employees (id, organization_id, first_name, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Other',
   '40000000-0000-0000-0000-0000000000b1', '2024-01-01', 'active');

insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date, to_stage)
select e.organization_id, e.id, 'hired', e.hire_date, e.stage from public.employees e where e.organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
insert into public.employee_personal (employee_id, organization_id) values
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002');

select plan(27);

-- ---------------------------------------------------------------------------
-- Append-only lifecycle events
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$update public.employment_lifecycle_events set changes = '{"x":1}'$$, '42501', null,
  'owner cannot update lifecycle events');
select throws_ok($$delete from public.employment_lifecycle_events$$, '42501', null, 'owner cannot delete lifecycle events');

select pg_temp.logout();
set local role service_role;
select lives_ok($$insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date, changes)
  values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000005', 'profile_updated', current_date, '{"source":"seed"}')$$,
  'service_role can append lifecycle events (seed)');
-- No UPDATE grant (42501 permission denied) and, behind it, the append-only trigger.
select throws_ok($$update public.employment_lifecycle_events set changes = '{}'$$, '42501', null,
  'service_role cannot update lifecycle events');
reset role;
select throws_ok($$update public.employment_lifecycle_events set changes = '{}'$$, '42501', 'employment_lifecycle_events is append-only',
  'postgres cannot update lifecycle events');
select throws_ok($$delete from public.employment_lifecycle_events$$, '42501', 'employment_lifecycle_events is append-only',
  'postgres cannot delete lifecycle events');
select throws_ok($$truncate public.employment_lifecycle_events$$, '42501', 'employment_lifecycle_events is append-only',
  'postgres cannot truncate lifecycle events');
select throws_ok($$delete from public.employees where id = '50000000-0000-0000-0000-000000000005'$$, '42501',
  'employment_lifecycle_events is append-only', 'deleting an employee with history is blocked');
select is((select count(*)::int from public.employment_lifecycle_events where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002')), 9, 'no lifecycle event was removed');

-- ---------------------------------------------------------------------------
-- Roster lifecycle (rule 1.6) at the boundaries
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select lifecycle from public.employee_roster where first_name = 'ExitToday'), 'exited', 'exit today -> exited');
select is((select lifecycle from public.employee_roster where first_name = 'ExitTomorrow'), 'leaving', 'exit tomorrow -> leaving');
select is((select lifecycle from public.employee_roster where first_name = 'ExitedYesterday'), 'exited', 'exited yesterday -> exited');
select is((select lifecycle from public.employee_roster where first_name = 'HireTodayUpcoming'), 'active', 'hire today -> active');
select is((select lifecycle from public.employee_roster where first_name = 'HireTomorrowActive'), 'active',
  'hire tomorrow with stage active -> active');
select is((select lifecycle from public.employee_roster where first_name = 'HireTomorrowUpcoming'), 'upcoming',
  'hire tomorrow with stage upcoming_hire -> upcoming');
select is((select lifecycle from public.employee_roster where first_name = 'HireTomorrowOnboarding'), 'upcoming',
  'hire tomorrow with stage onboarding -> upcoming');
select ok((select search_text = 'hiretomorrowactive  engineering    ' || file_number
  from public.employee_roster where first_name = 'HireTomorrowActive'), 'search_text is lower-cased and includes the file number');

-- ---------------------------------------------------------------------------
-- Organization timezone
-- ---------------------------------------------------------------------------
select pg_temp.logout();
select is((select timezone from public.organizations where id = '10000000-0000-0000-0000-000000000002'),
  'America/Argentina/Buenos_Aires', 'default organization timezone');
select is(private.org_today('10000000-0000-0000-0000-000000000002'),
  (now() at time zone 'America/Argentina/Buenos_Aires')::date, 'org_today uses the default timezone');
update public.organizations set timezone = 'Pacific/Kiritimati' where id = '10000000-0000-0000-0000-000000000001';
select is(private.org_today('10000000-0000-0000-0000-000000000001'), (now() at time zone 'Pacific/Kiritimati')::date,
  'org_today honors UTC+14');
update public.organizations set timezone = 'Pacific/Pago_Pago' where id = '10000000-0000-0000-0000-000000000002';
select is(private.org_today('10000000-0000-0000-0000-000000000002'), (now() at time zone 'Pacific/Pago_Pago')::date,
  'org_today honors UTC-11');
select ok(private.org_today('10000000-0000-0000-0000-000000000001') - private.org_today('10000000-0000-0000-0000-000000000002') between 1 and 2,
  'organizations 25 hours apart have different todays');
select throws_ok($$update public.organizations set timezone = 'Mars/Olympus_Mons' where id = '10000000-0000-0000-0000-000000000001'$$,
  '22023', null, 'invalid timezone rejected on update');
select throws_ok($$insert into public.organizations (name, slug, timezone) values ('Bad', 'bad-tz', 'Not/AZone')$$,
  '22023', null, 'invalid timezone rejected on insert');

-- ---------------------------------------------------------------------------
-- Deleting an organization cascades through its people data (events included)
-- ---------------------------------------------------------------------------
select lives_ok($$delete from public.organizations where id = '10000000-0000-0000-0000-000000000002'$$,
  'organization delete cascades past the append-only guard');
select is((select count(*)::int from public.employees where organization_id = '10000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.employment_lifecycle_events where organization_id = '10000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.employee_personal where organization_id = '10000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.departments where organization_id = '10000000-0000-0000-0000-000000000002'), 0,
  'org two people data is gone');
select is((select count(*)::int from public.employment_lifecycle_events where organization_id = '10000000-0000-0000-0000-000000000001'), 8,
  'org one events untouched');

select * from finish();
rollback;

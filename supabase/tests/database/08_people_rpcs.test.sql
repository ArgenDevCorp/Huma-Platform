-- B2 write RPCs: module permission checks, foreign organizations, lifecycle transitions
-- (docs/B2-DESIGN.md 1.6), file numbers, named unique constraints, immutable
-- organization_id, and audit + lifecycle event written atomically with the change.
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

-- Hires through the RPC as the current role and remembers the id under `key`.
create or replace function pg_temp.hire(
  key text, org uuid, first_name text, email text, hire_date date,
  start_onboarding boolean default false, sensitive jsonb default null
) returns integer language plpgsql as $$
declare v_id uuid; v_file int;
begin
  select h.id, h.file_number into v_id, v_file from public.hire_employee(org,
    jsonb_build_object('firstName', first_name, 'lastName', 'Test', 'workEmail', email, 'position', 'Dev',
      'departmentName', 'Engineering', 'country', 'Argentina', 'city', 'CABA', 'modality', 'hybrid',
      'contractType', 'employee', 'workSchedule', 'full_time', 'hireDate', hire_date),
    '{"phone": "123", "hasChildren": false, "secondaryLanguages": ["en"], "hasUniversity": false}',
    sensitive, start_onboarding, null, '10.0.0.1') h;
  perform set_config('t.' || key, v_id::text, false);
  return v_file;
end $$;

create or replace function pg_temp.emp(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid;
$$;

create or replace function pg_temp.today() returns date language sql as $$
  select private.org_today('10000000-0000-0000-0000-000000000001');
$$;

create or replace function pg_temp.stage(key text) returns text language sql security definer as $$
  select stage::text from public.employees where id = pg_temp.emp(key);
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', ('owner1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', ('payview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', ('recedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a7', ('payedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', ('owner2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'org-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'org-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a6', 'member'),
  ('20000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a7', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a3', 'payroll', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'offboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a6', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a7', 'payroll', 'edit');

select plan(99);

-- ---------------------------------------------------------------------------
-- File numbers: sequential per org, independent across orgs, unique
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is(pg_temp.hire('e1', '10000000-0000-0000-0000-000000000001', 'Uno', 'e1@one.test', pg_temp.today() - 100), 1,
  'first hire of org one gets file number 1');
select is(pg_temp.hire('e2', '10000000-0000-0000-0000-000000000001', 'Dos', 'e2@one.test', pg_temp.today() - 100), 2,
  'second hire of org one gets file number 2');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is(pg_temp.hire('x1', '10000000-0000-0000-0000-000000000002', 'Otro', 'e1@one.test', pg_temp.today() - 100), 1,
  'org two numbers independently (and may reuse an org one email)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is(pg_temp.hire('e3', '10000000-0000-0000-0000-000000000001', 'Tres', 'e3@one.test', pg_temp.today() + 20), 3,
  'org one continues at 3');
select is(pg_temp.stage('e3'), 'upcoming_hire', 'future hire date without onboarding -> upcoming_hire');
select is(pg_temp.stage('e1'), 'active', 'past hire date without onboarding -> active');
select throws_ok($$select * from public.hire_employee('10000000-0000-0000-0000-000000000001',
  '{"firstName":"X","departmentName":"Eng","hireDate":"2024-01-01","fileNumber":99}', '{}', null, false, null)$$,
  '22023', null, 'callers cannot choose a file number');

-- Trusted callers (seed) may preset numbers; the counter follows.
select pg_temp.logout();
insert into public.employees (organization_id, file_number, first_name, department_id, hire_date, stage)
select '10000000-0000-0000-0000-000000000001', 50, 'Preset', d.id, '2024-01-01', 'active'
from public.departments d where d.organization_id = '10000000-0000-0000-0000-000000000001';
select is((select file_number from public.employees where first_name = 'Preset'), 50, 'trusted caller keeps a preset file number');
select throws_ok($$insert into public.employees (organization_id, file_number, first_name, department_id, hire_date, stage)
  select '10000000-0000-0000-0000-000000000001', 2, 'Dup', d.id, '2024-01-01', 'active'
  from public.departments d where d.organization_id = '10000000-0000-0000-0000-000000000001'$$,
  '23505', 'duplicate key value violates unique constraint "employees_org_file_number_key"',
  'file numbers are unique per org');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is(pg_temp.hire('e4', '10000000-0000-0000-0000-000000000001', 'Cuatro', 'e4@one.test', pg_temp.today() - 10), 51,
  'next hire continues after the preset number');
select pg_temp.logout();
select is((select count(distinct file_number)::int - count(*)::int from public.employees where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002')), -1,
  'only org two reuses a number of org one (per-org uniqueness)');

-- ---------------------------------------------------------------------------
-- Every RPC denies without the module permission (payroll/records/onboarding/offboarding view only)
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$select public.hire_employee('10000000-0000-0000-0000-000000000001',
  '{"firstName":"X","departmentName":"Eng","hireDate":"2024-01-01"}', '{}', null, false, null)$$), '42501', null,
  'view-only member cannot hire_employee');
select throws_ok(format('select public.%s(%L, %L)', f, '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  '42501', null, 'view-only member cannot ' || f)
from unnest(array['start_onboarding', 'complete_onboarding', 'cancel_exit', 'complete_offboarding', 'reactivate_employee']) f;
select throws_ok(format($$select public.start_offboarding(%L, %L, current_date, 'resignation', 'x', null, '', null)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')), '42501', null, 'view-only member cannot start_offboarding');
select throws_ok(format($$select public.%s(%L, %L, '{}')$$, f, '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  '42501', null, 'view-only member cannot ' || f)
from unnest(array['update_employee', 'update_employee_personal', 'update_employee_sensitive']) f;
select throws_ok($$select public.save_employee_draft('10000000-0000-0000-0000-000000000001', null, '{}')$$,
  '42501', null, 'view-only member cannot save_employee_draft');
select throws_ok($$select public.delete_employee_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid())$$,
  '42501', null, 'view-only member cannot delete_employee_draft');
select throws_ok(format($$select public.save_employee_checklist(%L, %L, 'onboarding', '{}', 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')), '42501', null, 'view-only member cannot save_employee_checklist');
select throws_ok(format($$select public.issue_preboarding_link(%L, %L, repeat('c', 64), now() + interval '1 day')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')), '42501', null, 'view-only member cannot issue_preboarding_link');

-- Owner of org two cannot act on org one (foreign p_org).
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok(format('select public.%s(%L, %L)', f, '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  '42501', null, 'foreign owner cannot ' || f)
from unnest(array['start_onboarding', 'complete_onboarding', 'cancel_exit', 'complete_offboarding', 'reactivate_employee']) f;
select throws_ok(format($$select public.update_employee(%L, %L, '{"position":"Hacked"}')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')), '42501', null, 'foreign owner cannot update_employee');
select throws_ok(format($$select public.update_employee_sensitive(%L, %L, '{"cuil":"20-12345678-3"}')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')), '42501', null, 'foreign owner cannot update_employee_sensitive');
select throws_ok($$select public.hire_employee('10000000-0000-0000-0000-000000000001',
  '{"firstName":"X","departmentName":"Eng","hireDate":"2024-01-01"}', '{}', null, false, null)$$, '42501', null,
  'foreign owner cannot hire into org one');
-- ... and passing its own org with an org one employee is not_found.
select throws_ok(format('select public.start_onboarding(%L, %L)', '10000000-0000-0000-0000-000000000002', pg_temp.emp('e1')),
  'P0002', 'not_found', 'own org + foreign employee is not_found');
select throws_ok(format($$select public.save_employee_checklist(%L, %L, 'onboarding', '{}', 0)$$,
  '10000000-0000-0000-0000-000000000002', pg_temp.emp('e1')), 'P0002', 'not_found', 'checklist for a foreign employee is not_found');

-- payroll:edit can hire but not touch sensitive data.
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select throws_ok($$select pg_temp.hire('p1', '10000000-0000-0000-0000-000000000001', 'Pay', 'p1@one.test', '2024-01-01',
  false, '{"documentType":"dni","documentNumber":"40111222"}')$$, '42501', null, 'payroll:edit cannot hire with sensitive data');
select lives_ok($$select pg_temp.hire('p1', '10000000-0000-0000-0000-000000000001', 'Pay', 'p1@one.test', '2024-01-01')$$,
  'payroll:edit can hire without sensitive data');
select throws_ok(format($$select public.update_employee_sensitive(%L, %L, '{"cuil":"20-12345678-3"}')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('p1')), '42501', null, 'payroll:edit cannot update_employee_sensitive');
select throws_ok(format('select public.complete_offboarding(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('p1')),
  '42501', null, 'payroll:edit cannot complete_offboarding (offboarding:edit only)');
-- records:edit can edit sensitive data but cannot start an exit.
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select lives_ok(format($$select public.update_employee_sensitive(%L, %L, '{"cuil":"20-12345678-3","bankAccount":"0000003100010000000001"}')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('p1')), 'records:edit can update_employee_sensitive');
select throws_ok(format($$select public.start_offboarding(%L, %L, current_date, 'resignation', 'x', null, '', null)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('p1')), '42501', null, 'records:edit cannot start_offboarding');

-- Sensitive event and audit carry field names only.
select pg_temp.logout();
select is((select changes from public.employment_lifecycle_events
  where employee_id = pg_temp.emp('p1') and event_type = 'sensitive_updated'),
  '{"fields": ["bank_account", "cuil"]}'::jsonb, 'sensitive_updated event lists field names only');
select is((select metadata from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = 'employee_sensitive.updated' and target_id = pg_temp.emp('p1')::text),
  '{"fields": ["bank_account", "cuil"]}'::jsonb, 'employee_sensitive.updated audit lists field names only');

-- ---------------------------------------------------------------------------
-- Audit row + lifecycle event written with the change
-- ---------------------------------------------------------------------------
select is((select count(*)::int from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = 'employee.hired' and target_id = pg_temp.emp('e1')::text
    and actor_user_id = '00000000-0000-0000-0000-0000000000a1' and ip = '10.0.0.1'), 1,
  'hire writes one employee.hired audit row with actor and ip');
select is((select array_agg(event_type::text order by id) from public.employment_lifecycle_events where employee_id = pg_temp.emp('e1')),
  array['hired'], 'hire writes a hired event');
select is((select actor_user_id from public.employment_lifecycle_events where employee_id = pg_temp.emp('e1')),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'lifecycle event records the actor');
select ok((select personal_email is null and phone = '123' and secondary_languages = '{en}'
  from public.employee_personal where employee_id = pg_temp.emp('e1')), 'hire stores employee_personal');
select is((select count(*)::int from public.departments where organization_id = '10000000-0000-0000-0000-000000000001'), 1,
  'hire reuses an existing department by name');

-- A failing RPC leaves no audit row or event behind.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format($$select public.complete_onboarding(%L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  'P0001', 'invalid_transition', 'complete_onboarding from active is invalid_transition');
select pg_temp.logout();
select is((select count(*)::int from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = 'employee.onboarding_completed'), 0,
  'rejected transition writes no audit row');

-- ---------------------------------------------------------------------------
-- Transitions (owner)
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select isnt(pg_temp.hire('o1', '10000000-0000-0000-0000-000000000001', 'Onb', 'o1@one.test', pg_temp.today() + 5, true), null,
  'hire with start_onboarding');
select is(pg_temp.stage('o1'), 'onboarding', 'hire with start_onboarding -> onboarding');
select pg_temp.logout();
select is((select array_agg(event_type::text order by id) from public.employment_lifecycle_events where employee_id = pg_temp.emp('o1')),
  array['hired', 'onboarding_started'], 'hire + onboarding writes hired and onboarding_started');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format('select public.complete_onboarding(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('o1')),
  'P0001', 'invalid_transition', 'complete_onboarding before the hire date is invalid_transition (PL-01)');
-- The first day arrives.
select pg_temp.logout();
update public.employees set hire_date = pg_temp.today() where id = pg_temp.emp('o1');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok(format('select public.complete_onboarding(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('o1')),
  'complete_onboarding from onboarding');
select is(pg_temp.stage('o1'), 'active', 'complete_onboarding -> active');
select throws_ok(format('select public.cancel_exit(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  'P0001', 'invalid_transition', 'cancel_exit from active is invalid_transition');
select throws_ok(format('select public.reactivate_employee(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  'P0001', 'invalid_transition', 'reactivate from active is invalid_transition');
select throws_ok(format('select public.complete_offboarding(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  'P0001', 'invalid_transition', 'complete_offboarding from active is invalid_transition');

-- active -> offboarding (future exit) -> cancel -> active
select lives_ok(format($$select public.start_offboarding(%L, %L, %L, 'resignation', 'Personal', true, 'me@personal.test', null)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1'), pg_temp.today() + 30), 'start_offboarding from active');
select is(pg_temp.stage('e1'), 'offboarding', 'start_offboarding -> offboarding');
select is((select personal_email::text from public.employee_personal where employee_id = pg_temp.emp('e1')), 'me@personal.test',
  'start_offboarding stores the personal email');
select is((select exit_status::text || '/' || lifecycle from public.employee_roster where id = pg_temp.emp('e1')), 'in_progress/leaving',
  'roster shows the open exit as leaving');
select throws_ok(format($$select public.start_offboarding(%L, %L, %L, 'resignation', 'Personal', true, '', null)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1'), pg_temp.today() + 30), 'P0001', 'invalid_transition',
  'start_offboarding twice is invalid_transition');
select throws_ok(format('select public.complete_offboarding(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  'P0001', 'invalid_transition', 'complete_offboarding before the exit date is invalid_transition');
select throws_ok(format('select public.reactivate_employee(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  'P0001', 'invalid_transition', 'reactivate before the exit date is invalid_transition');
select lives_ok(format('select public.cancel_exit(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  'cancel_exit from offboarding');
select ok((select stage = 'active' and exit_date is null and exit_status is null from public.employee_roster where id = pg_temp.emp('e1')),
  'cancel_exit -> active, no exit date, exit hidden');
select is((select status::text from public.exit_details where employee_id = pg_temp.emp('e1')), 'cancelled', 'cancel_exit cancels the exit');

-- offboarding (exit today) -> complete -> exited -> start_onboarding (rehire)
select lives_ok(format($$select public.start_offboarding(%L, %L, %L, 'termination', 'Performance', false, '', 'notes')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1'), pg_temp.today()), 'start_offboarding again after a cancel');
select lives_ok(format('select public.complete_offboarding(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  'complete_offboarding on the exit date');
select is((select stage::text || '/' || exit_status::text || '/' || exit_type::text || '/' || lifecycle
  from public.employee_roster where id = pg_temp.emp('e1')), 'exited/completed/termination/exited',
  'complete_offboarding -> exited with the latest exit');
select lives_ok(format('select public.start_onboarding(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('e1')),
  'start_onboarding from exited');
select ok((select stage = 'onboarding' and exit_date is null from public.employees where id = pg_temp.emp('e1')),
  'start_onboarding from exited -> onboarding, exit date cleared');
select pg_temp.logout();
select is((select count(*)::int from public.exit_details where employee_id = pg_temp.emp('e1') and status = 'completed'), 1,
  'the completed exit stays completed');
select is((select array_agg(event_type::text order by id) from public.employment_lifecycle_events where employee_id = pg_temp.emp('e1')),
  array['hired', 'offboarding_started', 'exit_cancelled', 'offboarding_started', 'exit_completed', 'reactivated', 'onboarding_started'],
  'full event history of the rehired employee');

-- offboarding with a passed exit date -> reactivate
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok(format($$select public.start_offboarding(%L, %L, %L, 'resignation', 'Personal', null, '', null)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e2'), pg_temp.today()), 'start_offboarding with exit today');
select lives_ok(format('select public.reactivate_employee(%L, %L)', '10000000-0000-0000-0000-000000000001', pg_temp.emp('e2')),
  'reactivate offboarding employee whose exit date has come');
select ok((select e.stage = 'active' and e.exit_date is null and x.status = 'completed'
  from public.employees e join public.exit_details x on x.employee_id = e.id where e.id = pg_temp.emp('e2')),
  'reactivate -> active and the open exit is completed');
select throws_ok(format($$select public.start_offboarding(%L, %L, %L, 'resignation', 'Personal', null, '', null)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('e3'), pg_temp.today()), '22023', null,
  'exit date before the hire date is rejected');

-- update_employee
select throws_ok(format($$select public.update_employee(%L, %L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('e2'),
  jsonb_build_object('hireDate', pg_temp.today() - 5)), 'P0001', 'invalid_transition', 'hire date is frozen once active');
select lives_ok(format($$select public.update_employee(%L, %L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('e2'),
  jsonb_build_object('position', 'Lead', 'departmentName', 'Product', 'managerId', pg_temp.emp('o1'), 'lastName', 'Nuevo')),
  'update_employee with several groups');
select pg_temp.logout();
select is((select array_agg(event_type::text order by id) from public.employment_lifecycle_events
  where employee_id = pg_temp.emp('e2')
    and event_type in ('position_changed', 'department_changed', 'location_changed', 'manager_changed', 'profile_updated')),
  array['position_changed', 'department_changed', 'manager_changed', 'profile_updated'],
  'update_employee writes one event per changed group');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format($$select public.update_employee(%L, %L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('e2'),
  jsonb_build_object('managerId', pg_temp.emp('x1'))), '22023', null, 'manager from another org is rejected');
select throws_ok(format($$select public.update_employee(%L, %L, '{"stage":"exited"}')$$, '10000000-0000-0000-0000-000000000001',
  pg_temp.emp('e2')), '22023', null, 'stage is not patchable');

-- ---------------------------------------------------------------------------
-- Duplicate email / document raise the named constraints
-- ---------------------------------------------------------------------------
select throws_ok($$select pg_temp.hire('d1', '10000000-0000-0000-0000-000000000001', 'Dup', 'E1@ONE.test', '2024-01-01')$$,
  '23505', 'duplicate key value violates unique constraint "employees_org_work_email_key"',
  'duplicate work email (case-insensitive) in the same org');
select lives_ok($$select pg_temp.hire('s1', '10000000-0000-0000-0000-000000000001', 'Doc', 's1@one.test', '2024-01-01',
  false, '{"documentType":"dni","documentNumber":"v1.1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBB","documentHmac":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa","emergencyContacts":"v1.1.AAAAAAAAAAAAAAAA.CCCCCCCCCCCCCCCCCCCCCC"}')$$,
  'owner can hire with sensitive data');
select throws_ok($$select pg_temp.hire('s2', '10000000-0000-0000-0000-000000000001', 'Doc', 's2@one.test', '2024-01-01',
  false, '{"documentType":"dni","documentNumber":"v1.1.AAAAAAAAAAAAAAAA.DDDDDDDDDDDDDDDDDDDDDD","documentHmac":"aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}')$$,
  '23505', 'duplicate key value violates unique constraint "employee_sensitive_org_document_hmac_key"',
  'duplicate document in the same org');

-- ---------------------------------------------------------------------------
-- Checklists (optimistic version) and preboarding links
-- ---------------------------------------------------------------------------
select is(public.save_employee_checklist('10000000-0000-0000-0000-000000000001', pg_temp.emp('o1'), 'onboarding', '{"phases":[]}', 0), 1,
  'first checklist save -> version 1');
select is(public.save_employee_checklist('10000000-0000-0000-0000-000000000001', pg_temp.emp('o1'), 'onboarding', '{"phases":[1]}', 1), 2,
  'checklist save with the current version -> version 2');
select throws_ok(format($$select public.save_employee_checklist(%L, %L, 'onboarding', '{}', 1)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('o1')), 'P0001', 'stale_version', 'stale checklist version is rejected');

select is((select count(*)::int from (
  select public.issue_preboarding_link('10000000-0000-0000-0000-000000000001', pg_temp.emp('o1'), repeat(n::text, 64), now() + interval '14 days')
  from generate_series(1, 6) n) s), 6, 'issue six preboarding links');
select is((select count(*)::int from public.preboarding_links where employee_id = pg_temp.emp('o1') and revoked_at is null), 5,
  'at most 5 active preboarding links per employee');
select ok((select revoked_at is not null from public.preboarding_links where token_hash = repeat('1', 64)),
  'the oldest preboarding link is revoked');

-- Drafts
select ok(public.save_employee_draft('10000000-0000-0000-0000-000000000001', null, '{"firstName":"D"}') is not null, 'save_employee_draft inserts');
select throws_ok($$select public.delete_employee_draft('10000000-0000-0000-0000-000000000001', gen_random_uuid())$$,
  'P0002', 'not_found', 'deleting a missing draft is not_found');

-- ---------------------------------------------------------------------------
-- organization_id is immutable (even for privileged roles)
-- ---------------------------------------------------------------------------
select pg_temp.logout();
select throws_ok(format($$update public.employees set organization_id = '10000000-0000-0000-0000-000000000002' where id = %L$$,
  pg_temp.emp('e4')), '42501', 'organization_id cannot change', 'employees.organization_id is immutable');
select throws_ok($$update public.departments set organization_id = '10000000-0000-0000-0000-000000000002'$$,
  '42501', 'organization_id cannot change', 'departments.organization_id is immutable');
set local role service_role;
select throws_ok(format($$update public.employee_personal set organization_id = '10000000-0000-0000-0000-000000000002' where employee_id = %L$$,
  pg_temp.emp('e4')), '42501', 'organization_id cannot change', 'employee_personal.organization_id is immutable for service_role');
reset role;

select * from finish();
rollback;

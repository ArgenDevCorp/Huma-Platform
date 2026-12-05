-- B2 review regressions (RLS/RPC lens): start_onboarding cannot cancel an exit or reactivate
-- someone with onboarding:edit alone, organization time zones are named IANA zones only,
-- file numbers never change, and the lifecycle log has no UPDATE grant for anyone.
begin;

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

-- Stage as stored (runs as the test owner, bypasses RLS).
create or replace function pg_temp.stage(emp uuid) returns text language sql security definer as $$
  select stage::text from public.employees where id = emp;
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', ('owner1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a7', ('payedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000aa', ('onbedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000ac', ('onboffedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'org-one-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a7', 'member'),
  ('20000000-0000-0000-0000-0000000000aa', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000aa', 'member'),
  ('20000000-0000-0000-0000-0000000000ac', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000ac', 'member');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a7', 'payroll', 'edit'),
  ('20000000-0000-0000-0000-0000000000aa', 'onboarding', 'edit'),
  ('20000000-0000-0000-0000-0000000000ac', 'onboarding', 'edit'),
  ('20000000-0000-0000-0000-0000000000ac', 'offboarding', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering');

-- e1 offboarding with an open exit, e2 exited, e3 active.
insert into public.employees (id, organization_id, first_name, department_id, hire_date, stage, exit_date) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 'Leaving',
   '40000000-0000-0000-0000-0000000000a1', '2024-01-10', 'offboarding',
   private.org_today('10000000-0000-0000-0000-000000000001') + 10),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 'Gone',
   '40000000-0000-0000-0000-0000000000a1', '2023-01-10', 'exited', '2024-06-30'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 'Here',
   '40000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active', null);
insert into public.exit_details (organization_id, employee_id, exit_date, exit_type, reason, status) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1',
   private.org_today('10000000-0000-0000-0000-000000000001') + 10, 'resignation', 'Otro trabajo', 'in_progress'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2',
   '2024-06-30', 'termination', 'Reestructuración', 'completed');

select plan(19);

-- ---------------------------------------------------------------------------
-- start_onboarding: the source stage needs the permission of the transition it implies
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000aa');
select throws_ok($$select public.start_onboarding('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1')$$,
  '42501', 'forbidden', 'onboarding:edit alone cannot cancel an exit through start_onboarding');
select throws_ok($$select public.start_onboarding('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2')$$,
  '42501', 'forbidden', 'onboarding:edit alone cannot reactivate an exited person through start_onboarding');
select is(pg_temp.stage('50000000-0000-0000-0000-0000000000e1'), 'offboarding', 'the exit stays open');
select is(pg_temp.stage('50000000-0000-0000-0000-0000000000e2'), 'exited', 'the exited person stays exited');
select lives_ok($$select public.start_onboarding('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e3')$$,
  'onboarding:edit can start onboarding for an active person');

select pg_temp.login('00000000-0000-0000-0000-0000000000ac');
select throws_ok($$select public.start_onboarding('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2')$$,
  '42501', 'forbidden', 'onboarding + offboarding edit still cannot reactivate (payroll:edit only)');
select lives_ok($$select public.start_onboarding('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1')$$,
  'onboarding + offboarding edit can move an offboarding person to onboarding');
select is((select status::text from public.exit_details where employee_id = '50000000-0000-0000-0000-0000000000e1'),
  'cancelled', 'that cancels the open exit');

select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select lives_ok($$select public.start_onboarding('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2')$$,
  'payroll:edit can re-onboard an exited person');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Organization time zone: named IANA zones only
-- ---------------------------------------------------------------------------
select throws_ok($$update public.organizations set timezone = 'XYZ-167' where id = '10000000-0000-0000-0000-000000000001'$$,
  '22023', 'invalid timezone', 'POSIX offset zone (167 hours) rejected');
select throws_ok($$update public.organizations set timezone = 'UTC+99' where id = '10000000-0000-0000-0000-000000000001'$$,
  '22023', 'invalid timezone', 'out-of-range UTC offset rejected');
select lives_ok($$update public.organizations set timezone = 'Europe/Madrid' where id = '10000000-0000-0000-0000-000000000001'$$,
  'named IANA zone accepted');
select lives_ok($$update public.organizations set timezone = 'UTC' where id = '10000000-0000-0000-0000-000000000001'$$,
  'UTC accepted');

-- ---------------------------------------------------------------------------
-- File numbers never change
-- ---------------------------------------------------------------------------
select throws_ok($$update public.employees set file_number = 9999 where id = '50000000-0000-0000-0000-0000000000e3'$$,
  '42501', 'file_number cannot change', 'postgres cannot change a file number');
set local role service_role;
select throws_ok($$update public.employees set file_number = 9999 where id = '50000000-0000-0000-0000-0000000000e3'$$,
  '42501', 'file_number cannot change', 'service_role cannot change a file number');
select lives_ok($$update public.employees set file_number = file_number, position = 'Dev' where id = '50000000-0000-0000-0000-0000000000e3'$$,
  'an update that keeps the file number works');
reset role;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
select ok(not has_table_privilege('service_role', 'public.employment_lifecycle_events', 'UPDATE'),
  'service_role has no UPDATE on employment_lifecycle_events');
select ok(not has_table_privilege('service_role', 'public.employment_lifecycle_events', 'DELETE'),
  'service_role has no DELETE on employment_lifecycle_events');
select ok(not has_function_privilege('authenticated', 'private.forbid_file_number_change()', 'EXECUTE'),
  'authenticated cannot execute forbid_file_number_change');

select * from finish();
rollback;

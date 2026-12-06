-- B22 T4: exit details (exit_details and the employee_roster columns that read it) are no longer
-- readable with records:view alone (decision 13). Regression on the other people tables.
begin;

create extension if not exists pgtap with schema extensions;

select plan(22);

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid, aal text default null) returns void language plpgsql as $$
begin
  reset role;
  if aal is null then
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  end if;
  set local role authenticated;
end $$;

create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Users: r1 records:view, p1 payroll:view, o1 offboarding:view, a1 analytics:view,
-- re records:edit, ow owner of org one, x2 payroll:view of org two, ow2 owner of the MFA org.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000b22a1', ('r1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b22a2', ('p1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b22a3', ('o1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b22a4', ('a1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b22a5', ('re-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b22a6', ('ow-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b22b1', ('x2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b22c1', ('ow2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug, mfa_enforced_at) values
  ('10000000-0000-0000-0000-0000000b22a0', 'B22 One', 'b22-one-' || current_setting('test.run'), null),
  ('10000000-0000-0000-0000-0000000b22b0', 'B22 Two', 'b22-two-' || current_setting('test.run'), null),
  ('10000000-0000-0000-0000-0000000b22c0', 'B22 MFA', 'b22-mfa-' || current_setting('test.run'), now() - interval '1 day');

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000b22a1', '10000000-0000-0000-0000-0000000b22a0', '00000000-0000-0000-0000-0000000b22a1', 'member'),
  ('20000000-0000-0000-0000-0000000b22a2', '10000000-0000-0000-0000-0000000b22a0', '00000000-0000-0000-0000-0000000b22a2', 'member'),
  ('20000000-0000-0000-0000-0000000b22a3', '10000000-0000-0000-0000-0000000b22a0', '00000000-0000-0000-0000-0000000b22a3', 'member'),
  ('20000000-0000-0000-0000-0000000b22a4', '10000000-0000-0000-0000-0000000b22a0', '00000000-0000-0000-0000-0000000b22a4', 'member'),
  ('20000000-0000-0000-0000-0000000b22a5', '10000000-0000-0000-0000-0000000b22a0', '00000000-0000-0000-0000-0000000b22a5', 'member'),
  ('20000000-0000-0000-0000-0000000b22a6', '10000000-0000-0000-0000-0000000b22a0', '00000000-0000-0000-0000-0000000b22a6', 'owner'),
  ('20000000-0000-0000-0000-0000000b22b1', '10000000-0000-0000-0000-0000000b22b0', '00000000-0000-0000-0000-0000000b22b1', 'member'),
  ('20000000-0000-0000-0000-0000000b22c1', '10000000-0000-0000-0000-0000000b22c0', '00000000-0000-0000-0000-0000000b22c1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000b22a1', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000b22a2', 'payroll', 'view'),
  ('20000000-0000-0000-0000-0000000b22a3', 'offboarding', 'view'),
  ('20000000-0000-0000-0000-0000000b22a4', 'analytics', 'view'),
  ('20000000-0000-0000-0000-0000000b22a5', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000b22b1', 'payroll', 'view');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000b22a0', '10000000-0000-0000-0000-0000000b22a0', 'Ops'),
  ('40000000-0000-0000-0000-0000000b22c0', '10000000-0000-0000-0000-0000000b22c0', 'Ops');

insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id,
  modality, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000b22a1', '10000000-0000-0000-0000-0000000b22a0', 1, 'Beto', 'Baja',
   '40000000-0000-0000-0000-0000000b22a0', 'remote', '2022-01-10', '2026-04-15', 'exited'),
  ('50000000-0000-0000-0000-0000000b22c1', '10000000-0000-0000-0000-0000000b22c0', 1, 'Mia', 'Mfa',
   '40000000-0000-0000-0000-0000000b22c0', 'remote', '2022-01-10', '2026-04-15', 'exited');

insert into public.exit_details (organization_id, employee_id, exit_date, exit_type, reason, rehire_eligible, status, notes) values
  ('10000000-0000-0000-0000-0000000b22a0', '50000000-0000-0000-0000-0000000b22a1', '2026-04-15', 'resignation', 'Better offer', true, 'completed', 'private note'),
  ('10000000-0000-0000-0000-0000000b22c0', '50000000-0000-0000-0000-0000000b22c1', '2026-04-15', 'resignation', 'Better offer', true, 'completed', null);

insert into public.employee_personal (organization_id, employee_id, phone) values
  ('10000000-0000-0000-0000-0000000b22a0', '50000000-0000-0000-0000-0000000b22a1', '111');
insert into public.employee_sensitive (organization_id, employee_id) values
  ('10000000-0000-0000-0000-0000000b22a0', '50000000-0000-0000-0000-0000000b22a1');
insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date, changes) values
  ('10000000-0000-0000-0000-0000000b22a0', '50000000-0000-0000-0000-0000000b22a1', 'offboarding_started', '2026-04-01',
   '{"to": {"exitType": "resignation"}}');

-- Policy shape.
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'exit_details'),
  1, 'exit_details has a single policy');
select is((select cmd from pg_policies where schemaname = 'public' and tablename = 'exit_details'),
  'SELECT', 'and it is a select policy');

-- records:view alone: no exit details, roster row still visible with exit_date and lifecycle.
select pg_temp.login('00000000-0000-0000-0000-0000000b22a1');
select is((select count(*)::int from public.exit_details), 0, 'records:view: 0 rows in exit_details');
select is((select count(*)::int from public.employee_roster where id = '50000000-0000-0000-0000-0000000b22a1'),
  1, 'records:view: sees the roster row');
select ok((select exit_date = '2026-04-15' and lifecycle = 'exited' from public.employee_roster
  where id = '50000000-0000-0000-0000-0000000b22a1'), 'records:view: exit_date and lifecycle unchanged');
select ok((select exit_type is null and exit_reason is null and rehire_eligible is null and exit_status is null
  from public.employee_roster where id = '50000000-0000-0000-0000-0000000b22a1'),
  'records:view: exit_type, exit_reason, rehire_eligible and exit_status are null');
select is((select count(*)::int from public.employee_personal), 1, 'records:view: employee_personal unchanged');
select is((select count(*)::int from public.employee_files), 0, 'records:view: employee_files readable (no rows here)');
select is((select count(*)::int from public.employee_sensitive), 0, 'records:view: employee_sensitive still needs records:edit');
-- Known residual risk (decision 13, not fixed in B22): the exit type stays readable in the
-- offboarding_started event. If this ever changes, update the B22 plan and B19.
select is((select changes -> 'to' ->> 'exitType' from public.employment_lifecycle_events
  where event_type = 'offboarding_started'), 'resignation',
  'records:view: residual risk, exitType still readable in lifecycle events (decision 13)');

-- payroll, offboarding and analytics view read the row.
select pg_temp.login('00000000-0000-0000-0000-0000000b22a2');
select is((select reason from public.exit_details), 'Better offer', 'payroll:view reads exit_details');
select is((select exit_reason from public.employee_roster where id = '50000000-0000-0000-0000-0000000b22a1'),
  'Better offer', 'payroll:view reads exit_reason in the roster');
select pg_temp.login('00000000-0000-0000-0000-0000000b22a3');
select is((select count(*)::int from public.exit_details), 1, 'offboarding:view reads exit_details');
select pg_temp.login('00000000-0000-0000-0000-0000000b22a4');
select is((select count(*)::int from public.exit_details), 1, 'analytics:view reads exit_details');

-- records:edit alone also loses it; sensitive rows stay for records:edit.
select pg_temp.login('00000000-0000-0000-0000-0000000b22a5');
select is((select count(*)::int from public.exit_details), 0, 'records:edit alone: 0 rows in exit_details');
select is((select count(*)::int from public.employee_sensitive), 1, 'records:edit reads employee_sensitive');

-- Another org: nothing.
select pg_temp.login('00000000-0000-0000-0000-0000000b22b1');
select is((select count(*)::int from public.exit_details), 0, 'payroll:view of another org: 0 rows');

-- Owner without MFA enforcement reads; notes column is still not readable even by the owner.
select pg_temp.login('00000000-0000-0000-0000-0000000b22a6');
select is((select count(*)::int from public.exit_details
  where organization_id = '10000000-0000-0000-0000-0000000b22a0'), 1, 'owner (no MFA enforced) reads');
select throws_ok($$ select notes from public.exit_details $$, '42501', null,
  'exit_details.notes is not readable, not even by the owner');

-- MFA enforced: aal1 owner reads nothing, aal2 owner reads.
select pg_temp.login('00000000-0000-0000-0000-0000000b22c1', 'aal1');
select is((select count(*)::int from public.exit_details), 0, 'owner aal1 in an MFA org: 0 rows');
select pg_temp.login('00000000-0000-0000-0000-0000000b22c1', 'aal2');
select is((select count(*)::int from public.exit_details), 1, 'owner aal2 in an MFA org: reads');

select pg_temp.logout();
select ok(not has_table_privilege('anon', 'public.exit_details', 'select'), 'anon cannot select exit_details');

select * from finish();
rollback;

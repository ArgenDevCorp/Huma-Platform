-- B2 review regressions: wizard drafts never expose the sensitive keys (docType, docNumber,
-- cuil, emergency) to callers without records:edit, neither through the table nor the RPCs,
-- and exit_details.notes is not readable by end users.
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

-- Payload of one draft as stored (bypasses RLS; runs as the test owner).
create or replace function pg_temp.stored(draft uuid) returns jsonb language sql security definer as $$
  select payload from public.employee_drafts where id = draft;
$$;

-- Payload of one draft as list_employee_drafts returns it to the current role.
create or replace function pg_temp.listed(draft uuid) returns jsonb language sql as $$
  select l.payload from public.list_employee_drafts('10000000-0000-0000-0000-000000000001') l where l.id = draft;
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
  ('20000000-0000-0000-0000-0000000000a3', 'offboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a6', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a7', 'payroll', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering');
insert into public.employees (id, organization_id, first_name, department_id, hire_date, stage, exit_date) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ana',
   '40000000-0000-0000-0000-0000000000a1', '2024-01-10', 'offboarding', '2030-01-10');
insert into public.exit_details (organization_id, employee_id, exit_date, exit_type, reason, notes) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '2030-01-10', 'termination',
   'Performance', 'confidential termination notes');

select plan(16);

-- A records editor saves a draft with sensitive keys.
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select set_config('t.rec', public.save_employee_draft('10000000-0000-0000-0000-000000000001', null,
  '{"firstName":"D","docType":"DNI","docNumber":"30111222","cuil":"20-30111222-3","emergency":[{"name":"M"}]}')::text, false);
select is(pg_temp.listed(current_setting('t.rec')::uuid) ->> 'docNumber', '30111222',
  'records:edit lists drafts with the sensitive keys');

-- A payroll editor without records:edit.
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select throws_ok($$select payload from public.employee_drafts$$, '42501', null,
  'payroll:edit cannot read employee_drafts.payload directly');
select is((select count(*)::int from public.employee_drafts), 1, 'payroll:edit still sees the draft rows (metadata)');
select ok(not (pg_temp.listed(current_setting('t.rec')::uuid) ?| array['docType', 'docNumber', 'cuil', 'emergency']),
  'list_employee_drafts strips the sensitive keys for payroll:edit');
select is(pg_temp.listed(current_setting('t.rec')::uuid) ->> 'firstName', 'D', 'non sensitive keys are listed');

-- Writing sensitive keys is ignored; updating keeps the records editor's values.
select set_config('t.pay', public.save_employee_draft('10000000-0000-0000-0000-000000000001', null,
  '{"firstName":"P","docNumber":"99888777"}')::text, false);
select ok(not (pg_temp.stored(current_setting('t.pay')::uuid) ? 'docNumber'),
  'payroll:edit cannot store sensitive keys in a new draft');
select lives_ok(format($$select public.save_employee_draft(%L, %L, '{"firstName":"D2","docNumber":"11111111"}')$$,
  '10000000-0000-0000-0000-000000000001', current_setting('t.rec')), 'payroll:edit updates a draft');
select is(pg_temp.stored(current_setting('t.rec')::uuid) ->> 'docNumber', '30111222',
  'the update keeps the stored document number (not overwritten)');
select is(pg_temp.stored(current_setting('t.rec')::uuid) ->> 'firstName', 'D2', 'the update applies the other keys');
select throws_ok($$select public.save_employee_draft('10000000-0000-0000-0000-000000000001', null, '[]')$$,
  '22023', null, 'a non-object payload is rejected');

-- Callers without edit access, and other organizations.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select * from public.list_employee_drafts('10000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'payroll:view cannot list drafts');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select * from public.list_employee_drafts('10000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'an owner of another organization cannot list drafts');
select pg_temp.logout();
select ok(not has_function_privilege('anon', 'public.list_employee_drafts(uuid)', 'execute'),
  'anon cannot execute list_employee_drafts');

-- exit_details.notes: no end user reads it, not even the owner; the other columns stay readable.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select notes from public.exit_details$$, '42501', null, 'owner cannot read exit_details.notes');
select is((select reason from public.exit_details), 'Performance', 'owner reads the exit reason');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select exit_reason from public.employee_roster where id = '50000000-0000-0000-0000-0000000000a1'),
  'Performance', 'the roster view still reads exit_details for payroll:view');
select pg_temp.logout();

select * from finish();
rollback;

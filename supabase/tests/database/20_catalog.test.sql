-- B9: departments and locations catalog (create, rename, archive; reuse of archived names on
-- hire) (docs/plan/B9-administracion.md, T1, decision 8).
begin;

create extension if not exists pgtap with schema extensions;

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

create or replace function pg_temp.audit_count(org uuid, act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log where organization_id = org and action = act;
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000020a1', ('owner20-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000020a2', ('payedit20-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000020a3', ('payview20-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000020a4', ('recedit20-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000020b1', ('ownerb20-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('20000000-0000-0000-0000-00000000000a', 'Twenty A', 'twenty-a-' || current_setting('test.run')),
  ('20000000-0000-0000-0000-00000000000b', 'Twenty B', 'twenty-b-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20100000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000020a1', 'owner'),
  ('20100000-0000-0000-0000-0000000000a2', '20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000020a2', 'member'),
  ('20100000-0000-0000-0000-0000000000a3', '20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000020a3', 'member'),
  ('20100000-0000-0000-0000-0000000000a4', '20000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000020a4', 'member'),
  ('20100000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000020b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20100000-0000-0000-0000-0000000000a2', 'payroll', 'edit'),
  ('20100000-0000-0000-0000-0000000000a3', 'payroll', 'view'),
  ('20100000-0000-0000-0000-0000000000a4', 'records', 'edit');

insert into public.departments (id, organization_id, name) values
  ('20200000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000a', 'Engineering'),
  ('20200000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-00000000000b', 'Sales');
insert into public.locations (id, organization_id, country, city) values
  ('20300000-0000-0000-0000-0000000000a1', '20000000-0000-0000-0000-00000000000a', 'Argentina', 'Córdoba'),
  ('20300000-0000-0000-0000-0000000000b1', '20000000-0000-0000-0000-00000000000b', 'Chile', 'Santiago');

select plan(38);

-- ---------------------------------------------------------------------------
-- Permissions
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000020a3');
select throws_ok($$select public.upsert_department('20000000-0000-0000-0000-00000000000a', null, 'Ops')$$, '42501', null, 'payroll:view cannot create departments');
select throws_ok($$select public.set_department_archived('20000000-0000-0000-0000-00000000000a', '20200000-0000-0000-0000-0000000000a1', true)$$,
  '42501', null, 'payroll:view cannot archive departments');
select throws_ok($$select public.upsert_location('20000000-0000-0000-0000-00000000000a', null, 'Uruguay', '')$$, '42501', null, 'payroll:view cannot create locations');
select throws_ok($$select public.set_location_archived('20000000-0000-0000-0000-00000000000a', '20300000-0000-0000-0000-0000000000a1', true)$$,
  '42501', null, 'payroll:view cannot archive locations');
select pg_temp.login('00000000-0000-0000-0000-0000000020a4');
select throws_ok($$select public.upsert_department('20000000-0000-0000-0000-00000000000a', null, 'Ops')$$, '42501', null, 'records:edit is not enough');
select pg_temp.login('00000000-0000-0000-0000-0000000020b1');
select throws_ok($$select public.upsert_department('20000000-0000-0000-0000-00000000000a', '20200000-0000-0000-0000-0000000000a1', 'Pwned')$$,
  '42501', null, 'owner of B cannot rename a department of A');
select throws_ok($$select public.upsert_department('20000000-0000-0000-0000-00000000000b', '20200000-0000-0000-0000-0000000000a1', 'Pwned')$$,
  'P0002', null, 'owner of B cannot rename a department of A through its own org');
select throws_ok($$select public.set_department_archived('20000000-0000-0000-0000-00000000000b', '20200000-0000-0000-0000-0000000000a1', true)$$,
  'P0002', null, 'owner of B cannot archive a department of A through its own org');
select throws_ok($$select public.upsert_location('20000000-0000-0000-0000-00000000000b', '20300000-0000-0000-0000-0000000000a1', 'X', '')$$,
  'P0002', null, 'owner of B cannot edit a location of A through its own org');
select throws_ok($$select public.set_location_archived('20000000-0000-0000-0000-00000000000b', '20300000-0000-0000-0000-0000000000a1', true)$$,
  'P0002', null, 'owner of B cannot archive a location of A through its own org');
select pg_temp.logout();
select is((select name || '|' || (archived_at is null)::text from public.departments where id = '20200000-0000-0000-0000-0000000000a1'),
  'Engineering|true', 'department of A untouched');

-- ---------------------------------------------------------------------------
-- Departments: create, uniqueness ignoring case, rename, archive
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000020a2');
select ok(public.upsert_department('20000000-0000-0000-0000-00000000000a', null, '  Operations ') is not null, 'payroll:edit creates a department');
select throws_ok($$select public.upsert_department('20000000-0000-0000-0000-00000000000a', null, 'OPERATIONS')$$,
  '23505', null, 'names are unique ignoring case');
select throws_ok($$select public.upsert_department('20000000-0000-0000-0000-00000000000a', '20200000-0000-0000-0000-0000000000a1', 'operations')$$,
  '23505', null, 'rename to an existing name (ignoring case) is rejected');
select throws_ok($$select public.upsert_department('20000000-0000-0000-0000-00000000000a', null, '   ')$$, '22023', null, 'blank name');
select throws_ok($$select public.upsert_department('20000000-0000-0000-0000-00000000000a', null, repeat('x', 101))$$, '22023', null, 'name too long');
select is(public.upsert_department('20000000-0000-0000-0000-00000000000a', '20200000-0000-0000-0000-0000000000a1', 'engineering'),
  '20200000-0000-0000-0000-0000000000a1'::uuid, 'rename changing only the case of the same row is allowed');
select throws_ok($$select public.upsert_department('20000000-0000-0000-0000-00000000000a', '20200000-0000-0000-0000-0000000000ff', 'Ghost')$$,
  'P0002', null, 'rename of a missing department');
select lives_ok($$select public.set_department_archived('20000000-0000-0000-0000-00000000000a', '20200000-0000-0000-0000-0000000000a1', true)$$,
  'archive a department');
select lives_ok($$select public.set_department_archived('20000000-0000-0000-0000-00000000000a', '20200000-0000-0000-0000-0000000000a1', true)$$,
  'archiving twice is a no-op');
select throws_ok($$select public.set_department_archived('20000000-0000-0000-0000-00000000000a', '20200000-0000-0000-0000-0000000000a1', null)$$,
  '22023', null, 'archived flag is required');
select pg_temp.logout();
select ok((select archived_at is not null from public.departments where id = '20200000-0000-0000-0000-0000000000a1'), 'department archived');
select is(pg_temp.audit_count('20000000-0000-0000-0000-00000000000a', 'department.archived'), 1, 'one audit row for the archive (no-op not audited)');
select is(pg_temp.audit_count('20000000-0000-0000-0000-00000000000a', 'department.created')
        + pg_temp.audit_count('20000000-0000-0000-0000-00000000000a', 'department.renamed'), 2, 'create and rename audited');

-- Creating with the archived name reuses the row.
select pg_temp.login('00000000-0000-0000-0000-0000000020a1');
select is(public.upsert_department('20000000-0000-0000-0000-00000000000a', null, 'ENGINEERING'),
  '20200000-0000-0000-0000-0000000000a1'::uuid, 'creating with an archived name reuses and unarchives it');
select lives_ok($$select public.set_department_archived('20000000-0000-0000-0000-00000000000a', '20200000-0000-0000-0000-0000000000a1', true)$$,
  'owner archives it again');

-- Hiring with the archived name (any case) reuses it without duplicating.
select lives_ok($$select * from public.hire_employee('20000000-0000-0000-0000-00000000000a',
  '{"firstName":"Ana","hireDate":"2024-01-10","departmentName":"Engineering ","country":"argentina","city":"córdoba"}',
  '{}', null, false, null)$$, 'hire with the archived department name');
select pg_temp.logout();
select is((select count(*)::int from public.departments where organization_id = '20000000-0000-0000-0000-00000000000a' and lower(name) = 'engineering'),
  1, 'no duplicate department');
select is((select (d.archived_at is null)::text || '|' || (e.department_id = d.id)::text
  from public.employees e join public.departments d on d.id = e.department_id
  where e.organization_id = '20000000-0000-0000-0000-00000000000a' and e.first_name = 'Ana'),
  'true|true', 'the hire points to the reused department, now unarchived');
select is(pg_temp.audit_count('20000000-0000-0000-0000-00000000000a', 'department.unarchived'), 2, 'both unarchives audited');
select is((select location_id from public.employees where organization_id = '20000000-0000-0000-0000-00000000000a' and first_name = 'Ana'),
  '20300000-0000-0000-0000-0000000000a1'::uuid, 'location resolved ignoring case');

-- ---------------------------------------------------------------------------
-- Locations
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000020a2');
select throws_ok($$select public.upsert_location('20000000-0000-0000-0000-00000000000a', null, 'ARGENTINA', 'CÓRDOBA')$$,
  '23505', null, 'locations are unique ignoring case');
select throws_ok($$select public.upsert_location('20000000-0000-0000-0000-00000000000a', null, '', 'X')$$, '22023', null, 'country is required');
select lives_ok($$select public.set_location_archived('20000000-0000-0000-0000-00000000000a', '20300000-0000-0000-0000-0000000000a1', true)$$,
  'archive a location');
select is(public.upsert_location('20000000-0000-0000-0000-00000000000a', null, 'argentina', 'córdoba'),
  '20300000-0000-0000-0000-0000000000a1'::uuid, 'creating an archived location reuses and unarchives it');
select ok(public.upsert_location('20000000-0000-0000-0000-00000000000a', '20300000-0000-0000-0000-0000000000a1', 'Argentina', 'Rosario')
  = '20300000-0000-0000-0000-0000000000a1'::uuid, 'rename a location');
select pg_temp.logout();
select is((select city || '|' || (archived_at is null)::text from public.locations where id = '20300000-0000-0000-0000-0000000000a1'),
  'Rosario|true', 'location renamed and active');
select is(pg_temp.audit_count('20000000-0000-0000-0000-00000000000a', 'location.archived')
        + pg_temp.audit_count('20000000-0000-0000-0000-00000000000a', 'location.unarchived')
        + pg_temp.audit_count('20000000-0000-0000-0000-00000000000a', 'location.renamed'), 3, 'location changes audited');

select * from finish();
rollback;

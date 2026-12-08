-- B18: coverage tables, RLS, configuration RPCs, read RPCs and audit
-- (docs/plan/B18-cobertura-equipo.md, T1).
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;

-- a1 owner, a2 absences:view, a3 absences:edit, a4 records:edit, a5 calendar:view, a6 home:view,
-- a7 payroll:edit, b1 owner org2.
insert into auth.users (id, email, aud, role)
select ('00000000-0000-0000-0000-0000000000' || u)::uuid, u || '-' || current_setting('test.run') || '@cr.com',
  'authenticated', 'authenticated'
from unnest(array['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'b1']) u;

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'cr-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'cr-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role)
select ('20000000-0000-0000-0000-0000000000' || u)::uuid,
  case when u = 'b1' then '10000000-0000-0000-0000-000000000002'::uuid else '10000000-0000-0000-0000-000000000001'::uuid end,
  ('00000000-0000-0000-0000-0000000000' || u)::uuid,
  case when u in ('a1', 'b1') then 'owner'::public.member_role else 'member'::public.member_role end
from unnest(array['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'a7', 'b1']) u;

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'absences', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'absences', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'calendar', 'view'),
  ('20000000-0000-0000-0000-0000000000a6', 'home', 'view'),
  ('20000000-0000-0000-0000-0000000000a7', 'payroll', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Sales'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');

insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 1, 'Ana', 'Uno', '40000000-0000-0000-0000-0000000000a1', '2020-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 2, 'Beto', 'Dos', '40000000-0000-0000-0000-0000000000a1', '2021-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Carla', 'Tres', '40000000-0000-0000-0000-0000000000b1', '2022-03-01', 'active');

insert into public.absences (organization_id, employee_id, type_id, start_on, end_on, notes)
select '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', t.id, '2027-03-02', '2027-03-02', 'secret note'
from public.absence_types t where t.organization_id = '10000000-0000-0000-0000-000000000001' and t.key = 'sick';
insert into public.absences (organization_id, employee_id, type_id, start_on, end_on)
select '10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1', t.id, '2027-03-02', '2027-03-02'
from public.absence_types t where t.organization_id = '10000000-0000-0000-0000-000000000002' and t.key = 'sick';

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act
    and actor_user_id = '00000000-0000-0000-0000-0000000000a3' and not (metadata ? 'note');
$$;

select plan(56);

-- ---------------------------------------------------------------- 1. structure
select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
  where oid in ('public.coverage_rules'::regclass, 'public.coverage_blackouts'::regclass,
                'public.coverage_blackout_departments'::regclass)), 'the three tables have forced RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public'
  and tablename like 'coverage_%' and cmd <> 'SELECT'), 0, 'only select policies');
select ok(not has_table_privilege('authenticated', 'public.coverage_rules', 'insert')
  and not has_table_privilege('authenticated', 'public.coverage_blackouts', 'update')
  and not has_table_privilege('authenticated', 'public.coverage_blackout_departments', 'delete'),
  'authenticated cannot write the tables');

-- ---------------------------------------------------------------- 3. upsert_coverage_rule
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a1', '{"minAvailablePct": 80, "weekdays": [5, 1, 1, 2], "enabled": true, "note": "dos de guardia"}')$$,
  'absences:edit saves a rule');
select is((select weekdays from public.coverage_rules where department_id = '40000000-0000-0000-0000-0000000000a1'),
  '{1,2,5}'::smallint[], 'weekdays are stored sorted and without repeats');
select lives_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a1', '{"minAvailableCount": 2, "weekdays": [1, 2, 3, 4, 5]}')$$,
  'second upsert updates');
select is((select count(*)::int from public.coverage_rules where organization_id = '10000000-0000-0000-0000-000000000001'),
  1, 'still one rule per department');
select throws_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000b1', '{"minAvailablePct": 80, "weekdays": [1]}')$$, 'P0002', null,
  'department of another company: P0002');
select throws_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a2', '{"weekdays": [1]}')$$, '22023', null, 'both thresholds null: 22023');
select throws_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a2', '{"minAvailablePct": 80, "weekdays": []}')$$, '22023', null, 'empty weekdays: 22023');
select throws_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a2', '{"minAvailablePct": 80, "weekdays": [0]}')$$, '22023', null, 'weekday 0: 22023');
select throws_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a2', '{"minAvailablePct": 80, "weekdays": [8]}')$$, '22023', null, 'weekday 8: 22023');
select throws_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a2', '{"minAvailablePct": 80, "weekdays": [1], "x": 1}')$$, '22023', null, 'unknown key: 22023');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a2', '{"minAvailablePct": 50, "weekdays": [1]}')$$, 'owner saves a rule');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a2', '{"minAvailablePct": 50, "weekdays": [1]}')$$, '42501', null, 'absences:view cannot save');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a2', '{"minAvailablePct": 50, "weekdays": [1]}')$$, '42501', null, 'records:edit cannot save');
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select throws_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001',
  '40000000-0000-0000-0000-0000000000a2', '{"minAvailablePct": 50, "weekdays": [1]}')$$, '42501', null, 'payroll:edit cannot save');

-- ---------------------------------------------------------------- 4. blackouts
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.upsert_coverage_blackout('10000000-0000-0000-0000-000000000001', null,
  '{"name": "X", "startOn": "2027-03-01", "endOn": "2027-03-02", "departmentIds": ["40000000-0000-0000-0000-0000000000b1"]}')$$,
  'P0002', null, 'department of another company: P0002');
select throws_ok($$select public.upsert_coverage_blackout('10000000-0000-0000-0000-000000000001', null,
  '{"name": "X", "startOn": "2027-03-02", "endOn": "2027-03-01"}')$$, '22023', null, 'endOn < startOn: 22023');
select lives_ok($$select set_config('test.bo', public.upsert_coverage_blackout('10000000-0000-0000-0000-000000000001', null,
  '{"name": "Cierre", "note": "privada", "startOn": "2027-03-01", "endOn": "2027-03-31", "mode": "block_requests", "departmentIds": []}')::text, true)$$,
  '31 days accepted');
select throws_ok($$select public.upsert_coverage_blackout('10000000-0000-0000-0000-000000000001', null,
  '{"name": "X", "startOn": "2027-03-01", "endOn": "2027-04-01"}')$$, '22023', null, '32 days: 22023');
select throws_ok($$select public.upsert_coverage_blackout('10000000-0000-0000-0000-000000000001', null,
  '{"name": "X", "startOn": "2027-03-01", "endOn": "2027-03-01", "mode": "nope"}')$$, '22023', null, 'invalid mode: 22023');
select results_eq($$select applies_to_all, (select count(*)::int from public.coverage_blackout_departments d where d.blackout_id = b.id)
  from public.coverage_blackouts b where b.id = current_setting('test.bo')::uuid$$, $$values (true, 0)$$,
  'empty departmentIds: whole company, no child rows');
select lives_ok($$select public.upsert_coverage_blackout('10000000-0000-0000-0000-000000000001', current_setting('test.bo')::uuid,
  '{"name": "Cierre", "startOn": "2027-03-01", "endOn": "2027-03-05", "departmentIds": ["40000000-0000-0000-0000-0000000000a1"]}')$$,
  'edit with one department');
select lives_ok($$select public.upsert_coverage_blackout('10000000-0000-0000-0000-000000000001', current_setting('test.bo')::uuid,
  '{"name": "Cierre", "startOn": "2027-03-01", "endOn": "2027-03-05", "departmentIds": ["40000000-0000-0000-0000-0000000000a2"]}')$$,
  'edit again');
select results_eq($$select department_id from public.coverage_blackout_departments where blackout_id = current_setting('test.bo')::uuid$$,
  $$values ('40000000-0000-0000-0000-0000000000a2'::uuid)$$, 'editing replaces the departments');

-- ---------------------------------------------------------------- 2. select
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is((select count(*)::int from public.coverage_rules), 2, 'calendar:view sees org1 rules');
select is((select count(*)::int from public.coverage_blackouts), 1, 'calendar:view sees org1 key dates');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.coverage_rules), 2, 'absences:view sees the rules');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is((select count(*)::int from public.coverage_rules) + (select count(*)::int from public.coverage_blackouts), 0,
  'home:view only sees nothing');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.coverage_rules), 0, 'another company sees 0');

-- ---------------------------------------------------------------- 7. coverage_by_day
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is(jsonb_array_length(public.coverage_by_day('10000000-0000-0000-0000-000000000001', '2027-03-01', '2027-03-31') -> 'groups'),
  1, 'calendar:view reads the grid');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$select public.coverage_by_day('10000000-0000-0000-0000-000000000001', '2027-03-01', '2027-03-31')$$,
  'absences:view reads the grid');
select throws_ok($$select public.coverage_by_day('10000000-0000-0000-0000-000000000001', '2027-03-01', '2027-05-02')$$,
  '22023', null, '63 days: 22023');
select throws_ok($$select public.coverage_by_day('10000000-0000-0000-0000-000000000001', '2027-03-02', '2027-03-01')$$,
  '22023', null, 'p_to < p_from: 22023');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$select public.coverage_by_day('10000000-0000-0000-0000-000000000001', '2027-03-01', '2027-03-31')$$,
  '42501', null, 'home:view only: 42501');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.coverage_by_day('10000000-0000-0000-0000-000000000001', '2027-03-01', '2027-03-31')$$,
  '42501', null, 'records:edit only: 42501');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.coverage_by_day('10000000-0000-0000-0000-000000000001', null, null)$$,
  '42501', null, 'another company with nulls: 42501');
select is(public.coverage_by_day('10000000-0000-0000-0000-000000000002', '2027-03-01', '2027-03-31', 'department',
  '40000000-0000-0000-0000-0000000000a1') -> 'groups', '[]'::jsonb, 'isolation: a department of another company gives no groups');
select pg_temp.as_anon();
select throws_ok($$select public.coverage_by_day('10000000-0000-0000-0000-000000000001', '2027-03-01', '2027-03-31')$$,
  '42501', null, 'anon cannot execute');
reset role;
select is(pg_get_function_result('public.coverage_by_day(uuid, date, date, public.coverage_group_kind, uuid, uuid)'::regprocedure),
  'jsonb', 'coverage_by_day returns jsonb');

-- 250 departments x 1 person x 62 days = 15,562 cells (> 6,000, the measured cap) -> tooLarge without error.
insert into public.departments (id, organization_id, name)
select gen_random_uuid(), '10000000-0000-0000-0000-000000000002', 'Big ' || n from generate_series(1, 250) n;
insert into public.employees (organization_id, file_number, first_name, department_id, hire_date, stage)
select '10000000-0000-0000-0000-000000000002', 100 + row_number() over (), 'P', d.id, '2020-01-01', 'active'
from public.departments d where d.organization_id = '10000000-0000-0000-0000-000000000002' and d.name like 'Big %';
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select results_eq($$select (r ->> 'tooLarge')::boolean, (r ->> 'cellCount')::int, r -> 'groups'
  from public.coverage_by_day('10000000-0000-0000-0000-000000000002', '2027-03-01', '2027-05-01') r$$,
  $$values (true, 15562, '[]'::jsonb)$$, 'more than 6,000 cells: tooLarge, cellCount, empty groups');
select is((select count(*)::int from jsonb_array_elements(public.coverage_by_day('10000000-0000-0000-0000-000000000002',
  '2027-03-01', '2027-03-20') -> 'groups') g where jsonb_array_length(g -> 'cells') = 20), 251,
  'under the limit (5,020 cells): every group with one entry per day');

-- ---------------------------------------------------------------- 8. coverage_day_detail
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select results_eq($$select employee_name, status, type_key, type_name, type_color from public.coverage_day_detail(
  '10000000-0000-0000-0000-000000000001', '2027-03-02', 'department', '40000000-0000-0000-0000-0000000000a1')$$,
  $$values ('Beto Dos'::text, 'absent'::text, null::text, null::text, null::text)$$, 'calendar:view: no type');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select type_key from public.coverage_day_detail('10000000-0000-0000-0000-000000000001', '2027-03-02',
  'department', '40000000-0000-0000-0000-0000000000a1')), 'sick', 'absences:view: with type');
reset role;
select ok(pg_get_function_result('public.coverage_day_detail(uuid, date, public.coverage_group_kind, uuid)'::regprocedure) !~ 'notes',
  'detail has no notes column');

-- ---------------------------------------------------------------- 9. check_absence_coverage
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select ok((select t !~ '"(type|typeKey|typeName)"' and t !~ 'Beto' and t !~ 'secret' from
  (select public.check_absence_coverage('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
    '2027-03-01', '2027-03-05')::text as t) x), 'records:edit: no type keys, names or notes');
select throws_ok($$select public.check_absence_coverage('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000b1', '2027-03-01', '2027-03-05')$$, 'P0002', null, 'employee of another company: P0002');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select ok((select bool_and((d ->> 'pending')::numeric = 0) from jsonb_array_elements(public.check_absence_coverage(
  '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '2027-03-01', '2027-03-05') -> 'days') d),
  'calendar:view can simulate; pending 0');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$select public.check_absence_coverage('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '2027-03-01', '2027-03-05')$$, '42501', null, 'home:view only: 42501');

-- ---------------------------------------------------------------- deletes and audit
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.delete_coverage_rule('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1')$$,
  'delete rule');
select lives_ok($$select public.delete_coverage_blackout('10000000-0000-0000-0000-000000000001', current_setting('test.bo')::uuid)$$,
  'delete key date');
reset role;
select is((select count(*)::int from public.coverage_blackout_departments where blackout_id = current_setting('test.bo')::uuid),
  0, 'deleting a key date removes its departments');
select ok(pg_temp.audits('coverage_rule.saved') = 2 and pg_temp.audits('coverage_rule.deleted') = 1
  and pg_temp.audits('coverage_blackout.created') = 1 and pg_temp.audits('coverage_blackout.updated') = 2
  and pg_temp.audits('coverage_blackout.deleted') = 1, 'audit with the actor and without the note');
select ok(not exists (select 1 from public.audit_log where action like 'coverage_%' and metadata::text ~ '(dos de guardia|privada)'),
  'notes never reach audit_log');

-- ---------------------------------------------------------------- 6. private functions
select ok(not has_function_privilege('authenticated', 'private.coverage_grid(uuid, date, date, public.coverage_group_kind, uuid, uuid, uuid, uuid)', 'execute')
  and not has_function_privilege('anon', 'private.coverage_off_days(uuid, date, date, uuid[])', 'execute')
  and not has_function_privilege('authenticated', 'private.coverage_absence_impact(uuid, uuid, date, date, public.absence_half_day, uuid, uuid, boolean)', 'execute')
  and not has_function_privilege('authenticated', 'private.coverage_blocking_blackouts(uuid, uuid, uuid, date, date)', 'execute'),
  'private.coverage_* not executable by authenticated or anon');

select * from finish();
rollback;

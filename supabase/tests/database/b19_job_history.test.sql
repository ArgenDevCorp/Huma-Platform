-- B19 part A: employee_job_history. RLS, baseline on insert, effective-dated edits, future hires,
-- seed fixes, add_job_history_entry (Ana example), void, guard, helper privileges, invariant,
-- audit without values and backfill.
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

-- a1 owner, a2 records:view, a3 payroll:view, a4 nothing, a5 records:edit; b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@jh-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'rv-' || current_setting('test.run') || '@jh-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'pv-' || current_setting('test.run') || '@jh-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'np-' || current_setting('test.run') || '@jh-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 're-' || current_setting('test.run') || '@jh-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@jh-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'jh-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'jh-two-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000003', 'Org Three', 'jh-three-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'payroll', 'view'),
  ('20000000-0000-0000-0000-0000000000a5', 'records', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Sales'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000003', 'Engineering');

-- Direct inserts as a trusted caller (no JWT): baseline source 'seed'.
-- e1 active since 2020, e2 Ana (Lead since 2021), e3 for offboarding, e4 seed cases, f1 future hire.
insert into public.employees (id, organization_id, file_number, first_name, last_name, position,
  department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Uno', 'Analyst', '40000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Ana', 'Dos', 'Lead', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Ivo', 'Tres', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 4, 'Leo', 'Cuatro', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 5, 'Mia', 'Cinco', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'Dev', '40000000-0000-0000-0000-0000000000b1', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000003', 1, 'Zoe', 'Borrar', 'Dev', '40000000-0000-0000-0000-0000000000c1', '2021-01-01', 'active');
insert into public.employees (id, organization_id, file_number, first_name, last_name, position,
  department_id, hire_date, stage)
select '50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 6, 'Fede', 'Futuro', 'Dev',
  '40000000-0000-0000-0000-0000000000a1', private.org_today('10000000-0000-0000-0000-000000000001') + 30, 'upcoming_hire';

create or replace function pg_temp.today() returns date language sql as $$
  select private.org_today('10000000-0000-0000-0000-000000000001');
$$;

-- Readers as the table owner (bypass RLS).
create or replace function pg_temp.rows(emp text) returns int language sql security definer as $$
  select count(*)::int from public.employee_job_history where employee_id = ('50000000-0000-0000-0000-0000000000' || emp)::uuid;
$$;
create or replace function pg_temp.deltas(emp text) returns int language sql security definer as $$
  select count(*)::int from public.employee_job_history
  where employee_id = ('50000000-0000-0000-0000-0000000000' || emp)::uuid and kind <> 'baseline';
$$;
create or replace function pg_temp.last_row(emp text) returns public.employee_job_history language sql security definer as $$
  select * from public.employee_job_history where employee_id = ('50000000-0000-0000-0000-0000000000' || emp)::uuid
  order by seq desc limit 1;
$$;
create or replace function pg_temp.baseline(emp text) returns public.employee_job_history language sql security definer as $$
  select * from public.employee_job_history where employee_id = ('50000000-0000-0000-0000-0000000000' || emp)::uuid
  and kind = 'baseline';
$$;
-- Folded value of one field on a date (decision 2).
create or replace function pg_temp.at(emp text, field text, d date) returns text language sql security definer as $$
  select to_jsonb(h) ->> field from public.employee_job_history h
  where h.employee_id = ('50000000-0000-0000-0000-0000000000' || emp)::uuid and h.voided_at is null
    and field = any (h.changed_fields) and h.effective_from <= d
  order by h.effective_from desc, h.seq desc limit 1;
$$;
-- Invariant (decision 3): number of (employee, field) pairs whose latest live row differs from employees.
create or replace function pg_temp.invariant_breaks() returns int language sql security definer as $$
  with f(field) as (values ('position'), ('department_id'), ('location_id'), ('manager_id'), ('modality'),
    ('contract_type'), ('work_schedule')),
  latest as (
    select distinct on (h.employee_id, f.field) h.employee_id, f.field, to_jsonb(h) -> f.field as v
    from public.employee_job_history h join f on f.field = any (h.changed_fields)
    where h.voided_at is null and h.effective_from <= private.org_today(h.organization_id)
    order by h.employee_id, f.field, h.effective_from desc, h.seq desc)
  select count(*)::int from latest l join public.employees e on e.id = l.employee_id
  where l.v is distinct from to_jsonb(e) -> l.field;
$$;
create or replace function pg_temp.audits(act text) returns setof jsonb language sql security definer as $$
  select metadata from public.audit_log where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;
create or replace function pg_temp.event_date(emp text, t text) returns date language sql security definer as $$
  select effective_date from public.employment_lifecycle_events
  where employee_id = ('50000000-0000-0000-0000-0000000000' || emp)::uuid and event_type = t::public.lifecycle_event_type
  order by id desc limit 1;
$$;

select plan(73);

-- ---------------------------------------------------------------------------
-- Inserts and RLS
-- ---------------------------------------------------------------------------
select is(pg_temp.rows('e1'), 1, 'direct insert creates exactly one row');
select is((pg_temp.baseline('e1')).kind::text, 'baseline', 'the row is the baseline');
select is((pg_temp.baseline('e1')).source::text, 'seed', 'trusted insert: source seed');
select is((pg_temp.baseline('e1')).effective_from, '2020-01-01'::date, 'baseline effective from hire_date');
select is(cardinality((pg_temp.baseline('e1')).changed_fields), 7, 'baseline carries the 7 fields');

select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.employee_job_history'::regclass),
  'RLS enabled and forced');

select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.employee_job_history), 0, 'no records/payroll view: 0 rows');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select ok((select count(*) from public.employee_job_history) > 0, 'records:view reads rows');
select is((select count(*)::int from public.employee_job_history where organization_id <> '10000000-0000-0000-0000-000000000001'), 0,
  'never rows of another org');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select ok((select count(*) from public.employee_job_history) > 0, 'payroll:view reads rows');

-- Insert through hire_employee (logged in): source hire.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.hire_employee('10000000-0000-0000-0000-000000000001',
  jsonb_build_object('firstName', 'Hugo', 'lastName', 'Rpc', 'position', 'Dev', 'departmentName', 'Engineering',
    'modality', 'hybrid', 'hireDate', '2024-05-01'), '{}', null, false, null)$$, 'hire_employee works');
select pg_temp.logout();
select is((select count(*)::int from public.employee_job_history h join public.employees e on e.id = h.employee_id
  where e.first_name = 'Hugo' and h.kind = 'baseline' and h.source = 'hire' and h.effective_from = '2024-05-01'
    and h.modality = 'hybrid'), 1, 'hire_employee: one baseline, source hire');

-- ---------------------------------------------------------------------------
-- Edits
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e1', '{"position": "Senior Analyst"}')$$, 'edit position');
select pg_temp.logout();
select is((pg_temp.last_row('e1')).changed_fields, '{position}'::text[], 'change row with {position}');
select is((pg_temp.last_row('e1')).effective_from, pg_temp.today(), 'effective today by default');
select is((pg_temp.last_row('e1')).source::text, 'edit', 'source edit');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok(format($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '{"position": "Lead", "modality": "on_site", "effectiveOn": "%s"}')$$,
  pg_temp.today() - 10), 'edit with a past effectiveOn');
select pg_temp.logout();
select is((pg_temp.last_row('e3')).effective_from, pg_temp.today() - 10, 'row uses effectiveOn');
select is(pg_temp.event_date('e3', 'position_changed'), pg_temp.today() - 10, 'position_changed uses effectiveOn');
select is(pg_temp.event_date('e3', 'profile_updated'), pg_temp.today(), 'profile_updated stays today');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '{"position": "X", "effectiveOn": "%s"}')$$, pg_temp.today() + 1),
  '22023', null, 'future effectiveOn: 22023');
select throws_ok($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '{"position": "X", "effectiveOn": "2019-12-31"}')$$,
  '22023', null, 'effectiveOn before hire: 22023');
select throws_ok($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '{"position": "X", "effectiveOn": "2024-13-45"}')$$,
  '22023', null, 'invalid format: 22023');
select throws_like(format($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '{"position": "X", "effectiveOn": "%s"}')$$, pg_temp.today() - 20),
  '%effective_before_last_change%', 'before the last row of the field: effective_before_last_change');
select lives_ok(format($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '{"departmentName": "Sales", "effective_on": "%s"}')$$, pg_temp.today() - 5),
  'snake_case effective_on');
select pg_temp.logout();
select is((pg_temp.last_row('e3')).effective_from, pg_temp.today() - 5, 'effective_on used');

-- Backdated exit before the last change does not block later edits dated today.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok(format($$select public.start_offboarding('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '%s', 'resignation', 'Personal', true, null, null)$$, pg_temp.today() - 30),
  'backdated offboarding');
select lives_ok($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '{"position": "Ex Lead"}')$$, 'later edit dated today still works');
-- Identity-only edit: no row.
select lives_ok($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e1', '{"firstName": "Evangelina"}')$$, 'edit first name');
select pg_temp.logout();
select is(pg_temp.rows('e1'), 2, 'editing only first_name adds no row');

-- GUC set to '' means "not set": today.
select set_config('huma.job_effective_on', '', true);
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e1', '{"modality": "on_site"}')$$, 'edit with empty GUC');
select pg_temp.logout();
select is((pg_temp.last_row('e1')).effective_from, pg_temp.today(), 'empty GUC: today');

-- Future hire: corrects the baseline, no rows; moving hire_date moves the baseline.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000f1', '{"position": "Designer", "effectiveOn": "2000-01-01"}')$$,
  'future hire: edit works and effectiveOn is ignored');
select lives_ok(format($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000f1', '{"hireDate": "%s"}')$$, pg_temp.today() + 40), 'move hire_date');
select pg_temp.logout();
select is(pg_temp.rows('f1'), 1, 'future hire: still only the baseline');
select is((pg_temp.baseline('f1')).position, 'Designer', 'baseline corrected');
select is((pg_temp.baseline('f1')).effective_from, pg_temp.today() + 40, 'baseline follows hire_date');

-- Seed fixes (trusted caller): baseline corrected without deltas; change row with deltas.
update public.employees set manager_id = '50000000-0000-0000-0000-0000000000e1' where id = '50000000-0000-0000-0000-0000000000e4';
select is(pg_temp.rows('e4'), 1, 'seed manager fix: no new row');
select is((pg_temp.baseline('e4')).manager_id, '50000000-0000-0000-0000-0000000000e1'::uuid, 'seed fix updates the baseline');
select lives_ok($$insert into public.employee_job_history (organization_id, employee_id, kind, source,
  effective_from, changed_fields, position, reason) values ('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e5', 'historical', 'seed', '2020-01-01', '{position}', 'Dev', 'Seed')$$,
  'trusted direct historical insert');
update public.employees set manager_id = '50000000-0000-0000-0000-0000000000e1' where id = '50000000-0000-0000-0000-0000000000e5';
select is((pg_temp.last_row('e5')).source::text, 'seed', 'with deltas: change row source seed');
set local role service_role;
select set_config('request.jwt.claims', '{"role":"service_role"}', true);
insert into public.employees (id, organization_id, file_number, first_name, position, department_id, hire_date, stage)
values ('50000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-000000000001', 17, 'Sole', 'Dev',
  '40000000-0000-0000-0000-0000000000a1', '2022-01-01', 'active');
select pg_temp.logout();
select is(pg_temp.rows('e6'), 1, 'service_role insert creates the baseline');

-- ---------------------------------------------------------------------------
-- add_job_history_entry
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.add_job_history_entry('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e2', '{"effectiveOn": "2024-06-01", "reason": "x", "position": "Lead"}')$$,
  '42501', null, 'records:view cannot add');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.add_job_history_entry('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e2', '{"effectiveOn": "2024-06-01", "position": "Lead"}')$$,
  '22023', null, 'reason is required');
select throws_like($$select public.add_job_history_entry('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e2', '{"effectiveOn": "2024-06-01", "reason": "x", "position": "Other"}')$$,
  '%affects_current%', 'field without later row and different value: affects_current');
-- Ana: newest to oldest.
select lives_ok($$select public.add_job_history_entry('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e2', '{"effectiveOn": "2024-06-01", "reason": "Promotion", "position": "Lead"}')$$,
  'Ana 1: same as current');
select lives_ok($$select public.add_job_history_entry('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e2', '{"effectiveOn": "2023-03-01", "reason": "Promotion", "position": "Analyst Sr"}')$$,
  'Ana 2: later row exists');
select lives_ok($$select public.add_job_history_entry('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e2', '{"effectiveOn": "2021-01-01", "reason": "Hire", "position": "Analyst"}')$$,
  'Ana 3: on hire_date, beats the baseline');
select pg_temp.logout();
select is(pg_temp.at('e2', 'position', '2022-01-01'), 'Analyst', 'Ana 2022: Analyst');
select is(pg_temp.at('e2', 'position', '2023-05-01'), 'Analyst Sr', 'Ana 2023: Analyst Sr');
select is(pg_temp.at('e2', 'position', pg_temp.today()), 'Lead', 'Ana today: Lead');
select is((select position from public.employees where id = '50000000-0000-0000-0000-0000000000e2'), 'Lead',
  'employees unchanged');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.add_job_history_entry('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e2', '{"effectiveOn": "2022-01-01", "reason": "x",
    "departmentId": "40000000-0000-0000-0000-0000000000b1"}')$$, '22023', null, 'department of another org fails');
select throws_ok($$select public.add_job_history_entry('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000b1', '{"effectiveOn": "2022-01-01", "reason": "x", "position": "Dev"}')$$,
  'P0002', null, 'employee of another org: P0002');

-- ---------------------------------------------------------------------------
-- void_job_history_entry
-- ---------------------------------------------------------------------------
select throws_like(format($$select public.void_job_history_entry('10000000-0000-0000-0000-000000000001', '%s', 'x')$$,
  (pg_temp.baseline('e2')).id), '%affects_current%', 'voiding the baseline: affects_current');
select throws_like(format($$select public.void_job_history_entry('10000000-0000-0000-0000-000000000001', '%s', 'x')$$,
  (select id from public.employee_job_history where employee_id = '50000000-0000-0000-0000-0000000000e1' and kind = 'change'
   and 'position' = any (changed_fields))), '%affects_current%', 'voiding the only live change of a field: affects_current');
select lives_ok(format($$select public.void_job_history_entry('10000000-0000-0000-0000-000000000001', '%s', 'Typo')$$,
  (select id from public.employee_job_history where employee_id = '50000000-0000-0000-0000-0000000000e2'
   and position = 'Analyst Sr')), 'voiding a historical row works');
select throws_like(format($$select public.void_job_history_entry('10000000-0000-0000-0000-000000000001', '%s', 'Again')$$,
  (select id from public.employee_job_history where employee_id = '50000000-0000-0000-0000-0000000000e2'
   and position = 'Analyst Sr')), '%already_voided%', 'voiding twice: already_voided');
select throws_ok(format($$select public.void_job_history_entry('10000000-0000-0000-0000-000000000001', '%s', 'x')$$,
  (pg_temp.baseline('b1')).id), 'P0002', null, 'entry of another org: P0002');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Guard
-- ---------------------------------------------------------------------------
select throws_ok($$update public.employee_job_history set position = 'Hack' where employee_id = '50000000-0000-0000-0000-0000000000e2' and kind = 'historical'$$,
  '42501', null, 'direct update fails even as owner');
select throws_ok($$update public.employee_job_history set position = 'Hack' where employee_id = '50000000-0000-0000-0000-0000000000e2' and kind = 'baseline'$$,
  '42501', null, 'baseline update without the internal flag fails');
select throws_ok($$update public.employee_job_history set void_reason = 'Other', voided_at = now() where employee_id = '50000000-0000-0000-0000-0000000000e2' and voided_at is not null$$,
  '42501', null, 're-voiding by direct update fails');
select throws_ok($$delete from public.employee_job_history where employee_id = '50000000-0000-0000-0000-0000000000e2'$$,
  '42501', null, 'direct delete fails');
select throws_ok($$truncate public.employee_job_history$$, '42501', null, 'truncate fails');
select lives_ok($$delete from public.organizations where id = '10000000-0000-0000-0000-000000000003'$$,
  'org deletion cascades through the guard');

-- ---------------------------------------------------------------------------
-- Helpers, invariant, audit, backfill
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'private.job_history_backfill()', 'execute')
  and not has_function_privilege('service_role', 'private.job_history_backfill()', 'execute')
  and not has_function_privilege('authenticated', 'private.redact_identity_events()', 'execute')
  and not has_function_privilege('service_role', 'private.redact_identity_events()', 'execute'),
  'helpers are not executable by authenticated or service_role');

select is(pg_temp.invariant_breaks(), 0, 'invariant holds for every employee and field');

select ok((select count(*) = 3 from pg_temp.audits('employee_job_history.added')), 'added audited');
select ok((select bool_and(not (m ? 'reason') and not (m ? 'position') and m ? 'fields')
  from pg_temp.audits('employee_job_history.added') m), 'added audit carries no values nor reason');
select ok((select count(*) = 1 and bool_and(not (m ? 'position'))
  from pg_temp.audits('employee_job_history.voided') m), 'voided audited without values');

-- Backfill: remove baselines of a fresh employee is not possible (guard), so insert a raw
-- employee while the trigger is disabled and backfill it.
alter table public.employees disable trigger employees_job_history_insert;
insert into public.employees (id, organization_id, file_number, first_name, position, department_id, hire_date, stage)
values ('50000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-000000000001', 18, 'Raw', 'Dev',
  '40000000-0000-0000-0000-0000000000a1', '2019-06-01', 'active');
alter table public.employees enable trigger employees_job_history_insert;
select is(private.job_history_backfill(), 1, 'backfill adds the missing baseline');
select is((pg_temp.baseline('e7')).source::text, 'backfill', 'source backfill');
select is(private.job_history_backfill(), 0, 'backfill is idempotent');

select * from finish();
rollback;

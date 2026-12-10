-- Residual probes of the B18 T9 / B19 T9 / B20 T12 reviews (docs/plan/README.md, "Cierres de
-- revisión 2026-12-10"): items of the checklists that had no executable evidence.
--   B18: cross-company writes in the coverage configuration RPCs; no private.coverage_* function
--        callable by authenticated or anon.
--   B19: authenticated has no UPDATE/DELETE on the append-only tables even with the huma.* GUCs
--        on (table privileges); the guard triggers themselves reject forbidden changes for a
--        privileged session (table owner); reseal_compensation_row stays service_role only.
--   B20: the pulse RPCs reachable without a session and the demo seed are not callable by anon
--        or authenticated.
begin;
create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email, aud, role)
select ('00000000-0000-0000-0000-0000000000' || u)::uuid, u || '-' || current_setting('test.run') || '@cr.com',
  'authenticated', 'authenticated'
from unnest(array['a1', 'b1']) u;

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-0000000000c1', 'Org One', 'cr1-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-0000000000c2', 'Org Two', 'cr2-' || current_setting('test.run'));

insert into public.memberships (organization_id, user_id, role) values
  ('10000000-0000-0000-0000-0000000000c1', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-0000000000c2', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 'Mine'),
  ('40000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000c2', 'Theirs');

insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, hire_date, stage)
values ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1', 1, 'Eva', 'Test',
  '40000000-0000-0000-0000-0000000000c1', '2020-01-01', 'active');

-- A real salary row, so the guard probes below change an existing value.
insert into public.employee_compensations (id, organization_id, employee_id, effective_from, amount, reason)
values ('60000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000c1',
  '50000000-0000-0000-0000-0000000000c1', '2021-01-01', 'v1.1.AAAAAAAAAAAAAAAA.' || repeat('C', 22), 'hire');

-- A rule in the other company, to try to delete it from here.
insert into public.coverage_rules (organization_id, department_id, min_available_pct, weekdays)
values ('10000000-0000-0000-0000-0000000000c2', '40000000-0000-0000-0000-0000000000c2', 50, '{1,2,3,4,5}');

select plan(18);

-- ---------------------------------------------------------------------------
-- B18: configuration RPCs never touch another company's areas.
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');

select throws_ok(
  $$ select public.upsert_coverage_rule('10000000-0000-0000-0000-0000000000c1', '40000000-0000-0000-0000-0000000000c2',
       '{"minAvailablePct": 80, "weekdays": [1,2,3,4,5]}'::jsonb) $$,
  'P0002', null, 'B18: a rule for an area of another company is not_found');

select throws_ok(
  $$ select public.upsert_coverage_blackout('10000000-0000-0000-0000-0000000000c1', null,
       jsonb_build_object('name', 'Cierre', 'startOn', current_date + 10, 'endOn', current_date + 11,
         'departmentIds', jsonb_build_array('40000000-0000-0000-0000-0000000000c2'))) $$,
  'P0002', null, 'B18: a key date scoped to an area of another company is not_found');

select throws_ok(
  $$ select public.delete_coverage_rule('10000000-0000-0000-0000-0000000000c1', '40000000-0000-0000-0000-0000000000c2') $$,
  'P0002', null, 'B18: deleting through the own company does not reach the other company''s rule');

select throws_ok(
  $$ select public.delete_coverage_rule('10000000-0000-0000-0000-0000000000c2', '40000000-0000-0000-0000-0000000000c2') $$,
  '42501', null, 'B18: deleting with the other company''s id is denied');

reset role;
select is((select count(*)::int from public.coverage_rules where organization_id = '10000000-0000-0000-0000-0000000000c2'),
  1, 'B18: the other company''s rule is intact');
select is((select count(*)::int from public.coverage_blackouts where organization_id = '10000000-0000-0000-0000-0000000000c1'),
  0, 'B18: no key date was left half-written');

select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'private' and p.proname like 'coverage\_%'
     and (has_function_privilege('authenticated', p.oid, 'execute') or has_function_privilege('anon', p.oid, 'execute'))),
  0, 'B18: no private.coverage_* function is callable by authenticated or anon');

-- ---------------------------------------------------------------------------
-- B19: authenticated has no UPDATE/DELETE on the append-only tables (only SELECT is granted), so
-- the denial below comes from table privileges, even with the GUCs on.
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  perform set_config('huma.job_history_internal', 'on', true);
  perform set_config('huma.compensation_reseal', 'on', true);
end $$;

select throws_ok(
  $$ update public.employee_job_history set position = 'X' where employee_id = '50000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'B19: authenticated has no UPDATE on the history, even with huma.job_history_internal=on');
select throws_ok(
  $$ delete from public.employee_job_history where employee_id = '50000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'B19: authenticated has no DELETE on the history, even with the GUC on');
select throws_ok(
  $$ update public.employee_compensations set amount = 'v1.1.AAAAAAAAAAAAAAAA.' || repeat('D', 22)
     where id = '60000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'B19: authenticated has no UPDATE on salaries, even with huma.compensation_reseal=on');

-- ---------------------------------------------------------------------------
-- B19: the guard triggers, exercised by a session that has table privileges (owner). With the
-- GUCs off, forbidden changes are rejected by the trigger itself (not by a missing GRANT).
-- ---------------------------------------------------------------------------
reset role;
do $$ begin
  perform set_config('huma.job_history_internal', '', true);
  perform set_config('huma.compensation_reseal', '', true);
end $$;

select is((select count(*)::int from public.employee_job_history
  where employee_id = '50000000-0000-0000-0000-0000000000c1' and kind = 'baseline'),
  1, 'B19: the employee insert created the baseline row');
select throws_ok(
  $$ update public.employee_job_history set position = 'X'
     where employee_id = '50000000-0000-0000-0000-0000000000c1' and kind = 'baseline' $$,
  '42501', 'employee_job_history is append-only', 'B19 guard: changing the baseline without the GUC is rejected');
select throws_ok(
  $$ delete from public.employee_job_history where employee_id = '50000000-0000-0000-0000-0000000000c1' $$,
  '42501', 'employee_job_history is append-only', 'B19 guard: deleting history rows is rejected');
select throws_ok(
  $$ update public.employee_compensations set amount = 'v1.1.AAAAAAAAAAAAAAAA.' || repeat('D', 22)
     where id = '60000000-0000-0000-0000-0000000000c1' $$,
  '42501', 'employee_compensations is append-only', 'B19 guard: changing a salary amount without the reseal GUC is rejected');
select throws_ok(
  $$ delete from public.employee_compensations where id = '60000000-0000-0000-0000-0000000000c1' $$,
  '42501', 'employee_compensations is append-only', 'B19 guard: deleting a salary row is rejected');

reset role;
select ok(
  not has_function_privilege('authenticated', p.oid, 'execute') and not has_function_privilege('anon', p.oid, 'execute'),
  'B19: reseal_compensation_row is not callable by authenticated or anon')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'reseal_compensation_row';

-- ---------------------------------------------------------------------------
-- B20: the token RPCs and the demo seed are service_role only (the Worker hashes the token).
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('onboarding_pulse_resolve', 'onboarding_pulse_submit', 'onboarding_pulse_seed')
     and (has_function_privilege('anon', p.oid, 'execute') or has_function_privilege('authenticated', p.oid, 'execute'))),
  0, 'B20: resolve, submit and the demo seed are not callable by anon or authenticated');
select is(
  (select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname in ('onboarding_pulse_resolve', 'onboarding_pulse_submit', 'onboarding_pulse_seed')
     and has_function_privilege('service_role', p.oid, 'execute')),
  3, 'B20: the three functions exist and service_role can call them');

select * from finish();
rollback;

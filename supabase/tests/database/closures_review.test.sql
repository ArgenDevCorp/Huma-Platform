-- Residual probes of the B18 T9 / B19 T9 / B20 T12 reviews (docs/plan/README.md, "Cierres de
-- revisión 2026-12-10"): items of the checklists that had no executable evidence.
--   B18: cross-company writes in the coverage configuration RPCs; no private.coverage_* function
--        callable by authenticated or anon.
--   B19: the huma.* GUCs set by a caller do not open the append-only tables (direct writes are
--        still denied); reseal_compensation_row stays service_role only.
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

-- A rule in the other company, to try to delete it from here.
insert into public.coverage_rules (organization_id, department_id, min_available_pct, weekdays)
values ('10000000-0000-0000-0000-0000000000c2', '40000000-0000-0000-0000-0000000000c2', 50, '{1,2,3,4,5}');

select plan(13);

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
-- B19: the internal GUCs do not open the append-only tables to a caller.
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
do $$ begin
  perform set_config('huma.job_history_internal', 'on', true);
  perform set_config('huma.compensation_reseal', 'on', true);
end $$;

select throws_ok(
  $$ update public.employee_job_history set position = 'X' where employee_id = '50000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'B19: with huma.job_history_internal=on a direct update of the history is still denied');
select throws_ok(
  $$ delete from public.employee_job_history where employee_id = '50000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'B19: with the GUC set a direct delete of the history is still denied');
select throws_ok(
  $$ update public.employee_compensations set amount = amount where employee_id = '50000000-0000-0000-0000-0000000000c1' $$,
  '42501', null, 'B19: with huma.compensation_reseal=on a direct update of salaries is still denied');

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

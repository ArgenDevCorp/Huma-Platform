-- B20 T9: demo seed of onboarding pulses. Rejects a company that is not the demo one, cannot be
-- run by authenticated or anon, creates invitations without a token and turns pulses on without
-- overwriting an existing settings row.
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

select plan(12);

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-0000000000d1', 'Demo', 'b20demo-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-0000000000d2', 'Real', 'b20real-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-0000000000d3', 'Demo2', 'b20demo2-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d1', 'Eng'),
  ('40000000-0000-0000-0000-0000000000d2', '10000000-0000-0000-0000-0000000000d2', 'Eng'),
  ('40000000-0000-0000-0000-0000000000d3', '10000000-0000-0000-0000-0000000000d3', 'Eng');

-- 100 demo employees (external_ref E-0000) in the two demo orgs, a few in the real one.
insert into public.employees (organization_id, file_number, first_name, last_name, hire_date, stage, external_ref, department_id)
select o, g, 'Demo', 'P' || g, '2020-01-01', 'active', 'E-' || lpad(g::text, 4, '0'),
  ('40000000-0000-0000-0000-0000000000' || right(o::text, 2))::uuid
from generate_series(1, 100) g,
     unnest(array['10000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000d3']::uuid[]) o;
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, hire_date, stage, department_id) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000d1', 500, 'Ana', 'Nueva', 'ana@demo.test', current_date - 40, 'onboarding', '40000000-0000-0000-0000-0000000000d1'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-0000000000d2', 1, 'Rita', 'Real', 'rita@real.test', current_date - 40, 'onboarding', '40000000-0000-0000-0000-0000000000d2');

-- The second demo org already has its own settings (pulses off): the seed must keep them.
insert into public.onboarding_pulse_settings (organization_id, enabled, send_hour_local) values
  ('10000000-0000-0000-0000-0000000000d3', false, 11);

create or replace function pg_temp.q() returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('id', c, 'type', case when c = 'nh_help' then 'yes_no' else 'scale' end,
           'text', 'Pregunta ' || c, 'required', true))
  from unnest(private.pulse_core_ids('new_hire', 'first_month', false)) c
$$;

create or replace function pg_temp.rows(emp uuid) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object(
    'employeeId', emp, 'respondentEmployeeId', emp, 'audience', 'new_hire', 'offsetDays', 30,
    'questions', pg_temp.q(),
    'answers', jsonb_build_object('nh_resources', 2, 'nh_expectations', 4, 'nh_leader_support', 4,
                                  'nh_belonging', 4, 'nh_intent_stay', 4, 'nh_help', true),
    'submittedAt', (now() - interval '5 days')::text))
$$;

-- Privileges.
select ok(not has_function_privilege('authenticated', 'public.onboarding_pulse_seed(uuid, jsonb)', 'execute'),
  'authenticated cannot run the seed');
select ok(not has_function_privilege('anon', 'public.onboarding_pulse_seed(uuid, jsonb)', 'execute'),
  'anon cannot run the seed');
select ok(has_function_privilege('service_role', 'public.onboarding_pulse_seed(uuid, jsonb)', 'execute'),
  'service_role can run the seed');

-- Not a demo company.
select throws_ok(
  $$ select public.onboarding_pulse_seed('10000000-0000-0000-0000-0000000000d2', pg_temp.rows('50000000-0000-0000-0000-0000000000e2')) $$,
  '42501', null, 'a company that is not the demo one is rejected');
select is((select count(*)::int from public.onboarding_pulse_invitations where organization_id = '10000000-0000-0000-0000-0000000000d2'),
  0, 'nothing written in the real company');
select is((select count(*)::int from public.onboarding_pulse_settings where organization_id = '10000000-0000-0000-0000-0000000000d2'),
  0, 'pulses not turned on in the real company');

-- Demo company.
select is(public.onboarding_pulse_seed('10000000-0000-0000-0000-0000000000d1', pg_temp.rows('50000000-0000-0000-0000-0000000000e1')),
  1, 'one answered pulse seeded');
select ok((select token_nonce is null and token_hash is null and responded_at is not null
           from public.onboarding_pulse_invitations where employee_id = '50000000-0000-0000-0000-0000000000e1'),
  'the seeded invitation has no token and is answered');
select is((select attention_reasons from public.onboarding_pulse_responses where employee_id = '50000000-0000-0000-0000-0000000000e1'),
  array['help_requested', 'low_resources'], 'reasons computed like a real answer');
select ok((select enabled and enabled_at is not null from public.onboarding_pulse_settings
           where organization_id = '10000000-0000-0000-0000-0000000000d1'), 'pulses turned on in the demo company');

-- Existing settings are kept.
select lives_ok($$ select public.onboarding_pulse_seed('10000000-0000-0000-0000-0000000000d3', '[]'::jsonb) $$,
  'seed with an existing settings row');
select ok((select not enabled and send_hour_local = 11 from public.onboarding_pulse_settings
           where organization_id = '10000000-0000-0000-0000-0000000000d3'), 'existing settings row not overwritten');

select * from finish();
rollback;

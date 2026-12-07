-- B20 part A: RLS of the three pulse tables, settings RPC, status (with p_employee) and the
-- audited responses RPC.
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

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

select plan(33);

-- a1 owner, a2 onboarding:view, a3 onboarding:edit, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@pr-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ov-' || current_setting('test.run') || '@pr-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'oe-' || current_setting('test.run') || '@pr-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@pr-two.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'pr-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'pr-two-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'onboarding', 'edit');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Eng'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Eng');
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, manager_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 1, 'Marta', 'Lider', 'm@pr-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 2, 'Hugo', 'Nuevo', 'h@pr-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', current_date - 10, 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 3, 'Vera', 'Vieja', 'v@pr-one.com', '40000000-0000-0000-0000-0000000000a1', null, current_date - 400, 'active'),
  ('50000000-0000-0000-0000-0000000000b9', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'x@pr-two.com', '40000000-0000-0000-0000-0000000000b1', null, current_date - 10, 'onboarding');

insert into public.onboarding_pulse_settings (organization_id, enabled, enabled_at) values
  ('10000000-0000-0000-0000-000000000002', true, now());

create or replace function pg_temp.inv(emp uuid, org uuid, st public.onboarding_pulse_stage, off smallint, created timestamptz)
returns uuid language sql as $$
  insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience, stage,
    offset_days, due_on, questions, catalog_version, token_nonce, token_hash, expires_at, created_at)
  values (org, emp, emp, 'new_hire', st, off, current_date, '[{"id":"nh_comment","type":"text","text":"x"}]', '2027-01',
    null, null, created + interval '14 days', created)
  returning id
$$;
create temp table ids as select
  pg_temp.inv('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'first_week', 7::smallint, now() - interval '3 days') as i1,
  pg_temp.inv('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'first_week', 7::smallint, now() - interval '390 days') as i_old,
  pg_temp.inv('50000000-0000-0000-0000-0000000000b9', '10000000-0000-0000-0000-000000000002', 'first_week', 7::smallint, now() - interval '3 days') as i2;
grant select on ids to authenticated;
insert into public.onboarding_pulse_responses (organization_id, invitation_id, employee_id, respondent_employee_id, audience, stage,
  offset_days, answers, attention_reasons)
select '10000000-0000-0000-0000-000000000001', i1, '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1',
  'new_hire', 'first_week', 7, '{"nh_comment":"confidencial"}', '{}' from ids;

-- RLS
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select count(*) from public.onboarding_pulse_invitations $$, '42501', null,
  'onboarding:edit cannot select invitations directly');
select throws_ok($$ select count(*) from public.onboarding_pulse_responses $$, '42501', null,
  'onboarding:edit cannot select responses directly');
select is((select count(*)::int from public.onboarding_pulse_settings), 0, 'no settings row yet in org1');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.onboarding_pulse_settings), 1, 'org2 owner sees only their settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.onboarding_pulse_settings), 0, 'org1 owner does not see org2 settings');
select pg_temp.logout();
set local role anon;
select throws_ok($$ select count(*) from public.onboarding_pulse_settings $$, '42501', null, 'anon sees nothing');
reset role;

-- Settings
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"enabled":true}') $$,
  '42501', null, 'onboarding:view cannot save settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"newHireOffsets":[0,30]}') $$, '22023', null, 'day 0 is invalid');
select throws_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"newHireOffsets":[7,181]}') $$, '22023', null, 'day 181 is invalid');
select throws_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"newHireOffsets":[30,30]}') $$, '22023', null, 'repeated days are invalid');
select throws_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"newHireOffsets":[30,7]}') $$, '22023', null, 'unordered days are invalid');
select throws_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"newHireOffsets":[7,14]}') $$, '22023', null, 'two days in the same stage are invalid');
select throws_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"windowDays":60}') $$, '22023', null, 'a day beyond the window is invalid');
select throws_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"managerOffsets":[10]}') $$, '22023', null, 'leader days under 15 are invalid');
select throws_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"foo":1}') $$, '22023', null, 'unknown keys are rejected');
select lives_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"overdueEscalationDays":0,"managerOffsets":[30,90]}') $$,
  'overdue escalation 0 and leader days are accepted');
select lives_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"enabled":true}') $$, 'turn on');
select pg_temp.logout();
select ok((select enabled and enabled_at is not null and overdue_escalation_days = 0 and manager_offsets = '{30,90}'
  from public.onboarding_pulse_settings where organization_id = '10000000-0000-0000-0000-000000000001'), 'turning on sets enabled_at');
select is((select count(*)::int from public.audit_log where organization_id = '10000000-0000-0000-0000-000000000001'
  and action = 'onboarding_pulse.settings_saved'), 2, 'every save is audited (failed ones roll back)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$ select public.save_onboarding_pulse_settings('10000000-0000-0000-0000-000000000001', '{"enabled":false}') $$, 'turn off');
select pg_temp.logout();
select ok((select revoked_at is not null from public.onboarding_pulse_invitations where id = (select i1 from ids)),
  'turning off revokes pending links');
select ok((select revoked_at is null from public.onboarding_pulse_invitations where id = (select i2 from ids)),
  'other orgs are not touched');

-- Status
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
create temp table st as select public.onboarding_pulse_status('10000000-0000-0000-0000-000000000001') as s;
select ok((select s::text from st) !~ 'confidencial', 'status never carries answers');
select ok(exists (select 1 from st, jsonb_array_elements(st.s) x where x ->> 'employeeId' = '50000000-0000-0000-0000-0000000000a1'),
  'the hire of the window is listed for onboarding:view');
select ok(not exists (select 1 from st, jsonb_array_elements(st.s) x where x ->> 'employeeId' = '50000000-0000-0000-0000-0000000000a2'),
  'an old hire is not in the window');
select is((select jsonb_array_length(public.onboarding_pulse_status('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2') -> 0 -> 'pulses')),
  1, 'with p_employee, invitations outside the window are included');
select ok((select not exists (select 1 from jsonb_array_elements(x -> 'pulses') p where p ->> 'invitationId' is null)
  from st, jsonb_array_elements(st.s) x where x ->> 'employeeId' = '50000000-0000-0000-0000-0000000000a1'),
  'with pulses off there are no projected (scheduled / skipped) entries');

-- Responses (audited)
select throws_ok($$ select public.onboarding_pulse_responses_for('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'onboarding:view cannot read answers');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((public.onboarding_pulse_responses_for('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1') -> 0 -> 'answers' ->> 'nh_comment'),
  'confidencial', 'onboarding:edit reads the answers');
select throws_ok($$ select public.onboarding_pulse_responses_for('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000b9') $$,
  'P0002', null, 'a hire of another org is not found');
select pg_temp.logout();
select ok((select metadata = jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000a1', 'count', 1)
  from public.audit_log where action = 'onboarding_pulse.responses_viewed'), 'the read is audited with ids and count only');

-- Revoke
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.revoke_onboarding_pulse('10000000-0000-0000-0000-000000000001', (select i2 from ids)) $$,
  'P0002', null, 'cannot revoke a link of another org');
select throws_ok($$ select public.revoke_onboarding_pulse('10000000-0000-0000-0000-000000000001', (select i1 from ids)) $$,
  'P0001', 'invalid_transition', 'cannot revoke twice');
select pg_temp.logout();

select * from finish();
rollback;

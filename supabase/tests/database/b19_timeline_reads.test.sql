-- B19 part C: employee_survey_invitations returns campaign and date only, never a response or
-- reminder signal, and needs surveys:view AND records|payroll view.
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

create or replace function pg_temp.qs() returns jsonb language sql as $$
  select '[{"id": "q1", "type": "scale", "text": "Q1", "dimension": "engagement", "required": true}]'::jsonb;
$$;
create or replace function pg_temp.nonce(label text) returns text language sql as $$
  select rpad(regexp_replace(label, '[^A-Za-z0-9]', '', 'g'), 22, 'x');
$$;
create or replace function pg_temp.h(label text) returns text language sql as $$
  select encode(extensions.digest(label, 'sha256'), 'hex');
$$;

-- a1 owner, a2 surveys:view only, a3 surveys:view + records:view, a4 records:view only.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@tr-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'sv-' || current_setting('test.run') || '@tr-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'sr-' || current_setting('test.run') || '@tr-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'rv-' || current_setting('test.run') || '@tr-one.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'tr-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'tr-two-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'surveys', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'surveys', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'view');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');
insert into public.employees (id, organization_id, file_number, first_name, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', '40000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', '40000000-0000-0000-0000-0000000000b1', '2020-01-01', 'active');

-- c1 open (responded), c2 closed (not responded, reminded, revoked by close), c3 cancelled.
insert into public.survey_campaigns (id, organization_id, name, category_key, audience, questions, status, opens_at, closes_at, closed_at) values
  ('70000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', 'Pulse A', 'pulse', '{"type": "all"}', pg_temp.qs(), 'open', now() - interval '5 days', now() + interval '5 days', null),
  ('70000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-000000000001', 'Pulse B', 'pulse', '{"type": "all"}', pg_temp.qs(), 'closed', now() - interval '5 days', now() + interval '5 days', now()),
  ('70000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-000000000001', 'Pulse C', 'pulse', '{"type": "all"}', pg_temp.qs(), 'cancelled', now() - interval '5 days', now() + interval '5 days', now());
insert into public.survey_invitations (organization_id, campaign_id, employee_id, token_nonce, token_hash, expires_at, responded, reminders_sent, last_reminded_at, revoked_at, created_at) values
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000c1', '50000000-0000-0000-0000-0000000000e1', pg_temp.nonce('i1'), pg_temp.h('i1'), now() + interval '5 days', true, 0, null, null, '2026-01-10 12:00+00'),
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000c2', '50000000-0000-0000-0000-0000000000e1', pg_temp.nonce('i2'), pg_temp.h('i2'), now() + interval '5 days', false, 2, now(), now(), '2026-01-10 12:00+00'),
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000c3', '50000000-0000-0000-0000-0000000000e1', pg_temp.nonce('i3'), pg_temp.h('i3'), now() + interval '5 days', false, 0, null, null, '2026-01-10 12:00+00');

select plan(8);

select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select * from public.employee_survey_invitations('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1')$$,
  '42501', null, 'without surveys:view: 42501');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select * from public.employee_survey_invitations('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1')$$,
  '42501', null, 'surveys:view without records/payroll view: 42501');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select * from public.employee_survey_invitations('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000b1')$$,
  'P0002', null, 'employee of another org: P0002');
select is((select count(*)::int from public.employee_survey_invitations('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1')),
  2, 'cancelled campaign does not appear; revoked one does');
select is(
  (select array_agg(row(kind, campaign_status::text = campaign_status::text, invited_on)::text order by campaign_id)
   from public.employee_survey_invitations('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1')),
  array['(one_off,t,2026-01-10)', '(one_off,t,2026-01-10)'],
  'responded and not responded invitations look the same apart from the campaign');
select is((select invited_on from public.employee_survey_invitations('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1') limit 1),
  '2026-01-10'::date, 'invited_on in the org timezone');
select pg_temp.logout();

select is(
  (select array_agg(parameter_name::text order by ordinal_position) from information_schema.parameters
   where specific_schema = 'public' and specific_name like 'employee_survey_invitations%' and parameter_mode = 'OUT'),
  array['campaign_id', 'campaign_name', 'kind', 'campaign_status', 'invited_on'],
  'only campaign columns are returned');
select ok(not exists (
  select 1 from information_schema.parameters
  where specific_schema = 'public' and specific_name like 'employee_survey_invitations%'
    and parameter_name ~ '(respond|remind|revok|answer)'), 'no response or reminder columns');

select * from finish();
rollback;

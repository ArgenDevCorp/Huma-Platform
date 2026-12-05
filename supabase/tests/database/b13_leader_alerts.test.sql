-- B13 part C: leader alerts. Settings (owner/admin), RLS, the cron run (organization timezone,
-- lead_days, idempotency, recipients, exited people, probation and Feb 29), render variables,
-- probation RPCs and privileges.
begin;

create extension if not exists pgtap with schema extensions;

select plan(56);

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

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

-- a1 owner org1, a2 member records:edit, a3 member records:view, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 're-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'rv-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@la-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'la-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'la-two-' || current_setting('test.run'), 'Asia/Tokyo');

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'view');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');

-- Org1 managers: m1 (work mail), m2 (personal mail only), m3 (work mail, exited).
insert into public.employees (id, organization_id, department_id, file_number, first_name, last_name, work_email, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 1, 'Mara', 'Lider', 'm1@la-one.com', '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 2, 'Nico', 'Lider', null, '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000f3', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 3, 'Olga', 'Lider', 'm3@la-one.com', '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000f4', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 4, 'Pia', 'Lider', 'm4@la-one.com', '2015-01-01', 'active');
insert into public.employee_personal (organization_id, employee_id, personal_email) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000f2', 'nico@personal-mail.com');

insert into public.employees (id, organization_id, department_id, file_number, first_name, last_name, hire_date, birth_date,
  contract_type, probation_end_on, manager_id, stage) values
  -- e1: first month 2027-03-15, three months 2027-05-15, probation (6 months) 2027-08-15
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 11, 'Ana', 'Uno', '2027-02-15', null,
   'employee', null, '50000000-0000-0000-0000-0000000000f1', 'active'),
  -- e2: no manager
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 12, 'Beto', 'Dos', '2027-02-15', null,
   'employee', null, null, 'active'),
  -- e3: manager with personal mail only
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 13, 'Caro', 'Tres', '2027-02-15', null,
   'employee', null, '50000000-0000-0000-0000-0000000000f2', 'active'),
  -- e4: exited
  ('50000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 14, 'Dani', 'Cuatro', '2027-02-15', null,
   'employee', null, '50000000-0000-0000-0000-0000000000f1', 'active'),
  -- e5: contractor, probation would be 2027-03-20
  ('50000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 15, 'Eva', 'Cinco', '2026-09-20', null,
   'contractor', null, '50000000-0000-0000-0000-0000000000f1', 'active'),
  -- e6: probation override 2027-03-18 (computed would be 2026-07-01)
  ('50000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 16, 'Fede', 'Seis', '2026-01-01', null,
   null, '2027-03-18', '50000000-0000-0000-0000-0000000000f1', 'active'),
  -- e7: born and hired on Feb 29
  ('50000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 17, 'Gabi', 'Siete', '2020-02-29', '2000-02-29',
   'employee', null, '50000000-0000-0000-0000-0000000000f1', 'active'),
  -- e8: manager exited
  ('50000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1', 18, 'Hugo', 'Ocho', '2027-02-15', null,
   'employee', null, '50000000-0000-0000-0000-0000000000f3', 'active');

update public.employees set stage = 'exited', exit_date = '2027-03-01'
where id in ('50000000-0000-0000-0000-0000000000f3', '50000000-0000-0000-0000-0000000000a4');

-- Org2 (Tokyo): manager and a hire with the same first month.
insert into public.employees (id, organization_id, department_id, file_number, first_name, last_name, work_email, hire_date, manager_id, stage) values
  ('50000000-0000-0000-0000-0000000000b9', '10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-0000000000b1', 1, 'Kenji', 'Boss', 'k@la-two.com', '2015-01-01', null, 'active');
insert into public.employees (id, organization_id, department_id, file_number, first_name, last_name, hire_date, manager_id, stage) values
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '40000000-0000-0000-0000-0000000000b1', 2, 'Yui', 'Two', '2027-02-15',
   '50000000-0000-0000-0000-0000000000b9', 'active');

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

-- ---------------------------------------------------------------------------
-- Settings
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'first_month', '{"enabled": true}') $$,
  '42501', null, 'a member cannot save leader alert settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'first_month', '{"enabled": true}') $$,
  '42501', null, 'the owner of another organization cannot save them');
select lives_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000002', 'first_month', '{"enabled": true}') $$,
  'org2 owner enables first month (09:00 Tokyo)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'first_month', '{"leadDays": 31}') $$,
  '22023', null, 'lead days above 30 are rejected');
select throws_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'first_month', '{"leadDays": 1.5}') $$,
  '22023', null, 'fractional lead days are rejected');
select throws_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'first_month', '{"other": 1}') $$,
  '22023', null, 'unknown keys are rejected');
select throws_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'first_month',
  '{"templateId": "00000000-0000-0000-0000-000000000000"}') $$, 'P0002', null, 'a template of nowhere is not found');
select lives_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'first_month',
  '{"enabled": true, "leadDays": 0, "sendHourLocal": 9}') $$, 'owner enables first month');
select is(pg_temp.audits('leader_alert.setting_saved'), 1, 'saving writes audit_log');
select is((select count(*)::int from public.leader_alert_settings), 1, 'the owner reads only the settings of the own organization');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.leader_alert_settings), 0, 'a member reads no settings (RLS)');
select is((select count(*)::int from public.leader_alert_log), 0, 'a member reads no log (RLS)');
select throws_ok($$ select public.run_leader_alerts('2027-03-15 12:10:00+00') $$, '42501', null,
  'authenticated users cannot run the cron');
select throws_ok($$ select public.leader_alert_render_vars('00000000-0000-0000-0000-000000000000') $$, '42501', null,
  'authenticated users cannot read render variables');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Cron: timezone, hour, idempotency
-- ---------------------------------------------------------------------------
select pg_temp.as_service();
select is(public.run_leader_alerts('2027-03-15 00:10:00+00'), 1, '09:10 in Tokyo: only org2 sends (org1 is still on the 14th)');
select is(public.run_leader_alerts('2027-03-15 12:10:00+00'), 1, '09:10 in Buenos Aires: org1 first month of e1 only');
select is(public.run_leader_alerts('2027-03-15 12:40:00+00'), 0, 'running again in the same hour does not duplicate');
select is(public.run_leader_alerts('2027-03-15 15:00:00+00'), 0, 'nothing outside the configured hour');
select pg_temp.logout();

select is((select to_address::text || '|' || recipient_id::text || '|' || kind::text || '|' || template_key
           from public.email_outbox where idempotency_key = 'leader:first_month:50000000-0000-0000-0000-0000000000a1:2027-03-15'),
  'm1@la-one.com|50000000-0000-0000-0000-0000000000f1|automation|leader_first_month',
  'the mail goes to the work address of the manager, keyed by the milestone date');
select is((select count(*)::int from public.email_outbox where idempotency_key like 'leader:%' and organization_id = '10000000-0000-0000-0000-000000000001'),
  1, 'no mail for no manager, personal-only manager, exited employee or exited manager');
select is((select count(*)::int from public.email_outbox where idempotency_key like 'leader:%' and organization_id = '10000000-0000-0000-0000-000000000002'),
  1, 'org2 got its own alert');
select is((select outbox_id is not null from public.leader_alert_log
           where employee_id = '50000000-0000-0000-0000-0000000000a1' and milestone = 'first_month'), true,
  'the log points at the outbox row');

-- Raising lead_days afterwards does not resend the same milestone.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'first_month', '{"leadDays": 5}') $$,
  'owner raises lead days');
select pg_temp.as_service();
select is(public.run_leader_alerts('2027-03-15 12:50:00+00'), 0, 'changing lead_days does not duplicate a sent milestone');
select pg_temp.logout();

-- Render variables: names and the milestone date, nothing sensitive.
select pg_temp.as_service();
select is((select v -> 'variables' ->> 'colaborador' from public.leader_alert_render_vars(
            (select outbox_id from public.leader_alert_log where employee_id = '50000000-0000-0000-0000-0000000000a1' and milestone = 'first_month')) v),
  'Ana', 'render vars carry the collaborator name');
select is((select v -> 'variables' ->> 'hito_fecha' from public.leader_alert_render_vars(
            (select outbox_id from public.leader_alert_log where employee_id = '50000000-0000-0000-0000-0000000000a1' and milestone = 'first_month')) v),
  '2027-03-15', 'render vars carry the milestone date');
select is((select v ->> 'milestone' from public.leader_alert_render_vars(
            (select outbox_id from public.leader_alert_log where employee_id = '50000000-0000-0000-0000-0000000000a1' and milestone = 'first_month')) v),
  'first_month', 'render vars carry the milestone');
select is((select (c -> 'recipient' ->> 'firstName') from public.email_render_context(
            (select outbox_id from public.leader_alert_log where employee_id = '50000000-0000-0000-0000-0000000000a1' and milestone = 'first_month')) c),
  'Mara', 'the render context greets the manager');
select is((select (c ->> 'kind') || '|' || (c ->> 'templateKey') || '|' || coalesce(c ->> 'template', 'null')
           from public.email_render_context((select outbox_id from public.leader_alert_log
             where employee_id = '50000000-0000-0000-0000-0000000000a1' and milestone = 'first_month')) c),
  'automation|leader_first_month|null', 'the shared render context sees an automation keyed leader_<milestone> without template');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- lead_days window: three months with 3 days ahead
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'three_months',
  '{"enabled": true, "leadDays": 3}') $$, 'three months with 3 days of anticipation');
select pg_temp.as_service();
select is(public.run_leader_alerts('2027-05-11 12:00:00+00'), 0, 'four days before: nothing yet');
select is(public.run_leader_alerts('2027-05-12 12:00:00+00'), 1, 'three days before: the alert goes out');
select is(public.run_leader_alerts('2027-05-13 12:00:00+00'), 0, 'next day: no duplicate');
select pg_temp.logout();
select is((select milestone_on from public.leader_alert_log where milestone = 'three_months'), '2027-05-15'::date,
  'the log keeps the milestone date, not the send date');

-- A manager change after the send does not resend.
update public.employees set manager_id = '50000000-0000-0000-0000-0000000000f4'
where id = '50000000-0000-0000-0000-0000000000a1';
select pg_temp.as_service();
select is(public.run_leader_alerts('2027-05-14 12:00:00+00'), 0, 'a new manager does not get the same milestone again');
select pg_temp.logout();
update public.employees set manager_id = '50000000-0000-0000-0000-0000000000f1'
where id = '50000000-0000-0000-0000-0000000000a1';

-- ---------------------------------------------------------------------------
-- Probation end: employees only, override wins
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'probation_end', '{"enabled": true}') $$,
  'probation end enabled');
select pg_temp.as_service();
select is(public.run_leader_alerts('2027-03-18 12:00:00+00'), 1, 'probation_end_on overrides the company months');
select is(public.run_leader_alerts('2027-03-20 12:00:00+00'), 0, 'contractors get no probation alert');
select is(public.run_leader_alerts('2027-08-15 12:00:00+00'), 1, 'hire date + 6 months for employees');
select pg_temp.logout();
select is((select array_agg(employee_id::text order by milestone_on) from public.leader_alert_log where milestone = 'probation_end'),
  array['50000000-0000-0000-0000-0000000000a6', '50000000-0000-0000-0000-0000000000a1'], 'probation alerts for e6 and e1');

-- Company months at 0 and no override: no probation alert.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.set_org_probation_months('10000000-0000-0000-0000-000000000001', 0) $$, 'owner sets probation months to 0');
select pg_temp.as_service();
select is(public.run_leader_alerts('2027-08-15 12:30:00+00'), 0, 'already logged and nothing new with 0 months');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- Birthday and anniversary on Feb 29 (non-leap year: Feb 28)
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'birthday', '{"enabled": true}') $$,
  'birthday enabled');
select lives_ok($$ select public.save_leader_alert_setting('10000000-0000-0000-0000-000000000001', 'work_anniversary', '{"enabled": true}') $$,
  'anniversary enabled');
select pg_temp.as_service();
select is(public.run_leader_alerts('2027-02-27 12:00:00+00'), 0, 'nothing on Feb 27');
select is(public.run_leader_alerts('2027-02-28 12:00:00+00'), 2, 'Feb 29 birthday and anniversary fall on Feb 28');
select pg_temp.logout();
select is((select v -> 'variables' ->> 'anios' from public.leader_alert_render_vars(
            (select outbox_id from public.leader_alert_log where milestone = 'work_anniversary')) v),
  '7', 'the anniversary carries the years completed');

-- ---------------------------------------------------------------------------
-- Probation RPCs and summary
-- ---------------------------------------------------------------------------
select is(pg_temp.audits('organization.probation_months_updated'), 1, 'probation months change is audited');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.set_org_probation_months('10000000-0000-0000-0000-000000000001', 3) $$, '42501', null,
  'a member cannot change the probation months');
select lives_ok($$ select public.set_employee_probation_end('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '2027-06-30') $$, 'records:edit sets the probation end');
select throws_ok($$ select public.set_employee_probation_end('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '2026-01-01') $$, '22023', null, 'a probation end before the hire date is rejected');
select throws_ok($$ select public.set_employee_probation_end('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000b1', '2027-06-30') $$, 'P0002', null, 'an employee of another organization is not found');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.set_employee_probation_end('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', null) $$, '42501', null, 'records:view cannot set the probation end');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((public.leader_alert_summary('10000000-0000-0000-0000-000000000001') ->> 'withoutLeaderMail')::int, 6,
  'summary counts active people without a manager with work mail');
select is((select probation_months::int from public.organizations where id = '10000000-0000-0000-0000-000000000001'), 0,
  'the owner reads the probation months');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select probation_end_on from public.employees where id = '50000000-0000-0000-0000-0000000000a1'), '2027-06-30'::date,
  'records:view reads the stored probation end');
select pg_temp.logout();

select * from finish();
rollback;

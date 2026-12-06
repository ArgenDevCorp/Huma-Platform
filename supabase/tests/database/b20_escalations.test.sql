-- B20 part B: onboarding_health_process (help requests, signal, escalations, notices, leader
-- alert, digest) and the run_leader_alerts regression with the new milestone. p_now is fixed:
-- 2026-03-16 13:09Z is Monday 10:09 in Buenos Aires.
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

select plan(30);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@es-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'oe-' || current_setting('test.run') || '@es-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'ol-' || current_setting('test.run') || '@es-one.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'es-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'es-two-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires');
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member');
-- a3 keeps onboarding:edit; a4 subscribed and then loses it (view only).
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a3', 'onboarding', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'onboarding', 'view');
insert into public.onboarding_digest_subscriptions (organization_id, user_id) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-000000000001', 'Eng'),
  ('40000000-0000-0000-0000-0000000000d2', '10000000-0000-0000-0000-000000000002', 'Eng');

insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, manager_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 1, 'Marta', 'Lider', 'm1@es-one.com', '40000000-0000-0000-0000-0000000000d1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', 2, 'Bruno', 'Buddy', 'b1@es-one.com', '40000000-0000-0000-0000-0000000000d1', null, '2020-01-01', 'active'),
  -- hA: low intent to stay (at_risk) -> leader alert
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 10, 'Ana', 'Riesgo', 'a@es-one.com', '40000000-0000-0000-0000-0000000000d1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  -- hB: process only (overdue + no buddy + unanswered) -> watch
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 11, 'Beto', 'Proceso', 'b@es-one.com', '40000000-0000-0000-0000-0000000000d1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  -- hC: low leader support among 3 answer reasons -> at_risk, no leader alert
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 12, 'Ciro', 'Lider', 'c@es-one.com', '40000000-0000-0000-0000-0000000000d1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  -- hD: only the leader's own answers -> at_risk, no leader alert
  ('50000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', 13, 'Dora', 'Manager', 'd@es-one.com', '40000000-0000-0000-0000-0000000000d1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  -- hE: no leader, low intent -> at_risk, no leader alert
  ('50000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', 14, 'Eli', 'Sinlider', 'e@es-one.com', '40000000-0000-0000-0000-0000000000d1', null, '2026-03-02', 'onboarding'),
  -- org2 with pulses off: overdue + help request
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000002', 1, 'Zoe', 'Off', 'z@es-two.com', '40000000-0000-0000-0000-0000000000d2', null, '2026-03-02', 'onboarding');

insert into public.onboarding_pulse_settings (organization_id, enabled, enabled_at, overdue_escalation_days, digest_enabled, digest_hour_local) values
  ('10000000-0000-0000-0000-000000000001', true, '2026-03-01', 3, true, 10);
insert into public.onboarding_pulse_settings (organization_id, enabled) values ('10000000-0000-0000-0000-000000000002', false);
insert into public.leader_alert_settings (organization_id, milestone, enabled, send_hour_local) values
  ('10000000-0000-0000-0000-000000000001', 'onboarding_check_in', true, 10);

-- the company uses buddies (a closed assignment this year); hA, hC, hD, hE have one, hB does not
insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id, assigned_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b1', '2026-02-20'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000b1', '2026-02-20'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a4', '50000000-0000-0000-0000-0000000000b1', '2026-02-20'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a5', '50000000-0000-0000-0000-0000000000b1', '2026-02-20');

create or replace function pg_temp.state(n int, due date) returns jsonb language sql immutable as $$
  select jsonb_build_object('phases', jsonb_build_array(jsonb_build_object('id', 'p1', 'title', 'F', 'steps',
    (select jsonb_agg(jsonb_build_object('id', i, 'title', 'Paso', 'done', false, 'owner', 'RRHH', 'area', 'RRHH',
       'due', to_char(due, 'YYYY-MM-DD'))) from generate_series(1, n) i))), 'hiddenStepIds', '[]'::jsonb, 'hiddenPhaseIds', '[]'::jsonb)
$$;
insert into public.employee_checklists (organization_id, employee_id, kind, state) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', 'onboarding', pg_temp.state(3, '2026-03-05')),
  ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000c1', 'onboarding', pg_temp.state(3, '2026-03-05'));
insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience, stage, offset_days,
  due_on, questions, catalog_version, expires_at, created_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000a2', 'new_hire', 'first_week', 1, '2026-03-03', '[{"id":"nh_comment","type":"text","text":"x"}]', '2027-01', '2026-03-10', '2026-02-24'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000a2', 'new_hire', 'first_month', 15, '2026-03-03', '[{"id":"nh_comment","type":"text","text":"x"}]', '2027-01', '2026-03-10', '2026-02-24');

create or replace function pg_temp.resp(org uuid, emp uuid, resp uuid, aud public.onboarding_pulse_audience,
  st public.onboarding_pulse_stage, off smallint, ans jsonb)
returns uuid language plpgsql as $$
declare v uuid; r uuid;
begin
  insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience, stage, offset_days,
    due_on, questions, catalog_version, expires_at, created_at, responded_at)
  values (org, emp, resp, aud, st, off, '2026-03-09', '[{"id":"nh_comment","type":"text","text":"x"}]', '2027-01',
    '2026-03-23', '2026-03-09 13:09Z', '2026-03-10 12:00Z')
  returning id into v;
  insert into public.onboarding_pulse_responses (organization_id, invitation_id, employee_id, respondent_employee_id, audience, stage,
    offset_days, answers, attention_reasons, submitted_at)
  values (org, v, emp, resp, aud, st, off, ans, private.pulse_attention(aud, ans), '2026-03-10 12:00Z')
  returning id into r;
  return r;
end $$;

select pg_temp.resp('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1',
  'new_hire', 'first_week', 7::smallint, '{"nh_setup":4,"nh_welcome":4,"nh_clarity":4,"nh_help":true,"nh_intent_stay":1,"nh_comment":"secreto"}');
select pg_temp.resp('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000a3',
  'new_hire', 'first_week', 7::smallint, '{"nh_leader_support":1,"nh_belonging":1,"nh_clarity":1,"nh_help":false}');
select pg_temp.resp('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a4', '50000000-0000-0000-0000-0000000000f1',
  'manager', 'first_month', 30::smallint, '{"mg_concern":true,"mg_autonomy":1,"mg_on_track":1}');
select pg_temp.resp('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a5', '50000000-0000-0000-0000-0000000000a5',
  'new_hire', 'first_week', 7::smallint, '{"nh_intent_stay":1,"nh_help":false}');
select pg_temp.resp('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000c1', '50000000-0000-0000-0000-0000000000c1',
  'new_hire', 'first_week', 7::smallint, '{"nh_help":true}');

create temp table run1 as select public.onboarding_health_process('2026-03-16 13:09Z') as r;

-- (1) help requests
select is((select (r ->> 'helped')::int from run1), 2, 'two help requests processed (pulses off does not stop step 1)');
select is((select count(*)::int from public.email_outbox where kind = 'onboarding_help_requested'
  and organization_id = '10000000-0000-0000-0000-000000000001'), 1, 'one help mail: only the subscriber who still has edit');
select is((select recipient_id from public.email_outbox where kind = 'onboarding_help_requested'), '00000000-0000-0000-0000-0000000000a3'::uuid,
  'the help mail goes to the subscriber with edit');
select ok((select params::text !~ 'secreto' from public.email_outbox where kind = 'onboarding_help_requested'), 'the help mail carries no answers');
select is((select count(*)::int from public.onboarding_pulse_responses where processed_at is null), 0, 'every response is marked processed');

-- notices
select ok((select bool_and(employee_id is null and params = '{"reason":"check_in"}'::jsonb) from public.org_notifications
  where kind = 'onboarding_attention' and params ->> 'reason' = 'check_in'), 'check_in notices: no name, no employee_id');
select ok((select count(*) >= 1 from public.org_notifications where kind = 'onboarding_attention' and params ->> 'reason' = 'overdue_tasks'
  and params ->> 'employeeName' = 'Beto Proceso' and employee_id = '50000000-0000-0000-0000-0000000000a2'), 'overdue notice with the name');
select ok((select count(*) = 1 from public.org_notifications where kind = 'onboarding_attention' and params ->> 'reason' = 'no_buddy'
  and params ->> 'employeeName' = 'Beto Proceso'), 'no_buddy notice with the name');
select ok(not exists (select 1 from public.org_notifications where kind = 'onboarding_attention'
  and params::text ~ '(low_|intent|secreto|declining|manager_)'), 'no signal reasons or answers in any notice');

-- (2) signal
select is((select level::text from public.onboarding_risk_state where employee_id = '50000000-0000-0000-0000-0000000000a1'), 'at_risk', 'hA at_risk');
select is((select level::text from public.onboarding_risk_state where employee_id = '50000000-0000-0000-0000-0000000000a2'), 'watch',
  'overdue + no buddy + unanswered without answers stays at watch');
select is((select level::text from public.onboarding_risk_state where employee_id = '50000000-0000-0000-0000-0000000000a3'), 'at_risk', 'hC at_risk');
select is((select count(*)::int from public.onboarding_risk_events where organization_id = '10000000-0000-0000-0000-000000000001'), 5,
  'one history row per evaluated hire with a non-ok level');

-- org2 (pulses off): no signal, no process escalations
select is((select count(*)::int from public.onboarding_risk_state where organization_id = '10000000-0000-0000-0000-000000000002'), 0,
  'pulses off: no signal');
select is((select count(*)::int from public.onboarding_escalations where organization_id = '10000000-0000-0000-0000-000000000002'
  and reason <> 'help_requested'), 0, 'pulses off: no overdue / no_buddy / at_risk escalations');

-- (4) leader alert
select is((select count(*)::int from public.leader_alert_log where milestone = 'onboarding_check_in'), 1, 'one leader alert');
select is((select employee_id from public.leader_alert_log where milestone = 'onboarding_check_in'), '50000000-0000-0000-0000-0000000000a1'::uuid,
  'only for the hire whose reasons do not point at the leader');
select ok((select o.template_key = 'leader_onboarding_check_in' and o.recipient_id = '50000000-0000-0000-0000-0000000000f1'
  and o.params::text !~ '(low_|intent|secreto|risk)'
  from public.email_outbox o join public.leader_alert_log l on l.outbox_id = o.id where l.milestone = 'onboarding_check_in'),
  'the leader mail is the check-in template to the leader, without reasons or answers');
select ok((select bool_and(leader_alerted_at is not null) from public.onboarding_risk_events where level = 'at_risk'),
  'every at_risk event is marked (sent or skipped for good)');

-- (5) digest at 10 local
select is((select count(*)::int from public.email_outbox where kind = 'onboarding_digest'), 1, 'one digest: the subscriber who still has edit');
select ok((select public.onboarding_hr_mail_context(o.id) -> 'params' -> 'counts' ->> 'checkIn' from public.email_outbox o
  where o.kind = 'onboarding_digest')::int >= 3, 'digest counts check-ins');
select ok((select public.onboarding_hr_mail_context(o.id)::text !~ '(low_|intent|secreto|declining)' from public.email_outbox o
  where o.kind = 'onboarding_digest'), 'digest without signal reasons or answers');
select is((select public.onboarding_hr_mail_context(o.id) -> 'params' ->> 'employeeFirstName' from public.email_outbox o
  where o.kind = 'onboarding_help_requested'), 'Ana', 'help mail context: names only');

-- nothing repeats
create temp table run2 as select public.onboarding_health_process('2026-03-16 13:24Z') as r;
select is((select (r ->> 'escalated')::int + (r ->> 'leaderAlerts')::int + (r ->> 'helped')::int from run2), 0, 'a second run escalates nothing');
select is((select count(*)::int from public.email_outbox where kind in ('onboarding_digest', 'onboarding_help_requested')), 2, 'no new mails');

-- overdue escalation is weekly; 0 turns it off
select ok((select period_key from public.onboarding_escalations where reason = 'overdue_tasks' and organization_id = '10000000-0000-0000-0000-000000000001') = '2026-W12',
  'overdue escalation is keyed by ISO week');
update public.onboarding_pulse_settings set overdue_escalation_days = 0 where organization_id = '10000000-0000-0000-0000-000000000001';
select public.onboarding_health_process('2026-03-23 13:09Z');
select is((select count(*)::int from public.onboarding_escalations where reason = 'overdue_tasks'), 1, 'overdue_escalation_days = 0: no new weekly escalation');
select is((select count(*)::int from public.onboarding_escalations where reason = 'no_buddy'), 1, 'no_buddy is once');

-- run_leader_alerts with an active onboarding_check_in row (CASE_NOT_FOUND regression)
select lives_ok($$ select public.run_leader_alerts('2026-03-16 13:00Z') $$, 'run_leader_alerts does not break with the new milestone active');
select is(private.leader_milestone_on('onboarding_check_in', '2026-01-01', null, null, null, null, '2026-01-01', '2026-12-31'), null,
  'leader_milestone_on returns null for onboarding_check_in');

select * from finish();
rollback;

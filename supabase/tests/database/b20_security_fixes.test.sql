-- B20 security fixes: check_in notices need onboarding:edit, step 3 of onboarding_health_process
-- moves forward with a cursor, the 24-month purge reaches notices / leader log / outbox, and a
-- pulse link stops working as soon as the respondent no longer qualifies.
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

select plan(36);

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

create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;

-- Org A sorts before org B; org C holds the notice, purge and link cases (no pulse settings).
insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-00000000000a', 'Org A', 'sf-a-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-00000000000b', 'Org B', 'sf-b-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-00000000000c', 'Org C', 'sf-c-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires');

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-000000020a01', 'v-' || current_setting('test.run') || '@sf-c.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-000000020a02', 'e-' || current_setting('test.run') || '@sf-c.com', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-000000020a01', '10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000020a01', 'member'),
  ('20000000-0000-0000-0000-000000020a02', '10000000-0000-0000-0000-00000000000c', '00000000-0000-0000-0000-000000020a02', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-000000020a01', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-000000020a02', 'onboarding', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000a', 'Eng'),
  ('40000000-0000-0000-0000-00000000000b', '10000000-0000-0000-0000-00000000000b', 'Eng'),
  ('40000000-0000-0000-0000-00000000000c', '10000000-0000-0000-0000-00000000000c', 'Eng');

-- Org A: five hires with nothing to escalate. Org B: one hire with overdue steps.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, hire_date, stage)
select ('50000000-0000-0000-0000-0000000a000' || i)::uuid, '10000000-0000-0000-0000-00000000000a', i, 'Clean', 'Hire' || i,
  'c' || i || '@sf-a.com', '40000000-0000-0000-0000-00000000000a', '2026-03-10', 'onboarding'
from generate_series(1, 5) i;
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000b0001', '10000000-0000-0000-0000-00000000000b', 1, 'Olga', 'Vencida', 'o@sf-b.com',
   '40000000-0000-0000-0000-00000000000b', '2026-03-02', 'onboarding');
insert into public.employee_checklists (organization_id, employee_id, kind, state) values
  ('10000000-0000-0000-0000-00000000000b', '50000000-0000-0000-0000-0000000b0001', 'onboarding',
   '{"phases":[{"id":"p1","title":"F","steps":[{"id":1,"title":"Paso","done":false,"owner":"RRHH","area":"RRHH","due":"2026-03-03"}]}],"hiddenStepIds":[],"hiddenPhaseIds":[]}');
-- Only A and B take part in step 3 here (any other company of the database is switched off).
update public.onboarding_pulse_settings set enabled = false
where organization_id not in ('10000000-0000-0000-0000-00000000000a', '10000000-0000-0000-0000-00000000000b');
insert into public.onboarding_pulse_settings (organization_id, enabled, enabled_at, overdue_escalation_days) values
  ('10000000-0000-0000-0000-00000000000a', true, '2026-03-01', 3),
  ('10000000-0000-0000-0000-00000000000b', true, '2026-03-01', 3);

-- Org C people: hire, buddy, leader, second leader.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, manager_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000c00f1', '10000000-0000-0000-0000-00000000000c', 1, 'Marta', 'Lider', 'm@sf-c.com', '40000000-0000-0000-0000-00000000000c', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000c00f2', '10000000-0000-0000-0000-00000000000c', 2, 'Nico', 'Lider', 'n@sf-c.com', '40000000-0000-0000-0000-00000000000c', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000c00b1', '10000000-0000-0000-0000-00000000000c', 3, 'Bruno', 'Buddy', 'b@sf-c.com', '40000000-0000-0000-0000-00000000000c', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000c00a1', '10000000-0000-0000-0000-00000000000c', 4, 'Ana', 'Ingreso', 'a@sf-c.com',
   '40000000-0000-0000-0000-00000000000c', '50000000-0000-0000-0000-0000000c00f1', current_date - 7, 'onboarding'),
  ('50000000-0000-0000-0000-0000000c00a2', '10000000-0000-0000-0000-00000000000c', 5, 'Beto', 'Ingreso', 'be@sf-c.com',
   '40000000-0000-0000-0000-00000000000c', '50000000-0000-0000-0000-0000000c00f1', current_date - 7, 'onboarding');

-- ---------------------------------------------------------------------------
-- 1. check_in notices need onboarding:edit
-- ---------------------------------------------------------------------------
select ok(private.onboarding_escalate('10000000-0000-0000-0000-00000000000c', '50000000-0000-0000-0000-0000000c00a1',
  'help_requested', 'r1', now()), 'help request escalated');
select ok(private.onboarding_escalate('10000000-0000-0000-0000-00000000000c', '50000000-0000-0000-0000-0000000c00a2',
  'overdue_tasks', 'w1', now()), 'overdue escalated');
select is((select min_access::text from public.org_notifications
  where organization_id = '10000000-0000-0000-0000-00000000000c' and params ->> 'reason' = 'check_in'), 'edit',
  'the check_in notice needs edit');
select is((select min_access::text from public.org_notifications
  where organization_id = '10000000-0000-0000-0000-00000000000c' and params ->> 'reason' = 'overdue_tasks'), 'view',
  'the overdue notice keeps view');
select is((select params from public.org_notifications
  where organization_id = '10000000-0000-0000-0000-00000000000c' and params ->> 'reason' = 'check_in'),
  '{"reason":"check_in"}'::jsonb, 'check_in params unchanged (no name)');

select pg_temp.login('00000000-0000-0000-0000-000000020a01');
select is((select count(*)::int from public.org_notifications where params ->> 'reason' = 'check_in'), 0,
  'view only: the check_in notice is not readable');
select is((select count(*)::int from public.org_notifications where params ->> 'reason' = 'overdue_tasks'), 1,
  'view only: the overdue notice is readable');
select is(public.mark_org_notifications('10000000-0000-0000-0000-00000000000c', null, 'read'), 1,
  'view only: mark-all touches only the visible notice');
select pg_temp.login('00000000-0000-0000-0000-000000020a02');
select is((select count(*)::int from public.org_notifications where params ->> 'reason' = 'check_in'), 1,
  'edit: the check_in notice is readable');
select is(public.mark_org_notifications('10000000-0000-0000-0000-00000000000c', null, 'read'), 2,
  'edit: mark-all touches both');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- 2. Step 3 cursor (2026-03-16 13:09Z is Monday 10:09 in Buenos Aires)
-- ---------------------------------------------------------------------------
update private.onboarding_health_cursor set organization_id = null, employee_id = null;
select is(private.onboarding_health_process_scan('2026-03-16 13:09Z', 3), 0, 'tick 1 visits three clean hires of org A');
select is((select count(*)::int from public.onboarding_escalations where organization_id = '10000000-0000-0000-0000-00000000000b'), 0,
  'org B not reached yet');
select is((select employee_id from private.onboarding_health_cursor), '50000000-0000-0000-0000-0000000a0003'::uuid,
  'the cursor stops at the last visited hire');
select is(private.onboarding_health_process_scan('2026-03-16 13:09Z', 3), 1, 'tick 2 resumes and reaches org B');
select is((select reason::text from public.onboarding_escalations where organization_id = '10000000-0000-0000-0000-00000000000b'),
  'overdue_tasks', 'the hire behind the first batch escalates');
select is(private.onboarding_health_process_scan('2026-03-16 13:09Z', 3), 0, 'tick 3 wraps around (already escalated this week)');
select is((select employee_id from private.onboarding_health_cursor), '50000000-0000-0000-0000-0000000a0003'::uuid,
  'after the wrap the cursor is back in org A');
select is(private.onboarding_health_process_scan('2026-03-16 13:09Z', 100), 0, 'a batch larger than the population');
select ok((select organization_id is null and employee_id is null from private.onboarding_health_cursor),
  'a short batch resets the cursor');
select ok((public.onboarding_health_process('2026-03-16 13:09Z') ->> 'escalated') is not null, 'the full process still runs');

-- ---------------------------------------------------------------------------
-- 3. Retention of derived traces
-- ---------------------------------------------------------------------------
insert into public.org_notifications (organization_id, kind, module, params) values
  ('10000000-0000-0000-0000-00000000000c', 'preboarding_submitted', 'onboarding', '{"employeeName":"X"}');
insert into public.email_outbox (id, organization_id, kind, template_key, recipient_type, recipient_id, params, status, sent_at, idempotency_key) values
  ('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-00000000000c', 'onboarding_help_requested', 'onboarding_help_requested',
   'member', '00000000-0000-0000-0000-000000020a02', '{"employeeId":"50000000-0000-0000-0000-0000000c00a1"}', 'sent', now(), 'sf-help-' || current_setting('test.run')),
  ('60000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-00000000000c', 'onboarding_digest', 'onboarding_digest',
   'member', '00000000-0000-0000-0000-000000020a02', '{}', 'sent', now(), 'sf-digest-' || current_setting('test.run')),
  ('60000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-00000000000c', 'automation', 'leader_onboarding_check_in',
   'employee', '50000000-0000-0000-0000-0000000c00f1', '{"employeeId":"50000000-0000-0000-0000-0000000c00a1"}', 'sent', now(), 'sf-leader-' || current_setting('test.run')),
  ('60000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-00000000000c', 'automation', 'leader_birthday',
   'employee', '50000000-0000-0000-0000-0000000c00f1', '{"employeeId":"50000000-0000-0000-0000-0000000c00a1"}', 'sent', now(), 'sf-bday-' || current_setting('test.run')),
  ('60000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-00000000000c', 'onboarding_help_requested', 'onboarding_help_requested',
   'member', '00000000-0000-0000-0000-000000020a02', '{}', 'queued', null, 'sf-queued-' || current_setting('test.run'));
insert into public.leader_alert_log (organization_id, employee_id, manager_employee_id, milestone, milestone_on, outbox_id) values
  ('10000000-0000-0000-0000-00000000000c', '50000000-0000-0000-0000-0000000c00a1', '50000000-0000-0000-0000-0000000c00f1',
   'onboarding_check_in', current_date, '60000000-0000-0000-0000-000000000003'),
  ('10000000-0000-0000-0000-00000000000c', '50000000-0000-0000-0000-0000000c00a1', '50000000-0000-0000-0000-0000000c00f1',
   'birthday', current_date, '60000000-0000-0000-0000-000000000004');

create temp table counts as select
  (select count(*) from public.org_notifications where organization_id = '10000000-0000-0000-0000-00000000000c') as notices,
  (select count(*) from public.leader_alert_log where organization_id = '10000000-0000-0000-0000-00000000000c') as logs,
  (select count(*) from public.email_outbox where organization_id = '10000000-0000-0000-0000-00000000000c') as outbox;
select ok(public.onboarding_health_purge(now()) >= 0, 'purge with today as the reference');
select ok((select notices = (select count(*) from public.org_notifications where organization_id = '10000000-0000-0000-0000-00000000000c')
    and logs = (select count(*) from public.leader_alert_log where organization_id = '10000000-0000-0000-0000-00000000000c')
    and outbox = (select count(*) from public.email_outbox where organization_id = '10000000-0000-0000-0000-00000000000c')
  from counts), 'recent rows survive');

select ok(public.onboarding_health_purge(now() + interval '25 months') >= 6, 'purge 25 months later');
select is((select count(*)::int from public.org_notifications
  where organization_id = '10000000-0000-0000-0000-00000000000c' and kind = 'onboarding_attention'), 0, 'onboarding_attention notices purged');
select is((select count(*)::int from public.org_notifications
  where organization_id = '10000000-0000-0000-0000-00000000000c' and kind = 'preboarding_submitted'), 1, 'other notices stay');
select is((select array_agg(milestone::text) from public.leader_alert_log where organization_id = '10000000-0000-0000-0000-00000000000c'),
  array['birthday'], 'only the onboarding_check_in log rows are purged');
select is((select array_agg(id::text order by id) from public.email_outbox where organization_id = '10000000-0000-0000-0000-00000000000c'),
  array['60000000-0000-0000-0000-000000000004', '60000000-0000-0000-0000-000000000005'],
  'help, digest and leader check-in mails purged; other mails and queued ones stay');

-- ---------------------------------------------------------------------------
-- 4. Pulse links re-check eligibility
-- ---------------------------------------------------------------------------
insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id) values
  ('10000000-0000-0000-0000-00000000000c', '50000000-0000-0000-0000-0000000c00a1', '50000000-0000-0000-0000-0000000c00b1');
create or replace function pg_temp.inv(tok text, emp uuid, aud public.onboarding_pulse_audience, resp uuid, nonce int)
returns uuid language sql as $$
  insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience, stage,
    offset_days, due_on, questions, catalog_version, token_nonce, token_hash, expires_at, created_at)
  values ('10000000-0000-0000-0000-00000000000c', emp, resp, aud, 'first_week', 7, current_date,
    '[{"id":"bd_contact","type":"yes_no","text":"a","required":true},{"id":"bd_adaptation","type":"scale","text":"b","required":true},
      {"id":"bd_concern","type":"yes_no","text":"c","required":true}]'::jsonb,
    '2027-01', lpad(nonce::text, 22, 'N'), pg_temp.h(tok), now() + interval '7 days', now() - interval '1 day')
  returning id
$$;
select pg_temp.inv('sf-bd', '50000000-0000-0000-0000-0000000c00a1', 'buddy', '50000000-0000-0000-0000-0000000c00b1', 1);
select pg_temp.inv('sf-mg', '50000000-0000-0000-0000-0000000c00a1', 'manager', '50000000-0000-0000-0000-0000000c00f1', 2);
select pg_temp.inv('sf-nh', '50000000-0000-0000-0000-0000000c00a2', 'new_hire', '50000000-0000-0000-0000-0000000c00a2', 3);

select is(public.onboarding_pulse_resolve(pg_temp.h('sf-bd'), '10.9.0.1') ->> 'status', 'open', 'live buddy: open');
update public.onboarding_buddies set ended_at = now() where employee_id = '50000000-0000-0000-0000-0000000c00a1';
select is(public.onboarding_pulse_resolve(pg_temp.h('sf-bd'), '10.9.0.1') ->> 'status', 'invalid', 'ended buddy: the link no longer opens');
select is(public.onboarding_pulse_submit(pg_temp.h('sf-bd'), '{"bd_contact":false,"bd_adaptation":1,"bd_concern":true}', '10.9.0.1') ->> 'status',
  'invalid', 'ended buddy: the answer is refused');
select is((select count(*)::int from public.onboarding_pulse_responses where organization_id = '10000000-0000-0000-0000-00000000000c'), 0,
  'nothing stored for the old buddy');

select is(public.onboarding_pulse_resolve(pg_temp.h('sf-mg'), '10.9.0.2') ->> 'status', 'open', 'current leader: open');
update public.employees set manager_id = '50000000-0000-0000-0000-0000000c00f2' where id = '50000000-0000-0000-0000-0000000c00a1';
select is(public.onboarding_pulse_resolve(pg_temp.h('sf-mg'), '10.9.0.2') ->> 'status', 'invalid', 'former leader: the link no longer opens');

update public.employees set stage = 'offboarding', exit_date = current_date + 10 where id = '50000000-0000-0000-0000-0000000c00a2';
select is(public.onboarding_pulse_resolve(pg_temp.h('sf-nh'), '10.9.0.3') ->> 'status', 'invalid', 'hire in offboarding: the link no longer opens');

select ok(public.onboarding_pulse_expire(now()) >= 3, 'the cron expire step runs');
select is((select count(*)::int from public.onboarding_pulse_invitations
  where organization_id = '10000000-0000-0000-0000-00000000000c' and revoked_at is not null), 3, 'and still revokes the same three links');

select * from finish();
rollback;

-- B14 part B: approval links, mails and cron (service_role only). Notify is idempotent and
-- batch-limited; a link only goes to the work mail; resolve answers the same for every invalid
-- link and never returns notes; deciding by link consumes it; escalation by business days per
-- time zone, reminders, the HR queue never escalates; cleanup with the company off.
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
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  -- Claims of service_role while staying the table owner, so the test can read the tables.
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;
create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;
create or replace function pg_temp.n(i int) returns text language sql immutable as $$
  select lpad(i::text, 22, 'N');
$$;

-- org1 (Buenos Aires) and org2 (Tokyo, +12 h). In each: requester R with manager M (work mail),
-- M's manager B (work mail). org1 also: R2 whose manager M2 has no work mail but a live account.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'r-' || current_setting('test.run') || '@ac-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'r2-' || current_setting('test.run') || '@ac-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c3', 'm2-' || current_setting('test.run') || '@personal.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c9', 'r9-' || current_setting('test.run') || '@ac-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'ac-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'ac-two-' || current_setting('test.run'), 'Asia/Tokyo');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Eng'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Eng');
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id,
  manager_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000b0', '10000000-0000-0000-0000-000000000001', 1, 'Bea', 'Boss', 'bea@ac-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a0', '10000000-0000-0000-0000-000000000001', 2, 'Max', 'Manager', 'max@ac-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b0', '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 3, 'Rita', 'Requester', 'r-' || current_setting('test.run') || '@ac-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a0', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 4, 'Mia', 'Sinmail', null, '40000000-0000-0000-0000-0000000000a1', null, '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 5, 'Roy', 'Requester', 'r2-' || current_setting('test.run') || '@ac-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a2', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000f0', '10000000-0000-0000-0000-000000000002', 1, 'Ken', 'Boss', 'ken@ac-two.com', '40000000-0000-0000-0000-0000000000b1', null, '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e9', '10000000-0000-0000-0000-000000000002', 2, 'Yui', 'Requester', 'r9-' || current_setting('test.run') || '@ac-two.com', '40000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-0000000000f0', '2020-01-01', 'active');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000c2', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000c3', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000e9', '00000000-0000-0000-0000-0000000000c9', 'portal_invitation');
insert into public.absence_request_settings (organization_id, enabled, escalation_days) values
  ('10000000-0000-0000-0000-000000000001', true, 3),
  ('10000000-0000-0000-0000-000000000002', true, 3);

create or replace function pg_temp.type_id(org uuid, k text) returns uuid language sql security definer as $$
  select id from public.absence_types where organization_id = org and key = k;
$$;
create or replace function pg_temp.req(org uuid, s int) returns jsonb language sql as $$
  select jsonb_build_object('typeId', pg_temp.type_id(org, 'study'), 'startOn', current_date + s, 'endOn', current_date + s,
    'notes', 'nota secreta');
$$;
create temporary table t_ids (k text primary key, id uuid) on commit drop;
grant all on t_ids to authenticated, service_role;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select id from t_ids where k = key $$;
create or replace function pg_temp.assignment(r uuid) returns uuid language sql security definer as $$
  select id from public.absence_request_assignments where request_id = r and ended_at is null;
$$;
create or replace function pg_temp.item(a uuid, i int) returns jsonb language sql as $$
  select jsonb_build_array(jsonb_build_object('assignmentId', a, 'tokenHash', pg_temp.h('tok' || i), 'tokenNonce', pg_temp.n(i)));
$$;

create or replace function pg_temp.link_count(a uuid) returns int language sql security definer as $$
  select count(*)::int from public.absence_action_links where assignment_id = a;
$$;
create or replace function pg_temp.link_assignment(h text) returns uuid language sql security definer as $$
  select assignment_id from public.absence_action_links where token_hash = h;
$$;
create or replace function pg_temp.link_set(h text, created timestamptz, expires timestamptz) returns void
language sql security definer as $$
  update public.absence_action_links set created_at = created, expires_at = expires where token_hash = h;
$$;

select * from no_plan();

-- Requests (one per scenario).
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
insert into t_ids select 'r1', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('10000000-0000-0000-0000-000000000001', 30)) ->> 'requestId')::uuid;
insert into t_ids select 'r3', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('10000000-0000-0000-0000-000000000001', 31)) ->> 'requestId')::uuid;
insert into t_ids select 'r4', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('10000000-0000-0000-0000-000000000001', 32)) ->> 'requestId')::uuid;
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
insert into t_ids select 'r2', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('10000000-0000-0000-0000-000000000001', 30)) ->> 'requestId')::uuid;
select pg_temp.login('00000000-0000-0000-0000-0000000000c9');
insert into t_ids select 'r9', (public.submit_absence_request('10000000-0000-0000-0000-000000000002', pg_temp.req('10000000-0000-0000-0000-000000000002', 30)) ->> 'requestId')::uuid;

-- ---------------------------------------------------------------------------------------------
-- 1. service_role only
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.absence_assignment_notify('[]'::jsonb)$$, '42501', null, 'authenticated cannot notify');
select throws_ok($$select public.absence_action_resolve(repeat('a', 64))$$, '42501', null, 'authenticated cannot resolve');
select throws_ok($$select public.absence_action_decide(repeat('a', 64), 'approve', null)$$, '42501', null, 'authenticated cannot decide by link');
select throws_ok($$select public.run_absence_request_jobs(now())$$, '42501', null, 'authenticated cannot run jobs');
select throws_ok($$select public.absence_request_render_vars(gen_random_uuid())$$, '42501', null, 'authenticated cannot read render vars');
select throws_ok($$select * from public.absence_requests_pending_notifications(5)$$, '42501', null, 'authenticated cannot list pending notifications');

-- ---------------------------------------------------------------------------------------------
-- 2. Notify
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_service();
select ok(pg_temp.assignment(pg_temp.id('r1')) in (select * from public.absence_requests_pending_notifications(50)),
  'the sweep lists the unnotified assignment');
select throws_ok($$select public.absence_assignment_notify((select jsonb_agg(jsonb_build_object('assignmentId', gen_random_uuid(), 'tokenHash', pg_temp.h('x' || g), 'tokenNonce', pg_temp.n(g))) from generate_series(1, 51) g))$$,
  '22023', null, 'a batch of more than 50 fails');
select is(public.absence_assignment_notify(pg_temp.item(pg_temp.assignment(pg_temp.id('r1')), 1)) -> 0 ->> 'status', 'notified', 'notify r1');
select is(public.absence_assignment_notify(pg_temp.item(pg_temp.assignment(pg_temp.id('r1')), 2)) -> 0 ->> 'status', 'already_notified',
  'same assignment again: already_notified');
select is(pg_temp.link_count(pg_temp.assignment(pg_temp.id('r1'))), 1, 'one link');
select is((select count(*)::int from public.email_outbox where idempotency_key = 'absreq:assigned:' || pg_temp.assignment(pg_temp.id('r1'))
  and link_table = 'absence_action_links' and to_address = 'max@ac-one.com'), 1, 'one mail with link to the work mail');
select is((public.email_render_context((select id from public.email_outbox where idempotency_key = 'absreq:assigned:' || pg_temp.assignment(pg_temp.id('r1')))) -> 'link' ->> 'nonce'),
  pg_temp.n(1), 'render context returns the live link');
select is((public.absence_request_render_vars((select id from public.email_outbox where idempotency_key = 'absreq:assigned:' || pg_temp.assignment(pg_temp.id('r1'))))::text like '%nota secreta%'),
  false, 'render vars never carry notes');
-- Approver without work mail but with an account: mail without link to the account mail.
select is(public.absence_assignment_notify(pg_temp.item(pg_temp.assignment(pg_temp.id('r2')), 3)) -> 0 ->> 'status', 'notified_without_link',
  'no work mail: notified without link');
select is((select count(*)::int from public.email_outbox where idempotency_key = 'absreq:assigned:' || pg_temp.assignment(pg_temp.id('r2'))
  and link_table is null and to_address = 'm2-' || current_setting('test.run') || '@personal.com'), 1, 'mail to the account address, no link');
select is(pg_temp.link_count(pg_temp.assignment(pg_temp.id('r2'))), 0, 'no link created');
-- email_actions off: no link.
update public.absence_request_settings set email_actions = false where organization_id = '10000000-0000-0000-0000-000000000002';
select is(public.absence_assignment_notify(pg_temp.item(pg_temp.assignment(pg_temp.id('r9')), 4)) -> 0 ->> 'status', 'notified_without_link',
  'email_actions off: notified without link');
update public.absence_request_settings set email_actions = true where organization_id = '10000000-0000-0000-0000-000000000002';
select is(pg_temp.link_count(pg_temp.assignment(pg_temp.id('r9'))), 0, 'email_actions off: no link');
select lives_ok(format($$select public.absence_assignment_notify(pg_temp.item(%L, 5) || pg_temp.item(%L, 6))$$,
  pg_temp.assignment(pg_temp.id('r3')), pg_temp.assignment(pg_temp.id('r4'))), 'notify a batch of two');

-- ---------------------------------------------------------------------------------------------
-- 3. Resolve
-- ---------------------------------------------------------------------------------------------
select is(public.absence_action_resolve(pg_temp.h('tok1'), '10.0.0.1') ->> 'status', 'ok', 'resolve a live link');
select is((public.absence_action_resolve(pg_temp.h('tok1'), '10.0.0.1'))::text like '%nota secreta%', false, 'resolve never returns notes');
select is(public.absence_action_resolve(pg_temp.h('tok1'), '10.0.0.1') -> 'request' ->> 'hasNotes', 'true', 'resolve says it has notes');
select is((select count(*)::int from public.absence_requests where id = pg_temp.id('r1') and status = 'pending'), 1, 'resolving changes nothing');
select is(public.absence_action_resolve(pg_temp.h('unknown'), '10.0.0.1') ->> 'status', 'invalid', 'unknown link: invalid');
select is(public.absence_action_resolve('bad', '10.0.0.1') ->> 'status', 'invalid', 'malformed hash: invalid');
select pg_temp.link_set(pg_temp.h('tok6'), now() - interval '2 days', now() - interval '1 minute');
select is(public.absence_action_resolve(pg_temp.h('tok6'), '10.0.0.1') ->> 'status', 'invalid', 'expired link: invalid');
-- Rate limit by IP.
select is((select count(*)::int from (select public.absence_action_resolve(pg_temp.h('u' || g), '10.9.9.9') ->> 'status' s
  from generate_series(1, 61) g) x where s = 'rate_limited'), 1, 'rate limit by IP');

-- ---------------------------------------------------------------------------------------------
-- 4. Decide by link
-- ---------------------------------------------------------------------------------------------
select is(public.absence_action_decide(pg_temp.h('tok1'), 'reject', '  ', '10.0.0.2') ->> 'status', 'invalid_input', 'reject without comment');
select is(public.absence_action_decide(pg_temp.h('tok1'), 'approve', 'dale', '10.0.0.2') ->> 'status', 'ok', 'approve by link');
select is((select status::text || '/' || decision_via::text from public.absence_requests where id = pg_temp.id('r1')), 'approved/email', 'approved via email');
select is((select decided_by_employee from public.absence_requests where id = pg_temp.id('r1')), '50000000-0000-0000-0000-0000000000a0'::uuid,
  'decided by the approver');
select is(public.absence_action_decide(pg_temp.h('tok1'), 'approve', null, '10.0.0.2') ->> 'status', 'invalid', 'second use: invalid');
select is(public.absence_action_resolve(pg_temp.h('tok1'), '10.0.0.3') ->> 'status', 'invalid', 'consumed link: invalid on resolve');
select is((select count(*)::int from public.audit_log where action = 'absence_request.approved' and target_id = pg_temp.id('r1')::text
  and actor_user_id is null and metadata ->> 'via' = 'email'), 1, 'audit via email with null actor');
-- Withdrawn request: the link dies.
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select public.withdraw_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.id('r3'));
select pg_temp.as_service();
select is(public.absence_action_resolve(pg_temp.h('tok5'), '10.0.0.4') ->> 'status', 'invalid', 'withdrawn request: invalid');
select is((public.email_render_context((select id from public.email_outbox where idempotency_key = 'absreq:assigned:' ||
  pg_temp.link_assignment(pg_temp.h('tok5'))))) -> 'link', 'null'::jsonb,
  'render context drops a dead link');

-- ---------------------------------------------------------------------------------------------
-- 5. Escalation, reminders, cleanup
-- ---------------------------------------------------------------------------------------------
-- r4: assigned to Max with a live link (tok6 expired: renew it). Move assigned_at 5 days back.
select pg_temp.link_set(pg_temp.h('tok6'), now(), now() + interval '7 days');
select pg_temp.logout();
update public.absence_request_assignments set assigned_at = (date_trunc('week', now()) - interval '7 days' + interval '15 hours')
  where id = pg_temp.assignment(pg_temp.id('r4'));
-- Monday 15:00 of last week + 3 business days = Thursday; run "now" on Wednesday: reminder only.
select pg_temp.as_service();
select is((public.run_absence_request_jobs(date_trunc('week', now()) - interval '7 days' + interval '2 days 16 hours') ->> 'reminded')::int >= 1,
  true, 'reminder one business day before escalating');
select is((select count(*)::int from public.email_outbox where idempotency_key = 'absreq:reminder:' || pg_temp.assignment(pg_temp.id('r4'))
  and link_table = 'absence_action_links'), 1, 'reminder carries the live link');
select is((public.run_absence_request_jobs(date_trunc('week', now()) - interval '7 days' + interval '2 days 17 hours') ->> 'reminded')::int, 0,
  'no second reminder');
-- Thursday: escalates to Bea (the manager's manager); the old link dies.
select lives_ok($$select public.run_absence_request_jobs(date_trunc('week', now()) - interval '7 days' + interval '3 days 16 hours')$$, 'run on Thursday');
select is((select approver_employee_id from public.absence_request_assignments where id = pg_temp.assignment(pg_temp.id('r4'))),
  '50000000-0000-0000-0000-0000000000b0'::uuid, 'escalated to the manager''s manager');
select is((select reason::text || '/' || escalation_level from public.absence_request_assignments where id = pg_temp.assignment(pg_temp.id('r4'))),
  'escalation/1', 'escalation level 1');
select is(public.absence_action_resolve(pg_temp.h('tok6'), '10.0.0.5') ->> 'status', 'invalid', 'link of an escalated assignment: invalid');
select is((public.run_absence_request_jobs(date_trunc('week', now()) - interval '7 days' + interval '3 days 16 hours') ->> 'escalated')::int, 0,
  'running twice does not escalate again');
-- After 2 escalations: HR queue.
update public.absence_request_assignments set escalation_level = 2, assigned_at = now() - interval '20 days'
  where id = pg_temp.assignment(pg_temp.id('r4'));
select lives_ok($$select public.run_absence_request_jobs(now())$$, 'run after level 2');
select is((select approver_employee_id from public.absence_request_assignments where id = pg_temp.assignment(pg_temp.id('r4'))), null,
  'after 2 escalations: HR queue');
update public.absence_request_assignments set assigned_at = now() - interval '40 days' where id = pg_temp.assignment(pg_temp.id('r4'));
select is((public.run_absence_request_jobs(now()) ->> 'escalated')::int, 0, 'the HR queue never escalates');

-- Time zone: org2 (Tokyo) assigned on Monday 10:00 local; 3 business days pass on Thursday local.
select pg_temp.logout();
update public.absence_request_assignments
  set assigned_at = ((date_trunc('week', now() at time zone 'Asia/Tokyo') - interval '7 days' + interval '10 hours') at time zone 'Asia/Tokyo')
  where id = pg_temp.assignment(pg_temp.id('r9'));
select pg_temp.as_service();
select is((public.run_absence_request_jobs(((date_trunc('week', now() at time zone 'Asia/Tokyo') - interval '7 days' + interval '3 days 1 hour') at time zone 'Asia/Tokyo')) ->> 'escalated')::int,
  1, 'Tokyo: escalates on local Thursday');

-- Company off: no escalation, but cleanup still runs.
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
insert into t_ids select 'r5', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('10000000-0000-0000-0000-000000000001', 40)) ->> 'requestId')::uuid;
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
insert into t_ids select 'r6', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('10000000-0000-0000-0000-000000000001', 41)) ->> 'requestId')::uuid;
select pg_temp.logout();
update public.absence_request_settings set enabled = false, escalation_days = 0 where organization_id = '10000000-0000-0000-0000-000000000001';
update public.absence_request_assignments set assigned_at = now() - interval '30 days', notified_at = now()
  where id in (pg_temp.assignment(pg_temp.id('r5')), pg_temp.assignment(pg_temp.id('r6')));
-- r5's approver (Max) leaves; r6's requester (Roy) leaves.
update public.employees set stage = 'exited', exit_date = current_date - 1 where id = '50000000-0000-0000-0000-0000000000a0';
update public.employees set stage = 'exited', exit_date = current_date - 1 where id = '50000000-0000-0000-0000-0000000000e2';
select pg_temp.as_service();
select lives_ok($$select public.run_absence_request_jobs(now())$$, 'run with the company off');
select is((select approver_employee_id from public.absence_request_assignments where id = pg_temp.assignment(pg_temp.id('r5'))),
  '50000000-0000-0000-0000-0000000000b0'::uuid, 'unreachable approver re-routed even with the company off');
select is((select status::text || '/' || decision_via::text from public.absence_requests where id = pg_temp.id('r6')), 'cancelled/auto',
  'pending of an exited requester cancelled');
select is((select count(*)::int from public.email_outbox where idempotency_key like 'absreq:decided:' || pg_temp.id('r6') || '%'), 0,
  'auto cancel sends no mail');

-- ---------------------------------------------------------------------------------------------
-- 6. T10 review: per-item isolation, no starvation across companies, old approver, other p_org
-- ---------------------------------------------------------------------------------------------
-- org2: Ana (account c8, manager Ken) approves Zed.
select pg_temp.logout();
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000c8', 'ana-' || current_setting('test.run') || '@ac-two.com', 'authenticated', 'authenticated');
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id,
  manager_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-000000000002', 3, 'Ana', 'Approver', 'ana@ac-two.com', '40000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-0000000000f0', '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000d0', '10000000-0000-0000-0000-000000000002', 4, 'Zed', 'Requester', null, '40000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-0000000000a8', '2020-01-01', 'active');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000a8', '00000000-0000-0000-0000-0000000000c8', 'portal_invitation');
create or replace function pg_temp.zreq(k text, s int, assigned timestamptz, notified timestamptz) returns void language plpgsql as $$
declare v uuid;
begin
  insert into public.absence_requests (organization_id, employee_id, type_id, kind, status, start_on, end_on)
  values ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000d0',
    pg_temp.type_id('10000000-0000-0000-0000-000000000002', 'study'), 'request', 'pending', current_date + s, current_date + s)
  returning id into v;
  insert into t_ids values (k, v);
  insert into public.absence_request_assignments (organization_id, request_id, approver_employee_id, reason, assigned_at, notified_at)
  values ('10000000-0000-0000-0000-000000000002', v, '50000000-0000-0000-0000-0000000000a8', 'manager', assigned, notified);
end $$;
select pg_temp.zreq('z1', 60, now() - interval '30 days', now() - interval '30 days');
select pg_temp.zreq('z2', 61, now(), null);
select pg_temp.zreq('z3', 62, now(), null);

-- One failing item (its token hash is already used by another link) never blocks the batch.
select pg_temp.as_service();
select is((select jsonb_agg(e ->> 'status') from jsonb_array_elements(public.absence_assignment_notify(
    jsonb_build_array(
      jsonb_build_object('assignmentId', pg_temp.assignment(pg_temp.id('z2')), 'tokenHash', pg_temp.h('tok1'), 'tokenNonce', pg_temp.n(70)),
      jsonb_build_object('assignmentId', pg_temp.assignment(pg_temp.id('z3')), 'tokenHash', pg_temp.h('tok71'), 'tokenNonce', pg_temp.n(71))))) e),
  '["failed", "notified"]'::jsonb, 'a failing item does not block the next one');
select is(pg_temp.link_count(pg_temp.assignment(pg_temp.id('z2'))), 0, 'the failed item keeps no link');
select ok(pg_temp.assignment(pg_temp.id('z2')) not in (select * from public.absence_requests_pending_notifications(50)),
  'the failed item leaves the sweep');
select is(pg_temp.link_count(pg_temp.assignment(pg_temp.id('z3'))), 1, 'the next item is notified');

-- Before escalation, Ana sees the request as its approver.
select pg_temp.login('00000000-0000-0000-0000-0000000000c8');
select is(public.absence_request_context('10000000-0000-0000-0000-000000000002', pg_temp.id('z1')) ->> 'canDecideAsApprover', 'true',
  'the current approver sees the context');

-- 501 old HR-queue assignments of org2 (Ken) must not starve the overdue one of Zed.
select pg_temp.logout();
with r as (
  insert into public.absence_requests (organization_id, employee_id, type_id, kind, status, start_on, end_on)
  select '10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000f0',
    pg_temp.type_id('10000000-0000-0000-0000-000000000002', 'study'), 'request', 'pending', current_date + 100 + g, current_date + 100 + g
  from generate_series(1, 501) g
  returning id, start_on)
insert into public.absence_request_assignments (organization_id, request_id, approver_employee_id, reason, assigned_at, notified_at)
select '10000000-0000-0000-0000-000000000002', r.id, null, 'no_approver',
  now() - interval '90 days' + (r.start_on - current_date) * interval '1 minute', now()
from r;
select pg_temp.as_service();
select ok((public.run_absence_request_jobs(now()) ->> 'escalated')::int >= 1, 'escalation is not starved by HR-queue rows');
select is((select approver_employee_id from public.absence_request_assignments where id = pg_temp.assignment(pg_temp.id('z1'))),
  '50000000-0000-0000-0000-0000000000f0'::uuid, 'escalated to Ken');

select pg_temp.login('00000000-0000-0000-0000-0000000000c8');
select throws_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000002', %L, 'approve', null, 1)$$, pg_temp.id('z1')),
  '42501', null, 'the old approver cannot decide after escalation');
select throws_ok(format($$select public.absence_request_context('10000000-0000-0000-0000-000000000002', %L)$$, pg_temp.id('z1')),
  '42501', null, 'the old approver cannot read the context after escalation');
select is(jsonb_array_length(public.list_my_absence_approvals('10000000-0000-0000-0000-000000000002')), 2,
  'the old approver only lists what is still hers (z2, z3)');

-- A portal account of org2 calling with org1 (or ids of org1): forbidden or not found.
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', '{}'::jsonb)$$, '42501', null, 'other org: submit');
select throws_ok($$select public.portal_absence_overview('10000000-0000-0000-0000-000000000001', 2026)$$, '42501', null, 'other org: overview');
select throws_ok($$select public.list_my_absence_approvals('10000000-0000-0000-0000-000000000001')$$, '42501', null, 'other org: approvals');
select throws_ok($$select public.my_absence_delegations('10000000-0000-0000-0000-000000000001')$$, '42501', null, 'other org: delegations');
select throws_ok($$select * from public.my_team_absences('10000000-0000-0000-0000-000000000001', current_date, current_date + 7)$$, '42501', null, 'other org: team');
select throws_ok($$select * from public.portal_delegate_candidates('10000000-0000-0000-0000-000000000001', 'Ma')$$, '42501', null, 'other org: candidates');
select throws_ok($$select public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', 2026)$$, '42501', null, 'other org: balance inputs');
select throws_ok(format($$select public.absence_request_context('10000000-0000-0000-0000-000000000001', %L)$$, pg_temp.id('r4')), '42501', null, 'other org: context');
select throws_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'approve', null, 1)$$, pg_temp.id('r4')), '42501', null, 'other org: decide');
select throws_ok($$select public.set_absence_delegation('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000b0', '50000000-0000-0000-0000-0000000000a0', current_date, current_date + 3)$$, '42501', null, 'other org: delegation');
select throws_ok(format($$select public.withdraw_absence_request('10000000-0000-0000-0000-000000000002', %L)$$, pg_temp.id('r4')), 'P0002', null, 'id of another org under my org: not found');
select throws_ok(format($$select public.absence_request_context('10000000-0000-0000-0000-000000000002', %L)$$, pg_temp.id('r4')), '42501', null, 'context of an id of another org: forbidden');
select is((select count(*)::int from public.absence_requests), 0, 'portal account reads no absence_requests');
select is((select count(*)::int from public.absence_approval_delegations), 0, 'portal account reads no delegations');
select is((select count(*)::int from public.absence_request_settings), 0, 'portal account reads no settings');
select throws_ok($$select count(*) from public.absence_action_links$$, '42501', null, 'nobody but definer functions reads action links');

-- A link dies when HR removes the approver's work mail (the mail it went to).
select pg_temp.as_service();
select is(public.absence_action_resolve(pg_temp.h('tok71'), '10.0.0.7') ->> 'status', 'ok', 'z3 link is live');
select pg_temp.logout();
update public.employees set work_email = null where id = '50000000-0000-0000-0000-0000000000a8';
select pg_temp.as_service();
select is(public.absence_action_resolve(pg_temp.h('tok71'), '10.0.0.7') ->> 'status', 'invalid', 'link dies without the work mail');

-- vacation_warnings reaches the portal approver through the context (RLS hides the settings).
select pg_temp.login('00000000-0000-0000-0000-0000000000c8');
select is(public.absence_request_context('10000000-0000-0000-0000-000000000002', pg_temp.id('z3')) ->> 'vacationWarnings', 'true',
  'context carries vacation_warnings on');
select pg_temp.logout();
update public.absence_request_settings set vacation_warnings = false where organization_id = '10000000-0000-0000-0000-000000000002';
select pg_temp.login('00000000-0000-0000-0000-0000000000c8');
select is(public.absence_request_context('10000000-0000-0000-0000-000000000002', pg_temp.id('z3')) ->> 'vacationWarnings', 'false',
  'context carries vacation_warnings off');
select pg_temp.logout();

select * from finish();
rollback;

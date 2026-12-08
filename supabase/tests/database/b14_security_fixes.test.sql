-- B14 security fixes (20270112000000_b14_security_fixes.sql): portal preview returns the nonce
-- so the server can reject a planted token hash; escalation and re-routing of a delegated
-- assignment climb from the delegating leader; an approval link dies when the approver's work
-- mail changes and the reminder never re-sends it to another address; the employee cannot cancel
-- an approved absence whose dates in force already started.
begin;
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
end $$;
create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;
create or replace function pg_temp.n(i int) returns text language sql immutable as $$
  select lpad(i::text, 22, 'N');
$$;

-- a3: member with records:edit only. c1 Eva (reports to Bea, who has no manager and delegates
-- to Xia of Sales, whose manager is Zed). c2 Rita (reports to Max).
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a3', 're-' || current_setting('test.run') || '@sf-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'eva-' || current_setting('test.run') || '@sf-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'rita-' || current_setting('test.run') || '@sf-one.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'sf-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires');
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'edit');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Eng'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Sales');
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id,
  manager_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000b0', '10000000-0000-0000-0000-000000000001', 1, 'Bea', 'Boss', 'bea@sf-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000f0', '10000000-0000-0000-0000-000000000001', 2, 'Zed', 'Director', 'zed@sf-one.com', '40000000-0000-0000-0000-0000000000a2', null, '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 3, 'Xia', 'Delegate', 'xia@sf-one.com', '40000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000f0', '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 4, 'Eva', 'Pide', 'eva-' || current_setting('test.run') || '@sf-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b0', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a0', '10000000-0000-0000-0000-000000000001', 5, 'Max', 'Manager', 'max@sf-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2015-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 6, 'Rita', 'Requester', 'rita-' || current_setting('test.run') || '@sf-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a0', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 7, 'Nico', 'Nuevo', 'nico@sf-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000c2', 'portal_invitation');
insert into public.absence_request_settings (organization_id, enabled, escalation_days) values
  ('10000000-0000-0000-0000-000000000001', true, 3);
insert into public.absence_approval_delegations (organization_id, delegator_employee_id, delegate_employee_id, starts_on, ends_on)
values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000b0', '50000000-0000-0000-0000-0000000000f1',
  current_date - 1, current_date + 60);

create or replace function pg_temp.req(s int, e int default null) returns jsonb language sql security definer as $$
  select jsonb_build_object('typeId', (select id from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'study'),
    'startOn', current_date + s, 'endOn', current_date + coalesce(e, s));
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

create or replace function pg_temp.rver(r uuid) returns int language sql security definer as $$
  select version from public.absence_requests where id = r;
$$;
create or replace function pg_temp.aver(a uuid) returns int language sql security definer as $$
  select version from public.absences where id = a;
$$;

select * from no_plan();

-- ---------------------------------------------------------------------------------------------
-- 1. Portal invitation: a records:edit caller can still store any hash, so the preview hands the
--    stored nonce to the server, which re-derives the token (isIssuedLinkHash) before accepting.
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.create_portal_invitations('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000e3', 'email', 'nico@sf-one.com',
    'tokenHash', pg_temp.h('AttackerChosenToken_0123456789abcdefghijklm'), 'tokenNonce', pg_temp.n(7)))) ->> 'status',
  'ok', 'records:edit stores an invitation (the hash is only checked by the server)');
select throws_ok($$select public.portal_invitation_preview(repeat('a', 64), '10.0.0.1')$$, '42501', null,
  'authenticated cannot preview');
select pg_temp.as_service();
select is(public.portal_invitation_preview(pg_temp.h('AttackerChosenToken_0123456789abcdefghijklm'), '10.0.0.1') ->> 'tokenNonce',
  pg_temp.n(7), 'preview returns the stored nonce for the server check');

-- ---------------------------------------------------------------------------------------------
-- 2. Escalation of a delegated assignment climbs from the delegating leader
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
insert into t_ids select 'e1', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req(30)) ->> 'requestId')::uuid;
insert into t_ids select 'e2', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req(32)) ->> 'requestId')::uuid;
reset role;
select is((select approver_employee_id::text || '|' || reason || '|' || on_behalf_of_employee_id from public.absence_request_assignments
  where id = pg_temp.assignment(pg_temp.id('e1'))),
  '50000000-0000-0000-0000-0000000000f1|delegation|50000000-0000-0000-0000-0000000000b0', 'assigned to the delegate on behalf of Bea');
update public.absence_request_assignments set assigned_at = now() - interval '20 days'
where id = pg_temp.assignment(pg_temp.id('e1'));
select pg_temp.as_service();
select is((public.run_absence_request_jobs(now()) ->> 'escalated')::int, 1, 'timeout escalation');
select is((select coalesce(approver_employee_id::text, 'hr') || '|' || escalation_level from public.absence_request_assignments
  where id = pg_temp.assignment(pg_temp.id('e1'))),
  'hr|1', 'Bea has no manager: HR queue, never the delegate''s director');
select is((select coalesce(r.approver_employee_id::text, 'hr') || '|' || r.reason
  from private.absence_route_approver('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1',
    '50000000-0000-0000-0000-0000000000e1', current_date, '50000000-0000-0000-0000-0000000000f1') r),
  '50000000-0000-0000-0000-0000000000b0|manager', 'an excluded delegate is skipped: back to the leader');
-- Unreachable delegate: re-routed from Bea, not from Xia.
reset role;
update public.employees set work_email = null where id = '50000000-0000-0000-0000-0000000000f1';
select pg_temp.as_service();
select is((public.run_absence_request_jobs(now()) ->> 'rerouted')::int, 1, 'unreachable delegate: re-routed');
select is((select coalesce(approver_employee_id::text, 'hr') from public.absence_request_assignments
  where id = pg_temp.assignment(pg_temp.id('e2'))), 'hr', 're-routed to the HR queue, never to Zed');
reset role;
update public.employees set work_email = 'xia@sf-one.com' where id = '50000000-0000-0000-0000-0000000000f1';

-- ---------------------------------------------------------------------------------------------
-- 3. Approval links die when the approver's work mail changes
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
insert into t_ids select 'r3', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req(30)) ->> 'requestId')::uuid;
insert into t_ids select 'r4', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req(31)) ->> 'requestId')::uuid;
select pg_temp.as_service();
select is(public.absence_assignment_notify(pg_temp.item(pg_temp.assignment(pg_temp.id('r3')), 3)) -> 0 ->> 'status', 'notified', 'notify r3');
select is(public.absence_assignment_notify(pg_temp.item(pg_temp.assignment(pg_temp.id('r4')), 4)) -> 0 ->> 'status', 'notified', 'notify r4');
select is((select sent_to::text from public.absence_action_links where token_hash = pg_temp.h('tok3')), 'max@sf-one.com',
  'the link remembers the address it went to');
select is(public.absence_action_resolve(pg_temp.h('tok3'), '10.0.0.5') ->> 'status', 'ok', 'live link before the change');
-- Same address with another case: still the same mailbox.
reset role;
update public.employees set work_email = 'MAX@sf-one.com' where id = '50000000-0000-0000-0000-0000000000a0';
select pg_temp.as_service();
select is(public.absence_action_resolve(pg_temp.h('tok3'), '10.0.0.5') ->> 'status', 'ok', 'case change: still live');
reset role;
update public.employees set work_email = 'max.new@sf-one.com' where id = '50000000-0000-0000-0000-0000000000a0';
select pg_temp.as_service();
select is(public.absence_action_resolve(pg_temp.h('tok3'), '10.0.0.5') ->> 'status', 'invalid', 'mail changed: the link is dead');
select is(public.absence_action_decide(pg_temp.h('tok3'), 'approve', null, '10.0.0.5') ->> 'status', 'invalid',
  'mail changed: the link cannot decide');
select is(public.absence_action_balance_inputs(pg_temp.h('tok3')), null, 'mail changed: no balance through the link');
select is((select status::text from public.absence_requests where id = pg_temp.id('r3')), 'pending', 'r3 still pending');
-- Reminder after the change: mail without the old link, to the new address.
reset role;
update public.absence_request_assignments set assigned_at = date_trunc('week', now()) - interval '7 days' + interval '15 hours'
where id = pg_temp.assignment(pg_temp.id('r4'));
select pg_temp.as_service();
select is((public.run_absence_request_jobs(date_trunc('week', now()) - interval '7 days' + interval '2 days 16 hours') ->> 'reminded')::int,
  1, 'reminder for r4');
select is((select coalesce(link_table, 'none') || '|' || to_address from public.email_outbox
  where idempotency_key = 'absreq:reminder:' || pg_temp.assignment(pg_temp.id('r4')))::text,
  'none|max.new@sf-one.com', 'the reminder never carries the old link to the new address');
-- A link whose address was never recorded (mail suppressed before this migration) is dead.
reset role;
update public.employees set work_email = 'max@sf-one.com' where id = '50000000-0000-0000-0000-0000000000a0';
update public.absence_action_links set sent_to = null where token_hash = pg_temp.h('tok4');
select pg_temp.as_service();
select is(public.absence_action_resolve(pg_temp.h('tok4'), '10.0.0.5') ->> 'status', 'invalid', 'no recorded address: dead');
-- Back to the original address, the r3 link decides (and locks request -> assignment -> link).
select is(public.absence_action_decide(pg_temp.h('tok3'), 'approve', null, '10.0.0.5') ->> 'status', 'ok',
  'original address again: the link decides');

-- ---------------------------------------------------------------------------------------------
-- 4. The employee cannot cancel an approved absence whose dates in force already started
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
insert into t_ids select 'r5', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req(40)) ->> 'requestId')::uuid;
insert into t_ids select 'r6', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req(45)) ->> 'requestId')::uuid;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.decide_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.id('r5'), 'approve', null,
  pg_temp.rver(pg_temp.id('r5'))) ->> 'status', 'approved', 'HR approves r5');
select is(public.decide_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.id('r6'), 'approve', null,
  pg_temp.rver(pg_temp.id('r6'))) ->> 'status', 'approved', 'HR approves r6');
reset role;
insert into t_ids select 'a5', id from public.absences where request_id = pg_temp.id('r5');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.update_absence('10000000-0000-0000-0000-000000000001', pg_temp.id('a5'),
  pg_temp.req(-2, 1) || jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000e2'),
  pg_temp.aver(pg_temp.id('a5'))), 2, 'HR moves the absence to dates that already started');
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok(format($$select public.cancel_approved_absence_request('10000000-0000-0000-0000-000000000001', %L)$$, pg_temp.id('r5')),
  'P0001', 'invalid_transition', 'the employee cannot cancel an absence in force');
reset role;
select is((select (cancelled_at is null)::text || '|' || (select status::text from public.absence_requests where id = pg_temp.id('r5'))
  from public.absences where id = pg_temp.id('a5')), 'true|approved', 'absence and request untouched');
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select lives_ok(format($$select public.cancel_approved_absence_request('10000000-0000-0000-0000-000000000001', %L)$$, pg_temp.id('r6')),
  'a future approved absence can still be cancelled by the employee');

select * from finish();
rollback;

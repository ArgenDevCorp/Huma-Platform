-- B14 part B: absence requests. A portal account WITHOUT membership asks, edits, withdraws,
-- cancels, delegates and decides end to end with audit (decision 31); validation (types, dates,
-- stage, minimum notice and days, limits, overlaps); states; routing (cycles, depth, delegation,
-- absent and unreachable managers); decisions (approver, HR override, never self); RLS; balance
-- inputs; context without proof; mails and module notifications; HR redefinitions of B13.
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

-- Ids: org1 = ...01, org2 = ...02. Users: a1 owner, a2 absences:edit, a3 member without modules,
-- c1 portal (e1), c2 portal (e2, leader of e1 and e4), c4 portal (e4), b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@ar-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'hr-' || current_setting('test.run') || '@ar-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'np-' || current_setting('test.run') || '@ar-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'eva-' || current_setting('test.run') || '@ar-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'leo-' || current_setting('test.run') || '@ar-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c4', 'pia-' || current_setting('test.run') || '@personal.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@ar-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'ar-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'ar-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'absences', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');

-- e3 big boss (work mail, no account) <- e2 leader (account c2) <- e1 requester (account c1), e4 peer.
-- e5 without manager; e6 upcoming hire (manager e2); e7 manager without mail nor account (of e8);
-- e8 reports to e7, whose manager is e3. x1 in org2.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, manager_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Bea', 'Boss', 'bea-' || current_setting('test.run') || '@ar-one.com', 'CTO', '40000000-0000-0000-0000-0000000000a1', null, '2015-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Leo', 'Lider', 'leo-' || current_setting('test.run') || '@ar-one.com', 'Lead', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e3', '2018-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Pide', 'eva-' || current_setting('test.run') || '@ar-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e2', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 4, 'Pia', 'Par', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e2', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 5, 'Sol', 'Solo', 'sol@ar-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-000000000001', 6, 'Ian', 'Ingresa', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e2', current_date + 30, null, 'upcoming_hire'),
  ('50000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-000000000001', 7, 'Mud', 'Mudo', null, 'Lead', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e3', '2018-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e8', '10000000-0000-0000-0000-000000000001', 8, 'Ana', 'Abajo', 'ana@ar-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e7', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'xavi@ar-two.com', 'Dev', '40000000-0000-0000-0000-0000000000b1', null, '2021-01-01', null, 'active');

insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000c2', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000c4', 'portal_invitation');

create or replace function pg_temp.type_id(k text) returns uuid language sql security definer as $$
  select id from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' and key = k;
$$;
create or replace function pg_temp.req(k text, s int, e int, half text default 'none') returns jsonb language sql as $$
  select jsonb_build_object('typeId', pg_temp.type_id(k), 'startOn', current_date + s, 'endOn', current_date + e,
    'halfDay', half, 'notes', 'privado');
$$;
create or replace function pg_temp.audits(act text, actor uuid) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act and actor_user_id = actor;
$$;
create or replace function pg_temp.open_approver(r uuid) returns uuid language sql security definer as $$
  select approver_employee_id from public.absence_request_assignments where request_id = r and ended_at is null;
$$;
create or replace function pg_temp.open_reason(r uuid) returns text language sql security definer as $$
  select reason::text from public.absence_request_assignments where request_id = r and ended_at is null;
$$;
create or replace function pg_temp.status(r uuid) returns text language sql security definer as $$
  select status::text from public.absence_requests where id = r;
$$;

select * from no_plan();

-- ---------------------------------------------------------------------------------------------
-- 1. Settings and seed
-- ---------------------------------------------------------------------------------------------
select is((select self_service::text from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'vacation'),
  'request', 'seed: vacation is request');
select is((select self_service::text from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'sick'),
  'notice', 'seed: sick is notice');

select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', 20, 26))$$,
  'P0001', 'portal_disabled', 'no settings row: self-service off');
select throws_ok($$select public.save_absence_request_settings('10000000-0000-0000-0000-000000000001', '{"enabled":true}')$$,
  '42501', null, 'portal account cannot save settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.save_absence_request_settings('10000000-0000-0000-0000-000000000001', '{"enabled":true}')$$,
  '42501', null, 'member without absences:edit cannot save settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$select public.save_absence_request_settings('10000000-0000-0000-0000-000000000001', '{"enabled":true,"escalationDays":3}')$$,
  'absences:edit saves settings');
select throws_ok($$select public.save_absence_request_settings('10000000-0000-0000-0000-000000000001', '{"bogus":1}')$$,
  '22023', null, 'unknown settings key');
select throws_ok($$select public.save_absence_request_settings('10000000-0000-0000-0000-000000000001', '{"escalationDays":31}')$$,
  '22023', null, 'escalation days out of range');

-- upsert_absence_type: notice + balance, minimum on notice, bad minimums (22023).
select throws_ok(format($$select public.upsert_absence_type('10000000-0000-0000-0000-000000000001', %L, '{"name":"Enfermedad","countsAgainstBalance":true,"selfService":"notice"}')$$, pg_temp.type_id('sick')),
  '22023', null, 'notice type cannot count against the balance');
select throws_ok(format($$select public.upsert_absence_type('10000000-0000-0000-0000-000000000001', %L, '{"name":"Enfermedad","selfService":"notice","minRequestDays":2}')$$, pg_temp.type_id('sick')),
  '22023', null, 'notice type cannot have a minimum');
select throws_ok(format($$select public.upsert_absence_type('10000000-0000-0000-0000-000000000001', %L, '{"name":"Vacaciones","countsAgainstBalance":true,"minRequestDays":61}')$$, pg_temp.type_id('vacation')),
  '22023', null, 'minimum above 60');
select throws_ok(format($$select public.upsert_absence_type('10000000-0000-0000-0000-000000000001', %L, '{"name":"Vacaciones","countsAgainstBalance":true,"minRequestDays":2.3}')$$, pg_temp.type_id('vacation')),
  '22023', null, 'minimum not a multiple of 0.5');
select lives_ok(format($$select public.upsert_absence_type('10000000-0000-0000-0000-000000000001', %L, '{"name":"Vacaciones","countsAgainstBalance":true,"minRequestDays":7}')$$, pg_temp.type_id('vacation')),
  'vacation minimum 7 days');
select is((select self_service::text from public.absence_types where id = pg_temp.type_id('vacation')), 'request',
  'update keeps the self-service mode when the key is omitted');
select pg_temp.logout();
select throws_ok($$insert into public.absence_types (organization_id, name, self_service, counts_against_balance) values ('10000000-0000-0000-0000-000000000001', 'Bad', 'notice', true)$$,
  '23514', null, 'check: notice + counts against balance');

-- ---------------------------------------------------------------------------------------------
-- 2. Submit as a portal account without membership
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', 20, 26) || '{"employeeId":"50000000-0000-0000-0000-0000000000e4"}')$$,
  '22023', null, 'payload does not accept employeeId');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', 20, 25))$$,
  'P0001', 'below_min_days', '6 days with a minimum of 7');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', 20, 26, 'end'))$$,
  'P0001', 'below_min_days', '6.5 days with a minimum of 7');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', -1, 6))$$,
  'P0001', 'notice_too_short', 'a request cannot start in the past');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', jsonb_build_object('typeId', '30000000-0000-0000-0000-000000000099', 'startOn', current_date + 20, 'endOn', current_date + 27))$$,
  '22023', null, 'type of another org / unknown');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', 27, 20))$$,
  '22023', null, 'invalid range');

create temporary table t_ids (k text primary key, id uuid) on commit drop;
grant all on t_ids to authenticated;
insert into t_ids select 'r1', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', 20, 26)) ->> 'requestId')::uuid;
select is(pg_temp.status((select id from t_ids where k = 'r1')), 'pending', 'submit: pending');
select is(pg_temp.open_approver((select id from t_ids where k = 'r1')), '50000000-0000-0000-0000-0000000000e2'::uuid, 'routed to the direct manager');
select is(pg_temp.open_reason((select id from t_ids where k = 'r1')), 'manager', 'reason manager');
select is(pg_temp.audits('absence_request.submitted', '00000000-0000-0000-0000-0000000000c1'), 1,
  'audit with actor = portal user (write_portal_audit)');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', 24, 31))$$,
  'P0001', 'request_overlap', 'pending over own pending');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('sick', 22, 22))$$,
  'P0001', 'request_overlap', 'notice over own pending');

-- RLS: the portal account sees nothing directly.
select is((select count(*)::int from public.absence_requests), 0, 'portal account reads no absence_requests');
select is((select count(*)::int from public.absence_request_assignments), 0, 'portal account reads no assignments');

-- Edit (decision 10): new assignment to the same approver, old one ended.
select throws_ok(format($$select public.update_absence_request('10000000-0000-0000-0000-000000000001', %L, pg_temp.req('vacation', 21, 27), 99)$$, (select id from t_ids where k = 'r1')),
  'P0001', 'stale_version', 'stale version');
select throws_ok(format($$select public.update_absence_request('10000000-0000-0000-0000-000000000001', %L, pg_temp.req('vacation', 21, 26), 1)$$, (select id from t_ids where k = 'r1')),
  'P0001', 'below_min_days', 'edit also checks the minimum');
select lives_ok(format($$select public.update_absence_request('10000000-0000-0000-0000-000000000001', %L, pg_temp.req('vacation', 21, 27), 1)$$, (select id from t_ids where k = 'r1')),
  'owner edits a pending request');
select pg_temp.logout();
select is((select count(*)::int from public.absence_request_assignments where request_id = (select id from t_ids where k = 'r1')), 2,
  'edit created a second assignment');
select is(pg_temp.open_reason((select id from t_ids where k = 'r1')), 'resubmitted', 'reason resubmitted');
select is(pg_temp.open_approver((select id from t_ids where k = 'r1')), '50000000-0000-0000-0000-0000000000e2'::uuid, 'same approver');

-- Other employee (c4) cannot edit or withdraw it.
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select throws_ok(format($$select public.withdraw_absence_request('10000000-0000-0000-0000-000000000001', %L)$$, (select id from t_ids where k = 'r1')),
  'P0002', null, 'another employee cannot withdraw');

-- ---------------------------------------------------------------------------------------------
-- 3. Decide
-- ---------------------------------------------------------------------------------------------
-- Peer c4 is not the approver.
select throws_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'approve', null, 2)$$, (select id from t_ids where k = 'r1')),
  '42501', null, 'another employee cannot decide');
select throws_ok(format($$select public.absence_request_context('10000000-0000-0000-0000-000000000001', %L)$$, (select id from t_ids where k = 'r1')),
  '42501', null, 'another employee cannot read the context');
-- Approver c2.
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select is(jsonb_array_length(public.list_my_absence_approvals('10000000-0000-0000-0000-000000000001')), 1, 'approver sees one pending');
select is(public.absence_request_context('10000000-0000-0000-0000-000000000001', (select id from t_ids where k = 'r1')) -> 'request' ->> 'notes',
  'privado', 'approver sees notes in the app');
select ok(not (public.absence_request_context('10000000-0000-0000-0000-000000000001', (select id from t_ids where k = 'r1')) -> 'request' ? 'proofFileId'),
  'context never returns the proof');
select ok((public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', 2027)) is not null,
  'approver (linked manager) reads balance inputs');
select throws_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'reject', '  ', 2)$$, (select id from t_ids where k = 'r1')),
  '22023', null, 'reject without comment fails');
select throws_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'approve', null, 1)$$, (select id from t_ids where k = 'r1')),
  'P0001', 'stale_version', 'decide with old version');
select lives_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'approve', 'ok', 2)$$, (select id from t_ids where k = 'r1')),
  'approver approves from the app');
select pg_temp.logout();
select is(pg_temp.status((select id from t_ids where k = 'r1')), 'approved', 'approved');
select is((select count(*)::int from public.absences where request_id = (select id from t_ids where k = 'r1') and cancelled_at is null), 1,
  'approving creates the absence with request_id');
select is((select decision_via::text from public.absence_requests where id = (select id from t_ids where k = 'r1')), 'app', 'via app');
select is(pg_temp.audits('absence_request.approved', '00000000-0000-0000-0000-0000000000c2'), 1, 'approval audited with the portal user');
select is((select count(*)::int from public.absence_request_assignments where request_id = (select id from t_ids where k = 'r1') and ended_at is null), 0,
  'assignment closed');
select is((select count(*)::int from public.email_outbox where idempotency_key = 'absreq:decided:' || (select id from t_ids where k = 'r1') || ':approved'), 1,
  'decided mail enqueued once');
select is((select count(*)::int from public.audit_log where action like 'absence_request.%' and metadata::text like '%privado%'), 0,
  'notes never in audit_log');
select is((select count(*)::int from public.email_outbox where params::text like '%privado%'), 0, 'notes never in mail params');

-- Overlap: notice over the approved absence; HR create over a pending request.
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('sick', 22, 22))$$,
  'P0001', 'absence_overlap', 'notice over an approved absence');
-- Cancel the approved one (future, allowed): absence cancelled, approver mailed.
select lives_ok(format($$select public.cancel_approved_absence_request('10000000-0000-0000-0000-000000000001', %L)$$, (select id from t_ids where k = 'r1')),
  'employee cancels an approved future request');
select pg_temp.logout();
select is(pg_temp.status((select id from t_ids where k = 'r1')), 'cancelled', 'cancelled');
select isnt((select decided_at from public.absence_requests where id = (select id from t_ids where k = 'r1')), null,
  'approved -> cancelled keeps decided_at');
select is((select count(*)::int from public.absences where request_id = (select id from t_ids where k = 'r1') and cancelled_at is null), 0,
  'the absence is cancelled too');
select is((select count(*)::int from public.email_outbox where idempotency_key = 'absreq:cancelled:' || (select id from t_ids where k = 'r1')), 1,
  'approver told by mail');

-- Withdraw: pending ok; approved no.
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
insert into t_ids select 'r2', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 40, 41)) ->> 'requestId')::uuid;
select lives_ok(format($$select public.withdraw_absence_request('10000000-0000-0000-0000-000000000001', %L)$$, (select id from t_ids where k = 'r2')),
  'withdraw a pending request');
select pg_temp.logout();
select is(pg_temp.status((select id from t_ids where k = 'r2')), 'withdrawn', 'withdrawn');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select lives_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 40, 41))$$,
  'after withdrawing, the same dates can be asked again');

-- ---------------------------------------------------------------------------------------------
-- 4. Notice (decision 8)
-- ---------------------------------------------------------------------------------------------
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('sick', -8, -8))$$,
  '22023', null, 'notice cannot start 8 days ago');
insert into t_ids select 'n1', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('sick', -7, -6)) ->> 'requestId')::uuid;
select pg_temp.logout();
select is(pg_temp.status((select id from t_ids where k = 'n1')), 'approved', 'notice is born approved');
select is((select decision_via::text from public.absence_requests where id = (select id from t_ids where k = 'n1')), 'auto', 'via auto');
select is((select count(*)::int from public.absences where request_id = (select id from t_ids where k = 'n1')), 1, 'notice creates the absence');
select is((select count(*)::int from public.email_outbox where idempotency_key = 'absreq:notice:' || (select id from t_ids where k = 'n1')
  and recipient_id = '50000000-0000-0000-0000-0000000000e2' and not (params ? 'typeId') and not (params ? 'typeName')), 1,
  'notice mail to the manager without the type');
select is((select count(*)::int from public.org_notifications where kind = 'absence_notice'
  and params ->> 'requestId' = (select id::text from t_ids where k = 'n1')), 1, 'module notification absence_notice');

-- ---------------------------------------------------------------------------------------------
-- 5. Stage, dates and limits
-- ---------------------------------------------------------------------------------------------
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000c6', 'ian-' || current_setting('test.run') || '@x.com', 'authenticated', 'authenticated');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e6', '00000000-0000-0000-0000-0000000000c6', 'portal_invitation');
select pg_temp.login('00000000-0000-0000-0000-0000000000c6');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 40, 41))$$,
  '22023', null, 'an upcoming hire cannot ask');
select pg_temp.logout();
update public.employees set exit_date = current_date + 50, stage = 'offboarding' where id = '50000000-0000-0000-0000-0000000000e4';
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 49, 51))$$,
  '22023', null, 'after the exit date');
select lives_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 45, 46))$$,
  'offboarding can still ask before the exit date');
-- 20 pending at most.
do $$
declare i int;
begin
  for i in 1..19 loop
    perform public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', i, i));
  end loop;
end $$;
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 30, 30))$$,
  'P0001', 'too_many_pending', 'the 21st pending request fails');
select pg_temp.logout();
-- Rate limit: 30 sends per hour per employee (a failed call rolls its hit back, so fill the bucket).
select private.rate_limit_hit('absreq:send:50000000-0000-0000-0000-0000000000e4', 30, 3600) from generate_series(1, 12);
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select throws_ok($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 30, 30))$$,
  'P0001', 'rate_limited', 'rate limit of sends');
select pg_temp.logout();

-- ---------------------------------------------------------------------------------------------
-- 6. Routing
-- ---------------------------------------------------------------------------------------------
-- No manager -> HR queue with module notification.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000c5', 'sol-' || current_setting('test.run') || '@x.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c8', 'ana-' || current_setting('test.run') || '@x.com', 'authenticated', 'authenticated');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e5', '00000000-0000-0000-0000-0000000000c5', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e8', '00000000-0000-0000-0000-0000000000c8', 'portal_invitation');
select pg_temp.login('00000000-0000-0000-0000-0000000000c5');
insert into t_ids select 'q1', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 60, 60)) ->> 'requestId')::uuid;
select pg_temp.logout();
select is((select count(*)::int from public.absence_request_assignments where request_id = (select id from t_ids where k = 'q1')
  and ended_at is null and approver_employee_id is null and reason = 'no_approver' and notified_at is not null), 1,
  'no manager -> HR queue, already notified');
select is((select count(*)::int from public.org_notifications where kind = 'absence_request_hr'
  and params ->> 'requestId' = (select id::text from t_ids where k = 'q1')), 1, 'org notification absence_request_hr');

-- Manager without mail nor account (e7) -> next level (e3).
select pg_temp.login('00000000-0000-0000-0000-0000000000c8');
insert into t_ids select 'q2', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 60, 60)) ->> 'requestId')::uuid;
select pg_temp.logout();
select is(pg_temp.open_approver((select id from t_ids where k = 'q2')), '50000000-0000-0000-0000-0000000000e3'::uuid,
  'unreachable manager skipped');

-- Delegation of e2 to e3 (by the leader from the portal); a delegate equal to the requester is skipped.
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$select public.set_absence_delegation('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '50000000-0000-0000-0000-0000000000e2', current_date, current_date + 5)$$,
  '22023', null, 'delegation to oneself');
select throws_ok($$select public.set_absence_delegation('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e3', '50000000-0000-0000-0000-0000000000e1', current_date, current_date + 5)$$,
  '42501', null, 'cannot delegate for someone else');
select throws_ok($$select public.set_absence_delegation('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '50000000-0000-0000-0000-0000000000e3', current_date, current_date + 181)$$,
  '22023', null, 'delegation longer than 180 days');
insert into t_ids select 'd1', public.set_absence_delegation('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '50000000-0000-0000-0000-0000000000e3', current_date, current_date + 5);
select throws_ok($$select public.set_absence_delegation('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '50000000-0000-0000-0000-0000000000e5', current_date + 2, current_date + 9)$$,
  'P0001', 'delegation_overlap', 'one delegation in force per leader');
select is(pg_temp.audits('absence_delegation.created', '00000000-0000-0000-0000-0000000000c2'), 1, 'delegation audited with the portal user');
select is(jsonb_array_length(public.my_absence_delegations('10000000-0000-0000-0000-000000000001')), 1, 'leader sees the delegation');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
insert into t_ids select 'q3', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 70, 70)) ->> 'requestId')::uuid;
select pg_temp.logout();
select is(pg_temp.open_approver((select id from t_ids where k = 'q3')), '50000000-0000-0000-0000-0000000000e3'::uuid, 'delegation -> delegate');
select is((select on_behalf_of_employee_id from public.absence_request_assignments where request_id = (select id from t_ids where k = 'q3') and ended_at is null),
  '50000000-0000-0000-0000-0000000000e2'::uuid, 'on behalf of the manager');
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select lives_ok(format($$select public.end_absence_delegation('10000000-0000-0000-0000-000000000001', %L)$$, (select id from t_ids where k = 'd1')),
  'delegator ends the delegation');
select pg_temp.logout();

-- Manager absent today -> manager's manager.
insert into public.absences (organization_id, employee_id, type_id, start_on, end_on) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', pg_temp.type_id('other'), current_date, current_date);
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
insert into t_ids select 'q4', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 75, 75)) ->> 'requestId')::uuid;
select pg_temp.logout();
select is(pg_temp.open_approver((select id from t_ids where k = 'q4')), '50000000-0000-0000-0000-0000000000e3'::uuid, 'absent manager -> next level');
select is(pg_temp.open_reason((select id from t_ids where k = 'q4')), 'approver_absent', 'reason approver_absent');

-- Cycle (e3 reports to e1 while e2 and e3 are away) and the requester never comes back.
update public.employees set manager_id = '50000000-0000-0000-0000-0000000000e1' where id = '50000000-0000-0000-0000-0000000000e3';
insert into public.absences (organization_id, employee_id, type_id, start_on, end_on) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e3', pg_temp.type_id('other'), current_date, current_date);
select is((select r.reason::text from private.absence_route_approver('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e1', '50000000-0000-0000-0000-0000000000e1', current_date) r), 'no_approver',
  'cycle ends in the HR queue');
update public.employees set manager_id = null where id = '50000000-0000-0000-0000-0000000000e3';
-- More than 5 absent levels.
do $$
declare i int; prev uuid := null; cur uuid;
begin
  for i in 1..7 loop
    cur := ('51000000-0000-0000-0000-00000000000' || i)::uuid;
    insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, manager_id, hire_date, stage)
    values (cur, '10000000-0000-0000-0000-000000000001', 100 + i, 'L' || i, 'Deep', 'l' || i || '@ar-one.com', '40000000-0000-0000-0000-0000000000a1', prev, '2020-01-01', 'active');
    insert into public.absences (organization_id, employee_id, type_id, start_on, end_on)
    values ('10000000-0000-0000-0000-000000000001', cur, pg_temp.type_id('other'), current_date, current_date);
    prev := cur;
  end loop;
  insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, manager_id, hire_date, stage)
  values ('51000000-0000-0000-0000-000000000099', '10000000-0000-0000-0000-000000000001', 199, 'Bottom', 'Deep', '40000000-0000-0000-0000-0000000000a1', prev, '2020-01-01', 'active');
end $$;
select is((select r.reason::text from private.absence_route_approver('10000000-0000-0000-0000-000000000001',
  '51000000-0000-0000-0000-000000000099', '51000000-0000-0000-0000-000000000099', current_date) r), 'no_approver',
  'more than 5 absent levels -> HR queue');
-- Manager exited -> HR queue.
update public.employees set manager_id = '50000000-0000-0000-0000-0000000000e3' where id = '51000000-0000-0000-0000-000000000099';
update public.employees set stage = 'exited', exit_date = current_date - 1 where id = '50000000-0000-0000-0000-0000000000e7';
select is((select r.approver_employee_id from private.absence_route_approver('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e8', '50000000-0000-0000-0000-0000000000e8', current_date) r), null,
  'exited manager -> HR queue');

-- ---------------------------------------------------------------------------------------------
-- 7. HR: override, reassign, cancel; never self
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$select public.hr_absence_requests('10000000-0000-0000-0000-000000000001')$$),
  '42501', null, 'member without absences:view cannot list');
select is((select count(*)::int from public.absence_requests), 0, 'member without module reads no requests');
select throws_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'approve', null, 1)$$, (select id from t_ids where k = 'q1')),
  '42501', null, 'member without module cannot decide');
select throws_ok($$select public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', 2027)$$,
  '42501', null, 'member without module cannot read balance inputs');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select ok((public.hr_absence_requests('10000000-0000-0000-0000-000000000001') ->> 'hrQueue')::int >= 1, 'HR sees the queue counter');
select ok((select count(*) from public.absence_requests) > 0, 'absences:view reads requests');
select lives_ok(format($$select public.reassign_absence_request('10000000-0000-0000-0000-000000000001', %L, '50000000-0000-0000-0000-0000000000e2')$$, (select id from t_ids where k = 'q1')),
  'HR reassigns from the queue to a leader');
select is(pg_temp.open_reason((select id from t_ids where k = 'q1')), 'hr_reassign', 'reason hr_reassign');
select throws_ok(format($$select public.reassign_absence_request('10000000-0000-0000-0000-000000000001', %L, '50000000-0000-0000-0000-0000000000e5')$$, (select id from t_ids where k = 'q1')),
  '22023', null, 'cannot reassign to the requester');
select lives_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'reject', 'sin cobertura', (select version from public.absence_requests where id = %L))$$,
  (select id from t_ids where k = 'q2'), (select id from t_ids where k = 'q2')), 'HR override rejects');
select is((select decision_via::text from public.absence_requests where id = (select id from t_ids where k = 'q2')), 'hr_override', 'via hr_override');
select lives_ok(format($$select public.hr_cancel_absence_request('10000000-0000-0000-0000-000000000001', %L)$$, (select id from t_ids where k = 'q4')),
  'HR cancels a pending request');
select is((select decided_at from public.absence_requests where id = (select id from t_ids where k = 'q4')), null, 'pending -> cancelled has no decided_at');
select is((select count(*)::int from public.absence_request_assignments where request_id = (select id from t_ids where k = 'q4') and ended_at is null), 0,
  'HR cancel closes the assignment');
-- HR create over a pending request.
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001', jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000e1', 'typeId', pg_temp.type_id('other'), 'startOn', current_date + 70, 'endOn', current_date + 70))$$,
  'P0001', 'request_overlap', 'create_absence over a pending request');
-- HR create below the minimum does not fail.
select lives_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001', jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000e1', 'typeId', pg_temp.type_id('vacation'), 'startOn', current_date + 100, 'endOn', current_date + 101))$$,
  'create_absence below the minimum works (HR only warns)');

-- HR cancel_absence over an absence from a request closes the request.
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
insert into t_ids select 'r5', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', 120, 127)) ->> 'requestId')::uuid;
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'approve', null, 1)$$, (select id from t_ids where k = 'r5')),
  'HR approves r5');
select lives_ok(format($$select public.cancel_absence('10000000-0000-0000-0000-000000000001', (select id from public.absences where request_id = %L))$$, (select id from t_ids where k = 'r5')),
  'HR cancels the absence');
select is(pg_temp.status((select id from t_ids where k = 'r5')), 'cancelled', 'cancel_absence leaves the request cancelled');

-- Approval against an absence loaded meanwhile: absence_overlap and stays pending.
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
insert into t_ids select 'r6', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('vacation', 150, 157)) ->> 'requestId')::uuid;
select pg_temp.logout();
insert into public.absences (organization_id, employee_id, type_id, start_on, end_on) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', pg_temp.type_id('other'), current_date + 155, current_date + 155);
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'approve', null, 1)$$, (select id from t_ids where k = 'r6')),
  'P0001', 'absence_overlap', 'approval against an overlapping absence');
select pg_temp.logout();
select is(pg_temp.status((select id from t_ids where k = 'r6')), 'pending', 'still pending');

-- Nobody approves their own: HR member whose account mail is the requester's work mail.
update auth.users set email = 'eva-' || current_setting('test.run') || '@ar-one.com.x' where id = '00000000-0000-0000-0000-0000000000c1';
update auth.users set email = 'eva-' || current_setting('test.run') || '@ar-one.com' where id = '00000000-0000-0000-0000-0000000000a2';
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'reject', 'no', 1)$$, (select id from t_ids where k = 'r6')),
  'P0001', 'self_approval', 'HR override with the requester''s work mail is self approval');
-- And a member linked to the requester.
select pg_temp.logout();
update public.employee_accounts set revoked_at = now() where user_id = '00000000-0000-0000-0000-0000000000c1';
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000a1', 'member_link');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'approve', null, 1)$$, (select id from t_ids where k = 'r6')),
  'P0001', 'self_approval', 'owner linked to the requester cannot approve with override');
select pg_temp.logout();

-- Balance inputs of another org / employee.
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select throws_ok($$select public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', 2027)$$,
  '42501', null, 'another employee cannot read balance inputs');
select throws_ok($$select public.vacation_balance_inputs('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1', 2027)$$,
  '42501', null, 'another org cannot read balance inputs');
select ok(public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e4', 2027) is not null,
  'one reads their own balance inputs');
select pg_temp.logout();

-- Mail with quota full: the decision is saved and the row is suppressed / quota.
select pg_temp.login('00000000-0000-0000-0000-0000000000c5');
insert into t_ids select 'r7', (public.submit_absence_request('10000000-0000-0000-0000-000000000001', pg_temp.req('study', 80, 80)) ->> 'requestId')::uuid;
select pg_temp.logout();
insert into public.email_outbox (organization_id, kind, template_key, recipient_type, to_address, params, status, sent_at, idempotency_key)
select '10000000-0000-0000-0000-000000000001', 'template', 'x', 'system', 'q' || g || '@ar-one.com', '{}', 'sent', now(), 'fill:' || current_setting('test.run') || ':' || g
from generate_series(1, 600) g;
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok(format($$select public.decide_absence_request('10000000-0000-0000-0000-000000000001', %L, 'approve', null, 1)$$, (select id from t_ids where k = 'r7')),
  'decision saved with the quota full');
select pg_temp.logout();
select is((select status::text || '/' || coalesce(last_error_code, '') from public.email_outbox
  where idempotency_key = 'absreq:decided:' || (select id from t_ids where k = 'r7') || ':approved'), 'suppressed/quota',
  'decided mail kept as suppressed / quota');

select * from finish();
rollback;

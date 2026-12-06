-- B21 T8: per-organization SSO policy (connections, registry, gate, MFA interplay).
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid, sid uuid, aal text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated',
    'aal', aal, 'session_id', sid)::text, true);
  set local role authenticated;
end $$;

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('role', 'service_role')::text, true);
  set local role service_role;
end $$;

-- Users: owner, admin, member (records:view), portal employee, other org owner, second member.
insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000021c1', 'own-' || current_setting('test.run') || '@acme.com', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000021c2', 'adm-' || current_setting('test.run') || '@acme.com', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000021c3', 'mem-' || current_setting('test.run') || '@acme.com', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000021c4', 'emp-' || current_setting('test.run') || '@acme.com', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000021c5', 'x-' || current_setting('test.run') || '@other.com', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000021c6', 'mem2-' || current_setting('test.run') || '@acme.com', 'authenticated', 'authenticated', '{}');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-0000000021c0', 'SSO A', 'sso-a-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-0000000021d0', 'SSO B', 'sso-b-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000021c1', '10000000-0000-0000-0000-0000000021c0', '00000000-0000-0000-0000-0000000021c1', 'owner'),
  ('20000000-0000-0000-0000-0000000021c2', '10000000-0000-0000-0000-0000000021c0', '00000000-0000-0000-0000-0000000021c2', 'admin'),
  ('20000000-0000-0000-0000-0000000021c3', '10000000-0000-0000-0000-0000000021c0', '00000000-0000-0000-0000-0000000021c3', 'member'),
  ('20000000-0000-0000-0000-0000000021c6', '10000000-0000-0000-0000-0000000021c0', '00000000-0000-0000-0000-0000000021c6', 'member'),
  ('20000000-0000-0000-0000-0000000021d5', '10000000-0000-0000-0000-0000000021d0', '00000000-0000-0000-0000-0000000021c5', 'owner'),
  ('20000000-0000-0000-0000-0000000021d3', '10000000-0000-0000-0000-0000000021d0', '00000000-0000-0000-0000-0000000021c3', 'member');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000021c3', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000021d3', 'records', 'view');

insert into public.departments (id, organization_id, name) values
  ('41000000-0000-0000-0000-0000000021c0', '10000000-0000-0000-0000-0000000021c0', 'Eng');
insert into public.employees (id, organization_id, file_number, first_name, last_name, position, department_id, hire_date, stage)
values ('40000000-0000-0000-0000-0000000021c4', '10000000-0000-0000-0000-0000000021c0', 1, 'Emp', 'Portal', 'Dev',
  '41000000-0000-0000-0000-0000000021c0', '2021-01-01', 'active');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin)
values ('10000000-0000-0000-0000-0000000021c0', '40000000-0000-0000-0000-0000000021c4', '00000000-0000-0000-0000-0000000021c4', 'portal_invitation');

-- Sessions (s1..s6 OAuth, p3 password of the member, old OAuth session of the admin).
insert into auth.sessions (id, user_id, created_at, updated_at, aal) values
  ('30000000-0000-0000-0000-0000000021a1', '00000000-0000-0000-0000-0000000021c1', now(), now(), 'aal2'),
  ('30000000-0000-0000-0000-0000000021a2', '00000000-0000-0000-0000-0000000021c2', now(), now(), 'aal2'),
  ('30000000-0000-0000-0000-0000000021a3', '00000000-0000-0000-0000-0000000021c3', now(), now(), 'aal1'),
  ('30000000-0000-0000-0000-0000000021a4', '00000000-0000-0000-0000-0000000021c4', now(), now(), 'aal1'),
  ('30000000-0000-0000-0000-0000000021a6', '00000000-0000-0000-0000-0000000021c6', now(), now(), 'aal1'),
  ('30000000-0000-0000-0000-0000000021b3', '00000000-0000-0000-0000-0000000021c3', now(), now(), 'aal1'),
  ('30000000-0000-0000-0000-0000000021c2', '00000000-0000-0000-0000-0000000021c2', now() - interval '1 hour', now(), 'aal1');
insert into auth.mfa_amr_claims (id, session_id, created_at, updated_at, authentication_method) values
  (gen_random_uuid(), '30000000-0000-0000-0000-0000000021a1', now(), now(), 'oauth'),
  (gen_random_uuid(), '30000000-0000-0000-0000-0000000021a2', now(), now(), 'oauth'),
  (gen_random_uuid(), '30000000-0000-0000-0000-0000000021a3', now(), now(), 'oauth'),
  (gen_random_uuid(), '30000000-0000-0000-0000-0000000021a4', now(), now(), 'oauth'),
  (gen_random_uuid(), '30000000-0000-0000-0000-0000000021a6', now(), now(), 'oauth'),
  (gen_random_uuid(), '30000000-0000-0000-0000-0000000021b3', now(), now(), 'password'),
  (gen_random_uuid(), '30000000-0000-0000-0000-0000000021c2', now(), now(), 'oauth');

select plan(52);

-- Grants
select ok(not has_function_privilege('authenticated', 'public.sso_record_login(uuid, uuid, public.sso_provider, text, text, text, boolean, inet)', 'execute'), 'authenticated cannot record SSO logins');
select ok(not has_function_privilege('authenticated', 'public.sso_purge_stale()', 'execute'), 'authenticated cannot purge');
select ok(not has_function_privilege('anon', 'public.sso_requirement(uuid)', 'execute'), 'anon cannot read the requirement');
select ok(not has_table_privilege('authenticated', 'public.user_sso_identities', 'insert'), 'no direct writes to links');

-- Connections: only an owner with aal2 saves
select pg_temp.login('00000000-0000-0000-0000-0000000021c3', '30000000-0000-0000-0000-0000000021a3', 'aal1');
select throws_ok($$ select public.save_sso_connection('10000000-0000-0000-0000-0000000021c0', 'google', array['acme.com'], null, null) $$,
  '42501', null, 'a member cannot save a connection');
select pg_temp.login('00000000-0000-0000-0000-0000000021c1', '30000000-0000-0000-0000-0000000021a1', 'aal1');
select throws_ok($$ select public.save_sso_connection('10000000-0000-0000-0000-0000000021c0', 'google', array['acme.com'], null, null) $$,
  '42501', null, 'an owner at aal1 cannot save a connection');
select pg_temp.login('00000000-0000-0000-0000-0000000021c1', '30000000-0000-0000-0000-0000000021a1', 'aal2');
select throws_ok($$ select public.save_sso_connection('10000000-0000-0000-0000-0000000021c0', 'google', array['not a domain'], null, null) $$,
  'P0001', 'invalid_domains', 'invalid domains are rejected');
select isnt(public.save_sso_connection('10000000-0000-0000-0000-0000000021c0', 'google', array['ACME.com', 'acme.com'], null, null),
  null, 'owner aal2 saves the Google connection');
select is((select status::text || ':' || array_to_string(google_hosted_domains, ',') from public.org_sso_connections
  where organization_id = '10000000-0000-0000-0000-0000000021c0'), 'pending:acme.com', 'starts pending, domains normalized');
select throws_ok($$ select public.set_sso_enforcement('10000000-0000-0000-0000-0000000021c0', true, false, null, null) $$,
  'P0001', 'no_active_connection', 'cannot require SSO without an active connection');

-- Isolation
select pg_temp.login('00000000-0000-0000-0000-0000000021c5', null, 'aal2');
select is((select count(*)::int from public.org_sso_connections where organization_id = '10000000-0000-0000-0000-0000000021c0'), 0, 'another org owner does not see the connection');
select throws_ok($$ select * from public.sso_readiness('10000000-0000-0000-0000-0000000021c0') $$, '42501', null, 'another org owner gets no readiness');
select throws_ok($$ select public.reset_sso_identity('10000000-0000-0000-0000-0000000021c0', '00000000-0000-0000-0000-0000000021c3', null) $$, '42501', null, 'another org owner cannot reset links');

-- sso_record_login defenses
select pg_temp.as_service();
select throws_ok($$ select public.sso_record_login('30000000-0000-0000-0000-0000000021b3', '00000000-0000-0000-0000-0000000021c3', 'google', 'sub-m', 'acme.com', 'm@acme.com', true, null) $$,
  'P0001', 'session_not_oauth', 'a password session is never registered as SSO');
select throws_ok($$ select public.sso_record_login('30000000-0000-0000-0000-0000000021c2', '00000000-0000-0000-0000-0000000021c2', 'google', 'sub-a', 'acme.com', 'a@acme.com', true, null) $$,
  'P0001', 'session_invalid', 'a session older than 10 minutes is rejected');
select throws_ok($$ select public.sso_record_login('30000000-0000-0000-0000-0000000021a3', '00000000-0000-0000-0000-0000000021c2', 'google', 'sub-a', 'acme.com', 'a@acme.com', true, null) $$,
  'P0001', 'session_invalid', 'a session of another user is rejected');

-- A member does not activate a pending connection; the admin does.
select is((public.sso_record_login('30000000-0000-0000-0000-0000000021a3', '00000000-0000-0000-0000-0000000021c3', 'google', 'sub-m', 'acme.com', 'm@acme.com', true, null) -> 'satisfied') ? '10000000-0000-0000-0000-0000000021c0',
  true, 'the member is linked and registered');
select is((select status::text from public.org_sso_connections where organization_id = '10000000-0000-0000-0000-0000000021c0'), 'pending', 'a member does not activate');
select is((select count(*)::int from public.user_sso_identities where user_id = '00000000-0000-0000-0000-0000000021c3'), 1, 'first sign-in creates the link');
select is((public.sso_record_login('30000000-0000-0000-0000-0000000021a2', '00000000-0000-0000-0000-0000000021c2', 'google', 'sub-a', 'acme.com', 'a@acme.com', true, null) -> 'rejected'),
  '[]'::jsonb, 'admin sign-in accepted');
select is((select status::text from public.org_sso_connections where organization_id = '10000000-0000-0000-0000-0000000021c0'), 'active', 'an admin activates the connection');

select is((public.sso_record_login('30000000-0000-0000-0000-0000000021a6', '00000000-0000-0000-0000-0000000021c6', 'google', 'sub-x', 'evil.com', 'm2@acme.com', true, null) -> 'rejected' -> 0 ->> 'reason'),
  'tenant_mismatch', 'another hd is rejected');
select is((public.sso_record_login('30000000-0000-0000-0000-0000000021a6', '00000000-0000-0000-0000-0000000021c6', 'google', 'sub-x', 'acme.com', 'm2@acme.com', false, null) -> 'rejected' -> 0 ->> 'reason'),
  'email_unverified', 'an unverified email is rejected');
select is((public.sso_record_login('30000000-0000-0000-0000-0000000021a6', '00000000-0000-0000-0000-0000000021c6', 'google', 'sub-m', 'acme.com', 'm2@acme.com', true, null) -> 'rejected' -> 0 ->> 'reason'),
  'subject_mismatch', 'a subject linked to another user is rejected');
select is((public.sso_record_login('30000000-0000-0000-0000-0000000021a3', '00000000-0000-0000-0000-0000000021c3', 'google', 'sub-other', 'acme.com', 'm@acme.com', true, null) -> 'rejected' -> 0 ->> 'reason'),
  'subject_mismatch', 'the same user with another subject is rejected');
select is((select count(*)::int from public.audit_log where action = 'sso.login_rejected'
  and organization_id = '10000000-0000-0000-0000-0000000021d0'), 0, 'no rejection audited in an org without connection');
select is((select bool_and(not (metadata ? 'tenant') and not (metadata ? 'subject') and not (metadata ? 'email')
  and metadata ? 'reason') from public.audit_log where action = 'sso.login_rejected'
  and organization_id = '10000000-0000-0000-0000-0000000021c0'), true, 'rejections audit only reason and provider');

-- Portal employee: linked too (current_employee gate below).
select is((public.sso_record_login('30000000-0000-0000-0000-0000000021a4', '00000000-0000-0000-0000-0000000021c4', 'google', 'sub-e', 'acme.com', 'e@acme.com', true, null) -> 'satisfied') ? '10000000-0000-0000-0000-0000000021c0',
  true, 'portal employees are registered as well');

-- MFA and SSO together (decision 25)
select pg_temp.login('00000000-0000-0000-0000-0000000021c1', '30000000-0000-0000-0000-0000000021a1', 'aal2');
select throws_ok($$ select public.set_sso_enforcement('10000000-0000-0000-0000-0000000021c0', true, true, 12, null) $$,
  'P0001', 'mfa_enforcement_required', 'requiring SSO needs the MFA requirement');
select isnt(public.set_mfa_enforcement('10000000-0000-0000-0000-0000000021c0', true), null, 'MFA requirement on');
reset role;
update public.organizations set mfa_enforced_at = now() where id = '10000000-0000-0000-0000-0000000021c0';

-- Before the requirement: access as usual (grace / off)
select pg_temp.login('00000000-0000-0000-0000-0000000021c6', '30000000-0000-0000-0000-0000000021a6', 'aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000021c0', 'records', 'view'), false, 'member without permission: unchanged');
select pg_temp.login('00000000-0000-0000-0000-0000000021c3', '30000000-0000-0000-0000-0000000021b3', 'aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000021c0', 'records', 'view'), true, 'without requirement a password session has access');

select pg_temp.login('00000000-0000-0000-0000-0000000021c1', '30000000-0000-0000-0000-0000000021a1', 'aal2');
select isnt(public.set_sso_enforcement('10000000-0000-0000-0000-0000000021c0', true, false, 12, null), null, 'grace period starts');
select pg_temp.login('00000000-0000-0000-0000-0000000021c3', '30000000-0000-0000-0000-0000000021b3', 'aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000021c0', 'records', 'view'), true, 'during the grace period access is normal');
select pg_temp.login('00000000-0000-0000-0000-0000000021c1', '30000000-0000-0000-0000-0000000021a1', 'aal2');
select ok(public.set_sso_enforcement('10000000-0000-0000-0000-0000000021c0', true, true, 12, null) <= now(), 'apply now');
select throws_ok($$ select public.set_mfa_enforcement('10000000-0000-0000-0000-0000000021c0', false) $$,
  'P0001', 'sso_enforced', 'MFA cannot be turned off while SSO is required');
select throws_ok($$ select public.save_sso_connection('10000000-0000-0000-0000-0000000021c0', 'google', array['acme.org'], null, null) $$,
  'P0001', 'sso_enforced_locked', 'identifiers cannot change while SSO is required');
select throws_ok($$ select public.disable_sso_connection('10000000-0000-0000-0000-0000000021c0', 'google', null) $$,
  'P0001', 'last_active_connection', 'the last active connection cannot be disabled');

-- The gate, in force
select pg_temp.login('00000000-0000-0000-0000-0000000021c3', '30000000-0000-0000-0000-0000000021b3', 'aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000021c0', 'records', 'view'), false, 'password session: no access in the SSO org');
select is(private.can_access('10000000-0000-0000-0000-0000000021d0', 'records', 'view'), true, 'but still access to the other org');
select is((select count(*)::int from public.profiles where user_id = '00000000-0000-0000-0000-0000000021c6'), 0, 'colleague names hidden without SSO (shares_org)');
select is(private.is_member('10000000-0000-0000-0000-0000000021c0'), true, 'still a member (login reads memberships)');
select is((select count(*)::int from public.organizations where id = '10000000-0000-0000-0000-0000000021c0'), 1, 'the organization row stays visible');
select is((public.sso_requirement('10000000-0000-0000-0000-0000000021c0') ->> 'satisfied')::boolean, false, 'sso_requirement readable and unsatisfied');

select pg_temp.login('00000000-0000-0000-0000-0000000021c3', '30000000-0000-0000-0000-0000000021a3', 'aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000021c0', 'records', 'view'), true, 'SSO session: access');
select is(private.can_view_people('10000000-0000-0000-0000-0000000021c0'), true, 'SSO session: people visible');

select pg_temp.login('00000000-0000-0000-0000-0000000021c1', '30000000-0000-0000-0000-0000000021b3', 'aal2');
select is(private.has_role('10000000-0000-0000-0000-0000000021c0', array['owner']::public.member_role[]), true, 'the owner is exempt');

select pg_temp.login('00000000-0000-0000-0000-0000000021c2', '30000000-0000-0000-0000-0000000021a2', 'aal1');
select is(private.has_role('10000000-0000-0000-0000-0000000021c0', array['admin']::public.member_role[]), false, 'an admin with SSO still needs aal2');

select pg_temp.login('00000000-0000-0000-0000-0000000021c4', '30000000-0000-0000-0000-0000000021a4', 'aal1');
reset role; -- private.current_employee is not granted to authenticated; the claims still apply
select isnt(private.current_employee('10000000-0000-0000-0000-0000000021c0'), null, 'portal employee with SSO keeps the portal');

-- Expiry, revocation
reset role;
update public.auth_session_sso set verified_at = now() - interval '13 hours'
where session_id = '30000000-0000-0000-0000-0000000021a4';
delete from auth.sessions where id = '30000000-0000-0000-0000-0000000021a3';
select pg_temp.login('00000000-0000-0000-0000-0000000021c4', '30000000-0000-0000-0000-0000000021a4', 'aal1');
reset role;
select is(private.current_employee('10000000-0000-0000-0000-0000000021c0'), null, 'an SSO proof older than the maximum age does not count');
select pg_temp.login('00000000-0000-0000-0000-0000000021c3', '30000000-0000-0000-0000-0000000021a3', 'aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000021c0', 'records', 'view'), false, 'a revoked session loses access at once');

-- Guard against helpers redefined without the gates
reset role;
select ok(pg_get_functiondef('private.has_role(uuid, public.member_role[])'::regprocedure) like '%sso_satisfied%'
  and pg_get_functiondef('private.can_access(uuid, public.app_module, public.access_level)'::regprocedure) like '%sso_satisfied%'
  and pg_get_functiondef('private.can_view_people(uuid)'::regprocedure) like '%sso_satisfied%'
  and pg_get_functiondef('private.has_role(uuid, public.member_role[])'::regprocedure) like '%mfa_satisfied%'
  and pg_get_functiondef('private.can_access(uuid, public.app_module, public.access_level)'::regprocedure) like '%mfa_satisfied%'
  and pg_get_functiondef('private.can_view_people(uuid)'::regprocedure) like '%mfa_satisfied%'
  and pg_get_functiondef('private.shares_org(uuid)'::regprocedure) like '%sso_satisfied%'
  and pg_get_functiondef('private.current_employee(uuid)'::regprocedure) like '%sso_satisfied%',
  'access helpers keep both gates');

select * from finish();
rollback;

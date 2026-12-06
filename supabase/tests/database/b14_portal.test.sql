-- B14 part A: employee portal. A portal account without membership reads nothing through the
-- existing policies; current_employee rules; invitations (record addresses only, quota, resend
-- cap, one pending); acceptance (service_role only, same answer for invalid); member links;
-- exit trigger; orphan users; render context; write_portal_audit; audit.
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

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;

create or replace function pg_temp.n(i int) returns text language sql immutable as $$
  select lpad(i::text, 22, 'N');
$$;

create or replace function pg_temp.item(emp text, email text, i int) returns jsonb language sql immutable as $$
  select jsonb_build_object('employeeId', emp, 'email', email, 'tokenHash', pg_temp.h('tok' || i),
    'tokenNonce', pg_temp.n(i));
$$;

-- a1 owner, a2 records:view, a3 records:edit, a4 member without permissions (also linked later),
-- p1 portal-only user (employee e1), p2 portal user to be (employee e2), b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@pt-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'rv-' || current_setting('test.run') || '@pt-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 're-' || current_setting('test.run') || '@pt-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'np-' || current_setting('test.run') || '@pt-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'eva-' || current_setting('test.run') || '@pt-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'nico-' || current_setting('test.run') || '@personal.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@pt-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'pt-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'pt-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');

-- org1: e1 (work mail = c1), e2 (no work mail, personal = c2), e3 exited, e4 offboarding with past
-- exit date, e5 active (for the member link of a4), e6 active (re-link after exit); org2: x1.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, manager_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Portal', 'eva-' || current_setting('test.run') || '@pt-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Nico', 'Personal', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Ida', 'Exited', 'ida@pt-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2019-01-01', '2025-01-01', 'exited'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 4, 'Off', 'Vencido', 'off@pt-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2019-01-01', '2025-01-01', 'offboarding'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 5, 'Mia', 'Miembro', 'np-' || current_setting('test.run') || '@pt-one.com', 'HR', '40000000-0000-0000-0000-0000000000a1', null, '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-000000000001', 6, 'Eva', 'Reingreso', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2026-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'xavi@pt-two.com', 'Dev', '40000000-0000-0000-0000-0000000000b1', null, '2021-01-01', null, 'active');

insert into public.employee_personal (employee_id, organization_id, personal_email) values
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 'nico-' || current_setting('test.run') || '@personal.com');

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

-- Accounts set up directly: c1 portal account of e1; an account in org1 for e4 (expired offboarding).
insert into public.employee_accounts (id, organization_id, employee_id, user_id, origin) values
  ('60000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation');

select plan(82);

-- ---------------------------------------------------------------------------------------------
-- 1. A portal account without membership reads nothing through the existing policies.
-- ---------------------------------------------------------------------------------------------
create temporary table b14_leaks (relname text, n bigint) on commit drop;
grant insert, select on b14_leaks to authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
do $$
declare
  r record;
  v bigint;
begin
  for r in
    select c.relname from pg_class c join pg_namespace ns on ns.oid = c.relnamespace
    where ns.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm')
      -- global reference catalogs (B17 national holidays): no organization data
      and c.relname not in ('holiday_regions', 'holidays')
  loop
    begin
      execute format('select count(*) from public.%I', r.relname) into v;
    exception when insufficient_privilege then
      v := 0;
    end;
    if r.relname = 'employee_accounts' then
      v := v - 1; -- its own row
    elsif r.relname = 'profiles' then
      v := 0; -- own profile (shares_org is false without membership; may be 0 or 1)
    end if;
    if v <> 0 then
      insert into b14_leaks values (r.relname, v);
    end if;
  end loop;
end $$;
select is((select coalesce(array_agg(relname || ':' || n order by relname), '{}') from b14_leaks), '{}'::text[],
  'a portal account without membership reads 0 rows from every public table and view (own account aside)');
select is((select count(*)::int from public.employee_accounts), 1, 'the portal account sees its own account row');

-- ---------------------------------------------------------------------------------------------
-- 2. current_employee / portal_accounts / portal_me
-- ---------------------------------------------------------------------------------------------
select is((select count(*)::int from public.portal_accounts()), 1, 'portal_accounts: one live account');
select is((select employee_id from public.portal_accounts()), '50000000-0000-0000-0000-0000000000e1'::uuid,
  'portal_accounts returns the linked employee');
select is(public.portal_me('10000000-0000-0000-0000-000000000001') ->> 'firstName', 'Eva', 'portal_me returns own data');
select is(public.portal_me('10000000-0000-0000-0000-000000000001') ->> 'hasReports', 'true', 'portal_me: hasReports');
select throws_ok($$ select public.portal_me('10000000-0000-0000-0000-000000000002') $$, '42501', null,
  'portal_me in another org: 42501');

select pg_temp.logout();
-- current_employee null for an expired offboarding and for another org.
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000c2', 'portal_invitation');
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$ select public.portal_me('10000000-0000-0000-0000-000000000001') $$, '42501', null,
  'offboarding with past exit date: no portal access');
select is((select count(*)::int from public.portal_accounts()), 0, 'portal_accounts hides an expired offboarding');
select pg_temp.logout();
delete from public.employee_accounts where employee_id = '50000000-0000-0000-0000-0000000000e4';

-- revoked account: no access
update public.employee_accounts set revoked_at = now() where id = '60000000-0000-0000-0000-0000000000c1';
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$ select public.portal_me('10000000-0000-0000-0000-000000000001') $$, '42501', null,
  'revoked account: no portal access');
select pg_temp.logout();
update public.employee_accounts set revoked_at = null where id = '60000000-0000-0000-0000-0000000000c1';

-- ---------------------------------------------------------------------------------------------
-- 3. write_portal_audit
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$ select private.write_portal_audit('10000000-0000-0000-0000-000000000001', 'x.test') $$, '42501', null,
  'authenticated cannot execute write_portal_audit directly');
select pg_temp.logout();
create or replace function pg_temp.portal_audit_as(uid uuid, org uuid) returns text language plpgsql security definer as $$
begin
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  begin
    perform private.write_portal_audit(org, 'b14.test', 'x', null, '{}'::jsonb, null);
    return 'ok';
  exception when others then
    return sqlstate;
  end;
end $$;
select is(pg_temp.portal_audit_as('00000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001'), 'ok',
  'write_portal_audit: a live portal account writes');
select is((select actor_user_id from public.audit_log where action = 'b14.test' order by id desc limit 1),
  '00000000-0000-0000-0000-0000000000c1'::uuid, 'write_portal_audit: actor is the user');
select is(pg_temp.portal_audit_as('00000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000002'), '42501',
  'write_portal_audit: without account nor membership in the org, 42501');
select set_config('request.jwt.claims', '', true);

-- ---------------------------------------------------------------------------------------------
-- 4. create_portal_invitations
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format($$ select public.create_portal_invitations('10000000-0000-0000-0000-000000000001', '[%s]'::jsonb) $$,
  pg_temp.item('50000000-0000-0000-0000-0000000000e2', 'nico-' || current_setting('test.run') || '@personal.com', 1)),
  '42501', null, 'records:view cannot invite');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$ select public.create_portal_invitations('10000000-0000-0000-0000-000000000001', '[%s]'::jsonb) $$,
  pg_temp.item('50000000-0000-0000-0000-0000000000b1', 'xavi@pt-two.com', 1)),
  'P0002', null, 'employee of another org: not found');
select throws_ok(format($$ select public.create_portal_invitations('10000000-0000-0000-0000-000000000001', '[%s]'::jsonb) $$,
  pg_temp.item('50000000-0000-0000-0000-0000000000e3', 'ida@pt-one.com', 1)),
  'P0001', 'employee_exited', 'exited employee: rejected');
select throws_ok(format($$ select public.create_portal_invitations('10000000-0000-0000-0000-000000000001', '[%s]'::jsonb) $$,
  pg_temp.item('50000000-0000-0000-0000-0000000000e1', 'eva-' || current_setting('test.run') || '@pt-one.com', 1)),
  'P0001', 'account_exists', 'employee with a live account: rejected');
select throws_ok(format($$ select public.create_portal_invitations('10000000-0000-0000-0000-000000000001', '[%s]'::jsonb) $$,
  pg_temp.item('50000000-0000-0000-0000-0000000000e2', 'otro@gmail.com', 1)),
  'P0001', 'email_not_in_record', 'an address that is not in the record: rejected');
select throws_ok($$ select public.create_portal_invitations('10000000-0000-0000-0000-000000000001',
  (select jsonb_agg(pg_temp.item('50000000-0000-0000-0000-0000000000e2', 'x@y.com', g)) from generate_series(1, 201) g)) $$,
  '22023', null, 'more than 200 items: rejected');

select is(public.create_portal_invitations('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(pg_temp.item('50000000-0000-0000-0000-0000000000e2', 'NICO-' || current_setting('test.run') || '@personal.com', 1))) ->> 'status',
  'ok', 'invite to the personal address of the record');
select is((select count(*)::int from public.portal_invitations where employee_id = '50000000-0000-0000-0000-0000000000e2'), 1,
  'one invitation created');
select is(public.create_portal_invitations('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(pg_temp.item('50000000-0000-0000-0000-0000000000e2', 'nico-' || current_setting('test.run') || '@personal.com', 2))) ->> 'status',
  'ok', 'a second invitation for the same employee');
select is((select count(*)::int from public.portal_invitations where employee_id = '50000000-0000-0000-0000-0000000000e2'
  and revoked_at is null and accepted_at is null), 1, 'the second invitation revokes the pending one');
select throws_ok($$ select token_hash from public.portal_invitations $$, '42501', null,
  'records:edit cannot read token_hash');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.portal_invitations), 2, 'records:view reads the invitation state');
select throws_ok($$ select token_nonce from public.portal_invitations $$, '42501', null,
  'records:view cannot read token_nonce');
select ok(public.list_portal_access('10000000-0000-0000-0000-000000000001')::text !~ 'token',
  'list_portal_access never returns token columns');
select is(jsonb_array_length(public.list_portal_access('10000000-0000-0000-0000-000000000001')), 2,
  'list_portal_access: employees with account or invitation');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$ select public.list_portal_access('10000000-0000-0000-0000-000000000001') $$, '42501', null,
  'list_portal_access without records:view: 42501');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$ select public.list_portal_access('10000000-0000-0000-0000-000000000001') $$, '42501', null,
  'list_portal_access from another org: 42501');
select pg_temp.logout();

select is((select count(*)::int from public.email_outbox where link_table = 'portal_invitations'
  and organization_id = '10000000-0000-0000-0000-000000000001'), 2, 'one mail per invitation with link_table portal_invitations');

-- resend cap: send_count 1 -> 5, the sixth send fails.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$ select public.resend_portal_invitation('10000000-0000-0000-0000-000000000001',
  (select id from public.portal_invitations where employee_id = '50000000-0000-0000-0000-0000000000e2' and revoked_at is null)) $$,
  'resend works');
select public.resend_portal_invitation('10000000-0000-0000-0000-000000000001',
  (select id from public.portal_invitations where employee_id = '50000000-0000-0000-0000-0000000000e2' and revoked_at is null))
from generate_series(1, 3);
select throws_ok($$ select public.resend_portal_invitation('10000000-0000-0000-0000-000000000001',
  (select id from public.portal_invitations where employee_id = '50000000-0000-0000-0000-0000000000e2' and revoked_at is null)) $$,
  'P0001', 'too_many_sends', 'the sixth send fails');
select pg_temp.logout();

-- quota: a batch that does not fit (cap 500 minus 100 reserve) creates nothing.
insert into public.email_outbox (organization_id, kind, recipient_type, to_address, params, idempotency_key, status)
select '10000000-0000-0000-0000-000000000001', 'invitation', 'system', 'q' || g || '@pt-one.com', '{}'::jsonb,
  'b14-quota-' || current_setting('test.run') || '-' || g, 'queued'
from generate_series(1, 400) g;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.create_portal_invitations('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(pg_temp.item('50000000-0000-0000-0000-0000000000e6', 'x@y.com', 9))),
  jsonb_build_object('status', 'email_quota_exceeded', 'available', 0), 'quota exceeded: rejected with what fits today');
select pg_temp.logout();
select is((select count(*)::int from public.portal_invitations where employee_id = '50000000-0000-0000-0000-0000000000e6'), 0,
  'quota exceeded: nothing created');
delete from public.email_outbox where idempotency_key like 'b14-quota-%';

-- ---------------------------------------------------------------------------------------------
-- 5. Acceptance (service_role only)
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.portal_invitation_preview(pg_temp.h('tok2'), null) $$, '42501', null,
  'authenticated cannot execute portal_invitation_preview');
select throws_ok($$ select public.portal_invitation_accept(pg_temp.h('tok2'), '00000000-0000-0000-0000-0000000000c2', null) $$,
  '42501', null, 'authenticated cannot execute portal_invitation_accept');
select pg_temp.as_service();
select is(public.portal_invitation_preview(pg_temp.h('tok2'), '10.0.0.1') ->> 'status', 'ok', 'preview of a live invitation');
select is(public.portal_invitation_preview(pg_temp.h('tok1'), '10.0.0.1'), jsonb_build_object('status', 'invalid'),
  'preview of a revoked invitation: invalid');
select is(public.portal_invitation_preview(pg_temp.h('nope'), '10.0.0.1'), jsonb_build_object('status', 'invalid'),
  'preview of an unknown token: invalid (same answer)');
select is(public.portal_invitation_accept(pg_temp.h('tok2'), '00000000-0000-0000-0000-0000000000c1', '10.0.0.1'),
  jsonb_build_object('status', 'invalid'), 'accept with a user whose mail is not the invitation one: invalid');
select is(public.portal_invitation_accept(pg_temp.h('tok2'), '00000000-0000-0000-0000-0000000000c2', '10.0.0.1') ->> 'status',
  'ok', 'accept creates the account');
select is(public.portal_invitation_accept(pg_temp.h('tok2'), '00000000-0000-0000-0000-0000000000c2', '10.0.0.1'),
  jsonb_build_object('status', 'invalid'), 'accepting twice: invalid');
select is(public.portal_invitation_preview(pg_temp.h('tok2'), '10.0.0.1'), jsonb_build_object('status', 'invalid'),
  'preview of an accepted invitation: invalid');
select pg_temp.logout();
select is((select origin::text from public.employee_accounts where user_id = '00000000-0000-0000-0000-0000000000c2' and revoked_at is null),
  'portal_invitation', 'the account has origin portal_invitation');
select is((select (public.email_render_context(o.id) ->> 'link') is null from public.email_outbox o
  where o.link_id = (select id from public.portal_invitations where token_hash = pg_temp.h('tok2')) limit 1),
  true, 'render context: no link for an accepted invitation');

-- already_linked: a new invitation for e6 to c2's address is impossible (address not in record), so
-- link c2 by setting e6's personal mail and inviting.
insert into public.employee_personal (employee_id, organization_id, personal_email) values
  ('50000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-000000000001', 'nico-' || current_setting('test.run') || '@personal.com');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.create_portal_invitations('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(pg_temp.item('50000000-0000-0000-0000-0000000000e6', 'nico-' || current_setting('test.run') || '@personal.com', 3))) ->> 'status',
  'ok', 'invitation for e6');
select pg_temp.as_service();
select is(public.portal_invitation_accept(pg_temp.h('tok3'), '00000000-0000-0000-0000-0000000000c2', '10.0.0.1'),
  jsonb_build_object('status', 'already_linked'), 'a user with a live account in the org: already_linked');
select pg_temp.logout();

-- ---------------------------------------------------------------------------------------------
-- 6. Exit trigger
-- ---------------------------------------------------------------------------------------------
update public.employees set stage = 'exited', exit_date = '2026-02-01' where id = '50000000-0000-0000-0000-0000000000e2';
select ok((select revoked_at is not null from public.employee_accounts where employee_id = '50000000-0000-0000-0000-0000000000e2'),
  'exited: the live account is revoked');
select is(pg_temp.audits('employee_account.revoked'), 1, 'exited: audited');
-- the same user can now be linked to another record of the org (e6's pending invitation).
select pg_temp.as_service();
select is(public.portal_invitation_accept(pg_temp.h('tok3'), '00000000-0000-0000-0000-0000000000c2', '10.0.0.1') ->> 'status',
  'ok', 'after exit, the user can be linked to another record');
select pg_temp.logout();
-- pending invitation revoked on exit
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.create_portal_invitations('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(pg_temp.item('50000000-0000-0000-0000-0000000000e5', 'np-' || current_setting('test.run') || '@pt-one.com', 4))) ->> 'status',
  'ok', 'invitation for e5');
select pg_temp.logout();
update public.employees set stage = 'exited', exit_date = '2026-02-01' where id = '50000000-0000-0000-0000-0000000000e5';
select ok((select revoked_at is not null from public.portal_invitations where token_hash = pg_temp.h('tok4')),
  'exited: the pending invitation is revoked');
update public.employees set stage = 'active', exit_date = null where id = '50000000-0000-0000-0000-0000000000e5';

-- ---------------------------------------------------------------------------------------------
-- 7. Member links (owner/admin)
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.link_member_employee('10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-0000000000a4', '50000000-0000-0000-0000-0000000000e5') $$, '42501', null,
  'records:edit cannot link members');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.link_member_employee('10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-0000000000e5') $$, 'P0002', null,
  'a membership of another org: not found');
select lives_ok($$ select public.link_member_employee('10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-0000000000a4', '50000000-0000-0000-0000-0000000000e5') $$, 'owner links a member');
select throws_ok($$ select public.link_member_employee('10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-0000000000a4', '50000000-0000-0000-0000-0000000000e1') $$, 'P0001', 'account_exists',
  'one live link per user');
select throws_ok($$ select public.link_member_employee('10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000e5') $$, 'P0001', 'account_exists',
  'one live link per employee');
select is(jsonb_array_length(public.list_member_employee_links('10000000-0000-0000-0000-000000000001')), 1,
  'list_member_employee_links');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is(public.portal_me('10000000-0000-0000-0000-000000000001') ->> 'firstName', 'Mia', 'a linked member uses the portal');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.unlink_member_employee('10000000-0000-0000-0000-000000000001',
  '20000000-0000-0000-0000-0000000000a4') $$, 'owner unlinks');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$ select public.portal_me('10000000-0000-0000-0000-000000000001') $$, '42501', null,
  'after unlinking, no portal');
select pg_temp.logout();

-- ---------------------------------------------------------------------------------------------
-- 8. Orphan users
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.portal_orphan_users(now(), 10) $$, '42501', null,
  'authenticated cannot execute portal_orphan_users');
select pg_temp.logout();
-- c1: revoke its account long ago -> orphan; a4: revoked but member -> not orphan; c2 has a live account.
update public.employee_accounts set revoked_at = now() - interval '100 days' where user_id = '00000000-0000-0000-0000-0000000000c1';
update public.employee_accounts set revoked_at = now() - interval '100 days' where user_id = '00000000-0000-0000-0000-0000000000a4';
select pg_temp.as_service();
select ok('00000000-0000-0000-0000-0000000000c1'::uuid in (select public.portal_orphan_users(now() - interval '90 days', 100)),
  'orphan: portal-only user revoked > 90 days ago');
select ok('00000000-0000-0000-0000-0000000000a4'::uuid not in (select public.portal_orphan_users(now() - interval '90 days', 100)),
  'not orphan: a user with a membership');
update public.memberships set status = 'suspended' where id = '20000000-0000-0000-0000-0000000000a4';
select ok('00000000-0000-0000-0000-0000000000a4'::uuid not in (select public.portal_orphan_users(now() - interval '90 days', 100)),
  'not orphan: a suspended member (reversible; the membership would cascade with the user)');
update public.memberships set status = 'active' where id = '20000000-0000-0000-0000-0000000000a4';
select ok('00000000-0000-0000-0000-0000000000c2'::uuid not in (select public.portal_orphan_users(now() - interval '90 days', 100)),
  'not orphan: a user with a live account');
select ok('00000000-0000-0000-0000-0000000000c1'::uuid not in (select public.portal_orphan_users(now() - interval '120 days', 100)),
  'not orphan: revoked after the cut');
select pg_temp.logout();

-- ---------------------------------------------------------------------------------------------
-- 9. Audit
-- ---------------------------------------------------------------------------------------------
select ok(pg_temp.audits('portal_invitation.created') >= 4, 'audit: invitation created');
select is(pg_temp.audits('portal_invitation.resent'), 4, 'audit: invitation resent');
select ok(pg_temp.audits('portal_invitation.accepted') >= 2, 'audit: invitation accepted');
select is(pg_temp.audits('employee_account.linked'), 1, 'audit: member linked');
select is(pg_temp.audits('employee_account.unlinked'), 1, 'audit: member unlinked');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.create_portal_invitations('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(pg_temp.item('50000000-0000-0000-0000-0000000000e5', 'np-' || current_setting('test.run') || '@pt-one.com', 5))) ->> 'status',
  'ok', 'new invitation for e5');
select pg_temp.logout();
select set_config('test.inv5', (select id::text from public.portal_invitations where token_hash = pg_temp.h('tok5')), true);
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$ select public.revoke_portal_invitation('10000000-0000-0000-0000-000000000001',
  current_setting('test.inv5')::uuid) $$, 'revoke an invitation');
select pg_temp.logout();
select is(pg_temp.audits('portal_invitation.revoked'), 1, 'audit: invitation revoked');
select is((select (public.email_render_context(o.id) ->> 'link') is null from public.email_outbox o
  where o.link_id = (select id from public.portal_invitations where token_hash = pg_temp.h('tok5'))),
  true, 'render context: no link for a revoked invitation');
select ok((select bool_and(metadata::text !~ 'notes') from public.audit_log where action like 'portal_%'),
  'audit metadata has no free text');

-- Decision 2 at use time: once HR changes the record's address, the pending invitation stops working.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.create_portal_invitations('10000000-0000-0000-0000-000000000001',
  jsonb_build_array(pg_temp.item('50000000-0000-0000-0000-0000000000e5', 'np-' || current_setting('test.run') || '@pt-one.com', 6))) ->> 'status',
  'ok', 'invitation for e5 to its work mail');
select pg_temp.logout();
update public.employees set work_email = 'mia-new@pt-one.com' where id = '50000000-0000-0000-0000-0000000000e5';
select pg_temp.as_service();
select is(public.portal_invitation_preview(pg_temp.h('tok6'), '10.0.0.2'), jsonb_build_object('status', 'invalid'),
  'preview: invalid once the address is no longer in the record');
select is(public.portal_invitation_accept(pg_temp.h('tok6'), '00000000-0000-0000-0000-0000000000a4', '10.0.0.2'),
  jsonb_build_object('status', 'invalid'), 'accept: invalid once the address is no longer in the record');
select pg_temp.logout();

select * from finish();
rollback;

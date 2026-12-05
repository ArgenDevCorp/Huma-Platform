-- B10 A4: MFA enforcement for owners and admins. JWTs with aal1, aal2 and no aal claim,
-- against organizations with the requirement off, in its grace period and in force.
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid, aal text) returns void language plpgsql as $$
begin
  reset role;
  if aal is null then
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  else
    perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated', 'aal', aal)::text, true);
  end if;
  set local role authenticated;
end $$;

create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000025a1', ('mfa-owner-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000025a2', ('mfa-admin-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000025a3', ('mfa-member-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated', '{}');

-- Org A: requirement in force. Org B: never enforced. Org C: in its grace period.
insert into public.organizations (id, name, slug, mfa_enforced_at) values
  ('10000000-0000-0000-0000-0000000025a0', 'MFA A', 'mfa-a-' || current_setting('test.run'), now() - interval '1 day'),
  ('10000000-0000-0000-0000-0000000025b0', 'MFA B', 'mfa-b-' || current_setting('test.run'), null),
  ('10000000-0000-0000-0000-0000000025c0', 'MFA C', 'mfa-c-' || current_setting('test.run'), now() + interval '3 days');

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000025a1', '10000000-0000-0000-0000-0000000025a0', '00000000-0000-0000-0000-0000000025a1', 'owner'),
  ('20000000-0000-0000-0000-0000000025a2', '10000000-0000-0000-0000-0000000025a0', '00000000-0000-0000-0000-0000000025a2', 'admin'),
  ('20000000-0000-0000-0000-0000000025a3', '10000000-0000-0000-0000-0000000025a0', '00000000-0000-0000-0000-0000000025a3', 'member'),
  ('20000000-0000-0000-0000-0000000025b1', '10000000-0000-0000-0000-0000000025b0', '00000000-0000-0000-0000-0000000025a1', 'owner'),
  ('20000000-0000-0000-0000-0000000025c1', '10000000-0000-0000-0000-0000000025c0', '00000000-0000-0000-0000-0000000025a1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000025a3', 'records', 'view');

select plan(36);

-- Grants.
select ok(not has_function_privilege('anon', 'public.mfa_requirement(uuid)', 'execute'), 'anon cannot read mfa_requirement');
select ok(not has_function_privilege('anon', 'public.set_mfa_enforcement(uuid, boolean)', 'execute'), 'anon cannot set enforcement');
select ok(not has_function_privilege('anon', 'private.mfa_satisfied(uuid)', 'execute'), 'anon cannot call mfa_satisfied');

-- Owner, enforced org.
select pg_temp.login('00000000-0000-0000-0000-0000000025a1', 'aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000025a0', 'records', 'view'), false, 'owner aal1: can_access denied in enforced org');
select is(private.has_role('10000000-0000-0000-0000-0000000025a0', array['owner']::public.member_role[]), false, 'owner aal1: has_role denied in enforced org');
select is(private.is_member('10000000-0000-0000-0000-0000000025a0'), true, 'owner aal1: still a member (login can read memberships)');
select is((public.mfa_requirement('10000000-0000-0000-0000-0000000025a0') ->> 'satisfied')::boolean, false, 'owner aal1: requirement not satisfied');
select is((select count(*)::int from public.audit_log where organization_id = '10000000-0000-0000-0000-0000000025a0'), 0, 'owner aal1: audit log hidden');
select is(private.can_access('10000000-0000-0000-0000-0000000025b0', 'records', 'edit'), true, 'owner aal1: other org without requirement unaffected');
select is(private.can_access('10000000-0000-0000-0000-0000000025c0', 'records', 'edit'), true, 'owner aal1: org in grace period still allowed');
select is((public.mfa_requirement('10000000-0000-0000-0000-0000000025c0') ->> 'required')::boolean, true, 'grace period: required is reported');
select is((public.mfa_requirement('10000000-0000-0000-0000-0000000025c0') ->> 'in_force')::boolean, false, 'grace period: not in force yet');

select pg_temp.login('00000000-0000-0000-0000-0000000025a1', null);
select is(private.can_access('10000000-0000-0000-0000-0000000025a0', 'records', 'view'), false, 'owner without aal claim counts as aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000025b0', 'records', 'view'), true, 'no aal claim, no requirement: allowed');

select pg_temp.login('00000000-0000-0000-0000-0000000025a1', 'aal2');
select is(private.can_access('10000000-0000-0000-0000-0000000025a0', 'records', 'edit'), true, 'owner aal2: can_access allowed');
select is(private.has_role('10000000-0000-0000-0000-0000000025a0', array['owner']::public.member_role[]), true, 'owner aal2: has_role allowed');
select is((public.mfa_requirement('10000000-0000-0000-0000-0000000025a0') ->> 'satisfied')::boolean, true, 'owner aal2: requirement satisfied');

-- Admin.
select pg_temp.login('00000000-0000-0000-0000-0000000025a2', 'aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000025a0', 'admin', 'view'), false, 'admin aal1: denied');
select is(private.has_role('10000000-0000-0000-0000-0000000025a0', array['owner', 'admin']::public.member_role[]), false, 'admin aal1: has_role denied');
select throws_ok($$select public.set_mfa_enforcement('10000000-0000-0000-0000-0000000025a0', false)$$, '42501', null, 'admin cannot turn enforcement off');
select pg_temp.login('00000000-0000-0000-0000-0000000025a2', 'aal2');
select is(private.can_access('10000000-0000-0000-0000-0000000025a0', 'admin', 'view'), true, 'admin aal2: allowed');
select throws_ok($$select public.set_mfa_enforcement('10000000-0000-0000-0000-0000000025a0', false)$$, '42501', null, 'admin aal2 still cannot change enforcement');

-- Member: optional MFA, permissions unchanged.
select pg_temp.login('00000000-0000-0000-0000-0000000025a3', 'aal1');
select is(private.can_access('10000000-0000-0000-0000-0000000025a0', 'records', 'view'), true, 'member aal1: own permission works');
select is(private.can_access('10000000-0000-0000-0000-0000000025a0', 'records', 'edit'), false, 'member aal1: no extra permission');
select is((public.mfa_requirement('10000000-0000-0000-0000-0000000025a0') ->> 'satisfied')::boolean, true, 'member: requirement does not apply');
select throws_ok($$select public.mfa_requirement('10000000-0000-0000-0000-0000000025b0')$$, '42501', null, 'non-member is rejected');

-- People-reading RLS helper follows the same gate (employees/departments/locations policies).
select pg_temp.login('00000000-0000-0000-0000-0000000025a1', 'aal1');
select is(private.can_view_people('10000000-0000-0000-0000-0000000025a0'), false, 'owner aal1: can_view_people denied in enforced org');
select is(private.can_view_people('10000000-0000-0000-0000-0000000025c0'), true, 'owner aal1: can_view_people allowed in grace period');
select pg_temp.login('00000000-0000-0000-0000-0000000025a1', 'aal2');
select is(private.can_view_people('10000000-0000-0000-0000-0000000025a0'), true, 'owner aal2: can_view_people allowed');
select pg_temp.login('00000000-0000-0000-0000-0000000025a3', 'aal1');
select is(private.can_view_people('10000000-0000-0000-0000-0000000025a0'), true, 'member aal1 with records:view: can_view_people unchanged');

-- set_mfa_enforcement: owner only, from aal2.
select pg_temp.login('00000000-0000-0000-0000-0000000025a1', 'aal1');
select throws_ok($$select public.set_mfa_enforcement('10000000-0000-0000-0000-0000000025b0', true)$$, '42501', null, 'owner aal1 cannot enable enforcement');
select pg_temp.login('00000000-0000-0000-0000-0000000025a1', 'aal2');
select ok(public.set_mfa_enforcement('10000000-0000-0000-0000-0000000025b0', true) between now() + interval '7 days' - interval '1 minute'
  and now() + interval '7 days' + interval '1 minute', 'enabling starts a 7-day grace period');
select is(public.set_mfa_enforcement('10000000-0000-0000-0000-0000000025c0', true),
  (select mfa_enforced_at from public.organizations where id = '10000000-0000-0000-0000-0000000025c0'), 'enabling again keeps the date');
select is(public.set_mfa_enforcement('10000000-0000-0000-0000-0000000025b0', false), null, 'owner can turn it off');
select pg_temp.logout();
select is((select count(*)::int from public.audit_log where organization_id = '10000000-0000-0000-0000-0000000025b0'
  and action in ('mfa.enforcement_enabled', 'mfa.enforcement_disabled')), 2, 'both changes audited');
select is((select mfa_enforced_at from public.organizations where id = '10000000-0000-0000-0000-0000000025b0'), null, 'org B back to not enforced');

select * from finish();
rollback;

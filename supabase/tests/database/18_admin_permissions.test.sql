-- B9: module permissions only through set_member_permissions, invitation matrices and
-- list_org_members (docs/plan/B9-administracion.md, T1).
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

-- Rows of a membership's permissions, read as postgres.
create or replace function pg_temp.perm_rows(m uuid) returns int language sql security definer as $$
  select count(*)::int from public.module_permissions where membership_id = m;
$$;

create or replace function pg_temp.audits(m uuid) returns setof public.audit_log language sql security definer as $$
  select * from public.audit_log where action = 'membership.permissions_changed' and target_id = m::text order by id;
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000018a1', ('owner18-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000018a2', ('admin18-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000018a3', ('leader18-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000018a4', ('member18-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000018a5', ('susp18-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000018b1', ('ownerb18-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000018b2', ('memberb18-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');
update public.profiles set first_name = 'Mia', last_name = 'Member' where user_id = '00000000-0000-0000-0000-0000000018a4';

insert into public.organizations (id, name, slug) values
  ('18000000-0000-0000-0000-00000000000a', 'Eighteen A', 'eighteen-a-' || current_setting('test.run')),
  ('18000000-0000-0000-0000-00000000000b', 'Eighteen B', 'eighteen-b-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role, status) values
  ('18100000-0000-0000-0000-0000000000a1', '18000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000018a1', 'owner', 'active'),
  ('18100000-0000-0000-0000-0000000000a2', '18000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000018a2', 'admin', 'active'),
  ('18100000-0000-0000-0000-0000000000a3', '18000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000018a3', 'leader', 'active'),
  ('18100000-0000-0000-0000-0000000000a4', '18000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000018a4', 'member', 'active'),
  ('18100000-0000-0000-0000-0000000000a5', '18000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000018a5', 'member', 'suspended'),
  ('18100000-0000-0000-0000-0000000000b1', '18000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000018b1', 'owner', 'active'),
  ('18100000-0000-0000-0000-0000000000b2', '18000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000018b2', 'member', 'active');

insert into public.module_permissions (membership_id, module, access) values
  ('18100000-0000-0000-0000-0000000000a3', 'calendar', 'view'),
  ('18100000-0000-0000-0000-0000000000a5', 'records', 'edit');

select plan(51);

-- ---------------------------------------------------------------------------
-- module_permissions: no direct writes, not even for owner/admin
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000018a1');
select throws_ok($$insert into public.module_permissions (membership_id, module, access)
  values ('18100000-0000-0000-0000-0000000000a4', 'records', 'edit')$$, '42501', null, 'owner cannot insert module_permissions directly');
select throws_ok($$update public.module_permissions set access = 'edit' where membership_id = '18100000-0000-0000-0000-0000000000a3'$$,
  '42501', null, 'owner cannot update module_permissions directly');
select throws_ok($$delete from public.module_permissions where membership_id = '18100000-0000-0000-0000-0000000000a3'$$,
  '42501', null, 'owner cannot delete module_permissions directly');
select pg_temp.login('00000000-0000-0000-0000-0000000018a4');
select throws_ok($$insert into public.module_permissions (membership_id, module, access)
  values ('18100000-0000-0000-0000-0000000000a4', 'records', 'edit')$$, '42501', null, 'member cannot grant itself permissions directly');
select pg_temp.logout();
select is(pg_temp.perm_rows('18100000-0000-0000-0000-0000000000a3'), 1, 'leader permissions untouched by the direct attempts');

-- ---------------------------------------------------------------------------
-- set_member_permissions: who and on whom
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000018a3');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4', '{"records":"edit"}')$$,
  '42501', null, 'leader cannot set permissions');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a3', '{"records":"edit"}')$$,
  '42501', null, 'leader cannot raise its own permissions');
select pg_temp.login('00000000-0000-0000-0000-0000000018a4');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4', '{"records":"edit"}')$$,
  '42501', null, 'member cannot set its own permissions');
select pg_temp.login('00000000-0000-0000-0000-0000000018a5');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a5', '{"records":"edit"}')$$,
  '42501', null, 'suspended member cannot set permissions');
select pg_temp.login('00000000-0000-0000-0000-0000000018b1');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4', '{"records":"edit"}')$$,
  '42501', null, 'owner of another organization cannot set permissions in A');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000b', '18100000-0000-0000-0000-0000000000a4', '{"records":"edit"}')$$,
  'P0002', null, 'owner of B cannot reach a membership of A through its own org');

select pg_temp.login('00000000-0000-0000-0000-0000000018a2');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000b2', '{"records":"edit"}')$$,
  'P0002', null, 'admin of A cannot target a membership of another organization');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a1', '{"records":"view"}')$$,
  '22023', null, 'owners have no matrix');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a2', '{"records":"view"}')$$,
  '22023', null, 'admins have no matrix');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4', '{"admin":"edit"}')$$,
  '22023', null, 'the admin module is not part of the matrix');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4', '{"settings":"view"}')$$,
  '22023', null, 'the settings module is not part of the matrix');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4', '{"records":"write"}')$$,
  '22023', null, 'invalid level');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4', '{"records":true}')$$,
  '22023', null, 'non-string level');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4', '["records"]')$$,
  '22023', null, 'matrix must be an object');
select throws_ok($$select public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4', null)$$,
  '22023', null, 'matrix is required');
select pg_temp.logout();
select is(pg_temp.perm_rows('18100000-0000-0000-0000-0000000000a4'), 0, 'rejected calls wrote nothing');
select is((select count(*)::int from pg_temp.audits('18100000-0000-0000-0000-0000000000a4')), 0, 'rejected calls left no audit');

-- ---------------------------------------------------------------------------
-- set_member_permissions: effect and audit
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000018a2');
select is(public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4',
  '{"records":"edit","payroll":"view","home":"none"}', '10.0.0.1'),
  '{"payroll":"view","records":"edit"}'::jsonb, 'admin sets the matrix; returns the resulting matrix without none');
select pg_temp.logout();
select is(pg_temp.perm_rows('18100000-0000-0000-0000-0000000000a4'), 2, 'only non-none modules have rows');
select is((select count(*)::int from pg_temp.audits('18100000-0000-0000-0000-0000000000a4')), 1, 'exactly one audit row');
select is((select metadata - 'userId' from pg_temp.audits('18100000-0000-0000-0000-0000000000a4')),
  '{"before":{},"after":{"payroll":"view","records":"edit"}}'::jsonb, 'audit has before and after');
select is((select actor_user_id::text || '|' || ip::text || '|' || (metadata ->> 'userId') from pg_temp.audits('18100000-0000-0000-0000-0000000000a4')),
  '00000000-0000-0000-0000-0000000018a2|10.0.0.1/32|00000000-0000-0000-0000-0000000018a4', 'audit records actor, ip and target user');

select pg_temp.login('00000000-0000-0000-0000-0000000018a4');
select ok(private.can_access('18000000-0000-0000-0000-00000000000a', 'records', 'edit'), 'member now has records:edit');
select ok(not private.can_access('18000000-0000-0000-0000-00000000000a', 'payroll', 'edit'), 'member has only payroll:view');

-- Full replacement: records goes to none (row deleted), absent modules end as none.
select pg_temp.login('00000000-0000-0000-0000-0000000018a1');
select is(public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4',
  '{"records":"none","calendar":"edit"}'), '{"calendar":"edit"}'::jsonb, 'none removes, absent modules are none');
select pg_temp.logout();
select is((select count(*)::int from public.module_permissions where membership_id = '18100000-0000-0000-0000-0000000000a4' and module = 'records'),
  0, 'none deletes the row');
select is((select metadata - 'userId' from pg_temp.audits('18100000-0000-0000-0000-0000000000a4') offset 1),
  '{"before":{"payroll":"view","records":"edit"},"after":{"calendar":"edit"}}'::jsonb, 'second audit row has the previous matrix as before');
select pg_temp.login('00000000-0000-0000-0000-0000000018a4');
select ok(not private.can_access('18000000-0000-0000-0000-00000000000a', 'records', 'view'), 'records access is gone');

-- Suspended member keeps rows but no access.
select pg_temp.login('00000000-0000-0000-0000-0000000018a5');
select ok(not private.can_access('18000000-0000-0000-0000-00000000000a', 'records', 'view'), 'suspended member has no access despite its rows');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- invitations.module_permissions
-- ---------------------------------------------------------------------------
select throws_ok($$insert into public.invitations (organization_id, email, role, token_hash, expires_at, module_permissions) values
  ('18000000-0000-0000-0000-00000000000a', 'i1@test.local', 'member', repeat('a', 64), now() + interval '1 day', '{"admin":"view"}')$$,
  '23514', null, 'invitation matrix rejects the admin module');
select throws_ok($$insert into public.invitations (organization_id, email, role, token_hash, expires_at, module_permissions) values
  ('18000000-0000-0000-0000-00000000000a', 'i2@test.local', 'member', repeat('b', 64), now() + interval '1 day', '{"records":"owner"}')$$,
  '23514', null, 'invitation matrix rejects invalid levels');
select throws_ok($$insert into public.invitations (organization_id, email, role, token_hash, expires_at, module_permissions) values
  ('18000000-0000-0000-0000-00000000000a', 'i3@test.local', 'member', repeat('c', 64), now() + interval '1 day', '{"unknown":"view"}')$$,
  '23514', null, 'invitation matrix rejects unknown keys');
select throws_ok($$insert into public.invitations (organization_id, email, role, token_hash, expires_at, module_permissions) values
  ('18000000-0000-0000-0000-00000000000a', 'i4@test.local', 'admin', repeat('d', 64), now() + interval '1 day', '{"records":"view"}')$$,
  '23514', null, 'admin invitations carry no matrix');
select pg_temp.login('00000000-0000-0000-0000-0000000018a2');
select lives_ok($$insert into public.invitations (organization_id, email, role, invited_by, token_hash, expires_at, module_permissions) values
  ('18000000-0000-0000-0000-00000000000a', 'i5@test.local', 'member', '00000000-0000-0000-0000-0000000018a2', repeat('e', 64),
   now() + interval '1 day', '{"records":"view","home":"view"}')$$, 'admin creates an invitation with a valid matrix');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- list_org_members
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000018a3');
select throws_ok($$select * from public.list_org_members('18000000-0000-0000-0000-00000000000a')$$, '42501', null, 'leader cannot list members');
select pg_temp.login('00000000-0000-0000-0000-0000000018a4');
select throws_ok($$select * from public.list_org_members('18000000-0000-0000-0000-00000000000a')$$, '42501', null, 'member cannot list members');
select pg_temp.login('00000000-0000-0000-0000-0000000018b1');
select throws_ok($$select * from public.list_org_members('18000000-0000-0000-0000-00000000000a')$$, '42501', null, 'owner of B cannot list A');
select is((select array_agg(membership_id::text order by membership_id) from public.list_org_members('18000000-0000-0000-0000-00000000000b')),
  array['18100000-0000-0000-0000-0000000000b1', '18100000-0000-0000-0000-0000000000b2'], 'owner of B lists only B members');

select pg_temp.login('00000000-0000-0000-0000-0000000018a2');
select is((select count(*)::int from public.list_org_members('18000000-0000-0000-0000-00000000000a')), 5, 'admin lists the 5 members of A (suspended included)');
select is((select email || '|' || first_name || '|' || status::text || '|' || permissions::text
  from public.list_org_members('18000000-0000-0000-0000-00000000000a') where membership_id = '18100000-0000-0000-0000-0000000000a4'),
  'member18-' || current_setting('test.run') || '@test.local|Mia|active|{"calendar": "edit"}', 'returns email, names, status and matrix');
select is((select permissions from public.list_org_members('18000000-0000-0000-0000-00000000000a') where role = 'owner'),
  '{}'::jsonb, 'owners have an empty matrix');
select pg_temp.logout();

-- B12: legacy membership keeps calendar, and recruiting can be granted and revoked.
select pg_temp.login('00000000-0000-0000-0000-0000000018a3');
select ok(private.can_access('18000000-0000-0000-0000-00000000000a', 'calendar', 'view'),
  'legacy leader keeps existing access');
select ok(not private.can_access('18000000-0000-0000-0000-00000000000a', 'recruiting', 'view'),
  'legacy leader starts without recruiting access');

select pg_temp.login('00000000-0000-0000-0000-0000000018a2');
select is(public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4',
  '{"calendar":"edit","recruiting":"view"}'), '{"calendar":"edit","recruiting":"view"}'::jsonb, 'saves and reads recruiting view');
select is(public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4',
  '{"calendar":"edit","recruiting":"edit"}'), '{"calendar":"edit","recruiting":"edit"}'::jsonb, 'saves and reads recruiting edit');
select is(public.set_member_permissions('18000000-0000-0000-0000-00000000000a', '18100000-0000-0000-0000-0000000000a4',
  '{"calendar":"edit","recruiting":"none"}'), '{"calendar":"edit"}'::jsonb, 'recruiting none clears the grant');
select pg_temp.logout();

select * from finish();
rollback;

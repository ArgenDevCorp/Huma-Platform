begin;

create extension if not exists pgtap with schema extensions;

-- Per-run suffix for slugs and mails, so the file does not depend on an empty database.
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

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000000a1', ('owner1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated', '{"first_name":"Olga"}'),
  ('00000000-0000-0000-0000-0000000000a2', ('admin1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000a3', ('member1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000b1', ('owner2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000b2', ('member2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000c1', ('loner-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated', '{}');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'org-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'org-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'admin'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner'),
  ('20000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b2', 'member');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a3', 'payroll', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'calendar', 'edit'),
  ('20000000-0000-0000-0000-0000000000b2', 'payroll', 'edit');

insert into public.invitations (id, organization_id, email, role, invited_by, token_hash, expires_at) values
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', ('new1-' || current_setting('test.run') || '@test.local'), 'member',
   '00000000-0000-0000-0000-0000000000a1', repeat('a', 64), now() + interval '7 days'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', ('new2-' || current_setting('test.run') || '@test.local'), 'member',
   '00000000-0000-0000-0000-0000000000b1', repeat('b', 64), now() + interval '7 days');

select private.write_audit('10000000-0000-0000-0000-000000000001', 'seed.org1');
select private.write_audit('10000000-0000-0000-0000-000000000002', 'seed.org2');

select plan(22);

-- A plain member cannot change roles or permissions.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
update public.memberships set role = 'admin' where id = '20000000-0000-0000-0000-0000000000a3';
update public.memberships set role = 'member' where id = '20000000-0000-0000-0000-0000000000a2';
do $$ begin update public.module_permissions set access = 'edit' where membership_id = '20000000-0000-0000-0000-0000000000a3' and module = 'payroll'; exception when insufficient_privilege then null; end $$; -- B9: direct write revoked
select throws_ok($$insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'edit')$$, '42501', null, 'member cannot grant self permissions');
select throws_ok($$insert into public.memberships (organization_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'member')$$, '42501', null,
  'member cannot add members');
delete from public.memberships where id = '20000000-0000-0000-0000-0000000000a2';
select pg_temp.logout();
select is((select role::text from public.memberships where id = '20000000-0000-0000-0000-0000000000a3'), 'member', 'member role unchanged');
select is((select role::text from public.memberships where id = '20000000-0000-0000-0000-0000000000a2'), 'admin', 'admin role unchanged by member');
select is((select access::text from public.module_permissions where membership_id = '20000000-0000-0000-0000-0000000000a3' and module = 'payroll'),
  'view', 'member permission unchanged');
select is((select count(*)::int from public.memberships where id = '20000000-0000-0000-0000-0000000000a2'), 1, 'member cannot delete memberships');

-- An admin cannot escalate to owner.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$update public.memberships set role = 'owner' where id = '20000000-0000-0000-0000-0000000000a2'$$,
  '42501', null, 'admin cannot make themselves owner');
select throws_ok($$update public.memberships set role = 'owner' where id = '20000000-0000-0000-0000-0000000000a3'$$,
  '42501', null, 'admin cannot promote others to owner');
select throws_ok($$insert into public.memberships (organization_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'owner')$$,
  '42501', null, 'admin cannot add an owner');
select throws_ok($$insert into public.invitations (organization_id, email, role, token_hash, expires_at) values
  ('10000000-0000-0000-0000-000000000001', ('o-' || current_setting('test.run') || '@test.local'), 'owner', repeat('d', 64), now() + interval '1 day')$$,
  '42501', null, 'admin cannot invite an owner');
select throws_ok($$update public.memberships set role = 'member' where id = '20000000-0000-0000-0000-0000000000a1'$$,
  '42501', null, 'admin cannot demote an owner');
select throws_ok($$delete from public.memberships where id = '20000000-0000-0000-0000-0000000000a1'$$,
  '42501', null, 'admin cannot remove an owner');
select lives_ok($$update public.memberships set role = 'leader' where id = '20000000-0000-0000-0000-0000000000a3'$$,
  'admin can change a member role');
select lives_ok($$select public.set_member_permissions('10000000-0000-0000-0000-000000000001', '20000000-0000-0000-0000-0000000000a3', '{"payroll":"edit","calendar":"edit"}')$$,
  'admin can change member permissions (B9: through set_member_permissions)');
select throws_ok($$insert into public.memberships (organization_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000c1', 'member')$$,
  '42501', null, 'admin cannot attach users directly (invitations only)');

-- Last owner protection.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$update public.memberships set role = 'admin' where id = '20000000-0000-0000-0000-0000000000a1'$$,
  '42501', null, 'owner cannot change own role');
select pg_temp.logout();
select throws_ok($$update public.memberships set role = 'admin' where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'P0001', null, 'last owner cannot be demoted');
select throws_ok($$update public.memberships set status = 'suspended' where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'P0001', null, 'last owner cannot be suspended');
select throws_ok($$delete from public.memberships where id = '20000000-0000-0000-0000-0000000000a1'$$,
  'P0001', null, 'last owner cannot be removed');
select lives_ok($$delete from public.organizations where id = '10000000-0000-0000-0000-000000000002'$$,
  'deleting an organization cascades past the owner check');

-- audit_log is append-only, even for owners and privileged roles.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$update public.audit_log set action = 'x'$$, '42501', null, 'owner cannot update audit_log');
select throws_ok($$delete from public.audit_log$$, '42501', null, 'owner cannot delete audit_log');

select * from finish();
rollback;

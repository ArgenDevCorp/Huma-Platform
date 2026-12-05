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

select plan(31);

-- member1 (org 1) against org 2 data.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.organizations), 1, 'member sees only own org');
select is((select count(*)::int from public.organizations where id = '10000000-0000-0000-0000-000000000002'), 0,
  'member cannot read org 2');
select is((select count(*)::int from public.memberships where organization_id = '10000000-0000-0000-0000-000000000002'), 0,
  'member cannot read org 2 memberships');
select is((select count(*)::int from public.memberships), 3, 'member reads own org memberships');
select is((select count(*)::int from public.module_permissions where membership_id = '20000000-0000-0000-0000-0000000000b2'), 0,
  'member cannot read org 2 permissions');
select is((select count(*)::int from public.profiles where user_id in ('00000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b2')), 0,
  'member cannot read org 2 profiles');
select is((select count(*)::int from public.profiles), 3, 'member reads own + co-member profiles');
select is((select count(*)::int from public.invitations), 0, 'plain member cannot read invitations');
select is((select count(*)::int from public.audit_log), 0, 'plain member cannot read audit_log');

-- owner1 (org 1) against org 2: read, insert, update, delete.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.invitations), 1, 'owner reads only own org invitations');
select is((select count(*)::int from public.audit_log), 1, 'owner reads only own org audit_log');
select is((select count(*)::int from public.profiles where user_id = '00000000-0000-0000-0000-0000000000c1'), 0,
  'unrelated user profile invisible');

select throws_ok($$insert into public.memberships (organization_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000c1', 'member')$$,
  '42501', null, 'cannot insert membership into org 2');
select throws_ok($$insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000b2', 'records', 'edit')$$,
  '42501', null, 'cannot insert permission into org 2');
select throws_ok($$insert into public.invitations (organization_id, email, role, token_hash, expires_at) values
  ('10000000-0000-0000-0000-000000000002', ('x-' || current_setting('test.run') || '@test.local'), 'member', repeat('c', 64), now() + interval '1 day')$$,
  '42501', null, 'cannot insert invitation into org 2');
select throws_ok($$insert into public.audit_log (organization_id, action) values ('10000000-0000-0000-0000-000000000001', 'x')$$,
  '42501', null, 'cannot insert into audit_log directly');
select throws_ok($$select private.write_audit('10000000-0000-0000-0000-000000000002', 'forged')$$,
  '42501', null, 'cannot write audit entries for org 2');

do $$ begin update public.organizations set name = 'hacked' where id = '10000000-0000-0000-0000-000000000002'; exception when insufficient_privilege then null; end $$; -- B9: direct write revoked
update public.memberships set role = 'admin' where id = '20000000-0000-0000-0000-0000000000b2';
do $$ begin update public.module_permissions set access = 'none' where membership_id = '20000000-0000-0000-0000-0000000000b2'; exception when insufficient_privilege then null; end $$; -- B9: direct write revoked
update public.invitations set revoked_at = now() where id = '30000000-0000-0000-0000-000000000002';
update public.profiles set first_name = 'hacked' where user_id = '00000000-0000-0000-0000-0000000000b1';
delete from public.memberships where organization_id = '10000000-0000-0000-0000-000000000002';
do $$ begin delete from public.module_permissions where membership_id = '20000000-0000-0000-0000-0000000000b2'; exception when insufficient_privilege then null; end $$; -- B9: direct write revoked
delete from public.invitations where organization_id = '10000000-0000-0000-0000-000000000002';
-- co-member profile is readable but not writable.
update public.profiles set first_name = 'hacked' where user_id = '00000000-0000-0000-0000-0000000000a3';

select pg_temp.logout();
select is((select name from public.organizations where id = '10000000-0000-0000-0000-000000000002'), 'Org Two', 'org 2 not updated');
select is((select role::text from public.memberships where id = '20000000-0000-0000-0000-0000000000b2'), 'member', 'org 2 membership not updated');
select is((select access::text from public.module_permissions where membership_id = '20000000-0000-0000-0000-0000000000b2' and module = 'payroll'), 'edit',
  'org 2 permission not updated');
select ok((select revoked_at is null from public.invitations where id = '30000000-0000-0000-0000-000000000002'), 'org 2 invitation not updated');
select ok((select first_name is null from public.profiles where user_id = '00000000-0000-0000-0000-0000000000b1'), 'org 2 profile not updated');
select is((select count(*)::int from public.memberships where organization_id = '10000000-0000-0000-0000-000000000002'), 2, 'org 2 memberships not deleted');
select is((select count(*)::int from public.module_permissions where membership_id = '20000000-0000-0000-0000-0000000000b2'), 1, 'org 2 permissions not deleted');
select is((select count(*)::int from public.invitations where organization_id = '10000000-0000-0000-0000-000000000002'), 1, 'org 2 invitations not deleted');
select ok((select first_name is null from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a3'), 'co-member profile not writable');

-- own profile is writable.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$update public.profiles set nickname = 'Mem' where user_id = '00000000-0000-0000-0000-0000000000a3'$$, 'can update own profile');
select pg_temp.logout();
select is((select nickname from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a3'), 'Mem', 'own profile updated');

-- suspended members lose access.
update public.memberships set status = 'suspended' where id = '20000000-0000-0000-0000-0000000000a3';
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.organizations), 0, 'suspended member sees no organizations');
select is((select count(*)::int from public.memberships), 0, 'suspended member sees no memberships');

-- user with no memberships sees only own profile.
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from public.profiles), 1, 'loner sees only own profile');

select * from finish();
rollback;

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

select plan(20);

-- RLS enabled and forced on every public table.
select is(
  (select count(*)::int from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r' and not (c.relrowsecurity and c.relforcerowsecurity)),
  0, 'every public table has RLS enabled and forced');
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = t::regclass), t || ' RLS forced')
from unnest(array['public.organizations', 'public.profiles', 'public.memberships',
  'public.module_permissions', 'public.invitations', 'public.audit_log']) t;

-- anon: no table privileges at all.
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'anon' and table_schema = 'public'),
  0, 'anon has no grants on public tables');

-- anon sees and can do nothing.
select pg_temp.logout();
set local role anon;
select throws_ok('select * from public.organizations', '42501', null, 'anon cannot read organizations');
select throws_ok('select * from public.profiles', '42501', null, 'anon cannot read profiles');
select throws_ok('select * from public.memberships', '42501', null, 'anon cannot read memberships');
select throws_ok('select * from public.module_permissions', '42501', null, 'anon cannot read module_permissions');
select throws_ok('select * from public.invitations', '42501', null, 'anon cannot read invitations');
select throws_ok('select * from public.audit_log', '42501', null, 'anon cannot read audit_log');
select throws_ok($$insert into public.organizations (name, slug) values ('x', 'x')$$, '42501', null,
  'anon cannot insert organizations');
select throws_ok($$select private.is_member('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'anon cannot use private helpers');
reset role;

-- private schema has no grants for anon and no API-exposed objects.
select ok(not has_schema_privilege('anon', 'private', 'usage'), 'anon has no usage on schema private');

-- authenticated cannot create organizations directly.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$insert into public.organizations (name, slug) values ('x', 'x-org')$$, '42501', null,
  'authenticated cannot create organizations');

-- profile auto-created by trigger.
select pg_temp.logout();
select is((select first_name from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a1'),
  'Olga', 'profile created on auth.users insert with metadata');
select is((select locale from public.profiles where user_id = '00000000-0000-0000-0000-0000000000a2'),
  'es', 'profile locale defaults to es');

select * from finish();
rollback;

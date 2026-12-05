begin;

create extension if not exists pgtap with schema extensions;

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
  ('00000000-0000-0000-0000-0000000000a1', 'owner1@test.local', 'authenticated', 'authenticated', '{"first_name":"Olga"}'),
  ('00000000-0000-0000-0000-0000000000a2', 'admin1@test.local', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000a3', 'member1@test.local', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner2@test.local', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000b2', 'member2@test.local', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-0000000000c1', 'loner@test.local', 'authenticated', 'authenticated', '{}');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'org-one'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'org-two');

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
  ('30000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'new1@test.local', 'member',
   '00000000-0000-0000-0000-0000000000a1', repeat('a', 64), now() + interval '7 days'),
  ('30000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000002', 'new2@test.local', 'member',
   '00000000-0000-0000-0000-0000000000b1', repeat('b', 64), now() + interval '7 days');

select private.write_audit('10000000-0000-0000-0000-000000000001', 'seed.org1');
select private.write_audit('10000000-0000-0000-0000-000000000002', 'seed.org2');

select plan(20);

-- is_member / has_role / can_access for a plain member with explicit permissions.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select ok(private.is_member('10000000-0000-0000-0000-000000000001'), 'is_member true for own org');
select ok(not private.is_member('10000000-0000-0000-0000-000000000002'), 'is_member false for other org');
select ok(private.has_role('10000000-0000-0000-0000-000000000001', array['member']::public.member_role[]), 'has_role matches member');
select ok(not private.has_role('10000000-0000-0000-0000-000000000001', array['owner', 'admin']::public.member_role[]), 'has_role rejects owner/admin');
select ok(private.can_access('10000000-0000-0000-0000-000000000001', 'payroll', 'view'), 'can_access view with view grant');
select ok(not private.can_access('10000000-0000-0000-0000-000000000001', 'payroll', 'edit'), 'can_access edit denied with view grant');
select ok(private.can_access('10000000-0000-0000-0000-000000000001', 'calendar', 'edit'), 'can_access edit with edit grant');
select ok(private.can_access('10000000-0000-0000-0000-000000000001', 'calendar', 'view'), 'edit implies view');
select ok(not private.can_access('10000000-0000-0000-0000-000000000001', 'records', 'view'), 'missing grant means none');
select ok(not private.can_access('10000000-0000-0000-0000-000000000002', 'payroll', 'view'), 'can_access false for other org');

-- owners/admins implicitly have edit everywhere.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select ok(private.can_access('10000000-0000-0000-0000-000000000001', 'admin', 'edit'), 'admin has implicit edit');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select ok(private.can_access('10000000-0000-0000-0000-000000000001', 'payroll', 'edit'), 'owner has implicit edit');
select ok(private.has_role('10000000-0000-0000-0000-000000000001', array['owner']::public.member_role[]), 'has_role matches owner');

-- write_audit records the caller as actor, ignoring a spoofed actor.
select ok(private.write_audit('10000000-0000-0000-0000-000000000001', 'test.action', 'membership', 'x', '{"k":1}',
  '127.0.0.1', '00000000-0000-0000-0000-0000000000b1') > 0, 'write_audit returns id');
select is((select actor_user_id from public.audit_log where action = 'test.action'),
  '00000000-0000-0000-0000-0000000000a1'::uuid, 'write_audit uses auth.uid() as actor');

-- suspended membership disables helpers.
select pg_temp.logout();
update public.memberships set status = 'suspended' where id = '20000000-0000-0000-0000-0000000000a3';
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select ok(not private.is_member('10000000-0000-0000-0000-000000000001'), 'suspended member is not a member');
select ok(not private.can_access('10000000-0000-0000-0000-000000000001', 'calendar', 'view'), 'suspended member has no access');

-- audit_log immutability holds for privileged roles too.
select pg_temp.logout();
set local role service_role;
select throws_ok($$update public.audit_log set action = 'x'$$, '42501', null, 'service_role cannot update audit_log');
reset role;
select throws_ok($$delete from public.audit_log$$, '42501', null, 'postgres cannot delete audit_log');
select throws_ok($$truncate public.audit_log$$, '42501', null, 'postgres cannot truncate audit_log');

select * from finish();
rollback;

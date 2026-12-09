begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into public.organizations (id, name, slug)
values ('10000000-0000-0000-0000-0000000fa001', 'Acme', 'pa-acme'),
       ('10000000-0000-0000-0000-0000000fa002', 'Other', 'pa-other');

insert into auth.users (id, email, aud, role)
values ('20000000-0000-0000-0000-0000000fa001', 'pa-staff@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000fa002', 'pa-owner@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000fa003', 'pa-admin@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000fa004', 'pa-member@example.invalid', 'authenticated', 'authenticated');

insert into public.memberships (organization_id, user_id, role)
values ('10000000-0000-0000-0000-0000000fa001', '20000000-0000-0000-0000-0000000fa002', 'owner'),
       ('10000000-0000-0000-0000-0000000fa001', '20000000-0000-0000-0000-0000000fa003', 'admin'),
       ('10000000-0000-0000-0000-0000000fa001', '20000000-0000-0000-0000-0000000fa004', 'member');

-- The platform admin is not a member of any company.
insert into private.platform_admins (user_id) values ('20000000-0000-0000-0000-0000000fa001');

insert into public.recruiting_jobs (id, organization_id, title)
values ('40000000-0000-0000-0000-0000000fa001', '10000000-0000-0000-0000-0000000fa001', 'Kept job');

-- anon and service_role cannot call the switch; nobody but the definer reads the table.
select ok(not has_function_privilege('anon', 'public.platform_set_recruiting_enabled(uuid, boolean)', 'execute'),
  'anon cannot execute the switch');
select ok(not has_function_privilege('anon', 'public.platform_list_organizations()', 'execute'),
  'anon cannot list organizations');
select ok(not has_function_privilege('service_role', 'public.platform_set_recruiting_enabled(uuid, boolean)', 'execute'),
  'service_role does not use the switch (operators use SQL)');
select ok(not has_table_privilege('authenticated', 'private.platform_admins', 'insert'),
  'authenticated cannot add platform admins');

-- Owner of the company: forbidden.
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000fa002","role":"authenticated"}';
set local role authenticated;
select is(public.platform_is_admin(), false, 'an owner is not a platform admin');
select throws_ok($$select public.platform_set_recruiting_enabled('10000000-0000-0000-0000-0000000fa001', true)$$,
  '42501', null, 'the owner cannot enable Selección');
select throws_ok($$select * from public.platform_list_organizations()$$,
  '42501', null, 'the owner cannot list organizations');
select throws_ok($$insert into private.platform_admins (user_id) values ('20000000-0000-0000-0000-0000000fa002')$$,
  '42501', null, 'the owner cannot make themselves platform admin');
reset role;

-- Admin and member: forbidden.
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000fa003","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.platform_set_recruiting_enabled('10000000-0000-0000-0000-0000000fa001', true)$$,
  '42501', null, 'a company admin cannot enable Selección');
reset role;
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000fa004","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.platform_set_recruiting_enabled('10000000-0000-0000-0000-0000000fa001', true)$$,
  '42501', null, 'a member cannot enable Selección');
reset role;

-- Platform admin.
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000fa001","role":"authenticated"}';
set local role authenticated;
select is(public.platform_is_admin(), true, 'staff is a platform admin');
select is((select count(*) from public.platform_list_organizations() where slug like 'pa-%'), 2::bigint,
  'the platform admin lists every company');
select is(public.platform_set_recruiting_enabled('10000000-0000-0000-0000-0000000fa001', true), true,
  'the platform admin enables Selección without a prior settings row');
select is((select recruiting_enabled from public.platform_list_organizations() where slug = 'pa-acme'), true,
  'the list shows it enabled');
select throws_ok($$select public.platform_set_recruiting_enabled('10000000-0000-0000-0000-00000000dead', true)$$,
  'P0002', null, 'unknown company');
select public.platform_set_recruiting_enabled('10000000-0000-0000-0000-0000000fa001', false);
reset role;

select is((select enabled from private.recruiting_settings where organization_id = '10000000-0000-0000-0000-0000000fa001'),
  false, 'disabled again');
select is((select count(*) from public.recruiting_jobs where organization_id = '10000000-0000-0000-0000-0000000fa001'),
  1::bigint, 'disabling keeps the Selección data');
select is((select count(*) from public.audit_log where action = 'platform.recruiting.set_enabled'
            and organization_id = '10000000-0000-0000-0000-0000000fa001'
            and actor_user_id = '20000000-0000-0000-0000-0000000fa001'), 2::bigint,
  'each change is audited with the platform admin as actor');
select is((select metadata from public.audit_log where action = 'platform.recruiting.set_enabled'
            order by id desc limit 1), '{"enabled": false, "previous": true}'::jsonb,
  'the audit row keeps the previous value');

-- Public links: a member without the module is rejected.
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000fa004","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_public_links('10000000-0000-0000-0000-0000000fa001')$$,
  '42501', null, 'public links need access to Selección');
reset role;

select * from finish();
rollback;

-- Company links for the portal: employees read their organization's list only, owners/admins
-- replace it atomically (https only, max 12), everyone else is refused, no direct table access.
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

-- a1 owner org1, a2 member org1 (home edit), b1 owner org2, c1 portal account org1, c2 portal
-- account org2, d1 user without any account.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@cl-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'm1-' || current_setting('test.run') || '@cl-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@cl-two.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'e1-' || current_setting('test.run') || '@cl-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'x1-' || current_setting('test.run') || '@cl-two.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', 'n1-' || current_setting('test.run') || '@cl-none.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'cl-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'cl-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'home', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Eng'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Eng');
insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Uno', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Dos', '40000000-0000-0000-0000-0000000000b1', '2021-01-01', 'active');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c2', 'portal_invitation');

create or replace function pg_temp.audits() returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = 'company_links.updated';
$$;

select plan(20);

-- Owner of org1 saves two links.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is(public.admin_company_links('10000000-0000-0000-0000-000000000001'), '[]'::jsonb, 'starts empty');
select is(public.admin_save_company_links('10000000-0000-0000-0000-000000000001',
  '[{"label": " Intranet ", "url": "https://intra.example.com"}, {"label": "Beneficios", "url": "https://example.com/b?x=1"}]'),
  '[{"label": "Intranet", "url": "https://intra.example.com"}, {"label": "Beneficios", "url": "https://example.com/b?x=1"}]'::jsonb,
  'owner saves the list in order (trimmed)');
select is(pg_temp.audits(), 1, 'saving is audited');
select is(public.admin_save_company_links('10000000-0000-0000-0000-000000000001',
  '[{"label": "Intranet", "url": "https://intra.example.com"}, {"label": "Beneficios", "url": "https://example.com/b?x=1"}]') -> 1 ->> 'label',
  'Beneficios', 'saving the same list returns it');
select is(pg_temp.audits(), 1, 'an unchanged list is not audited again');

-- Validation.
select throws_ok($$select public.admin_save_company_links('10000000-0000-0000-0000-000000000001',
  '[{"label": "Viejo", "url": "http://example.com"}]')$$, '22023', null, 'http links are rejected');
select throws_ok($$select public.admin_save_company_links('10000000-0000-0000-0000-000000000001',
  '[{"label": "Malo", "url": "javascript:alert(1)"}]')$$, '22023', null, 'javascript: links are rejected');
select throws_ok($$select public.admin_save_company_links('10000000-0000-0000-0000-000000000001',
  (select jsonb_agg(jsonb_build_object('label', 'L' || i, 'url', 'https://example.com/' || i)) from generate_series(1, 13) i))$$,
  '22023', null, 'more than 12 links are rejected');
select throws_ok($$select public.admin_save_company_links('10000000-0000-0000-0000-000000000001',
  '[{"label": "", "url": "https://example.com"}]')$$, '22023', null, 'an empty label is rejected');
select throws_ok($$select public.admin_save_company_links('10000000-0000-0000-0000-000000000001',
  '[{"label": "X", "url": "https://example.com", "extra": 1}]')$$, '22023', null, 'unknown keys are rejected');
select is(jsonb_array_length(public.admin_company_links('10000000-0000-0000-0000-000000000001')), 2,
  'a rejected save leaves the previous list');

-- Who writes.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.admin_save_company_links('10000000-0000-0000-0000-000000000001', '[]')$$,
  '42501', null, 'a member (even with Inicio edit) cannot save links');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.admin_company_links('10000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'the owner of another organization cannot read the admin list');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.admin_save_company_links('10000000-0000-0000-0000-000000000001', '[]')$$,
  '42501', null, 'a portal account cannot save links');

-- Who reads.
select is(public.portal_company_links('10000000-0000-0000-0000-000000000001') -> 0 ->> 'url',
  'https://intra.example.com', 'the employee reads the links of their organization');
select throws_ok($$select public.portal_company_links('10000000-0000-0000-0000-000000000002')$$,
  '42501', null, 'the employee cannot read another organization''s links');
select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$select public.portal_company_links('10000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'a user without a portal account is refused');
select throws_ok($$select * from public.company_links$$, '42501', null, 'no direct table access');

-- Replace is atomic and can empty the list.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is(public.admin_save_company_links('10000000-0000-0000-0000-000000000001',
  '[{"label": "Solo", "url": "https://solo.example.com"}]'),
  '[{"label": "Solo", "url": "https://solo.example.com"}]'::jsonb, 'saving replaces the whole list');
select is(public.admin_save_company_links('10000000-0000-0000-0000-000000000001', '[]'), '[]'::jsonb,
  'an empty list clears the links');

select * from finish();
rollback;

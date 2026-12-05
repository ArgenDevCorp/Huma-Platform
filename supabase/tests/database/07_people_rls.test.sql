-- B2 people tables: RLS forced, anon locked out, read-only for authenticated, tenant
-- isolation and per-module visibility (docs/B2-DESIGN.md 1.5).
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

-- Rows of `rel` visible to the current role, optionally restricted to one organization.
create or replace function pg_temp.visible(rel text, org uuid default null) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*)::int from %s where $1 is null or organization_id = $1', rel) into n using org;
  return n;
end $$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', ('owner1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', ('payview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', ('noperm-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', ('recview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', ('recedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a7', ('payedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a8', ('calview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a9', ('onbview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000aa', ('onbedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000ab', ('settings-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', ('owner2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'org-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'org-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a6', 'member'),
  ('20000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a7', 'member'),
  ('20000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a8', 'member'),
  ('20000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a9', 'leader'),
  ('20000000-0000-0000-0000-0000000000aa', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000aa', 'member'),
  ('20000000-0000-0000-0000-0000000000ab', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000ab', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a3', 'payroll', 'view'),
  ('20000000-0000-0000-0000-0000000000a5', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a6', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a7', 'payroll', 'edit'),
  ('20000000-0000-0000-0000-0000000000a8', 'calendar', 'view'),
  ('20000000-0000-0000-0000-0000000000a9', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000aa', 'onboarding', 'edit'),
  ('20000000-0000-0000-0000-0000000000ab', 'settings', 'edit'),
  ('20000000-0000-0000-0000-0000000000ab', 'admin', 'edit');

-- Same fixture in both orgs: one active employee, one offboarding employee with an open exit.
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');
insert into public.locations (id, organization_id, country, city) values
  ('41000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Argentina', 'CABA'),
  ('41000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Argentina', 'CABA');
insert into public.employees (id, organization_id, first_name, last_name, work_email, department_id, location_id, hire_date, stage, exit_date) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ana', 'Uno', 'ana@one.test',
   '40000000-0000-0000-0000-0000000000a1', '41000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active', null),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Beto', 'Uno', 'beto@one.test',
   '40000000-0000-0000-0000-0000000000a1', null, '2024-01-10', 'offboarding', private.org_today('10000000-0000-0000-0000-000000000001') + 10),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Ana', 'Dos', 'ana@two.test',
   '40000000-0000-0000-0000-0000000000b1', '41000000-0000-0000-0000-0000000000b1', '2024-01-10', 'active', null),
  ('50000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000002', 'Beto', 'Dos', 'beto@two.test',
   '40000000-0000-0000-0000-0000000000b1', null, '2024-01-10', 'offboarding', private.org_today('10000000-0000-0000-0000-000000000002') + 10);
insert into public.employee_personal (employee_id, organization_id, personal_email)
select e.id, e.organization_id, lower(e.first_name) || '@personal.test' from public.employees e where e.organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
insert into public.employee_sensitive (employee_id, organization_id, document_type, document_number)
select e.id, e.organization_id, 'dni', '3000000' || row_number() over (order by e.id) from public.employees e where e.organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
insert into public.exit_details (organization_id, employee_id, exit_date, exit_type, reason)
select e.organization_id, e.id, e.exit_date, 'resignation', 'Personal' from public.employees e where e.organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and e.stage = 'offboarding';
insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date, to_stage)
select e.organization_id, e.id, 'hired', e.hire_date, 'active' from public.employees e where e.organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
insert into public.employee_checklists (organization_id, employee_id, kind, state)
select e.organization_id, e.id, k.kind, '{}' from public.employees e
cross join (values ('onboarding'::public.checklist_kind), ('offboarding'::public.checklist_kind)) k (kind)
where e.stage = 'active' and e.organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002');
insert into public.employee_drafts (organization_id, payload) values
  ('10000000-0000-0000-0000-000000000001', '{"firstName":"Draft"}'),
  ('10000000-0000-0000-0000-000000000002', '{"firstName":"Draft"}');
insert into public.preboarding_links (organization_id, employee_id, token_hash, expires_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', repeat('a', 64), now() + interval '7 days'),
  ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1', repeat('b', 64), now() + interval '7 days');

create temp table b2_tables (rel text) on commit drop;
insert into b2_tables values
  ('public.departments'), ('public.locations'), ('public.employees'), ('public.employee_personal'),
  ('public.employee_sensitive'), ('public.exit_details'), ('public.employment_lifecycle_events'),
  ('public.employee_checklists'), ('public.employee_drafts'), ('public.preboarding_links');
create temp table b2_rpcs (fn regprocedure) on commit drop;
insert into b2_rpcs values
  ('public.hire_employee(uuid, jsonb, jsonb, jsonb, boolean, uuid, inet)'),
  ('public.start_onboarding(uuid, uuid, inet)'),
  ('public.complete_onboarding(uuid, uuid, inet)'),
  ('public.start_offboarding(uuid, uuid, date, public.exit_type, text, boolean, text, text, inet)'),
  ('public.cancel_exit(uuid, uuid, inet)'),
  ('public.complete_offboarding(uuid, uuid, inet)'),
  ('public.reactivate_employee(uuid, uuid, inet)'),
  ('public.update_employee(uuid, uuid, jsonb, inet)'),
  ('public.update_employee_personal(uuid, uuid, jsonb, inet)'),
  ('public.update_employee_sensitive(uuid, uuid, jsonb, inet)'),
  ('public.save_employee_draft(uuid, uuid, jsonb, inet)'),
  ('public.delete_employee_draft(uuid, uuid, inet)'),
  ('public.save_employee_checklist(uuid, uuid, public.checklist_kind, jsonb, integer)'),
  ('public.issue_preboarding_link(uuid, uuid, text, timestamptz, inet, boolean)');
grant select on b2_tables, b2_rpcs to anon, authenticated;

select plan(89);

-- ---------------------------------------------------------------------------
-- RLS enabled and forced
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = rel::regclass), rel || ' RLS forced')
from b2_tables;
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'private.employee_file_counters'::regclass),
  'employee_file_counters RLS forced');
select ok((select 'security_invoker=true' = any (reloptions) from pg_class where oid = 'public.employee_roster'::regclass),
  'employee_roster is security_invoker');

-- ---------------------------------------------------------------------------
-- anon has nothing
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'anon' and table_schema || '.' || table_name in (select rel from b2_tables union all select 'public.employee_roster')),
  0, 'anon has no grants on B2 tables or the roster view');
select is((select count(*)::int from b2_rpcs where has_function_privilege('anon', fn, 'execute')), 0,
  'anon cannot execute any B2 RPC');
select is((select count(*)::int from b2_rpcs
  where exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                where p.oid = fn and a.grantee = 0 and a.privilege_type = 'EXECUTE')), 0,
  'PUBLIC cannot execute any B2 RPC');
select is((select count(*)::int from b2_rpcs where has_function_privilege('authenticated', fn, 'execute')), 14,
  'authenticated can execute every B2 RPC');
select ok(not has_function_privilege('anon', 'private.org_today(uuid)', 'execute')
  and not has_function_privilege('anon', 'private.can_view_people(uuid)', 'execute'),
  'anon cannot execute B2 private helpers');
select ok(not has_function_privilege('authenticated', 'private.add_lifecycle_event(uuid, uuid, public.lifecycle_event_type, date, public.employee_stage, public.employee_stage, jsonb)', 'execute')
  and not has_function_privilege('authenticated', 'private.lock_employee(uuid, uuid)', 'execute'),
  'authenticated cannot call internal write helpers');

select pg_temp.logout();
set local role anon;
select throws_ok(format('select * from %s', rel), '42501', null, 'anon cannot read ' || rel) from b2_tables;
select throws_ok('select * from public.employee_roster', '42501', null, 'anon cannot read employee_roster');
select throws_ok($$select public.hire_employee('10000000-0000-0000-0000-000000000001', '{}', '{}', null, false, null)$$,
  '42501', null, 'anon cannot call hire_employee');
reset role;

-- ---------------------------------------------------------------------------
-- authenticated is read-only on every B2 table
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'authenticated' and privilege_type <> 'SELECT'
     and table_schema || '.' || table_name in (select rel from b2_tables union all select 'public.employee_roster')),
  0, 'authenticated has only SELECT on B2 relations');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$insert into public.employees (organization_id, first_name, department_id, hire_date, stage)
  values ('10000000-0000-0000-0000-000000000001', 'X', '40000000-0000-0000-0000-0000000000a1', '2024-01-01', 'active')$$,
  '42501', null, 'owner cannot insert employees directly');
select throws_ok($$update public.employees set first_name = 'X'$$, '42501', null, 'owner cannot update employees directly');
select throws_ok($$delete from public.employees$$, '42501', null, 'owner cannot delete employees directly');
select throws_ok($$update public.employee_sensitive set cuil = null$$, '42501', null, 'owner cannot update employee_sensitive directly');
select throws_ok($$insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date)
  values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'hired', '2024-01-01')$$,
  '42501', null, 'owner cannot insert lifecycle events directly');

-- ---------------------------------------------------------------------------
-- Tenant isolation (owner of org one sees only org one, through tables and the view)
-- ---------------------------------------------------------------------------
select is(pg_temp.visible(rel, '10000000-0000-0000-0000-000000000002'), 0, 'org one owner sees no org two rows in ' || rel)
from b2_tables;
select is(pg_temp.visible('public.employee_roster', '10000000-0000-0000-0000-000000000002'), 0,
  'org one owner sees no org two rows in employee_roster');
select is((select count(*)::int from b2_tables where pg_temp.visible(rel) = 0), 0,
  'org one owner sees own rows in every B2 table');
select is(pg_temp.visible('public.employee_roster'), 2, 'org one owner sees own roster');

select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select sum(pg_temp.visible(rel, '10000000-0000-0000-0000-000000000001'))::int from b2_tables), 0,
  'org two owner sees no org one rows in any B2 table');
select is(pg_temp.visible('public.employee_roster', '10000000-0000-0000-0000-000000000001'), 0,
  'org two owner sees no org one roster rows');

-- ---------------------------------------------------------------------------
-- can_view_people matrix
-- ---------------------------------------------------------------------------
select ok(not private.can_view_people('10000000-0000-0000-0000-000000000001'), 'can_view_people false for another org');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select ok(private.can_view_people('10000000-0000-0000-0000-000000000001'), 'can_view_people true for owner');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select ok(private.can_view_people('10000000-0000-0000-0000-000000000001'), 'can_view_people true with payroll:view');
select pg_temp.login('00000000-0000-0000-0000-0000000000a8');
select ok(private.can_view_people('10000000-0000-0000-0000-000000000001'), 'can_view_people true with calendar:view');
select pg_temp.login('00000000-0000-0000-0000-0000000000a9');
select ok(private.can_view_people('10000000-0000-0000-0000-000000000001'), 'can_view_people true with onboarding:view');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select ok(not private.can_view_people('10000000-0000-0000-0000-000000000001'), 'can_view_people false without permissions');
select pg_temp.login('00000000-0000-0000-0000-0000000000ab');
select ok(not private.can_view_people('10000000-0000-0000-0000-000000000001'), 'can_view_people false with only settings/admin');

-- ---------------------------------------------------------------------------
-- Module permission enforcement
-- ---------------------------------------------------------------------------
-- No module permissions: empty roster, no error.
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is(pg_temp.visible('public.employees'), 0, 'member without permissions reads no employees');
select is(pg_temp.visible('public.employee_roster'), 0, 'member without permissions gets an empty roster');
select is(pg_temp.visible('public.departments'), 0, 'member without permissions reads no departments');
select is(pg_temp.visible('public.employee_personal'), 0, 'member without permissions reads no personal data');

-- settings/admin modules do not open people data.
select pg_temp.login('00000000-0000-0000-0000-0000000000ab');
select is(pg_temp.visible('public.employees'), 0, 'settings/admin-only member reads no employees');

-- payroll:view
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(pg_temp.visible('public.employees'), 2, 'payroll:view reads employees');
select is(pg_temp.visible('public.employee_personal'), 2, 'payroll:view reads employee_personal');
select is(pg_temp.visible('public.employee_sensitive'), 0, 'payroll:view cannot read employee_sensitive');
select is(pg_temp.visible('public.exit_details'), 1, 'payroll:view reads exit_details');
select is(pg_temp.visible('public.employment_lifecycle_events'), 2, 'payroll:view reads lifecycle events');
select is(pg_temp.visible('public.employee_checklists'), 0, 'payroll:view reads no checklists');
select is(pg_temp.visible('public.employee_drafts'), 0, 'payroll:view reads no drafts');
select is(pg_temp.visible('public.preboarding_links'), 0, 'payroll:view reads no preboarding links');
select is((select count(personal_email)::int from public.employee_roster), 2, 'payroll:view sees personal_email in roster');

-- records:view vs records:edit
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is(pg_temp.visible('public.employees'), 2, 'records:view reads employees');
select is(pg_temp.visible('public.employee_personal'), 2, 'records:view reads employee_personal');
select is(pg_temp.visible('public.employee_sensitive'), 0, 'records:view cannot read employee_sensitive');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is(pg_temp.visible('public.employee_sensitive'), 2, 'records:edit reads employee_sensitive');
select is(pg_temp.visible('public.employee_drafts'), 1, 'records:edit reads drafts');

-- calendar:view: directory only.
select pg_temp.login('00000000-0000-0000-0000-0000000000a8');
select is(pg_temp.visible('public.employees'), 2, 'calendar:view reads employees');
select is(pg_temp.visible('public.employee_personal'), 0, 'calendar:view cannot read employee_personal');
select is(pg_temp.visible('public.exit_details'), 0, 'calendar:view cannot read exit_details');
select is(pg_temp.visible('public.employment_lifecycle_events'), 0, 'calendar:view cannot read lifecycle events');
select is((select count(personal_email)::int + count(exit_type)::int from public.employee_roster), 0,
  'calendar:view roster hides personal_email and exit data');

-- Checklists per kind; preboarding links need edit.
select pg_temp.login('00000000-0000-0000-0000-0000000000a9');
select is((select count(*)::int from public.employee_checklists where kind = 'onboarding'), 1, 'onboarding:view reads onboarding checklists');
select is((select count(*)::int from public.employee_checklists where kind = 'offboarding'), 0, 'onboarding:view cannot read offboarding checklists');
select is(pg_temp.visible('public.preboarding_links'), 0, 'onboarding:view reads no preboarding links');
select pg_temp.login('00000000-0000-0000-0000-0000000000aa');
select is(pg_temp.visible('public.preboarding_links'), 1, 'onboarding:edit reads preboarding links');
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select is(pg_temp.visible('public.employee_drafts'), 1, 'payroll:edit reads drafts');
select is(pg_temp.visible('public.employee_sensitive'), 0, 'payroll:edit cannot read employee_sensitive');

-- Suspended members lose everything.
select pg_temp.logout();
update public.memberships set status = 'suspended' where id = '20000000-0000-0000-0000-0000000000a6';
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is(pg_temp.visible('public.employees') + pg_temp.visible('public.employee_sensitive'), 0,
  'suspended member reads no people data');

select * from finish();
rollback;

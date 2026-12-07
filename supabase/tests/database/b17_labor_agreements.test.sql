-- B17 part B: labor agreements. Seed (LCT default), RLS, RPC matrix and validation, assignment
-- precedence (parity cases R1-R5 of docs/B17-DESIGN.md §6), days off with agreements (A1-A3),
-- replaced B13 RPCs and audit. Fixtures use 2099 dates.
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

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

-- a1 owner, a2 absences:edit, a3 absences:view, a4 payroll:edit, a5 records:edit, a6 calendar:view,
-- a7 records:view, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ae-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'av-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'pe-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 're-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', 'cv-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a7', 'rv-' || current_setting('test.run') || '@la-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@la-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'la-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'la-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a6', 'member'),
  ('20000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a7', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'absences', 'edit'),
  ('20000000-0000-0000-0000-0000000000a3', 'absences', 'view'),
  ('20000000-0000-0000-0000-0000000000a4', 'payroll', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a6', 'calendar', 'view'),
  ('20000000-0000-0000-0000-0000000000a7', 'records', 'view');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Administración'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Depósito'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Ops');

insert into public.locations (id, organization_id, country, city) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Argentina', 'Planta'),
  ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Argentina', 'Otra');

-- e1 Administración @ Planta, e2 Depósito @ Planta, e3 Depósito without location, b1 other org.
insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, location_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 1, 'Ana', 'Uno', '40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '2010-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 2, 'Beto', 'Dos', '40000000-0000-0000-0000-0000000000a2', '30000000-0000-0000-0000-0000000000a1', '2010-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 3, 'Ceci', 'Tres', '40000000-0000-0000-0000-0000000000a2', null, '2010-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Dani', 'Otra', '40000000-0000-0000-0000-0000000000b1', '30000000-0000-0000-0000-0000000000b1', '2010-03-01', 'active');

insert into public.holidays (id, country_code, subdivision_code, on_date, key, kind, category, name_es, name_en, status, source, source_ref) values
  ('70000000-0000-0000-0000-000000000001', 'AR', null, '2099-03-02', '2099-l-national', 'holiday', 'fixed', 'Nacional', 'National', 'confirmed', 'law', 'Test'),
  ('70000000-0000-0000-0000-000000000004', 'AR', null, '2099-03-05', '2099-l-bridge', 'non_working', 'tourist', 'Puente', 'Bridge', 'provisional', 'rule', null);

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

create or replace function pg_temp.lct(org uuid) returns uuid language sql security definer as $$
  select id from public.labor_agreements where organization_id = org and template_key = 'ar_lct';
$$;

create or replace function pg_temp.agr(emp text, on_date date) returns text language sql security definer as $$
  select coalesce((select name from public.labor_agreements
                   where id = private.employee_agreement('10000000-0000-0000-0000-000000000001', emp::uuid, on_date)), '-');
$$;

create or replace function pg_temp.emp_off(p_org uuid, p_emp uuid, p_from date, p_to date) returns text language sql security definer as $$
  select coalesce(string_agg(to_char(on_date, 'MM-DD') || ':' || kind || ':' || scope, ',' order by on_date), '')
  from private.employee_days_off(p_org, p_emp, p_from, p_to);
$$;

create or replace function pg_temp.tiers() returns jsonb language sql as $$
  select '[{"minYears":0,"days":14,"unit":"calendar"},{"minYears":15,"days":25,"unit":"business"}]'::jsonb;
$$;

select plan(74);

-- ---------------------------------------------------------------- structure and seed
select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
  where oid in ('public.labor_agreements'::regclass, 'public.labor_agreement_days'::regclass,
                'public.employee_labor_agreements'::regclass, 'public.labor_agreement_defaults'::regclass)),
  'the four tables have forced RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public'
  and tablename in ('labor_agreements', 'labor_agreement_days', 'employee_labor_agreements', 'labor_agreement_defaults')
  and cmd <> 'SELECT'), 0, 'only select policies');
select is((select count(*)::int from public.labor_agreements where organization_id = '10000000-0000-0000-0000-000000000001' and kind = 'law'), 1,
  'a new company gets exactly one law agreement');
select is((select tiers from public.labor_agreements where id = pg_temp.lct('10000000-0000-0000-0000-000000000001')),
  '[{"minYears":0,"days":14,"unit":"calendar"},{"minYears":5,"days":21,"unit":"calendar"},{"minYears":10,"days":28,"unit":"calendar"},{"minYears":20,"days":35,"unit":"calendar"}]'::jsonb,
  'LCT tiers 14/21/28/35 calendar days');
select ok((select notice_days = 30 and window_start = '10-01' and window_end = '04-30' and expiry_month_day = '05-31'
  and carryover_max_ratio = 0.3333 and business_weekdays = '{1,2,3,4,5}' and seniority_cutoff = '12-31'
  and proportional_divisor = 20 and start_rule = 'monday' and min_fraction_days = 7 and expires
  from public.labor_agreements where id = pg_temp.lct('10000000-0000-0000-0000-000000000001')), 'LCT rules match the plan');
select is((select agreement_id from public.labor_agreement_defaults
  where organization_id = '10000000-0000-0000-0000-000000000001' and scope = 'organization'),
  pg_temp.lct('10000000-0000-0000-0000-000000000001'), 'the company default points to LCT');
select is((select count(*)::int from public.organizations o where not exists (
  select 1 from public.labor_agreement_defaults d where d.organization_id = o.id and d.scope = 'organization')), 0,
  'every company has a default agreement');
select ok(has_function_privilege('authenticated', 'private.can_read_labor_agreements(uuid)', 'execute'),
  'can_read_labor_agreements is executable by authenticated (policies)');
select ok(not has_function_privilege('authenticated', 'private.employee_agreement(uuid, uuid, date)', 'execute')
  and not has_function_privilege('anon', 'private.employee_agreement(uuid, uuid, date)', 'execute')
  and not has_function_privilege('authenticated', 'private.employee_days_off(uuid, uuid, date, date)', 'execute'),
  'employee_agreement / employee_days_off are not executable by end users');

-- ---------------------------------------------------------------- RLS
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.labor_agreements), 1, 'absences:view reads agreements');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.labor_agreement_defaults), 1, 'payroll:view(edit) reads defaults');
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select is((select count(*)::int from public.labor_agreements), 1, 'records:view reads agreements');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is((select count(*)::int from public.labor_agreements) + (select count(*)::int from public.labor_agreement_defaults)
  + (select count(*)::int from public.employee_labor_agreements), 0, 'calendar:view only reads no agreements');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.labor_agreements where organization_id = '10000000-0000-0000-0000-000000000001'), 0,
  'another company reads none');
select pg_temp.logout();

-- ---------------------------------------------------------------- upsert_labor_agreement
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'X', 'tiers', pg_temp.tiers()), null)$$, '42501', null, 'payroll:edit cannot create agreements');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$select set_config('test.bank', (public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'Bancarios', 'kind', 'cct', 'code', '18/75', 'templateKey', 'ar_cct_18_75',
    'tiers', pg_temp.tiers(), 'nonWorkingDaysOff', true, 'notes', 'secret source'), null) ->> 'id'), true)$$,
  'absences:edit creates an agreement');
select lives_ok($$select set_config('test.uom', (public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'UOM', 'kind', 'cct', 'tiers', pg_temp.tiers()), null) ->> 'id'), true)$$, 'second agreement');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  '{"name":"T","tiers":[{"minYears":1,"days":14,"unit":"calendar"}]}', null)$$, '22023', null, 'tiers must start at 0');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  '{"name":"T","tiers":[{"minYears":0,"days":14,"unit":"calendar"},{"minYears":10,"days":21,"unit":"calendar"},{"minYears":5,"days":28,"unit":"calendar"}]}', null)$$,
  '22023', null, 'unordered tiers rejected');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  '{"name":"T","tiers":[{"minYears":0,"days":14,"unit":"calendar"},{"minYears":0,"days":21,"unit":"calendar"}]}', null)$$,
  '22023', null, 'repeated tiers rejected');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'T', 'tiers', (select jsonb_agg(jsonb_build_object('minYears', g, 'days', 14, 'unit', 'calendar')) from generate_series(0, 10) g)), null)$$,
  '22023', null, 'more than 10 tiers rejected');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  '{"name":"T","tiers":[{"minYears":0,"days":14.3,"unit":"calendar"}]}', null)$$, '22023', null, 'days not multiple of 0.5 rejected');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  '{"name":"T","tiers":[{"minYears":0,"days":14,"unit":"weeks"}]}', null)$$, '22023', null, 'invalid unit rejected');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'T', 'tiers', pg_temp.tiers(), 'notes', repeat('x', 20000)), null)$$, '22023', null, 'huge jsonb rejected');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'T', 'tiers', pg_temp.tiers(), 'windowEnd', '02-30'), null)$$, '22023', null, '02-30 rejected');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'T', 'tiers', pg_temp.tiers(), 'expiryMonthDay', '02-29'), null)$$, '22023', null, '02-29 rejected');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'T', 'tiers', pg_temp.tiers(), 'bogus', 1), null)$$, '22023', null, 'unknown key rejected');
select lives_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', current_setting('test.uom')::uuid,
  '{"noticeDays": 45}', 1)$$, 'update with the current version');
select throws_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', current_setting('test.uom')::uuid,
  '{"noticeDays": 40}', 1)$$, 'P0001', 'stale_version', 'stale version');
select pg_temp.logout();
select ok((select bool_and(not (metadata::text like '%secret source%')) from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action like 'labor_agreement.%'), 'notes never reach audit_log');

-- ---------------------------------------------------------------- days
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.save_labor_agreement_days('10000000-0000-0000-0000-000000000001', current_setting('test.bank')::uuid, 2099,
  '[{"onDate":"2099-03-09","name":"Día del Bancario"}]'), 1, 'saves the agreement days of a year');
select is(public.save_labor_agreement_days('10000000-0000-0000-0000-000000000001', current_setting('test.bank')::uuid, 2099,
  '[{"onDate":"2099-03-10","name":"Día del Bancario"}]'), 1, 'saving again replaces the year');
select throws_ok($$select public.save_labor_agreement_days('10000000-0000-0000-0000-000000000001', current_setting('test.bank')::uuid, 2099,
  '[{"onDate":"2098-03-10","name":"X"}]')$$, '22023', null, 'a date of another year is rejected');
select throws_ok($$select public.save_labor_agreement_days('10000000-0000-0000-0000-000000000001', current_setting('test.bank')::uuid, 2099,
  (select jsonb_agg(jsonb_build_object('onDate', ('2099-01-01'::date + g)::text, 'name', 'D')) from generate_series(0, 20) g))$$,
  '22023', null, 'more than 20 days rejected');
select throws_ok($$select public.save_labor_agreement_days('10000000-0000-0000-0000-000000000001', pg_temp.lct('10000000-0000-0000-0000-000000000002'), 2099,
  '[]')$$, 'P0002', null, 'an agreement of another company is not found');
select pg_temp.logout();
select is((select string_agg(on_date::text, ',') from public.labor_agreement_days where agreement_id = current_setting('test.bank')::uuid),
  '2099-03-10', 'only the replaced date remains');

-- ---------------------------------------------------------------- defaults
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.set_labor_agreement_default('10000000-0000-0000-0000-000000000001', 'organization', null, null)$$,
  '22023', null, 'the company default cannot be removed');
select throws_ok($$select public.set_labor_agreement_default('10000000-0000-0000-0000-000000000001', 'location', '30000000-0000-0000-0000-0000000000b1', current_setting('test.uom')::uuid)$$,
  'P0002', null, 'a location of another company is rejected');
select throws_ok($$select public.set_labor_agreement_default('10000000-0000-0000-0000-000000000001', 'department', '40000000-0000-0000-0000-0000000000b1', current_setting('test.uom')::uuid)$$,
  'P0002', null, 'a department of another company is rejected');
select lives_ok($$select public.set_labor_agreement_default('10000000-0000-0000-0000-000000000001', 'location', '30000000-0000-0000-0000-0000000000a1', current_setting('test.uom')::uuid)$$,
  'location default (UOM at Planta)');
select lives_ok($$select public.set_labor_agreement_default('10000000-0000-0000-0000-000000000001', 'department', '40000000-0000-0000-0000-0000000000a1', pg_temp.lct('10000000-0000-0000-0000-000000000001'))$$,
  'department default (Administración keeps LCT)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.set_labor_agreement_default('10000000-0000-0000-0000-000000000001', 'location', '30000000-0000-0000-0000-0000000000a1', null)$$,
  '42501', null, 'records:edit cannot change defaults');
select pg_temp.logout();

-- R1-R3: department wins over location, location over company.
select is(pg_temp.agr('50000000-0000-0000-0000-0000000000a1', '2099-12-31'), 'Ley de Contrato de Trabajo (régimen general)', 'R1: department beats location');
select is(pg_temp.agr('50000000-0000-0000-0000-0000000000a2', '2099-12-31'), 'UOM', 'R2: location beats company');
select is(pg_temp.agr('50000000-0000-0000-0000-0000000000a3', '2099-12-31'), 'Ley de Contrato de Trabajo (régimen general)', 'R3: company default');

-- ---------------------------------------------------------------- assign
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.assign_labor_agreement('10000000-0000-0000-0000-000000000001',
  array['50000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000b1']::uuid[], current_setting('test.bank')::uuid, '2020-01-01')$$,
  'P0002', null, 'an employee of another company makes everything fail');
select pg_temp.logout();
select is((select count(*)::int from public.employee_labor_agreements where organization_id = '10000000-0000-0000-0000-000000000001'), 0,
  'no partial writes');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is(public.assign_labor_agreement('10000000-0000-0000-0000-000000000001',
  array['50000000-0000-0000-0000-0000000000a3']::uuid[], current_setting('test.bank')::uuid, '2020-01-01', 'Administrativo B'), 1,
  'records:edit assigns');
select is(public.assign_labor_agreement('10000000-0000-0000-0000-000000000001',
  array['50000000-0000-0000-0000-0000000000a3']::uuid[], null, current_date + 30), 1, 'null goes back to the default from a date');
select is(public.assign_labor_agreement('10000000-0000-0000-0000-000000000001',
  array['50000000-0000-0000-0000-0000000000a3']::uuid[], null, current_date + 30), 1, 'same date upserts');
select throws_ok($$select public.assign_labor_agreement('10000000-0000-0000-0000-000000000001',
  array['50000000-0000-0000-0000-0000000000a3']::uuid[], null, current_date + 400)$$, '22023', null, 'more than a year ahead rejected');
select throws_ok($$select public.assign_labor_agreement('10000000-0000-0000-0000-000000000001',
  (select array_agg(gen_random_uuid()) from generate_series(1, 501)), null, '2020-01-01')$$, '22023', null, 'more than 500 rejected');
select pg_temp.logout();
select is((select count(*)::int from public.employee_labor_agreements where employee_id = '50000000-0000-0000-0000-0000000000a3'), 2,
  'one row per effective date');
-- Move the "back to default" row to the 2099 fixtures (the RPC caps dates at today + 366).
update public.employee_labor_agreements set effective_from = '2099-03-08'
 where employee_id = '50000000-0000-0000-0000-0000000000a3' and agreement_id is null;
-- R4/R5: the assignment in force on the date wins; null returns to the default.
select is(pg_temp.agr('50000000-0000-0000-0000-0000000000a3', '2099-03-07'), 'Bancarios', 'R4: assignment in force on the date');
select is(pg_temp.agr('50000000-0000-0000-0000-0000000000a3', '2099-12-31'), 'Ley de Contrato de Trabajo (régimen general)', 'R5: null returns to the default');
select is(private.employee_agreement('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000b1', '2099-12-31'), null,
  'R6: an employee of another company resolves to null');

-- A1-A3: days off with agreements. e3 is Bancarios until 2099-03-07, then LCT. The company does
-- not observe non-working days.
update public.org_time_off_settings set observe_non_working = false where organization_id = '10000000-0000-0000-0000-000000000001';
select is(pg_temp.emp_off('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', '2099-03-01', '2099-03-07'),
  '03-02:holiday:national,03-05:non_working:national', 'A1: non_working_days_off=true observes the bridge even if the company does not');
select is(pg_temp.emp_off('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', '2099-03-01', '2099-03-31'),
  '03-02:holiday:national', 'A2: the Bank day only applies to people with that agreement');
update public.labor_agreement_days set on_date = '2099-03-06' where agreement_id = current_setting('test.bank')::uuid;
select is(pg_temp.emp_off('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', '2099-03-01', '2099-03-31'),
  '03-02:holiday:national,03-05:non_working:national,03-06:holiday:agreement',
  'A3: each date uses the agreement in force on that date');

-- ---------------------------------------------------------------- archive
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.archive_labor_agreement('10000000-0000-0000-0000-000000000001', current_setting('test.uom')::uuid, true)$$,
  'P0001', 'agreement_in_use', 'a default agreement is in use');
select throws_ok($$select public.archive_labor_agreement('10000000-0000-0000-0000-000000000001', current_setting('test.bank')::uuid, true)$$,
  'P0001', 'agreement_in_use', 'the current assignment of an active person blocks archiving');
select lives_ok($$select set_config('test.free', (public.upsert_labor_agreement('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'Libre', 'tiers', pg_temp.tiers()), null) ->> 'id'), true)$$, 'unused agreement');
select lives_ok($$select public.archive_labor_agreement('10000000-0000-0000-0000-000000000001', current_setting('test.free')::uuid, true)$$,
  'an unused agreement can be archived');
select throws_ok($$select public.assign_labor_agreement('10000000-0000-0000-0000-000000000001',
  array['50000000-0000-0000-0000-0000000000a1']::uuid[], current_setting('test.free')::uuid, '2020-01-01')$$, '22023', null,
  'an archived agreement cannot be assigned');
select throws_ok($$select public.set_labor_agreement_default('10000000-0000-0000-0000-000000000001', 'location', '30000000-0000-0000-0000-0000000000a1', current_setting('test.free')::uuid)$$,
  '22023', null, 'an archived agreement cannot be a default');
select pg_temp.logout();

-- ---------------------------------------------------------------- replaced B13 RPCs
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'add_absence_balance_adjustment'), 1, 'one single add_absence_balance_adjustment');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$select public.add_absence_balance_adjustment(p_org => '10000000-0000-0000-0000-000000000001',
  p_employee => '50000000-0000-0000-0000-0000000000a1', p_year => 2026, p_days => 5, p_reason => 'Saldo', p_kind => 'opening')$$,
  'accepts p_kind');
select throws_ok($$select public.add_absence_balance_adjustment('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 2026, 5, 'X', 'bogus')$$, '22023', null, 'unknown kind rejected');
select lives_ok($$select public.upsert_absence_type('10000000-0000-0000-0000-000000000001', null,
  '{"name":"Falta injustificada","countsAsWorked":false,"paid":false}')$$, 'upsert_absence_type accepts countsAsWorked');
select throws_ok($$select public.upsert_absence_type('10000000-0000-0000-0000-000000000001', null,
  '{"name":"X","selfServiceX":true}')$$, '22023', null, 'an unknown key still fails');
select pg_temp.logout();
select is((select kind from public.absence_balance_adjustments where employee_id = '50000000-0000-0000-0000-0000000000a1'), 'opening',
  'kind stored');
select ok((select not counts_as_worked from public.absence_types
  where organization_id = '10000000-0000-0000-0000-000000000001' and name = 'Falta injustificada'), 'counts_as_worked stored');
select ok((select bool_and(counts_as_worked) from public.absence_types
  where organization_id = '10000000-0000-0000-0000-000000000001' and key is not null), 'seeded types count as worked');
select is(pg_temp.audits('labor_agreement.assigned'), 3, 'one audit row per assigned person');

select * from finish();
rollback;

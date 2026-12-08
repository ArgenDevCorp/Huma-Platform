-- B17 part A: holidays. Global catalogs, location jurisdiction, company settings, own days,
-- exceptions, RPC permission matrix, audit and the SQL twins of applicableDaysOff (parity cases
-- of docs/B17-DESIGN.md, section 6). Fixtures use 2099 dates so they never collide with the seed.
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

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;

-- a1 owner, a2 absences:edit, a3 calendar:edit, a4 absences:view, a5 payroll:edit, a6 records:edit,
-- a7 member without modules, b1 owner org2, x1 not a member.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@hd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ae-' || current_setting('test.run') || '@hd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'ce-' || current_setting('test.run') || '@hd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'av-' || current_setting('test.run') || '@hd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'pe-' || current_setting('test.run') || '@hd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', 're-' || current_setting('test.run') || '@hd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a7', 'nm-' || current_setting('test.run') || '@hd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@hd-two.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'x1-' || current_setting('test.run') || '@hd-out.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug, country_code) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'hd-one-' || current_setting('test.run'), null),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'hd-two-' || current_setting('test.run'), 'CL');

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
  ('20000000-0000-0000-0000-0000000000a3', 'calendar', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'absences', 'view'),
  ('20000000-0000-0000-0000-0000000000a5', 'payroll', 'edit'),
  ('20000000-0000-0000-0000-0000000000a6', 'records', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');

-- Locations: Córdoba (AR-X, set by RPC later), CABA (alias), Mexico without accent, unknown.
insert into public.locations (id, organization_id, country, city) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Argentina', 'Córdoba'),
  ('30000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'argentina', 'CABA'),
  ('30000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'méxico', 'CDMX'),
  ('30000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', 'mexico', 'Monterrey'),
  ('30000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', 'Atlantis', 'X'),
  ('30000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-000000000001', 'Argentina', 'Archivada'),
  ('30000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Argentina', 'Rosario');
update public.locations set archived_at = now() where id = '30000000-0000-0000-0000-0000000000a6';

insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, location_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 1, 'Ana', 'Cba', '40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '2020-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 2, 'Beto', 'Caba', '40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a2', '2020-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 3, 'Ceci', 'Remota', '40000000-0000-0000-0000-0000000000a1', null, '2020-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Dani', 'Otra', '40000000-0000-0000-0000-0000000000b1', '30000000-0000-0000-0000-0000000000b1', '2020-03-01', 'active');

-- Catalog fixtures (2099): national holiday, AR-X holiday, AR-C holiday, national non-working,
-- the 2/4-style day with a holiday and a non-working on the same date.
insert into public.holidays (id, country_code, subdivision_code, on_date, key, kind, category, name_es, name_en, status, source, source_ref) values
  ('70000000-0000-0000-0000-000000000001', 'AR', null, '2099-03-02', '2099-t-national', 'holiday', 'fixed', 'Nacional', 'National', 'confirmed', 'law', 'Test'),
  ('70000000-0000-0000-0000-000000000002', 'AR', 'AR-X', '2099-03-03', '2099-t-cba', 'holiday', 'provincial', 'Córdoba', 'Córdoba', 'confirmed', 'provincial_law', 'Test'),
  ('70000000-0000-0000-0000-000000000003', 'AR', 'AR-C', '2099-03-04', '2099-t-caba', 'holiday', 'provincial', 'CABA', 'CABA', 'confirmed', 'provincial_law', 'Test'),
  ('70000000-0000-0000-0000-000000000004', 'AR', null, '2099-03-05', '2099-t-bridge', 'non_working', 'tourist', 'Puente', 'Bridge', 'provisional', 'rule', null),
  ('70000000-0000-0000-0000-000000000005', 'AR', null, '2099-03-06', '2099-t-malvinas', 'holiday', 'fixed', 'Malvinas', 'Malvinas', 'confirmed', 'law', 'Test'),
  ('70000000-0000-0000-0000-000000000006', 'AR', null, '2099-03-06', '2099-t-jueves', 'non_working', 'fixed', 'Jueves Santo', 'Holy Thursday', 'confirmed', 'law', 'Test');

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

create or replace function pg_temp.loc(id uuid) returns text language sql security definer as $$
  select coalesce(country_code, '-') || '/' || coalesce(subdivision_code, '-') from public.locations where locations.id = loc.id;
$$;

create or replace function pg_temp.off(p_org uuid, p_loc uuid) returns text language sql security definer as $$
  select coalesce(string_agg(to_char(on_date, 'MM-DD') || ':' || kind || ':' || scope, ',' order by on_date), '')
  from private.org_days_off(p_org, '2099-03-01', '2099-03-31', p_loc);
$$;

create or replace function pg_temp.emp_off(p_org uuid, p_emp uuid) returns text language sql security definer as $$
  select coalesce(string_agg(to_char(on_date, 'MM-DD') || ':' || kind || ':' || scope, ',' order by on_date), '')
  from private.employee_days_off(p_org, p_emp, '2099-03-01', '2099-03-31');
$$;

select plan(79);

-- ---------------------------------------------------------------- structure
select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
  where oid in ('public.holidays'::regclass, 'public.holiday_regions'::regclass, 'public.org_time_off_settings'::regclass,
                'public.org_holidays'::regclass, 'public.org_holiday_overrides'::regclass)),
  'the five tables have forced RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public'
  and tablename in ('holidays', 'holiday_regions', 'org_time_off_settings', 'org_holidays', 'org_holiday_overrides')
  and cmd <> 'SELECT'), 0, 'only select policies');
select is((select count(*)::int from public.holiday_regions where country_code = 'AR'), 24, '24 AR jurisdictions');
select ok(not has_table_privilege('authenticated', 'public.holidays', 'insert')
  and not has_table_privilege('authenticated', 'public.holidays', 'update')
  and not has_table_privilege('authenticated', 'public.holidays', 'delete')
  and not has_table_privilege('service_role', 'public.holidays', 'insert')
  and not has_table_privilege('service_role', 'public.holidays', 'update')
  and not has_table_privilege('service_role', 'public.holidays', 'delete'),
  'holidays: no write privileges for authenticated or service_role');
select ok(not has_table_privilege('authenticated', 'public.holiday_regions', 'insert')
  and not has_table_privilege('authenticated', 'public.holiday_regions', 'update')
  and not has_table_privilege('authenticated', 'public.holiday_regions', 'delete')
  and not has_table_privilege('service_role', 'public.holiday_regions', 'insert')
  and not has_table_privilege('service_role', 'public.holiday_regions', 'update')
  and not has_table_privilege('service_role', 'public.holiday_regions', 'delete'),
  'holiday_regions: no write privileges for authenticated or service_role');
select ok(not has_table_privilege('anon', 'public.holidays', 'select')
  and not has_table_privilege('anon', 'public.holiday_regions', 'select'), 'anon has no select on the catalogs');
select ok(not has_function_privilege('authenticated', 'private.org_days_off(uuid, date, date, uuid)', 'execute')
  and not has_function_privilege('anon', 'private.org_days_off(uuid, date, date, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.employee_days_off(uuid, uuid, date, date)', 'execute')
  and not has_function_privilege('anon', 'private.employee_days_off(uuid, uuid, date, date)', 'execute')
  and not exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                  where p.oid in ('private.org_days_off(uuid, date, date, uuid)'::regprocedure,
                                  'private.employee_days_off(uuid, uuid, date, date)'::regprocedure)
                    and a.grantee = 0),
  'days-off functions are not executable by authenticated, anon or PUBLIC');

-- ---------------------------------------------------------------- catalogs readable by members, not anon
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select ok((select count(*) from public.holidays where key like '2099-t-%') = 6, 'a member without modules reads holidays');
select is((select count(*)::int from public.holiday_regions), 24, 'a member without modules reads holiday_regions');
select pg_temp.as_anon();
select throws_ok($$select count(*) from public.holidays$$, '42501', null, 'anon cannot read holidays');
select pg_temp.logout();

-- ---------------------------------------------------------------- seed of settings
select is((select ledger_start_year::int from public.org_time_off_settings where organization_id = '10000000-0000-0000-0000-000000000001'),
  (select least(y, greatest(y - 1, (select min(extract(year from on_date))::int from public.holidays where country_code = 'AR')))
   from (select extract(year from private.org_today('10000000-0000-0000-0000-000000000001'))::int y) t),
  'a new organization gets ledger_start_year = year of org_today - 1, not before the catalog');
select is((select default_country_code from public.org_time_off_settings where organization_id = '10000000-0000-0000-0000-000000000001'),
  'AR', 'default country AR when the organization has none');
select is((select default_country_code from public.org_time_off_settings where organization_id = '10000000-0000-0000-0000-000000000002'),
  'CL', 'default country taken from organizations.country_code');
select is((select count(*)::int from public.organizations o
  where not exists (select 1 from public.org_time_off_settings s where s.organization_id = o.id)), 0,
  'every organization has its settings row');

-- ---------------------------------------------------------------- backfill aliases and trigger
select is(pg_temp.loc('30000000-0000-0000-0000-0000000000a1'), 'AR/-', 'Argentina -> AR');
select is(pg_temp.loc('30000000-0000-0000-0000-0000000000a2'), 'AR/AR-C', 'city CABA -> AR-C');
select is(pg_temp.loc('30000000-0000-0000-0000-0000000000a3'), 'MX/-', 'méxico -> MX');
select is(pg_temp.loc('30000000-0000-0000-0000-0000000000a4'), 'MX/-', 'mexico -> MX');
select is(pg_temp.loc('30000000-0000-0000-0000-0000000000a5'), '-/-', 'unknown country stays null');
select is(private.country_alias('  Perú '), 'PE', 'alias trims and lowercases');
select is(private.country_alias('Otro'), null, '"Otro" has no alias');
select set_config('test.rosario', private.resolve_location('10000000-0000-0000-0000-000000000001', 'Argentina', 'Rosario')::text, true);
select is(pg_temp.loc(current_setting('test.rosario')::uuid), 'AR/-', 'resolve_location creates the location with AR');
update public.locations set subdivision_code = 'AR-S' where id = current_setting('test.rosario')::uuid;
update public.locations set country = 'Chile' where id = current_setting('test.rosario')::uuid;
select is(pg_temp.loc(current_setting('test.rosario')::uuid), 'CL/-', 'changing the country text to Chile sets CL and clears the subdivision');
select throws_ok($$update public.locations set subdivision_code = 'AR-B' where id = current_setting('test.rosario')::uuid$$,
  '23514', null, 'a subdivision of another country is rejected by the check');
update public.locations set country = 'Argentina' where id = current_setting('test.rosario')::uuid;
update public.locations set subdivision_code = 'AR-S' where id = current_setting('test.rosario')::uuid;
update public.locations set country = 'Venezuela' where id = current_setting('test.rosario')::uuid;
select is(pg_temp.loc(current_setting('test.rosario')::uuid), 'AR/-',
  'an unrecognized country keeps the old country code but clears the subdivision');
update public.locations set subdivision_code = 'AR-S' where id = current_setting('test.rosario')::uuid;
update public.locations set country = 'argentina ' where id = current_setting('test.rosario')::uuid;
select is(pg_temp.loc(current_setting('test.rosario')::uuid), 'AR/AR-S',
  'retyping the same country keeps the subdivision');
-- service_role writes locations directly (scripts/seed-demo.ts): the trigger must not need grants.
set local role service_role;
insert into public.locations (organization_id, country, city)
values ('10000000-0000-0000-0000-000000000001', 'Argentina', 'Capital Federal (service)');
reset role;
select is((select country_code || '/' || coalesce(subdivision_code, '-') from public.locations
  where organization_id = '10000000-0000-0000-0000-000000000001' and city = 'Capital Federal (service)'),
  'AR/-', 'service_role can insert locations (the trigger fills the country)');

-- ---------------------------------------------------------------- set_location_region
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$select public.set_location_region('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a1', 'AR', 'AR-X')$$,
  '42501', null, 'records:edit cannot set the region');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select lives_ok($$select public.set_location_region('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a1', 'AR', 'AR-X')$$,
  'payroll:edit sets the region');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$select public.set_location_region('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a3', 'MX', null)$$,
  'absences:edit sets the region');
select throws_ok($$select public.set_location_region('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a1', 'AR', 'AR-ZZ')$$,
  '22023', null, 'an unknown subdivision is rejected');
select throws_ok($$select public.set_location_region('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a3', 'MX', 'AR-X')$$,
  '22023', null, 'a subdivision of another country is rejected');
select throws_ok($$select public.set_location_region('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000b1', 'AR', 'AR-S')$$,
  'P0002', null, 'a location of another company is not found');
select pg_temp.logout();
select is(pg_temp.loc('30000000-0000-0000-0000-0000000000a1'), 'AR/AR-X', 'region stored');
select is(pg_temp.audits('location.region_set'), 1, 'region change audited once (no-op changes are not audited)');

-- ---------------------------------------------------------------- settings RPC
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.save_org_time_off_settings('10000000-0000-0000-0000-000000000001', '{"defaultSubdivisionCode": "AR-B"}')$$,
  'calendar:edit saves settings');
select throws_ok($$select public.save_org_time_off_settings('10000000-0000-0000-0000-000000000001', '{"ledgerStartYear": 2026}')$$,
  '42501', null, 'ledgerStartYear with only calendar:edit is forbidden');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok(format($$select public.save_org_time_off_settings('10000000-0000-0000-0000-000000000001', '{"ledgerStartYear": %s}')$$,
  extract(year from private.org_today('10000000-0000-0000-0000-000000000001'))::int - 2), 'absences:edit sets ledgerStartYear');
select throws_ok(format($$select public.save_org_time_off_settings('10000000-0000-0000-0000-000000000001', '{"ledgerStartYear": %s}')$$,
  extract(year from private.org_today('10000000-0000-0000-0000-000000000001'))::int - 6), '22023', null, 'ledgerStartYear older than 5 years is rejected');
select throws_ok(format($$select public.save_org_time_off_settings('10000000-0000-0000-0000-000000000001', '{"ledgerStartYear": %s}')$$,
  extract(year from private.org_today('10000000-0000-0000-0000-000000000001'))::int + 1), '22023', null, 'a future ledgerStartYear is rejected');
select throws_ok($$select public.save_org_time_off_settings('10000000-0000-0000-0000-000000000001', '{"nope": 1}')$$,
  '22023', null, 'unknown key rejected');
select throws_ok($$select public.save_org_time_off_settings('10000000-0000-0000-0000-000000000001', '{"defaultSubdivisionCode": "CL-RM"}')$$,
  '22023', null, 'a subdivision of another country is rejected');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.save_org_time_off_settings('10000000-0000-0000-0000-000000000001', '{"observeNonWorking": false}')$$,
  '42501', null, 'absences:view cannot save settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.save_org_time_off_settings('10000000-0000-0000-0000-000000000001', '{"observeNonWorking": false}')$$,
  '42501', null, 'the owner of another company cannot save settings');
select pg_temp.logout();
select is(pg_temp.audits('time_off_settings.updated'), 2, 'settings changes audited');

-- ---------------------------------------------------------------- own days
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select set_config('test.oh1', public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2099-03-10", "name": "Día de la empresa", "kind": "holiday"}')::text, true)$$, 'calendar:edit creates an own day');
select lives_ok($$select public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2099-03-11", "name": "Patrono de Córdoba", "locationId": "30000000-0000-0000-0000-0000000000a1"}')$$,
  'own day for one location');
select throws_ok($$select public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2099-03-10", "name": "Otra"}')$$, 'P0001', 'holiday_exists', 'same date and location -> holiday_exists');
select throws_ok($$select public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2099-03-12", "name": "X", "locationId": "30000000-0000-0000-0000-0000000000b1"}')$$, '22023', null,
  'a location of another company is rejected');
select throws_ok($$select public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2099-03-12", "name": "X", "locationId": "30000000-0000-0000-0000-0000000000a6"}')$$, '22023', null,
  'an archived location is rejected');
select throws_ok(format($$select public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2099-03-12", "name": "%s"}')$$, repeat('x', 121)), '22023', null, 'a long name is rejected');
select throws_ok($$select public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2101-01-01", "name": "X"}')$$, '22023', null, 'a date out of range is rejected');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2099-03-12", "name": "X"}')$$, '42501', null, 'absences:view cannot create own days');
select pg_temp.logout();
-- Yearly cap: 300 days in 2098.
insert into public.org_holidays (organization_id, on_date, name)
select '10000000-0000-0000-0000-000000000001', '2098-01-01'::date + g, 'Cap ' || g from generate_series(0, 299) g;
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2098-12-31", "name": "One too many"}')$$, '22023', null, 'the yearly cap of 300 days works');
select lives_ok($$select public.delete_org_holiday('10000000-0000-0000-0000-000000000001', current_setting('test.oh1')::uuid)$$,
  'absences:edit deletes an own day');
select throws_ok($$select public.delete_org_holiday('10000000-0000-0000-0000-000000000001', current_setting('test.oh1')::uuid)$$,
  'P0002', null, 'deleting twice -> not found');
select lives_ok($$select public.upsert_org_holiday('10000000-0000-0000-0000-000000000001', null,
  '{"onDate": "2099-03-10", "name": "Día de la empresa", "kind": "holiday"}')$$, 'recreated');
select pg_temp.logout();
select is(pg_temp.audits('org_holiday.created'), 3, 'own day creations audited');
select is(pg_temp.audits('org_holiday.deleted'), 1, 'own day deletion audited');

-- ---------------------------------------------------------------- overrides
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.set_holiday_override('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000001', false)$$,
  '22023', null, 'a holiday cannot be deactivated');
select throws_ok($$select public.set_holiday_override('10000000-0000-0000-0000-000000000001', gen_random_uuid(), false)$$,
  'P0002', null, 'unknown holiday -> P0002');
select lives_ok($$select public.set_holiday_override('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000004', false)$$,
  'a non-working day accepts an exception');
select pg_temp.logout();
select is(pg_temp.off('10000000-0000-0000-0000-000000000001', null),
  '03-02:holiday:national,03-06:holiday:national,03-10:holiday:company',
  'the exception drops the bridge for the company');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok($$select public.set_holiday_override('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000004', null)$$,
  'null removes the exception');
select pg_temp.logout();
select is((select count(*)::int from public.org_holiday_overrides where organization_id = '10000000-0000-0000-0000-000000000001'), 0,
  'exception removed');
select is(pg_temp.audits('holiday_override.set'), 2, 'exceptions audited');

-- ---------------------------------------------------------------- isolation
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.org_holidays where organization_id = '10000000-0000-0000-0000-000000000001'), 0,
  'another company does not see own days');
select is((select count(*)::int from public.org_time_off_settings where organization_id = '10000000-0000-0000-0000-000000000001'), 0,
  'another company does not see the settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is((select count(*)::int from public.org_holidays) + (select count(*)::int from public.org_time_off_settings)
  + (select count(*)::int from public.org_holiday_overrides), 0, 'a non-member sees nothing');
select pg_temp.logout();

-- ---------------------------------------------------------------- parity cases (docs/B17-DESIGN.md §6)
-- Company default region is AR-B (set above).
select is(pg_temp.off('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a1'),
  '03-02:holiday:national,03-03:holiday:subdivision,03-05:non_working:national,03-06:holiday:national,03-10:holiday:company,03-11:non_working:company',
  'P1: Córdoba location gets AR-X, the bridge, its own location day; 2/4-style day is one holiday row');
select is(pg_temp.off('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a2'),
  '03-02:holiday:national,03-04:holiday:subdivision,03-05:non_working:national,03-06:holiday:national,03-10:holiday:company',
  'P2: CABA location gets AR-C and not AR-X nor the Córdoba location day');
select is(pg_temp.emp_off('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3'),
  '03-02:holiday:national,03-05:non_working:national,03-06:holiday:national,03-10:holiday:company',
  'P3: employee without location uses the company default (AR-B, no AR-B fixture)');
select is(pg_temp.off('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a3'),
  '03-10:holiday:company', 'P4: a location of a country without catalog only gets company days');
update public.org_time_off_settings set observe_non_working = false where organization_id = '10000000-0000-0000-0000-000000000001';
select is(pg_temp.off('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a2'),
  '03-02:holiday:national,03-04:holiday:subdivision,03-06:holiday:national,03-10:holiday:company',
  'P5: observe_non_working off drops the bridge (holidays stay)');
insert into public.org_holiday_overrides (organization_id, holiday_id, observed)
  values ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-000000000004', true);
select is(pg_temp.off('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000a2'),
  '03-02:holiday:national,03-04:holiday:subdivision,03-05:non_working:national,03-06:holiday:national,03-10:holiday:company',
  'P6: a per-date exception observes the bridge again');
select is(pg_temp.off('10000000-0000-0000-0000-000000000001', '30000000-0000-0000-0000-0000000000b1'), '',
  'P7: a location of another company returns no rows');
select is(pg_temp.emp_off('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000b1'), '',
  'P8: an employee of another company returns no rows');
select lives_ok($$select * from private.org_days_off('10000000-0000-0000-0000-000000000001', '2094-01-01', '2094-01-01'::date + 2199)$$,
  'a range of 2,200 days works');
select throws_ok($$select * from private.org_days_off('10000000-0000-0000-0000-000000000001', '2094-01-01', '2094-01-01'::date + 2200)$$,
  '22023', null, 'a range of 2,201 days is rejected');

select * from finish();
rollback;

-- B18 T7: private.coverage_off_days on top of B17 holidays and agreements
-- (docs/plan/B18-cobertura-equipo.md, decision 29). Week of Monday 2 March 2099 with test holidays.
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'ch-one-' || current_setting('test.run'));

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Planta');

-- Location in AR-B (Buenos Aires province); e1, e2 there; e3, e4 without location (company default AR).
insert into public.locations (id, organization_id, country, city) values
  ('30000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Argentina', 'La Plata');
update public.locations set country_code = 'AR', subdivision_code = 'AR-B' where id = '30000000-0000-0000-0000-0000000000a1';

insert into public.employees (id, organization_id, file_number, first_name, department_id, location_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 1, 'E1', '40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 2, 'E2', '40000000-0000-0000-0000-0000000000a1', '30000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 3, 'E3', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', 4, 'E4', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active');

insert into public.holidays (country_code, subdivision_code, on_date, key, kind, category, name_es, name_en, status, source, source_ref) values
  ('AR', null, '2099-03-02', '2099-t-national', 'holiday', 'fixed', 'Nacional', 'National', 'confirmed', 'law', 'Test'),
  ('AR', 'AR-B', '2099-03-03', '2099-t-province', 'holiday', 'fixed', 'Provincial', 'Provincial', 'confirmed', 'provincial_law', 'Test'),
  ('AR', null, '2099-03-08', '2099-t-sunday', 'holiday', 'fixed', 'Domingo', 'Sunday', 'confirmed', 'law', 'Test'),
  ('AR', null, '2099-03-06', '2099-t-bridge', 'non_working', 'tourist', 'Puente', 'Bridge', 'confirmed', 'rule', 'Test'),
  ('AR', null, '2099-03-04', '2099-t-both', 'holiday', 'fixed', 'Doble', 'Double', 'confirmed', 'law', 'Test');
insert into public.org_holidays (organization_id, on_date, name, kind) values
  ('10000000-0000-0000-0000-000000000001', '2099-03-05', 'Aniversario', 'non_working'),
  ('10000000-0000-0000-0000-000000000001', '2099-03-04', 'Doble empresa', 'non_working');
update public.org_time_off_settings set observe_non_working = false where organization_id = '10000000-0000-0000-0000-000000000001';

-- e4 works Monday to Saturday.
insert into public.labor_agreements (id, organization_id, kind, name, tiers, business_weekdays)
select '60000000-0000-0000-0000-000000000001', organization_id, kind, 'Seis días', tiers, '{1,2,3,4,5,6}'
from public.labor_agreements where organization_id = '10000000-0000-0000-0000-000000000001' limit 1;
insert into public.employee_labor_agreements (organization_id, employee_id, agreement_id, effective_from) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a4', '60000000-0000-0000-0000-000000000001', '2020-01-01');

create or replace function pg_temp.g(day date)
returns table (scheduled int, holiday_off int, available numeric, non_working text)
language sql as $$
  select scheduled, holiday_off, available, non_working
  from private.coverage_grid('10000000-0000-0000-0000-000000000001', day, day);
$$;
create or replace function pg_temp.off(e text, day date) returns text language sql as $$
  select string_agg(reason, ',') from private.coverage_off_days('10000000-0000-0000-0000-000000000001', day, day,
    array[('50000000-0000-0000-0000-0000000000' || e)::uuid]);
$$;

select plan(9);

select results_eq($$select non_working from pg_temp.g('2099-03-02')$$, $$values ('holiday'::text)$$,
  'national holiday for everyone: non_working holiday');
select results_eq($$select scheduled, holiday_off, available from pg_temp.g('2099-03-03')$$,
  $$values (4, 2, 2.0::numeric)$$, 'provincial holiday of one location lowers the percentage');
select is(pg_temp.off('a1', '2099-03-08'), 'rest', 'holiday on Sunday stays rest');
select is(pg_temp.off('a3', '2099-03-05'), 'org_day_off', 'company day off: org_day_off');
select results_eq($$select holiday_off, non_working from pg_temp.g('2099-03-05')$$, $$values (4, 'holiday'::text)$$,
  'company day off counts as a holiday');
select is(pg_temp.off('a1', '2099-03-06'), null, 'national non-working day with observe_non_working false does not count');
select is(pg_temp.off('a3', '2099-03-02'), 'holiday', 'employee without location: company default country');
select results_eq($$select scheduled from pg_temp.g('2099-03-07')$$, $$values (1)$$,
  'agreement with Saturday: scheduled > 0 that Saturday');
select is(pg_temp.off('a1', '2099-03-04'), 'holiday', 'at most one row per person and day when holiday and company day coincide');

select * from finish();
rollback;

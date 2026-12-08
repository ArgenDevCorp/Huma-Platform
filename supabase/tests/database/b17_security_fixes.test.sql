-- B17 security fixes (20270115000000_b17_security_fixes.sql): request days with the period's tier,
-- balance inputs without dated not-worked absences, audit of agreement rules and days, assignment
-- caps and archived agreements, days off from the ledger start, ledger start of new companies.
begin;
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

-- h absences:edit, m member without modules (manager of e1 through employee_accounts).
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000b1700a1', 'h-' || current_setting('test.run') || '@b17s.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000b1700a2', 'm-' || current_setting('test.run') || '@b17s.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-00000b170001', 'B17S', 'b17s-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-00000b1700a1', '10000000-0000-0000-0000-00000b170001', '00000000-0000-0000-0000-00000b1700a1', 'member'),
  ('20000000-0000-0000-0000-00000b1700a2', '10000000-0000-0000-0000-00000b170001', '00000000-0000-0000-0000-00000b1700a2', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-00000b1700a1', 'absences', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-00000b170001', '10000000-0000-0000-0000-00000b170001', 'Ops');

-- em manager; e1 reports to em; e2 hired 2006-09-01 and e3 2011-09-01 (Bancarios parity).
insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, manager_id, hire_date, stage, contract_type) values
  ('50000000-0000-0000-0000-00000b1700f0', '10000000-0000-0000-0000-00000b170001', 1, 'Mara', 'Jefa', '40000000-0000-0000-0000-00000b170001', null, '2015-01-01', 'active', null),
  ('50000000-0000-0000-0000-00000b1700f1', '10000000-0000-0000-0000-00000b170001', 2, 'Eva', 'Uno', '40000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f0', '2020-01-01', 'active', 'fixed_term'),
  ('50000000-0000-0000-0000-00000b1700f2', '10000000-0000-0000-0000-00000b170001', 3, 'Leo', 'Dos', '40000000-0000-0000-0000-00000b170001', null, '2006-09-01', 'active', null),
  ('50000000-0000-0000-0000-00000b1700f3', '10000000-0000-0000-0000-00000b170001', 4, 'Ceci', 'Tres', '40000000-0000-0000-0000-00000b170001', null, '2011-09-01', 'active', null);
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f0', '00000000-0000-0000-0000-00000b1700a2', 'portal_invitation');

select * from no_plan();

-- ---------------------------------------------------------------- 1. request days (Bancarios 18/75)
insert into public.labor_agreements (id, organization_id, kind, name, template_key, tiers, non_working_days_off) values
  ('60000000-0000-0000-0000-00000b170001', '10000000-0000-0000-0000-00000b170001', 'cct', 'Bancarios', 'ar_cct_18_75',
   '[{"minYears":0,"days":14,"unit":"calendar"},{"minYears":5,"days":21,"unit":"calendar"},{"minYears":10,"days":28,"unit":"calendar"},{"minYears":15,"days":25,"unit":"business"},{"minYears":20,"days":35,"unit":"calendar"}]',
   true);
update public.labor_agreement_defaults set agreement_id = '60000000-0000-0000-0000-00000b170001'
where organization_id = '10000000-0000-0000-0000-00000b170001' and scope = 'organization';

select is(private.absence_request_days('10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f2',
  '2026-03-02', '2026-03-08', 'none'), 7::numeric,
  '20 years at December 31 (15 at the start): calendar days, like the ledger');
select is(private.absence_request_days('10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f3',
  '2026-03-02', '2026-03-08', 'none'), 5::numeric,
  '15 years at December 31 (14 at the start): business days, like the ledger');

-- ---------------------------------------------------------------- 2. balance inputs for the manager
-- Fixed start year, whatever the trigger gave the company.
update public.org_time_off_settings set ledger_start_year = 2026 where organization_id = '10000000-0000-0000-0000-00000b170001';
insert into public.absence_types (id, organization_id, name, counts_against_balance, counts_as_worked) values
  ('70000000-0000-0000-0000-00000b170001', '10000000-0000-0000-0000-00000b170001', 'Vacaciones B17S', true, true),
  ('70000000-0000-0000-0000-00000b170002', '10000000-0000-0000-0000-00000b170001', 'Suspensión disciplinaria', false, false);
insert into public.absences (id, organization_id, employee_id, type_id, start_on, end_on, half_day) values
  ('80000000-0000-0000-0000-00000b170001', '10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f1',
   '70000000-0000-0000-0000-00000b170001', '2026-02-02', '2026-02-06', 'none'),
  ('80000000-0000-0000-0000-00000b170002', '10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f1',
   '70000000-0000-0000-0000-00000b170002', '2026-04-13', '2026-04-15', 'end'),
  -- Saturday and Sunday: kept per weekday (the agreement's weekdays decide in the ledger).
  ('80000000-0000-0000-0000-00000b170003', '10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f1',
   '70000000-0000-0000-0000-00000b170002', '2026-05-09', '2026-05-10', 'none');
insert into public.absence_balance_adjustments (organization_id, employee_id, year, days, reason, kind) values
  ('10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f1', 2026, -3, 'Sanción', 'correction'),
  ('10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f1', 2026, 2, 'Saldo anterior', 'opening');

select pg_temp.login('00000000-0000-0000-0000-00000b1700a2');
select lives_ok($$select set_config('test.inputs', public.vacation_balance_inputs('10000000-0000-0000-0000-00000b170001',
  '50000000-0000-0000-0000-00000b1700f1', 2026)::text, true)$$, 'the direct manager reads the balance inputs');
select is((select count(*)::int from public.absences where employee_id = '50000000-0000-0000-0000-00000b1700f1'), 0,
  'the manager cannot read the absences table (RLS absences:view)');
select pg_temp.logout();

select ok(not (current_setting('test.inputs')::jsonb ? 'contractType'), 'no contractType');
select is((select jsonb_agg(a ->> 'id') from jsonb_array_elements(current_setting('test.inputs')::jsonb -> 'absences') a),
  '["80000000-0000-0000-0000-00000b170001"]'::jsonb, 'only absences that count against the balance');
select ok(not (current_setting('test.inputs')::text like '%80000000-0000-0000-0000-00000b170002%')
  and not (current_setting('test.inputs')::text like '%2026-04-13%'), 'no dated suspension rows');
select is(current_setting('test.inputs')::jsonb -> 'nonWorked',
  '[{"year":2026,"weekday":1,"days":1},{"year":2026,"weekday":2,"days":1},{"year":2026,"weekday":3,"days":0.5},{"year":2026,"weekday":6,"days":1},{"year":2026,"weekday":7,"days":1}]'::jsonb,
  'not-worked days per year and ISO weekday, half days 0.5');
select is(current_setting('test.inputs')::jsonb -> 'adjustments', '[{"year":2026,"days":-1.0,"kind":"carryover"}]'::jsonb,
  'adjustments summed per year; an opening one marks the carry-over cut');

-- ---------------------------------------------------------------- 3. audit
select pg_temp.login('00000000-0000-0000-0000-00000b1700a1');
select lives_ok($$select public.upsert_labor_agreement('10000000-0000-0000-0000-00000b170001',
  '60000000-0000-0000-0000-00000b170001', '{"carryoverMaxRatio":1,"seniorityCutoff":"01-01","businessWeekdays":[1,2,3,4,5,6]}', 1)$$,
  'updates rules of the agreement');
select lives_ok($$select public.save_labor_agreement_days('10000000-0000-0000-0000-00000b170001',
  '60000000-0000-0000-0000-00000b170001', 2026, '[{"onDate":"2026-11-06","name":"Día del Bancario"}]')$$, 'days saved');
select lives_ok($$select public.save_labor_agreement_days('10000000-0000-0000-0000-00000b170001',
  '60000000-0000-0000-0000-00000b170001', 2026, '[{"onDate":"2026-09-21","name":"Otro día","kind":"non_working"}]')$$,
  'days replaced');
select pg_temp.logout();

select is((select (metadata -> 'before' ->> 'carryoverMaxRatio')::numeric || '/' || (metadata -> 'after' ->> 'carryoverMaxRatio')::numeric
             || ' ' || (metadata -> 'before' ->> 'seniorityCutoff') || '/' || (metadata -> 'after' ->> 'seniorityCutoff')
             || ' ' || (metadata -> 'after' ->> 'businessWeekdays')
           from public.audit_log where organization_id = '10000000-0000-0000-0000-00000b170001'
             and action = 'labor_agreement.updated' order by id desc limit 1),
  '0.3333/1.0000 12-31/01-01 [1, 2, 3, 4, 5, 6]', 'labor_agreement.updated carries the balance rules before and after');
select is((select (metadata -> 'before') || (metadata -> 'after')
           from public.audit_log where organization_id = '10000000-0000-0000-0000-00000b170001'
             and action = 'labor_agreement.days_saved' order by id desc limit 1),
  '[{"date":"2026-11-06","kind":"holiday","name":"Día del Bancario"},{"date":"2026-09-21","kind":"non_working","name":"Otro día"}]'::jsonb,
  'labor_agreement.days_saved carries the days before and after');

-- ---------------------------------------------------------------- 4. assignment caps and archived agreements
insert into public.employee_labor_agreements (organization_id, employee_id, agreement_id, effective_from)
select '10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f3', null, '2001-01-01'::date + g
from generate_series(0, 49) g;
insert into public.labor_agreements (id, organization_id, kind, name, tiers, archived_at) values
  ('60000000-0000-0000-0000-00000b170002', '10000000-0000-0000-0000-00000b170001', 'company', 'Archivado',
   '[{"minYears":0,"days":14,"unit":"calendar"}]', now());

select pg_temp.login('00000000-0000-0000-0000-00000b1700a1');
select throws_ok($$select public.assign_labor_agreement('10000000-0000-0000-0000-00000b170001',
  array['50000000-0000-0000-0000-00000b1700f3']::uuid[], null, '2026-12-01')$$, '22023', 'too many assignments',
  'a 51st assignment date of one person is rejected');
select lives_ok($$select public.assign_labor_agreement('10000000-0000-0000-0000-00000b170001',
  array['50000000-0000-0000-0000-00000b1700f3']::uuid[], null, '2001-01-01')$$, 'replacing an existing date still works');
select throws_ok($$select public.assign_labor_agreement('10000000-0000-0000-0000-00000b170001',
  array['50000000-0000-0000-0000-00000b1700f1']::uuid[], '60000000-0000-0000-0000-00000b170002', '2026-12-01')$$,
  '22023', 'invalid agreement', 'an archived agreement cannot be assigned');
select throws_ok($$select public.set_labor_agreement_default('10000000-0000-0000-0000-00000b170001', 'organization', null,
  '60000000-0000-0000-0000-00000b170002')$$, '22023', 'invalid agreement', 'an archived agreement cannot be a default');
select pg_temp.logout();

-- ---------------------------------------------------------------- 5. days off from January 1 of the ledger start
update public.org_time_off_settings set ledger_start_year = extract(year from private.org_today('10000000-0000-0000-0000-00000b170001'))::int - 5
where organization_id = '10000000-0000-0000-0000-00000b170001';
insert into public.org_holidays (organization_id, on_date, name, kind) values
  ('10000000-0000-0000-0000-00000b170001', make_date(extract(year from private.org_today('10000000-0000-0000-0000-00000b170001'))::int - 5, 1, 2),
   'Aniversario', 'holiday');
select ok((private.balance_inputs_for('10000000-0000-0000-0000-00000b170001', '50000000-0000-0000-0000-00000b1700f1') -> 'daysOff')::text
  like '%' || make_date(extract(year from private.org_today('10000000-0000-0000-0000-00000b170001'))::int - 5, 1, 2)::text || '%',
  'a company day off in the first ledger year (5 years back) is in daysOff');

-- ---------------------------------------------------------------- 6. new companies and the catalog
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-00000b170002', 'B17S new', 'b17s-new-' || current_setting('test.run'));
select is((select ledger_start_year::int from public.org_time_off_settings where organization_id = '10000000-0000-0000-0000-00000b170002'),
  (select least(y, greatest(y - 1, (select min(extract(year from on_date))::int from public.holidays where country_code = 'AR')))
   from (select extract(year from private.org_today('10000000-0000-0000-0000-00000b170002'))::int y) t),
  'a new company starts the ledger no earlier than the first catalog year');
select ok((select ledger_start_year::int from public.org_time_off_settings where organization_id = '10000000-0000-0000-0000-00000b170002')
  >= (select min(extract(year from on_date))::int from public.holidays where country_code = 'AR'),
  'the first ledger year has holidays in the catalog');

select * from finish();
rollback;

-- B17 T5b written by B14 (20270104002000_b14_holidays_balance.sql): business-day deadlines skip
-- national and company days off (not another company's), the request day count follows the
-- agreement unit, and vacation_balance_inputs carries the ledger keys without leaking others.
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000c1', 'h1-' || current_setting('test.run') || '@hb-one.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'hb-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'hb-two-' || current_setting('test.run'));
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Eng');
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Uno', 'e1@hb-one.com', '40000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Leo', 'Dos', 'e2@hb-one.com', '40000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation');

select * from no_plan();

-- 2027-07-09 (Friday) is a national holiday in AR.
select is(private.add_business_days('10000000-0000-0000-0000-000000000001', '2027-07-08', 1), '2027-07-12'::date,
  'a deadline that crosses a national holiday ends one business day later');
select is(private.add_business_days('10000000-0000-0000-0000-000000000001', '2027-07-05', 3), '2027-07-08'::date,
  'without holidays: plain business days');
insert into public.org_holidays (organization_id, on_date, name, kind) values
  ('10000000-0000-0000-0000-000000000001', '2027-07-07', 'Aniversario', 'holiday'),
  ('10000000-0000-0000-0000-000000000002', '2027-07-06', 'Ajeno', 'holiday');
select is(private.add_business_days('10000000-0000-0000-0000-000000000001', '2027-07-05', 3), '2027-07-12'::date,
  'a company day off is skipped too; another company''s is not');
select is(private.add_business_days('10000000-0000-0000-0000-000000000002', '2027-07-05', 3), '2027-07-12'::date,
  'the other company skips its own day off and the national holiday');

-- Day count: LCT tiers are calendar days; a business-day agreement skips weekends and days off.
select is(private.absence_request_days('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1',
  '2027-07-05', '2027-07-11', 'none'), 7::numeric, 'calendar days with the LCT agreement');
select is(private.absence_request_days('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1',
  '2027-07-05', '2027-07-11', 'end'), 6.5::numeric, 'half day counts 0.5');
update public.labor_agreements set tiers = '[{"minYears":0,"days":10,"unit":"business"}]'::jsonb
where organization_id = '10000000-0000-0000-0000-000000000001';
select is(private.absence_request_days('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1',
  '2027-07-05', '2027-07-11', 'none'), 3::numeric, 'business days skip the weekend, the company day and the holiday');

-- Balance inputs: ledger keys; never another person's.
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select ok(public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', 2027)
  ?& array['ledgerStartYear', 'agreements', 'daysOff', 'adjustments', 'pending', 'catalogYears', 'settings'],
  'balance inputs carry the ledger keys');
select is(jsonb_array_length(public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', 2027) -> 'agreements'),
  1, 'the agreement in force (default of the company)');
select ok(not (public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', 2027) -> 'agreements' -> 0 ? 'notes'),
  'agreements without notes');
select ok((public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', 2027) -> 'daysOff')::text like '%2027-07-07%',
  'days off include the company day');
select throws_ok($$select public.vacation_balance_inputs('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', 2027)$$,
  '42501', null, 'not another person of the company');
select throws_ok($$select public.vacation_balance_inputs('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000e1', 2027)$$,
  '42501', null, 'not through another company');

select * from finish();
rollback;

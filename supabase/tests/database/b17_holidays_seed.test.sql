-- B17 T4: Argentine holiday seed (20270104000100_holidays_seed_ar.sql, generated from
-- supabase/holidays/AR.json).
begin;

create extension if not exists pgtap with schema extensions;

select plan(8);

select ok(exists (select 1 from public.holidays where country_code = 'AR' and subdivision_code is null
  and on_date = '2026-11-09' and kind = 'holiday'), '2026-11-09 national holiday (DNU 1103/2026)');
select is((select string_agg(subdivision_code, ',' order by subdivision_code) from public.holidays
  where country_code = 'AR' and on_date = '2026-11-10'), 'AR-C,AR-X', '2026-11-10 only in AR-C and AR-X');
select is((select string_agg(subdivision_code, ',') from public.holidays
  where country_code = 'AR' and on_date = '2026-11-11'), 'AR-B', '2026-11-11 only in AR-B');
select is((select count(*)::int from public.holidays where country_code = 'AR'
  and on_date in ('2026-03-23', '2026-07-10', '2026-12-07') and kind = 'non_working' and category = 'tourist'), 3,
  'the 2026 bridges are tourist non-working days');
select is((select string_agg(kind::text, ',' order by kind) from public.holidays
  where country_code = 'AR' and on_date = '2026-04-02'), 'holiday,non_working', '2/4/2026: Malvinas and Holy Thursday');
select ok((select bool_and(status = 'provisional') from public.holidays
  where country_code = 'AR' and extract(year from on_date) in (2027, 2028)), '2027 and 2028 are provisional');
select is((select on_date from public.holidays where country_code = 'AR' and key = '2027-guemes'), '2027-06-21'::date,
  '2027 Güemes moved by rule');
select is((select count(*)::int from public.holidays where country_code = 'AR' and extract(year from on_date) = 2028), 17,
  '2028 is loaded by rule (horizon of the 2027 period)');

select * from finish();
rollback;

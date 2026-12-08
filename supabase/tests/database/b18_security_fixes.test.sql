-- B18 security fixes (20270116000000_b18_security_fixes.sql): the self-service notice is no
-- longer an oracle of a colleague's absences (portal disabled, past days, notice types, long
-- ranges, small areas, daily limit), writers only (records:edit, payroll:edit) do not see the
-- employee's own absences in the what-if, the what-if is rate limited, and the delete audit of a
-- key date keeps mode and areas.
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

-- a1 owner, a3 calendar:view, a4 records:edit, a7 payroll:edit, c1 portal (e1, area Tiny),
-- c3 portal (e3, area Big).
insert into auth.users (id, email, aud, role)
select ('00000000-0000-0000-0000-0000000000' || u)::uuid, u || '-' || current_setting('test.run') || '@sf18.com',
  'authenticated', 'authenticated'
from unnest(array['a1', 'a3', 'a4', 'a7', 'c1', 'c3', 'c5']) u;

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'sf18-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a7', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a3', 'calendar', 'view'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a7', 'payroll', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Tiny'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Big'),
  ('40000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'Ghost');

-- Tiny: Eva (e1, asks) and Pia (e2, sick). Big: e3 (asks) and five more.
insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, hire_date, stage)
select ('50000000-0000-0000-0000-0000000000' || x.k)::uuid, '10000000-0000-0000-0000-000000000001', x.n, x.f, 'Test',
  x.d::uuid, '2020-01-01', 'active'
from (values
  ('e1', 1, 'Eva', '40000000-0000-0000-0000-0000000000a1'),
  ('e2', 2, 'Pia', '40000000-0000-0000-0000-0000000000a1'),
  ('e3', 3, 'Bea', '40000000-0000-0000-0000-0000000000a2'),
  ('e4', 4, 'Ciro', '40000000-0000-0000-0000-0000000000a2'),
  ('e5', 5, 'Dino', '40000000-0000-0000-0000-0000000000a2'),
  ('e6', 6, 'Ema', '40000000-0000-0000-0000-0000000000a2'),
  ('e7', 7, 'Fede', '40000000-0000-0000-0000-0000000000a2'),
  ('e8', 8, 'Gala', '40000000-0000-0000-0000-0000000000a2'),
  ('f1', 9, 'Hugo', '40000000-0000-0000-0000-0000000000a3'),
  ('f2', 10, 'Ines', '40000000-0000-0000-0000-0000000000a3')) x (k, n, f, d);
-- Ghost: two active people (f1 asks, f2 sick) and three hires that start in 200 days.
insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, hire_date, stage)
select ('50000000-0000-0000-0000-0000000000' || x.k)::uuid, '10000000-0000-0000-0000-000000000001', x.n, 'Futuro',
  'Test', '40000000-0000-0000-0000-0000000000a3', current_date + 200, 'onboarding'
from (values ('f3', 11), ('f4', 12), ('f5', 13)) x (k, n);

insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000c3', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000c5', 'portal_invitation');

create or replace function pg_temp.type_id(k text) returns uuid language sql security definer as $$
  select id from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' and key = k;
$$;
-- k-th working day of the company (no rest, holiday or company day off) from today + 30.
create or replace function pg_temp.wd(k int) returns date language sql security definer as $$
  select d from (
    select g.d::date as d, row_number() over (order by g.d) as n
    from generate_series(current_date + 30, current_date + 90, interval '1 day') g (d)
    where not exists (select 1 from private.coverage_off_days('10000000-0000-0000-0000-000000000001',
                        current_date + 30, current_date + 90, null) o where o.day = g.d::date)
  ) x where n = k;
$$;
create or replace function pg_temp.notice(k text, s date, e date) returns jsonb language sql as $$
  select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', pg_temp.type_id(k), s, e);
$$;

-- Pia's sick leave on wd3..wd4 (a past one too, for the history checks).
insert into public.absences (organization_id, employee_id, type_id, start_on, end_on)
values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', pg_temp.type_id('sick'),
  pg_temp.wd(3), pg_temp.wd(4)),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', pg_temp.type_id('sick'),
  current_date - 3, current_date - 3),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000f2', pg_temp.type_id('sick'),
  pg_temp.wd(3), pg_temp.wd(3));

select plan(30);

-- ---------------------------------------------------------------- setup: rules
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1',
  '{"minAvailableCount":1,"weekdays":[1,2,3,4,5,6,7],"enabled":true}')$$, 'Tiny: at least 1 available');
select lives_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a2',
  '{"minAvailableCount":6,"weekdays":[1,2,3,4,5,6,7],"enabled":true}')$$, 'Big: at least 6 available');
select lives_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a3',
  '{"minAvailableCount":1,"weekdays":[1,2,3,4,5,6,7],"enabled":true}')$$, 'Ghost: at least 1 available');

-- ---------------------------------------------------------------- 1. notice: portal disabled
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select pg_temp.notice('vacation', pg_temp.wd(3), pg_temp.wd(3))$$, 'P0001', 'portal_disabled',
  'notice with self-service disabled: portal_disabled');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.save_absence_request_settings('10000000-0000-0000-0000-000000000001', '{"enabled":true}')$$,
  'self-service enabled');

-- ---------------------------------------------------------------- 1. notice: small area
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is((select bool_or((pg_temp.notice('vacation', pg_temp.wd(k), pg_temp.wd(k)) ->> 'belowMinimum')::boolean)
           from generate_series(1, 8) k), false,
  'two-person area: no single day reveals the colleague''s sick days');
select is((pg_temp.notice('vacation', pg_temp.wd(1), pg_temp.wd(8)) ->> 'belowMinimum')::boolean, false,
  'two-person area: a range covering the sick days is false too (no bisection)');
select is((pg_temp.notice('vacation', pg_temp.wd(3), pg_temp.wd(3)) ->> 'blocked')::boolean, false,
  'the rest of the notice still answers');

select pg_temp.login('00000000-0000-0000-0000-0000000000c5');
select is((pg_temp.notice('vacation', pg_temp.wd(3), pg_temp.wd(3)) ->> 'belowMinimum')::boolean, false,
  'people who have not started do not count towards the 5 (two real people: no oracle)');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');

-- ---------------------------------------------------------------- 1. notice: window and types
select throws_ok($$select pg_temp.notice('vacation', current_date - 3, current_date - 3)$$, '22023', null,
  'request type: past day (B14 window) is 22023');
select throws_ok($$select pg_temp.notice('vacation', current_date - 1, current_date + 5)$$, '22023', null,
  'request type: a range starting yesterday is 22023');
select throws_ok($$select pg_temp.notice('sick', pg_temp.wd(3), pg_temp.wd(3))$$, '22023', null,
  'notice-kind type (sick): 22023');
select throws_ok($$select pg_temp.notice('vacation', current_date + 40, current_date + 102)$$, '22023', null,
  'more than 62 days: 22023');
select lives_ok($$select pg_temp.notice('vacation', current_date + 40, current_date + 101)$$, '62 days: answers');
select pg_temp.logout();
update public.absence_types set min_notice_days = 15
where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'vacation';
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select pg_temp.notice('vacation', current_date + 10, current_date + 10)$$, '22023', null,
  'start before min_notice_days: 22023');
select lives_ok($$select pg_temp.notice('vacation', current_date + 15, current_date + 15)$$,
  'start at min_notice_days: answers');
select pg_temp.logout();
update public.absence_types set min_notice_days = 0
where organization_id = '10000000-0000-0000-0000-000000000001' and key = 'vacation';

-- ---------------------------------------------------------------- 1. notice: big enough area
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select is((pg_temp.notice('vacation', pg_temp.wd(2), pg_temp.wd(2)) ->> 'belowMinimum')::boolean, true,
  'area of 6 people: belowMinimum still warns');

-- ---------------------------------------------------------------- 1. notice: daily limit
select pg_temp.logout();
insert into private.rate_limits (bucket, window_start, hits)
values ('cov:notice:day:00000000-0000-0000-0000-0000000000c3',
  to_timestamp(floor(extract(epoch from now()) / 86400) * 86400), 300)
on conflict (bucket, window_start) do update set hits = 300;
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select throws_ok($$select pg_temp.notice('vacation', pg_temp.wd(2), pg_temp.wd(2))$$, 'P0001', 'rate_limited',
  'call 301 of the day is rate limited');

-- ---------------------------------------------------------------- 2. what-if for writers only
create or replace function pg_temp.check(s date, e date) returns jsonb language sql as $$
  select public.check_absence_coverage('10000000-0000-0000-0000-000000000001',
    '50000000-0000-0000-0000-0000000000e2', s, e);
$$;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from jsonb_array_elements(pg_temp.check(pg_temp.wd(1), pg_temp.wd(6)) -> 'days') d
           where d ->> 'own' = 'already_absent'), 2, 'calendar:view sees the employee''s absent days');

select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from jsonb_array_elements(pg_temp.check(current_date - 30, current_date + 90) -> 'days') d
           where d ->> 'own' = 'already_absent'), 0, 'records:edit: never already_absent');
select is((select count(*)::int from jsonb_array_elements(pg_temp.check(pg_temp.wd(1), pg_temp.wd(6)) -> 'days') d
           where d ->> 'own' not in ('working', 'rest', 'holiday')
              or (d ->> 'own' = 'working' and (d ->> 'after')::numeric <> (d ->> 'before')::numeric - 1)), 0,
  'records:edit: working days read as working, after = before - 1 (no per-person tell)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select is((select count(*)::int from jsonb_array_elements(pg_temp.check(pg_temp.wd(1), pg_temp.wd(6)) -> 'days') d
           where d ->> 'own' = 'already_absent'), 0, 'payroll:edit: never already_absent');

-- ---------------------------------------------------------------- 3. what-if rate limit
select pg_temp.logout();
insert into private.rate_limits (bucket, window_start, hits)
values ('cov:check:00000000-0000-0000-0000-0000000000a7',
  to_timestamp(floor(extract(epoch from now()) / 600) * 600), 300)
on conflict (bucket, window_start) do update set hits = 300;
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select throws_ok($$select pg_temp.check(pg_temp.wd(1), pg_temp.wd(1))$$, 'P0001', 'rate_limited',
  'check call 301 in 10 minutes is rate limited');

-- ---------------------------------------------------------------- 4. delete audit keeps mode and areas
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select set_config('test.bo', public.upsert_coverage_blackout('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'Cierre anual', 'note', 'nota', 'startOn', pg_temp.wd(10), 'endOn', pg_temp.wd(11),
    'mode', 'block_requests', 'departmentIds', '["40000000-0000-0000-0000-0000000000a1"]'::jsonb))::text, true)$$,
  'create a blocking key date for Tiny');
select lives_ok($$select public.delete_coverage_blackout('10000000-0000-0000-0000-000000000001', current_setting('test.bo')::uuid)$$,
  'delete it');
select pg_temp.logout();
select is((select metadata ->> 'mode' from public.audit_log where action = 'coverage_blackout.deleted'
           and target_id = current_setting('test.bo')), 'block_requests', 'deleted audit: mode');
select is((select metadata -> 'departmentIds' from public.audit_log where action = 'coverage_blackout.deleted'
           and target_id = current_setting('test.bo')), '["40000000-0000-0000-0000-0000000000a1"]'::jsonb,
  'deleted audit: departmentIds');
select ok((select not (metadata ? 'note') from public.audit_log where action = 'coverage_blackout.deleted'
           and target_id = current_setting('test.bo')), 'deleted audit: never the note');

-- ---------------------------------------------------------------- privileges
select ok(not has_function_privilege('authenticated',
    'private.coverage_absence_impact(uuid, uuid, date, date, public.absence_half_day, uuid, uuid, boolean)', 'execute')
  and not has_function_privilege('anon',
    'private.coverage_absence_impact(uuid, uuid, date, date, public.absence_half_day, uuid, uuid, boolean)', 'execute')
  and not exists (select 1 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
                  where n.nspname = 'private' and p.proname = 'coverage_absence_impact' and p.pronargs = 7),
  'impact: only the new signature, closed to authenticated and anon');
select ok(has_function_privilege('authenticated',
    'public.check_absence_coverage(uuid, uuid, date, date, public.absence_half_day, uuid, uuid)', 'execute')
  and not has_function_privilege('anon',
    'public.check_absence_coverage(uuid, uuid, date, date, public.absence_half_day, uuid, uuid)', 'execute'),
  'check_absence_coverage keeps its grants');

select * from finish();
rollback;

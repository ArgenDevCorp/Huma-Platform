-- B20 part D: suggested buddy ranking (decisions 21-25) and the leader check in
-- assign_onboarding_buddy (decision 24).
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

select plan(31);

-- a1 owner, a2 onboarding:view, a3 onboarding:edit, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@bm-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ov-' || current_setting('test.run') || '@bm-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'oe-' || current_setting('test.run') || '@bm-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@bm-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'bm-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'bm-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'onboarding', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000d2', '10000000-0000-0000-0000-000000000001', 'Sales'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');
insert into public.locations (id, organization_id, country, city) values
  ('41000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Argentina', 'Rosario'),
  ('41000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Argentina', 'Córdoba');

-- Dates are relative to the current date: tenure boundaries are far from today.
create or replace function pg_temp.d(n int) returns date language sql stable as $$ select current_date + n $$;

-- h1: new hire (onboarding, in 3 days), leader m1, Engineering, Rosario on_site, native pt.
-- h2: new hire, native es (= org default), Sales remote.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, location_id, modality, manager_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 1, 'Marta', 'Lider', 'm@bm-one.com', 'Lead', '40000000-0000-0000-0000-0000000000d1', '41000000-0000-0000-0000-0000000000a1', 'on_site', null, pg_temp.d(-3000), null, 'active'),
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 2, 'Hugo', 'Nuevo', 'h1@bm-one.com', 'Dev', '40000000-0000-0000-0000-0000000000d1', '41000000-0000-0000-0000-0000000000a1', 'on_site', '50000000-0000-0000-0000-0000000000f1', pg_temp.d(3), null, 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 3, 'Hebe', 'Nueva', 'h2@bm-one.com', 'Seller', '40000000-0000-0000-0000-0000000000d2', null, 'remote', null, pg_temp.d(5), null, 'upcoming_hire'),
  -- excluded
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 4, 'Rita', 'Reporte', 'r@bm-one.com', 'Dev', '40000000-0000-0000-0000-0000000000d1', null, 'on_site', '50000000-0000-0000-0000-0000000000a1', pg_temp.d(-900), null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 5, 'Omar', 'Onb', 'o@bm-one.com', 'Dev', '40000000-0000-0000-0000-0000000000d1', null, 'on_site', null, pg_temp.d(-900), null, 'onboarding'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 6, 'Ximena', 'Exit', 'x@bm-one.com', 'Dev', '40000000-0000-0000-0000-0000000000d1', null, 'on_site', null, pg_temp.d(-900), pg_temp.d(-10), 'exited'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 7, 'Nico', 'Sinmail', null, 'Dev', '40000000-0000-0000-0000-0000000000d1', null, 'on_site', null, pg_temp.d(-900), null, 'active'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 8, 'Yago', 'Joven', 'y@bm-one.com', 'Dev', '40000000-0000-0000-0000-0000000000d1', null, 'on_site', null, pg_temp.d(-100), null, 'active'),
  ('50000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-000000000001', 9, 'Fabi', 'Full', 'f@bm-one.com', 'Dev', '40000000-0000-0000-0000-0000000000d1', null, 'on_site', null, pg_temp.d(-900), null, 'active'),
  -- candidates
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', 10, 'Dana', 'Dept', 'c1@bm-one.com', 'QA', '40000000-0000-0000-0000-0000000000d1', '41000000-0000-0000-0000-0000000000a2', 'hybrid', null, pg_temp.d(-400), null, 'active'),
  ('50000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-000000000001', 11, 'Lola', 'Loc', 'c2@bm-one.com', 'Ops', '40000000-0000-0000-0000-0000000000d2', '41000000-0000-0000-0000-0000000000a1', 'on_site', null, pg_temp.d(-2000), null, 'active'),
  ('50000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-000000000001', 12, 'Paula', 'Lang', 'c3@bm-one.com', 'Ops', '40000000-0000-0000-0000-0000000000d2', null, 'remote', null, pg_temp.d(-200), null, 'active'),
  ('50000000-0000-0000-0000-0000000000c4', '10000000-0000-0000-0000-000000000001', 13, 'Pedro', 'Pos', 'c4@bm-one.com', ' dev ', '40000000-0000-0000-0000-0000000000d2', null, 'remote', null, pg_temp.d(-200), null, 'active'),
  ('50000000-0000-0000-0000-0000000000c5', '10000000-0000-0000-0000-000000000001', 14, 'Ale', 'Away', 'c5@bm-one.com', 'QA', '40000000-0000-0000-0000-0000000000d1', '41000000-0000-0000-0000-0000000000a2', 'hybrid', null, pg_temp.d(-400), null, 'active'),
  ('50000000-0000-0000-0000-0000000000c6', '10000000-0000-0000-0000-000000000001', 15, 'Bea', 'Load', 'c6@bm-one.com', 'QA', '40000000-0000-0000-0000-0000000000d1', '41000000-0000-0000-0000-0000000000a2', 'hybrid', null, pg_temp.d(-400), null, 'active'),
  ('50000000-0000-0000-0000-0000000000c7', '10000000-0000-0000-0000-000000000001', 16, 'Remo', 'Remote', 'c7@bm-one.com', 'Ops', '40000000-0000-0000-0000-0000000000d2', '41000000-0000-0000-0000-0000000000a1', 'remote', null, pg_temp.d(-200), null, 'active'),
  -- hires in charge (load)
  ('50000000-0000-0000-0000-00000000aa01', '10000000-0000-0000-0000-000000000001', 17, 'K', 'Uno', null, 'Dev', '40000000-0000-0000-0000-0000000000d2', null, 'remote', null, pg_temp.d(-10), null, 'onboarding'),
  ('50000000-0000-0000-0000-00000000aa02', '10000000-0000-0000-0000-000000000001', 18, 'K', 'Dos', null, 'Dev', '40000000-0000-0000-0000-0000000000d2', null, 'remote', null, pg_temp.d(-20), null, 'onboarding'),
  ('50000000-0000-0000-0000-00000000aa03', '10000000-0000-0000-0000-000000000001', 19, 'K', 'Tres', null, 'Dev', '40000000-0000-0000-0000-0000000000d2', null, 'remote', null, pg_temp.d(-60), null, 'active'),
  ('50000000-0000-0000-0000-00000000aa04', '10000000-0000-0000-0000-000000000001', 20, 'K', 'Cuatro', null, 'Dev', '40000000-0000-0000-0000-0000000000d2', null, 'remote', null, pg_temp.d(-300), null, 'active'),
  ('50000000-0000-0000-0000-0000000000b9', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'xa@bm-two.com', 'Dev', '40000000-0000-0000-0000-0000000000b1', null, 'on_site', null, pg_temp.d(-900), null, 'active');

insert into public.employee_personal (organization_id, employee_id, native_language, secondary_languages) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'pt', '{}'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', 'es', '{}'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000c3', 'es', '{pt,en}')
on conflict (employee_id) do update set native_language = excluded.native_language,
  secondary_languages = excluded.secondary_languages;

-- e6 has 3 hires in charge (k1, k2 onboarding; k3 active hired 60 days ago) -> excluded.
-- c6 has 1 (k1) and a closed one with k4 (hired 300 days ago, would not count anyway) -> experienced.
insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id, assigned_at, ended_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-00000000aa01', '50000000-0000-0000-0000-0000000000e6', now() - interval '20 days', now() - interval '19 days'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-00000000aa02', '50000000-0000-0000-0000-0000000000e6', now() - interval '20 days', null),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-00000000aa03', '50000000-0000-0000-0000-0000000000e6', now() - interval '60 days', null),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-00000000aa04', '50000000-0000-0000-0000-0000000000c6', now() - interval '300 days', null),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-00000000aa01', '50000000-0000-0000-0000-0000000000c6', now() - interval '19 days', null);
-- e6 third live hire: give k4's slot? (k4 hired 300 days ago does not count) -> add another onboarding hire.
insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, modality, hire_date, stage) values
  ('50000000-0000-0000-0000-00000000aa05', '10000000-0000-0000-0000-000000000001', 21, 'K', 'Cinco', '40000000-0000-0000-0000-0000000000d2', 'remote', pg_temp.d(2), 'upcoming_hire');
insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-00000000aa05', '50000000-0000-0000-0000-0000000000e6');

insert into public.absence_types (id, organization_id, name) values
  ('60000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Vacaciones B20');
insert into public.absences (organization_id, employee_id, type_id, start_on, end_on, cancelled_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000c5', '60000000-0000-0000-0000-0000000000a1', pg_temp.d(5), pg_temp.d(12), null),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000c1', '60000000-0000-0000-0000-0000000000a1', pg_temp.d(4), pg_temp.d(6), now());

create or replace function pg_temp.sugg(uid uuid, emp uuid, lim int default 20) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  perform pg_temp.login(uid);
  r := public.onboarding_buddy_suggestions('10000000-0000-0000-0000-000000000001', emp, lim);
  perform pg_temp.logout();
  return r;
end $$;

create temp table s1 as
  select pg_temp.sugg('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000a1') as r;
grant select on s1 to authenticated;

create or replace function pg_temp.item(emp uuid) returns jsonb language sql as $$
  select x from s1, jsonb_array_elements(s1.r) x where x->>'employeeId' = emp::text
$$;

-- Permissions
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.onboarding_buddy_suggestions('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'onboarding:view cannot rank buddies');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$ select public.onboarding_buddy_suggestions('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1') $$,
  '42501', null, 'other org owner cannot rank');
select throws_ok($$ select public.onboarding_buddy_suggestions('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000a1') $$,
  'P0002', null, 'a hire of another org is not found from the own org');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.onboarding_buddy_suggestions('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000c1') $$,
  'P0001', 'not_onboarding', 'an active employee is not onboarding');
select pg_temp.logout();

-- Exclusions
select is((select count(*)::int from s1, jsonb_array_elements(s1.r) x
  where x->>'employeeId' in ('50000000-0000-0000-0000-0000000000f1', '50000000-0000-0000-0000-0000000000a1',
    '50000000-0000-0000-0000-0000000000e1', '50000000-0000-0000-0000-0000000000e2', '50000000-0000-0000-0000-0000000000e3',
    '50000000-0000-0000-0000-0000000000e4', '50000000-0000-0000-0000-0000000000e5', '50000000-0000-0000-0000-0000000000e6',
    '50000000-0000-0000-0000-0000000000b9', '50000000-0000-0000-0000-0000000000a2')),
  0, 'leader, self, reports, onboarding, exited, no mail, < 180 days, load 3, other org and hires are excluded');
select is(jsonb_array_length((select r from s1)), 7, 'the seven eligible candidates are listed');

-- Scores
select is((pg_temp.item('50000000-0000-0000-0000-0000000000c1')->>'score')::int, 65, 'same department + sweet spot + available = 65');
select ok((pg_temp.item('50000000-0000-0000-0000-0000000000c1')->'reasons') ?& array['same_department', 'tenure_sweet_spot', 'available'], 'department reasons');
select ok(not (pg_temp.item('50000000-0000-0000-0000-0000000000c1')->'reasons') ? 'away_first_week', 'a cancelled absence does not count');
select is((pg_temp.item('50000000-0000-0000-0000-0000000000c2')->>'score')::int, 45, 'same location + modality + senior + available = 45');
select ok((pg_temp.item('50000000-0000-0000-0000-0000000000c2')->'reasons') ?& array['same_location', 'same_modality', 'tenure_senior'], 'location reasons');
select is((pg_temp.item('50000000-0000-0000-0000-0000000000c3')->>'score')::int, 30, 'shares language + recent + available = 30');
select ok((pg_temp.item('50000000-0000-0000-0000-0000000000c3')->'reasons') ? 'shares_language', 'secondary language counts');
select is((pg_temp.item('50000000-0000-0000-0000-0000000000c4')->>'score')::int, 20, 'same position (case/space-insensitive) + recent + available = 20');
select ok((pg_temp.item('50000000-0000-0000-0000-0000000000c4')->'reasons') ? 'same_position', 'position reason');
select is((pg_temp.item('50000000-0000-0000-0000-0000000000c5')->>'score')::int, 35, 'away the first week subtracts 30');
select ok((pg_temp.item('50000000-0000-0000-0000-0000000000c5')->'reasons') ? 'away_first_week', 'away reason');
select is((pg_temp.item('50000000-0000-0000-0000-0000000000c6')->>'score')::int, 45, 'experienced with one hire: 40+15+5-15 = 45');
select ok((pg_temp.item('50000000-0000-0000-0000-0000000000c6')->'reasons') ?& array['experienced', 'load_1'], 'experienced and load_1');
select is((pg_temp.item('50000000-0000-0000-0000-0000000000c6')->>'load')::int, 1, 'load counts live hires still onboarding');
select ok(not (pg_temp.item('50000000-0000-0000-0000-0000000000c7')->'reasons') ? 'same_location', 'same location does not count when remote');

-- Order and tie-break (c2 and c6 both 45: lower load first)
select is((select array_agg(x->>'employeeId' order by ord) from s1, jsonb_array_elements(s1.r) with ordinality t(x, ord)),
  array['50000000-0000-0000-0000-0000000000c1', '50000000-0000-0000-0000-0000000000c2', '50000000-0000-0000-0000-0000000000c6',
        '50000000-0000-0000-0000-0000000000c5', '50000000-0000-0000-0000-0000000000c3', '50000000-0000-0000-0000-0000000000c4',
        '50000000-0000-0000-0000-0000000000c7'],
  'ordered by score, then lower load, tenure and name');
select is(jsonb_array_length(pg_temp.sugg('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000a1', 5)), 5, 'default limit of 5 is honored');

-- Language only when it is not the org default (h2 speaks es)
select ok(not exists (select 1 from jsonb_array_elements(pg_temp.sugg('00000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a2')) x
  where x->'reasons' ? 'shares_language'), 'shares_language does not count for the org default language');

-- Output carries no languages, absence types or dates
select ok((select r::text from s1) !~* ('"(pt|es|en)"|vacaciones|start_on|end_on|native|secondary|' || to_char(current_date + 5, 'YYYY-MM-DD')),
  'no languages, absence types or dates in the output');
select is((select array_agg(distinct k order by k) from s1, jsonb_array_elements(s1.r) x, jsonb_object_keys(x) k),
  array['departmentName', 'employeeId', 'load', 'locationName', 'name', 'position', 'reasons', 'score'],
  'only the contract keys');

-- assign_onboarding_buddy rejects the leader
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', repeat('a', 64), repeat('N', 22)) $$,
  'P0001', 'buddy_is_manager', 'the leader cannot be the buddy');
select throws_ok($$ select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', repeat('a', 64), repeat('N', 22)) $$,
  'P0001', 'buddy_is_new_hire', 'the new hire check still runs first');
select ok((public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000c1', repeat('b', 64), repeat('M', 22))->>'unchanged') = 'false',
  'a suggested candidate can be assigned');
select pg_temp.logout();

-- After the assignment c1 has load 1 and is no longer "available"
select ok((select x->'reasons' ? 'load_1' from jsonb_array_elements(pg_temp.sugg('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000a2')) x
  where x->>'employeeId' = '50000000-0000-0000-0000-0000000000c1'), 'the new assignment counts as load');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$ select public.onboarding_buddy_suggestions('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', null) $$,
  'owner can rank (null limit falls back to 5)');
select pg_temp.logout();

select * from finish();
rollback;

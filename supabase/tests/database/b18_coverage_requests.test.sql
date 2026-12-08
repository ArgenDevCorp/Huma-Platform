-- B18 T6a: coverage with B14 requests (docs/plan/B18-cobertura-equipo.md, decision 30).
-- pending in the grid and the impact, coverage_for_request (approver or HR), the self-service
-- notice (no numbers, rate limited) and blackout_blocked on submit and update (wired by B14).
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

-- a1 owner, a2 absences:view, a3 calendar:view, a4 records:edit, c1 portal (e1), c2 portal (e2,
-- leader of e1 and e4), c4 portal (e4), c9 user without link nor membership, b1 owner org2.
insert into auth.users (id, email, aud, role)
select ('00000000-0000-0000-0000-0000000000' || u)::uuid, u || '-' || current_setting('test.run') || '@cq-one.com',
  'authenticated', 'authenticated'
from unnest(array['a1', 'a2', 'a3', 'a4', 'c1', 'c2', 'c4', 'c9', 'b1']) u;

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'cq-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'cq-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'absences', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'calendar', 'view'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering');

insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, manager_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Leo', 'Lider', 'leo-' || current_setting('test.run') || '@cq-one.com', 'Lead', '40000000-0000-0000-0000-0000000000a1', null, '2018-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Pide', 'eva-' || current_setting('test.run') || '@cq-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e2', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 4, 'Pia', 'Par', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e2', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 5, 'Sol', 'Solo', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e2', '2021-01-01', 'active');

insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000c2', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000c4', 'portal_invitation');

-- Extra types: one HR-only and one archived self-service type.
insert into public.absence_types (organization_id, key, name, color, self_service, archived_at) values
  ('10000000-0000-0000-0000-000000000001', 'hronly', 'Solo RRHH', '#888888', 'hr_only', null),
  ('10000000-0000-0000-0000-000000000001', 'old', 'Vieja', '#888888', 'request', now());

create or replace function pg_temp.type_id(k text) returns uuid language sql security definer as $$
  select id from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' and key = k;
$$;
-- k-th working day of the department (no rest, holiday or company day off) from today + 30.
create or replace function pg_temp.wd(k int) returns date language sql security definer as $$
  select d from (
    select g.d::date as d, row_number() over (order by g.d) as n
    from generate_series(current_date + 30, current_date + 90, interval '1 day') g (d)
    where not exists (select 1 from private.coverage_off_days('10000000-0000-0000-0000-000000000001',
                        current_date + 30, current_date + 90, null) o where o.day = g.d::date)
  ) x where n = k;
$$;
create or replace function pg_temp.req(k text, d date) returns jsonb language sql as $$
  select jsonb_build_object('typeId', pg_temp.type_id(k), 'startOn', d, 'endOn', d, 'halfDay', 'none',
    'notes', 'nota privada');
$$;
create or replace function pg_temp.req_id(e uuid, d date) returns uuid language sql security definer as $$
  select id from public.absence_requests where employee_id = e and start_on = d and status = 'pending';
$$;
create or replace function pg_temp.cell(j jsonb, pos int) returns numeric language sql as $$
  select (j -> 'groups' -> 0 -> 'cells' -> 0 ->> pos)::numeric;
$$;

select * from no_plan();

-- ---------------------------------------------------------------------------------------------
-- Setup: self-service on, a rule of 4 people every day, one pending request per peer.
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.save_absence_request_settings('10000000-0000-0000-0000-000000000001', '{"enabled":true}')$$,
  'self-service enabled');
select lives_ok($$select public.upsert_coverage_rule('10000000-0000-0000-0000-000000000001', '40000000-0000-0000-0000-0000000000a1',
  '{"minAvailableCount":4,"weekdays":[1,2,3,4,5,6,7],"enabled":true}')$$, 'rule: at least 4 available');

select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select lives_ok(format($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', %L)$$,
  pg_temp.req('vacation', pg_temp.wd(1))), 'e1 asks vacation on wd1');
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select lives_ok(format($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', %L)$$,
  pg_temp.req('vacation', pg_temp.wd(1))), 'e4 asks vacation on wd1');
select pg_temp.logout();
select is((select approver_employee_id from public.absence_request_assignments
           where request_id = pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1)) and ended_at is null),
  '50000000-0000-0000-0000-0000000000e2'::uuid, 'e2 is the open approver of e1''s request');

-- ---------------------------------------------------------------------------------------------
-- Grid: pending is informative and only for absences:view.
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(pg_temp.cell(public.coverage_by_day('10000000-0000-0000-0000-000000000001', pg_temp.wd(1), pg_temp.wd(1)), 5),
  2.0, 'absences:view sees 2 pending');
select is(pg_temp.cell(public.coverage_by_day('10000000-0000-0000-0000-000000000001', pg_temp.wd(1), pg_temp.wd(1)), 6),
  4.0, 'pending requests do not lower available');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(pg_temp.cell(public.coverage_by_day('10000000-0000-0000-0000-000000000001', pg_temp.wd(1), pg_temp.wd(1)), 5),
  0.0, 'calendar:view gets pending 0');

-- check_absence_coverage: pending for absences:view only.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((public.check_absence_coverage('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e5',
  pg_temp.wd(1), pg_temp.wd(1)) -> 'days' -> 0 ->> 'pending')::numeric, 2.0, 'impact pending with absences:view');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((public.check_absence_coverage('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e5',
  pg_temp.wd(1), pg_temp.wd(1)) -> 'days' -> 0 ->> 'pending')::numeric, 0.0, 'impact pending 0 with calendar:view');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((public.check_absence_coverage('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e5',
  pg_temp.wd(1), pg_temp.wd(1)) -> 'days' -> 0 ->> 'pending')::numeric, 0.0, 'impact pending 0 with records:edit');

-- ---------------------------------------------------------------------------------------------
-- coverage_for_request
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select is(public.coverage_for_request('10000000-0000-0000-0000-000000000001',
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))) -> 'days' -> 0 ->> 'breach',
  'caused', 'the open approver sees the impact of the request');
select is((public.coverage_for_request('10000000-0000-0000-0000-000000000001',
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))) -> 'days' -> 0 ->> 'pending')::numeric,
  1.0, 'approver: pending counts other people only (not the own request)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((public.coverage_for_request('10000000-0000-0000-0000-000000000001',
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))) -> 'days' -> 0 ->> 'pending')::numeric,
  1.0, 'absences:view: pending of others');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((public.coverage_for_request('10000000-0000-0000-0000-000000000001',
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))) -> 'days' -> 0 ->> 'pending')::numeric,
  0.0, 'records:edit: pending 0');
select throws_ok($$select public.coverage_for_request('10000000-0000-0000-0000-000000000001', gen_random_uuid())$$,
  'P0002', null, 'staff: unknown request is P0002');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$select public.coverage_for_request('10000000-0000-0000-0000-000000000001', %L)$$,
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))), '42501', null, 'calendar:view only: forbidden');
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select throws_ok(format($$select public.coverage_for_request('10000000-0000-0000-0000-000000000001', %L)$$,
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))), '42501', null, 'another employee: forbidden');
select throws_ok($$select public.coverage_for_request('10000000-0000-0000-0000-000000000001', gen_random_uuid())$$,
  '42501', null, 'employee without permission: unknown id is 42501 (does not confirm it exists)');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok(format($$select public.coverage_for_request('10000000-0000-0000-0000-000000000001', %L)$$,
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))), '42501', null, 'the requester is not the approver');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.coverage_for_request(null, null)$$, '42501', null, 'other company, all null: 42501');
select throws_ok(format($$select public.coverage_for_request('10000000-0000-0000-0000-000000000001', %L)$$,
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))), '42501', null, 'other company owner: 42501');

-- ---------------------------------------------------------------------------------------------
-- coverage_request_notice
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c9');
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', %L, %L, %L)$$,
  pg_temp.type_id('vacation'), pg_temp.wd(2), pg_temp.wd(2)), '42501', null, 'account without link: forbidden');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', %L, %L, %L)$$,
  pg_temp.type_id('vacation'), pg_temp.wd(2), pg_temp.wd(2)), '42501', null, 'owner without employee link: forbidden');
select lives_ok($$select public.upsert_coverage_blackout('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'Cierre anual', 'note', 'nota secreta', 'startOn', pg_temp.wd(5), 'endOn', pg_temp.wd(5),
    'mode', 'block_requests', 'departmentIds', '[]'::jsonb))$$, 'blocking key date on wd5');

select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is((select array_agg(k order by k) from jsonb_object_keys(public.coverage_request_notice(
  '10000000-0000-0000-0000-000000000001', pg_temp.type_id('vacation'), pg_temp.wd(2), pg_temp.wd(2))) k),
  array['belowMinimum', 'blackouts', 'blocked'], 'notice returns only blackouts, belowMinimum and blocked');
select is((public.coverage_request_notice('10000000-0000-0000-0000-000000000001', pg_temp.type_id('vacation'),
  pg_temp.wd(2), pg_temp.wd(2)) ->> 'belowMinimum')::boolean, false,
  'notice: area of 4 is below the k-anonymity threshold (5 scheduled), belowMinimum never true');
select is(public.coverage_request_notice('10000000-0000-0000-0000-000000000001', pg_temp.type_id('vacation'),
  pg_temp.wd(5), pg_temp.wd(5)) -> 'blackouts',
  jsonb_build_array(jsonb_build_object('name', 'Cierre anual', 'startOn', pg_temp.wd(5), 'endOn', pg_temp.wd(5),
    'mode', 'block_requests')), 'notice: key date without note nor id');
select is((public.coverage_request_notice('10000000-0000-0000-0000-000000000001', pg_temp.type_id('vacation'),
  pg_temp.wd(5), pg_temp.wd(5)) ->> 'blocked')::boolean, true, 'notice: blocked for vacation');
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', %L, %L, %L)$$,
  pg_temp.type_id('sick'), pg_temp.wd(5), pg_temp.wd(5)), '22023', null, 'notice: only request types (sick is 22023)');
select ok(public.coverage_request_notice('10000000-0000-0000-0000-000000000001', pg_temp.type_id('vacation'),
  pg_temp.wd(1), pg_temp.wd(5))::text !~ '(Pia|Sol|Leo|nota|[0-9]\.[0-9])', 'notice: no names, notes nor numbers');
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', %L, %L, %L)$$,
  pg_temp.type_id('hronly'), pg_temp.wd(2), pg_temp.wd(2)), '22023', null, 'hr_only type: 22023');
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', %L, %L, %L)$$,
  pg_temp.type_id('old'), pg_temp.wd(2), pg_temp.wd(2)), '22023', null, 'archived type: 22023');
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', %L, %L, %L)$$,
  pg_temp.type_id('vacation'), pg_temp.wd(2), pg_temp.wd(1)), '22023', null, 'reversed range: 22023');
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', %L, %L, %L)$$,
  pg_temp.type_id('vacation'), current_date - 30, current_date - 30), '22023', null,
  'past dates outside the request window: 22023 (no history oracle)');
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', %L, %L, %L)$$,
  pg_temp.type_id('vacation'), current_date + 400, current_date + 400), '22023', null,
  'start beyond a year: 22023');
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000002', %L, %L, %L)$$,
  pg_temp.type_id('vacation'), pg_temp.wd(2), pg_temp.wd(2)), '42501', null,
  'portal account of org one asking with another org id: forbidden');
select throws_ok(format($$select public.coverage_for_request('10000000-0000-0000-0000-000000000002', %L)$$,
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))), '42501', null,
  'requester with another org id: forbidden');

-- ---------------------------------------------------------------------------------------------
-- block_requests (B14 wiring)
-- ---------------------------------------------------------------------------------------------
select throws_ok(format($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', %L)$$,
  pg_temp.req('vacation', pg_temp.wd(5))), 'P0001', 'blackout_blocked', 'submit vacation on a blocking key date');
select throws_ok(format($$select public.update_absence_request('10000000-0000-0000-0000-000000000001', %L, %L, 1)$$,
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1)), pg_temp.req('vacation', pg_temp.wd(5))),
  'P0001', 'blackout_blocked', 'moving a pending request onto the key date');
select lives_ok(format($$select public.submit_absence_request('10000000-0000-0000-0000-000000000001', %L)$$,
  jsonb_build_object('typeId', pg_temp.type_id('sick'), 'startOn', current_date, 'endOn', current_date)),
  'a sick notice is never blocked');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok(format($$select public.create_absence('10000000-0000-0000-0000-000000000001', %L)$$,
  jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000e5', 'typeId', pg_temp.type_id('vacation'),
    'startOn', pg_temp.wd(5), 'endOn', pg_temp.wd(5))), 'HR is never blocked');

-- ---------------------------------------------------------------------------------------------
-- Closed assignment and rate limit
-- ---------------------------------------------------------------------------------------------
select pg_temp.logout();
update public.absence_request_assignments set ended_at = now()
where request_id = pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1)) and ended_at is null;
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok(format($$select public.coverage_for_request('10000000-0000-0000-0000-000000000001', %L)$$,
  pg_temp.req_id('50000000-0000-0000-0000-0000000000e1', pg_temp.wd(1))), '42501', null,
  'approver of a closed assignment: forbidden');

select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
do $$
begin
  for i in 1..60 loop
    perform public.coverage_request_notice('10000000-0000-0000-0000-000000000001',
      pg_temp.type_id('vacation'),
      current_date + 40, current_date + 40);
  end loop;
end $$;
select throws_ok(format($$select public.coverage_request_notice('10000000-0000-0000-0000-000000000001', %L, %L, %L)$$,
  pg_temp.type_id('vacation'), pg_temp.wd(2), pg_temp.wd(2)), 'P0001', 'rate_limited', 'call 61 in 10 minutes is rate limited');

select pg_temp.logout();
select ok(not has_function_privilege('authenticated', 'private.coverage_hide_pending(jsonb)', 'execute')
  and not has_function_privilege('anon', 'public.coverage_request_notice(uuid, uuid, date, date, public.absence_half_day)', 'execute')
  and not has_function_privilege('anon', 'public.coverage_for_request(uuid, uuid)', 'execute'),
  'privileges: private helper closed, public RPCs not for anon');

select * from finish();
rollback;

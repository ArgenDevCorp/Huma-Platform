-- B19 part B: employee_compensations. RLS payroll:edit, record/void RPCs, guard, reseal (service
-- role only, compare-and-swap), key_in_use and audit without amounts.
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

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

create or replace function pg_temp.env(v int, c text) returns text language sql as $$
  select 'v1.' || v || '.AAAAAAAAAAAAAAAA.' || repeat(c, 22);
$$;
create or replace function pg_temp.wk(c text) returns text language sql as $$
  select repeat('A', 16) || '.' || repeat(c, 64);
$$;
create or replace function pg_temp.entry(d date, amount text) returns jsonb language sql as $$
  select jsonb_build_object('effectiveOn', d, 'amount', amount, 'currency', 'ARS', 'period', 'monthly', 'reason', 'raise');
$$;

-- a1 owner, a2 payroll:view, a3 payroll:edit, a4 records:edit; b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@cp-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'pv-' || current_setting('test.run') || '@cp-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'pe-' || current_setting('test.run') || '@cp-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 're-' || current_setting('test.run') || '@cp-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@cp-two.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'cp-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'cp-two-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000003', 'Org Three', 'cp-three-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'payroll', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'payroll', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000003', 'Engineering');
insert into public.employees (id, organization_id, file_number, first_name, department_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', '40000000-0000-0000-0000-0000000000a1', '2020-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Ida', '40000000-0000-0000-0000-0000000000a1', '2020-01-01', '2024-01-01', 'exited'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', '40000000-0000-0000-0000-0000000000b1', '2020-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000003', 1, 'Zoe', '40000000-0000-0000-0000-0000000000c1', '2020-01-01', null, 'active');
insert into public.org_keys (organization_id, purpose, version, kek_id, wrapped_key) values
  ('10000000-0000-0000-0000-000000000001', 'data', 1, 'k1', pg_temp.wk('a'));
insert into public.employee_compensations (id, organization_id, employee_id, effective_from, amount, reason) values
  ('60000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1', '2021-01-01', pg_temp.env(1, 'B'), 'hire'),
  ('60000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000003', '50000000-0000-0000-0000-0000000000c1', '2021-01-01', pg_temp.env(1, 'C'), 'hire');

create or replace function pg_temp.today() returns date language sql as $$
  select private.org_today('10000000-0000-0000-0000-000000000001');
$$;

select plan(41);

-- record: service_role only (the Worker), actor explicit; the user's JWT goes through
-- authorize_compensation_write first.
create or replace function pg_temp.rec(actor text, emp text, id text, e jsonb) returns text language sql as $$
  select format('select public.record_compensation(%L, %L, %s, %L, %L)', '10000000-0000-0000-0000-000000000001',
    emp, coalesce(quote_literal(id), 'gen_random_uuid()'), e, actor);
$$;
select hasnt_function('public', 'record_compensation', array['uuid', 'uuid', 'uuid', 'jsonb', 'inet'],
  'the authenticated 5-argument signature is gone');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2021-01-01', pg_temp.env(1, 'A'))), '42501', null,
  'authenticated (payroll:edit) cannot call record_compensation directly');
select lives_ok($q$select public.authorize_compensation_write('10000000-0000-0000-0000-000000000001')$q$,
  'payroll:edit passes the gate');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($q$select public.authorize_compensation_write('10000000-0000-0000-0000-000000000001')$q$,
  '42501', null, 'payroll:view fails the gate');
select pg_temp.as_service();
select throws_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2021-01-01', pg_temp.env(1, 'A'))), '42501', null, 'actor with payroll:view cannot record');
select throws_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a4', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2021-01-01', pg_temp.env(1, 'A'))), '42501', null, 'actor with records:edit cannot record');
select throws_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000b1', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2021-01-01', pg_temp.env(1, 'A'))), '42501', null, 'owner of another org cannot record');
select throws_ok(format($q$select public.record_compensation('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e1', gen_random_uuid(), %L, null)$q$, pg_temp.entry('2021-01-01', pg_temp.env(1, 'A'))),
  '42501', null, 'without actor fails');
select throws_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000b1', null,
  pg_temp.entry('2021-01-01', pg_temp.env(1, 'A'))), 'P0002', null, 'employee of another org: P0002');
select throws_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2021-01-01', '1500000')), '22023', null, 'plaintext amount rejected');
select throws_like(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2021-01-01', pg_temp.env(999, 'A'))), '%unknown_key%', 'envelope of a key version that does not exist');
select throws_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2019-12-31', pg_temp.env(1, 'A'))), '22023', null, 'before hire fails');
select throws_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry(pg_temp.today() + 367, pg_temp.env(1, 'A'))), '22023', null, 'more than 366 days ahead fails');
select throws_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e2', null,
  pg_temp.entry('2024-01-02', pg_temp.env(1, 'A'))), '22023', null, 'after exit_date fails');
select lives_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1',
  '60000000-0000-0000-0000-0000000000a1', pg_temp.entry('2021-01-01', pg_temp.env(1, 'A'))), 'payroll:edit actor records');
select lives_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e1',
  '60000000-0000-0000-0000-0000000000a3', pg_temp.entry(pg_temp.today() + 30, pg_temp.env(1, 'D'))),
  'owner actor records a scheduled raise');
select throws_like(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2021-01-01', pg_temp.env(1, 'A'))),
  '%employee_compensations_one_per_day%', 'two live rows the same day: 23505 one_per_day');
select pg_temp.logout();
select ok((select recorded_by = '00000000-0000-0000-0000-0000000000a3' from public.employee_compensations
  where id = '60000000-0000-0000-0000-0000000000a1'), 'recorded_by is the actor');
select ok((select actor_user_id = '00000000-0000-0000-0000-0000000000a3' from public.audit_log
  where action = 'employee_compensation.recorded' and metadata ->> 'compensationId' = '60000000-0000-0000-0000-0000000000a1'),
  'the audit entry carries the actor');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');

-- RLS
select is((select count(*)::int from public.employee_compensations), 2, 'payroll:edit reads its org rows only');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.employee_compensations), 0, 'payroll:view reads 0 rows');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.employee_compensations), 0, 'records:edit reads 0 rows');

-- void
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.void_compensation('10000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-0000000000a1', '')$$, '22023', null, 'void without reason fails');
select lives_ok($$select public.void_compensation('10000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-0000000000a1', 'Typo')$$, 'void works');
select throws_like($$select public.void_compensation('10000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-0000000000a1', 'Again')$$, '%already_voided%', 'void twice: already_voided');
select throws_ok($$select public.void_compensation('10000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-0000000000b1', 'x')$$, 'P0002', null, 'row of another org: P0002');
select pg_temp.as_service();
select lives_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1',
  '60000000-0000-0000-0000-0000000000a2', pg_temp.entry('2021-01-01', pg_temp.env(1, 'E'))),
  'after voiding, the same day can be recorded again');
select pg_temp.logout();

-- guard
select throws_ok($$update public.employee_compensations set amount = 'v1.1.AAAAAAAAAAAAAAAA.ZZZZZZZZZZZZZZZZZZZZZZ' where id = '60000000-0000-0000-0000-0000000000a2'$$,
  '42501', null, 'direct amount update fails');
select throws_ok($$delete from public.employee_compensations where id = '60000000-0000-0000-0000-0000000000a2'$$,
  '42501', null, 'direct delete fails');
select throws_ok($$truncate public.employee_compensations$$, '42501', null, 'truncate fails');
select lives_ok($$delete from public.organizations where id = '10000000-0000-0000-0000-000000000003'$$,
  'org deletion cascades');

-- reseal
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.reseal_compensation_row('10000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-0000000000a2', 'x', 'v1.2.AAAAAAAAAAAAAAAA.EEEEEEEEEEEEEEEEEEEEEE', 'rotated')$$,
  '42501', null, 'authenticated cannot reseal');
select pg_temp.as_service();
select is(public.reseal_compensation_row('10000000-0000-0000-0000-000000000001',
  '60000000-0000-0000-0000-0000000000a2', 'stale', 'v1.2.AAAAAAAAAAAAAAAA.EEEEEEEEEEEEEEEEEEEEEE', 'rotated'), false,
  'stale p_expected returns false');
select pg_temp.logout();

-- keys: a retired key still used by an amount is in use
update public.org_keys set status = 'retired' where organization_id = '10000000-0000-0000-0000-000000000001';
insert into public.org_keys (organization_id, purpose, version, kek_id, wrapped_key) values
  ('10000000-0000-0000-0000-000000000001', 'data', 2, 'k1', pg_temp.wk('b'));
select pg_temp.as_service();
select throws_ok($$select public.delete_retired_org_key('10000000-0000-0000-0000-000000000001', 'data', 1)$$,
  '55006', null, 'key_in_use while an amount uses the version');
select ok(public.reseal_compensation_row('10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-0000000000a2',
  pg_temp.env(1, 'E'), pg_temp.env(2, 'E'), 'rotated')
  and public.reseal_compensation_row('10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-0000000000a1',
  pg_temp.env(1, 'A'), pg_temp.env(2, 'A'), 'rotated')
  and public.reseal_compensation_row('10000000-0000-0000-0000-000000000001', '60000000-0000-0000-0000-0000000000a3',
  pg_temp.env(1, 'D'), pg_temp.env(2, 'D'), 'rotated'), 'reseal with the right expected value works (even voided rows)');
select ok(public.delete_retired_org_key('10000000-0000-0000-0000-000000000001', 'data', 1), 'then the retired key is deleted');
select throws_like(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2022-01-01', pg_temp.env(1, 'F'))), '%unknown_key%',
  'an envelope sealed with the deleted key is rejected (rotation race)');
select lives_ok(pg_temp.rec('00000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000e1', null,
  pg_temp.entry('2022-01-01', pg_temp.env(2, 'F'))), 'the active key is accepted');
select pg_temp.logout();

-- audit and events
select ok((select count(*) > 0 and bool_and(not (metadata ? 'amount') and metadata::text !~ 'v1\.')
  from public.audit_log where action like 'employee_compensation.%'
    and organization_id = '10000000-0000-0000-0000-000000000001'), 'audit never carries the amount');
select is((select count(*)::int from public.audit_log where action = 'employee_compensation.recorded'
  and organization_id = '10000000-0000-0000-0000-000000000001'), 4, 'recorded audited');
select is((select count(*)::int from public.employment_lifecycle_events where employee_id = '50000000-0000-0000-0000-0000000000e1'), 0,
  'no lifecycle events written');

select * from finish();
rollback;

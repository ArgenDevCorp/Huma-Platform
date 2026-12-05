-- B13 part D: absences. Seeded types, RLS (absences:view only), writers (absences/records/payroll
-- edit), overlap exclusion, foreign types and proofs, minimal-visibility read and audit.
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

create or replace function pg_temp.put_object(path text, size bigint, mime text)
returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', path, jsonb_build_object('size', size, 'mimetype', mime));
$$;

-- a1 owner, a2 absences:view, a3 absences:edit, a4 records:edit, a5 home+calendar:view, a6 home:view only,
-- a7 payroll:edit, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@ab-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'av-' || current_setting('test.run') || '@ab-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'ae-' || current_setting('test.run') || '@ab-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 're-' || current_setting('test.run') || '@ab-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'hv-' || current_setting('test.run') || '@ab-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', 'np-' || current_setting('test.run') || '@ab-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a7', 'pe-' || current_setting('test.run') || '@ab-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@ab-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'ab-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'ab-two-' || current_setting('test.run'));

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
  ('20000000-0000-0000-0000-0000000000a2', 'absences', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'absences', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'home', 'view'),
  ('20000000-0000-0000-0000-0000000000a5', 'calendar', 'view'),
  ('20000000-0000-0000-0000-0000000000a6', 'home', 'view'),
  ('20000000-0000-0000-0000-0000000000a7', 'payroll', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Sales'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');

insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 1, 'Ana', 'Uno', '40000000-0000-0000-0000-0000000000a1', '2020-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 2, 'Beto', 'Dos', '40000000-0000-0000-0000-0000000000a2', '2021-03-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Carla', 'Tres', '40000000-0000-0000-0000-0000000000b1', '2022-03-01', 'active');

-- Record files: one of employee a2 (org1), one of employee b1 (org2).
insert into public.employee_files (id, organization_id, employee_id, name, category, source) values
  ('60000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', 'Other', 'other', 'record'),
  ('60000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1', 'Other', 'other', 'record');

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

create or replace function pg_temp.type_id(org uuid, k text) returns uuid language sql security definer as $$
  select id from public.absence_types where organization_id = org and key = k;
$$;

create or replace function pg_temp.payload(emp text, type_key text, s text, e text, extra jsonb default '{}')
returns jsonb language sql security definer as $$
  select jsonb_build_object('employeeId', emp,
    'typeId', (select id from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' and key = type_key),
    'startOn', s, 'endOn', e) || extra;
$$;

select plan(57);

-- ---------------------------------------------------------------- structure and seed
select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
  where oid in ('public.absence_types'::regclass, 'public.absences'::regclass, 'public.absence_balance_adjustments'::regclass)),
  'the three tables have forced RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public'
  and tablename in ('absence_types', 'absences', 'absence_balance_adjustments') and cmd <> 'SELECT'), 0,
  'only select policies');
select is((select string_agg(key, ',' order by sort_order) from public.absence_types
  where organization_id = '10000000-0000-0000-0000-000000000001'), 'vacation,sick,study,parental,moving,other',
  'a new organization gets the default types');
select is((select count(*)::int from public.absence_types
  where organization_id = '10000000-0000-0000-0000-000000000001' and counts_against_balance), 1,
  'only vacation counts against the balance by default');
select ok('absences' = any (private.matrix_modules()), 'absences is part of the permission matrix');

-- ---------------------------------------------------------------- create
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select set_config('test.x1', public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'sick', '2026-12-07', '2026-12-09',
    '{"notes": "Reposo"}'))::text, true)$$, 'absences:edit creates an absence');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select lives_ok($$select set_config('test.x2', public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a2', 'vacation', '2026-12-14', '2026-12-18',
    '{"halfDay": "end"}'))::text, true)$$, 'records:edit creates an absence');
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select lives_ok($$select set_config('test.x3', public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a2', 'study', '2026-12-21', '2026-12-21'))::text, true)$$,
  'payroll:edit creates an absence');
select is(pg_temp.audits('absence.created'), 3, 'each create is audited');
select pg_temp.logout();
select ok((select bool_and(not (metadata ? 'notes')) and bool_and(metadata::text not like '%Reposo%') from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action like 'absence%'),
  'audit metadata never carries notes');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'sick', '2026-11-01', '2026-11-01'))$$, '42501', null,
  'absences:view cannot create');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'sick', '2026-11-01', '2026-11-01'))$$, '42501', null,
  'home:view cannot create');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'sick', '2026-11-01', '2026-11-01'))$$, '42501', null,
  'owner of another org cannot create in org1');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000002',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'sick', '2026-11-01', '2026-11-01'))$$, 'P0002', null,
  'org1 employee and type are rejected from org2');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000002',
  jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000a1', 'typeId', pg_temp.type_id('10000000-0000-0000-0000-000000000002', 'sick'),
    'startOn', '2026-11-01'))$$, 'P0002', null, 'org1 employee is not found from org2');

-- ---------------------------------------------------------------- validation and overlap
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'vacation', '2026-12-09', '2026-12-10'))$$, 'P0001',
  'absence_overlap', 'an overlapping absence is rejected');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'vacation', '2026-12-10', '2026-12-01'))$$, '22023', null,
  'end before start is rejected');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'vacation', '2026-02-30', '2026-03-01'))$$, '22023', null,
  'impossible date is rejected');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'vacation', '2026-11-02', '2026-11-02', '{"halfDay": "both"}'))$$,
  '22023', null, 'both half days on a single day is rejected');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'vacation', '2026-11-02', '2026-11-02',
    jsonb_build_object('notes', repeat('x', 501))))$$, '22023', null, 'notes over 500 characters are rejected');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'vacation', '2026-11-02', '2026-11-02', '{"diagnosis": "x"}'))$$,
  '22023', null, 'unknown keys (no diagnosis field) are rejected');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000a1', 'typeId', pg_temp.type_id('10000000-0000-0000-0000-000000000002', 'sick'),
    'startOn', '2026-11-01'))$$, '22023', null, 'a type of another org is rejected');

-- ---------------------------------------------------------------- types
select lives_ok($$select set_config('test.t1', public.upsert_absence_type('10000000-0000-0000-0000-000000000001', null,
  '{"name": "Donación de sangre", "color": "#AA0000", "paid": true}')::text, true)$$, 'absences:edit creates a type');
select is((select color from public.absence_types where id = current_setting('test.t1')::uuid), '#aa0000', 'color normalized');
select lives_ok($$select public.archive_absence_type('10000000-0000-0000-0000-000000000001', current_setting('test.t1')::uuid)$$,
  'absences:edit archives a type');
select throws_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000a1', 'typeId', current_setting('test.t1'),
    'startOn', '2026-11-03'))$$, '22023', null, 'an archived type is rejected');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.upsert_absence_type('10000000-0000-0000-0000-000000000001', null, '{"name": "X"}')$$,
  '42501', null, 'records:edit cannot manage types');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.archive_absence_type('10000000-0000-0000-0000-000000000002', current_setting('test.t1')::uuid)$$,
  'P0002', null, 'a type of org1 cannot be archived from org2');

-- ---------------------------------------------------------------- update / cancel
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.update_absence('10000000-0000-0000-0000-000000000001', current_setting('test.x1')::uuid,
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'sick', '2026-12-07', '2026-12-10'), 1), 2,
  'update bumps the version');
select throws_ok($$select public.update_absence('10000000-0000-0000-0000-000000000001', current_setting('test.x1')::uuid,
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'sick', '2026-12-07', '2026-12-11'), 1)$$, 'P0001',
  'stale_version', 'a stale version is rejected');
select throws_ok($$select public.update_absence('10000000-0000-0000-0000-000000000001', current_setting('test.x1')::uuid,
  pg_temp.payload('50000000-0000-0000-0000-0000000000a2', 'sick', '2026-12-07', '2026-12-11'), 2)$$, '22023', null,
  'the employee cannot change');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.cancel_absence('10000000-0000-0000-0000-000000000002', current_setting('test.x1')::uuid)$$,
  'P0002', null, 'an org1 absence cannot be cancelled from org2');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.cancel_absence('10000000-0000-0000-0000-000000000001', current_setting('test.x1')::uuid)$$,
  '42501', null, 'absences:view cannot cancel');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select lives_ok($$select public.cancel_absence('10000000-0000-0000-0000-000000000001', current_setting('test.x1')::uuid)$$,
  'records:edit cancels an absence');
select throws_ok($$select public.cancel_absence('10000000-0000-0000-0000-000000000001', current_setting('test.x1')::uuid)$$,
  'P0001', 'invalid_transition', 'cancelling twice is rejected');
select lives_ok($$select public.create_absence('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('50000000-0000-0000-0000-0000000000a1', 'vacation', '2026-12-09', '2026-12-10'))$$,
  'the dates are free again after cancelling');
select is(pg_temp.audits('absence.updated') || '/' || pg_temp.audits('absence.cancelled'), '1/1',
  'update and cancel are audited');

-- ---------------------------------------------------------------- proof file
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a2/70000000-0000-0000-0000-0000000000a2',
  1234, 'application/pdf');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select set_config('test.p1', public.attach_absence_proof('10000000-0000-0000-0000-000000000001',
  current_setting('test.x2')::uuid, '{"id": "70000000-0000-0000-0000-0000000000a2", "originalName": "cert.pdf",
  "mimeType": "application/pdf", "sizeBytes": 1234, "sha256": "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa"}', 'Comprobante')::text, true)$$,
  'absences:edit attaches a proof');
select pg_temp.logout();
select is((select source::text || '/' || category from public.employee_files where id = current_setting('test.p1')::uuid),
  'absence/leave', 'the proof is a record file of the leave folder');
select is((select proof_file_id from public.absences where id = current_setting('test.x2')::uuid),
  current_setting('test.p1')::uuid, 'the absence points to its proof');
select throws_ok($$update public.absences set proof_file_id = '60000000-0000-0000-0000-0000000000a2'
  where id = current_setting('test.x1')::uuid$$, '23503', null, 'a proof of another employee is rejected by the FK');
select throws_ok($$update public.absences set proof_file_id = '60000000-0000-0000-0000-0000000000b1'
  where id = current_setting('test.x2')::uuid$$, '23503', null, 'a proof of another organization is rejected by the FK');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.attach_absence_proof('10000000-0000-0000-0000-000000000002',
  current_setting('test.x2')::uuid, '{"id": "70000000-0000-0000-0000-0000000000a3", "originalName": "x.pdf",
  "mimeType": "application/pdf", "sizeBytes": 1}', 'X')$$, 'P0002', null, 'an org1 absence is not found from org2');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.employee_files), 0, 'absences:view cannot read record files (proofs)');

-- ---------------------------------------------------------------- balance adjustments
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select lives_ok($$select public.add_absence_balance_adjustment('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 2026, 3.5, 'Saldo 2025')$$, 'payroll:edit adds an adjustment');
select throws_ok($$select public.add_absence_balance_adjustment('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 2026, 1, '  ')$$, '22023', null, 'the reason is mandatory');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.add_absence_balance_adjustment('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 2026, 1, 'X')$$, '42501', null, 'records:edit cannot adjust balances');
select is(pg_temp.audits('absence_balance.adjusted'), 1, 'the adjustment is audited');

-- ---------------------------------------------------------------- reads (RLS)
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.absences), 4, 'absences:view reads the absences');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.absences) + (select count(*)::int from public.absence_types)
  + (select count(*)::int from public.absence_balance_adjustments), 0, 'records:edit without absences:view reads nothing');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.absences), 0, 'owner of another org reads nothing of org1');
select pg_temp.as_anon();
select throws_ok($$select count(*) from public.absences$$, '42501', null, 'anon cannot read');

-- ---------------------------------------------------------------- minimal-visibility read
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is((select count(*)::int || '/' || count(type_key)::int from public.absences_in_range(
  '10000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31')), '3/0',
  'calendar:view sees who is absent but never the type');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select string_agg(type_key, ',' order by start_on) from public.absences_in_range(
  '10000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31')), 'vacation,vacation,study',
  'absences:view also sees the type (cancelled ones are left out)');
select is((select count(*)::int from public.absences_in_range('10000000-0000-0000-0000-000000000001',
  '2026-12-01', '2026-12-31', '40000000-0000-0000-0000-0000000000a2')), 2, 'department filter');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$select * from public.absences_in_range('10000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31')$$,
  '42501', null, 'home:view alone (no calendar or absences) cannot list absences');
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select throws_ok($$select * from public.absences_in_range('10000000-0000-0000-0000-000000000001', '2026-12-01', '2026-12-31')$$,
  '42501', null, 'payroll:edit without calendar or absences cannot list absences');

select pg_temp.logout();

select * from finish();
rollback;

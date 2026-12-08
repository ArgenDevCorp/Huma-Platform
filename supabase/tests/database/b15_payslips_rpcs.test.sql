-- B15 T1: payslip batches, items and matching. RLS and tenant isolation, decision 34 (Payslips
-- folder of the record), permission matrix, batch validation, add/remove item rules, match
-- oracle (echo only, per-identifier rate limit), missing employees, stats, voided cross case,
-- draft purge, trash, audit and service-role-only functions.
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

select plan(55);

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;

-- Puts a fake PDF object in Storage and returns the p_file payload for it.
create or replace function pg_temp.pdf(org uuid, fid uuid, mime text default 'application/pdf',
  scan text default 'not_scanned')
returns jsonb language plpgsql security definer as $$
begin
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', org::text || '/payslips/' || fid::text, jsonb_build_object('size', 1000, 'mimetype', mime));
  -- B15 security fixes: the Worker reserves every payslip object it uploads.
  insert into private.payslip_upload_reservations (file_id, organization_id, object_path, sha256, scan_status)
  values (fid, org, org::text || '/payslips/' || fid::text, encode(extensions.digest(fid::text, 'sha256'), 'hex'),
    scan::public.file_scan_status);
  return jsonb_build_object('id', fid, 'originalName', 'recibo-2026-11-monthly-1.pdf', 'mimeType', mime,
    'sizeBytes', 1000, 'sha256', encode(extensions.digest(fid::text, 'sha256'), 'hex'), 'scanStatus', scan);
end $$;

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

create or replace function pg_temp.trash_paths() returns text[] language sql security definer as $$
  select array(select t.object_path from private.payslip_object_trash t);
$$;

-- a1 owner, a2 payslips:view + records:view, a3 payslips:edit, a4 records:view only,
-- a5 documents:edit only, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@ps-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'pv-' || current_setting('test.run') || '@ps-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'pe-' || current_setting('test.run') || '@ps-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'rv-' || current_setting('test.run') || '@ps-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'de-' || current_setting('test.run') || '@ps-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@ps-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'ps-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'ps-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'payslips', 'view'),
  ('20000000-0000-0000-0000-0000000000a2', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'payslips', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a5', 'documents', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ops'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Ops');

-- e1, e2 active; e3 exited 2026-10-15 (recent); e4 exited 2025-01-01 (old); e5 hired 2026-12-10
-- (after the period); x1 org2.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Uno', 'eva@ps-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Leo', 'Dos', 'leo@ps-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Ida', 'Baja', 'ida@ps-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2019-01-01', '2026-10-15', 'exited'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 4, 'Viejo', 'Baja', 'vb@ps-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2019-01-01', '2025-01-01', 'exited'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 5, 'Nuevo', 'Tarde', 'nt@ps-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2026-12-10', null, 'upcoming_hire'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'x@ps-two.com', 'Dev', '40000000-0000-0000-0000-0000000000b1', '2021-01-01', null, 'active');

insert into public.employee_sensitive (employee_id, organization_id, document_type, document_number, document_hmac, cuil) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 'dni', '11111111', pg_temp.h('dni-e1'), '20111111112'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 'dni', '22222222', pg_temp.h('dni-e2'), '20222222223'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', null, null, null, '27333333334'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'dni', '11111111', pg_temp.h('dni-x1'), '20111111112');

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Matrix and settings
-- ---------------------------------------------------------------------------
select ok('payslips' = any (private.matrix_modules()), 'payslips is in the permission matrix');
select ok(private.valid_permission_matrix('{"payslips": "edit"}'), 'a matrix with payslips is valid');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$ select public.save_payslip_settings('10000000-0000-0000-0000-000000000001',
  '{"linkDays": 20, "reminderDays": [2, 5], "matchByFileNumber": true}') $$, 'payslips:edit saves settings');
select throws_ok($$ select public.save_payslip_settings('10000000-0000-0000-0000-000000000001',
  '{"reminderDays": [5, 2]}') $$, '22023', null, 'unordered reminder days are rejected in settings');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.save_payslip_settings('10000000-0000-0000-0000-000000000001', '{"linkDays": 10}') $$,
  '42501', null, 'payslips:view cannot save settings');
select is((select link_days from public.payslip_settings), 20::smallint, 'payslips:view reads the settings');

-- ---------------------------------------------------------------------------
-- Batches
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
insert into ids values ('b1', public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-11-01", "kind": "monthly", "label": "Noviembre 2026",
    "documentName": "Recibo de sueldo - Noviembre 2026", "sourceKind": "zip", "sourceName": "recibos.zip"}'));
select is((select link_days from public.payslip_batches where id = (select v from ids where k = 'b1')), 20::smallint,
  'batch defaults come from payslip_settings');
select is((select kind::text from public.document_batches where id = (select v from ids where k = 'b1')), 'payslip',
  'the batch has its generic document_batches row');

select throws_ok($$ select public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-11-02", "kind": "monthly", "label": "x", "documentName": "x", "sourceKind": "zip"}') $$,
  '22023', null, 'a period that is not day 1 is rejected');
select throws_ok($$ select public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-11-01", "kind": "monthly", "label": "x", "documentName": "x", "sourceKind": "zip",
    "reminderDays": [7, 3]}') $$, '22023', null, 'unordered reminder days are rejected');
select throws_ok($$ select public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-11-01", "kind": "monthly", "label": "x", "documentName": "x", "sourceKind": "zip",
    "linkDays": 91}') $$, '22023', null, 'link days out of range are rejected');
select throws_ok($$ select public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-11-01", "kind": "monthly", "label": "x", "documentName": "x", "sourceKind": "split_pdf",
    "sourceSigned": true}') $$, '22023', null, 'a signed source cannot be split');
select throws_ok($$ select public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-11-01", "kind": "monthly", "label": "x", "documentName": "x", "sourceKind": "zip",
    "sourceName": "20-11111111-2 Eva.pdf"}') $$, '22023', null, 'a source name with a CUIL is rejected');
select lives_ok($$ select public.update_payslip_batch('10000000-0000-0000-0000-000000000001',
  (select v from ids where k = 'b1'), '{"label": "Nov 2026"}') $$, 'a draft can be renamed');

-- ---------------------------------------------------------------------------
-- Items
-- ---------------------------------------------------------------------------
insert into ids values ('i1', public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e1', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  jsonb_build_object('method', 'cuil_confirmed', 'docHmacs', jsonb_build_array(pg_temp.h('x'), pg_temp.h('dni-e1')),
                     'source', 'file_name', 'sourceEntry', 'recibo-xxxxxxxx112.pdf')));
select isnt((select v from ids where k = 'i1'), null, 'add_payslip_item accepts the HMAC of the chosen employee');
select is((select f.object_path from public.stored_files f
           join public.payslip_batch_items i on i.file_id = f.id where i.id = (select v from ids where k = 'i1')),
  '10000000-0000-0000-0000-000000000001/payslips/'
    || (select file_id from public.payslip_batch_items where id = (select v from ids where k = 'i1')),
  'the file lives in the payslips area');

select is(public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e2', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  jsonb_build_object('method', 'cuil_confirmed', 'docHmacs', jsonb_build_array(pg_temp.h('dni-e1')))), null,
  'an identifier of another employee returns null (match_mismatch)');
select is(pg_temp.audits('payslip.match_mismatch'), 1, 'the mismatch is audited');

select throws_ok($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e1', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "manual"}') $$, 'P0001', 'duplicate_item', 'the same employee twice in a batch is rejected');
select throws_ok($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e4', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "manual"}') $$, 'P0001', 'not_eligible', 'an employee exited more than 120 days ago is rejected');
select throws_ok($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e5', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "manual"}') $$, 'P0001', 'not_eligible', 'an employee hired after the period is rejected');
select throws_ok($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000b1', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "manual"}') $$, 'P0002', null, 'an employee of another organization is rejected');
select throws_ok($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e2', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 'image/png'),
  '{"method": "manual"}') $$, '22023', null, 'a non-PDF file is rejected');
select throws_ok($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e2', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid(), 'application/pdf', 'infected'),
  '{"method": "manual"}') $$, '22023', null, 'an infected file is rejected');
select throws_ok($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e2', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "manual", "sourceEntry": "20222222223.pdf"}') $$, '22023', null,
  'a source entry with a CUIL in clear is rejected');

insert into ids values ('i3', public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e3', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "manual"}'));
select isnt((select v from ids where k = 'i3'), null, 'a recently exited employee with manual assignment works');
insert into ids values ('i2', public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e2', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "file_number", "fileNumber": 2}'));
select isnt((select v from ids where k = 'i2'), null, 'file number matching works when enabled');

select throws_ok($$ insert into public.payslip_batch_items (organization_id, batch_id, employee_id, file_id, match_method)
  select organization_id, batch_id, '50000000-0000-0000-0000-0000000000e5', file_id, 'manual'
  from public.payslip_batch_items where id = (select v from ids where k = 'i1') $$,
  '42501', null, 'authenticated cannot insert items directly');

select isnt(public.remove_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'i3')), null,
  'remove_payslip_item returns the object path');
select is((select count(*)::int from public.payslip_batch_items where id = (select v from ids where k = 'i3')), 0,
  'the item is gone');
reset role;
select is((select count(*)::int from private.payslip_object_trash), 1, 'the object path is queued in the trash');
select pg_temp.as_service();
select is(public.payslip_trash_done(pg_temp.trash_paths()), 1, 'payslip_trash_done removes it');

-- ---------------------------------------------------------------------------
-- Match oracle
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select array_agg(matched_hmac) from public.payslip_match_candidates('10000000-0000-0000-0000-000000000001',
  array[pg_temp.h('dni-e1'), pg_temp.h('dni-x1'), pg_temp.h('nobody')], null, '2026-11-01')),
  array[pg_temp.h('dni-e1')], 'the oracle echoes only the input HMAC that matched in this org');
select is((select count(*)::int from public.payslip_match_candidates('10000000-0000-0000-0000-000000000001',
  null, array[2], '2026-11-01')), 1, 'the oracle finds by file number when enabled');
select throws_ok($$ select public.payslip_match_candidates('10000000-0000-0000-0000-000000000001',
  array(select pg_temp.h(g::text) from generate_series(1, 1000) g), array(select g from generate_series(1, 1000) g),
  '2026-11-01') from generate_series(1, 6) $$, 'P0001', 'rate_limited',
  'the oracle limit counts identifiers, not calls');
select ok(not exists (select 1 from information_schema.routines r
  join information_schema.parameters p on p.specific_name = r.specific_name
  where r.routine_name = 'payslip_match_candidates' and p.parameter_mode = 'OUT'
    and p.parameter_name in ('cuil', 'document_hmac', 'work_email', 'personal_email')),
  'the oracle has no sensitive output columns');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select * from public.payslip_match_candidates('10000000-0000-0000-0000-000000000001', null, null, '2026-11-01') $$,
  '42501', null, 'payslips:view cannot use the oracle');

-- ---------------------------------------------------------------------------
-- Missing employees, stats, voided cross case
-- ---------------------------------------------------------------------------
select is((select array_agg(employee_id order by file_number) from public.payslip_missing_employees(
  '10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'))),
  array['50000000-0000-0000-0000-0000000000e3']::uuid[], 'only the recent exit without item is missing');
select is((select total from public.payslip_batch_stats('10000000-0000-0000-0000-000000000001',
  array[(select v from ids where k = 'b1')], null, null)), 2, 'stats count the items');

-- Crossed signatures (decision 55), emulated: both items voided with their recipients.
reset role;
alter table public.payslip_batch_items disable trigger payslip_items_guard;
insert into public.documents (organization_id, name, category, file_id, batch_id)
select organization_id, 'r', 'payslips', file_id, batch_id
from public.payslip_batch_items where id in ((select v from ids where k = 'i1'), (select v from ids where k = 'i2'));
insert into public.document_recipients (organization_id, document_id, employee_id, status, sent_on)
select d.organization_id, d.id, i.employee_id, 'pending', current_date
from public.documents d join public.payslip_batch_items i on i.file_id = d.file_id
where i.id in ((select v from ids where k = 'i1'), (select v from ids where k = 'i2'));
update public.payslip_batch_items i set status = 'voided', voided_at = now(), void_reason = 'cruzado',
  recipient_id = r.id, document_id = r.document_id
from public.document_recipients r join public.documents d on d.id = r.document_id
where d.file_id = i.file_id and i.id in ((select v from ids where k = 'i1'), (select v from ids where k = 'i2'));
alter table public.payslip_batch_items enable trigger payslip_items_guard;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.payslip_missing_employees('10000000-0000-0000-0000-000000000001',
  (select v from ids where k = 'b1'))), 3, 'after voiding both, the two employees are missing again');
select isnt(public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b1'),
  '50000000-0000-0000-0000-0000000000e1', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "manual"}'), null, 'a new item for a voided employee can be added to the same batch');

-- ---------------------------------------------------------------------------
-- RLS: isolation, module, decision 34
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.payslip_batches) + (select count(*)::int from public.payslip_batch_items)
  + (select count(*)::int from public.payslip_item_rows) + (select count(*)::int from public.payslip_settings), 0,
  'another organization sees nothing');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is((select count(*)::int from public.payslip_batches) + (select count(*)::int from public.payslip_item_rows)
  + (select count(*)::int from public.document_batches), 0, 'documents:edit without payslips sees no batches');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.payslip_item_rows), 3, 'payslips:view reads the item rows');

reset role;
insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type,
  size_bytes, sha256, uploaded_via)
values ('60000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'employees',
  '50000000-0000-0000-0000-0000000000e1',
  '10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000e1/60000000-0000-0000-0000-000000000001',
  'r.pdf', 'application/pdf', 10, pg_temp.h('f1'), 'app');
insert into public.employee_files (organization_id, employee_id, file_id, name, category, source) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '60000000-0000-0000-0000-000000000001', 'Recibo', 'payslips', 'record'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '60000000-0000-0000-0000-000000000001', 'Contrato', 'employment', 'record');

select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select array_agg(category) from public.employee_files), array['employment'],
  'records:view without payslips:view does not see the Payslips folder');
select is((select count(*)::int from public.stored_files where area = 'payslips'), 0,
  'records:view without payslips:view does not see payslips files');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.employee_files), 2, 'records:view + payslips:view sees both folders');
select ok((select count(*)::int from public.stored_files where area = 'payslips') >= 1,
  'payslips:view sees payslips files');

-- ---------------------------------------------------------------------------
-- Purge, audit, service-only
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
insert into ids values ('b2', public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-10-01", "kind": "monthly", "label": "Oct", "documentName": "Recibo", "sourceKind": "files"}'));
select isnt(public.add_payslip_item('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'b2'),
  '50000000-0000-0000-0000-0000000000e2', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "manual"}'), null, 'item in a second draft');
reset role;
update public.payslip_batches set created_at = now() - interval '20 days' where id = (select v from ids where k = 'b2');
select pg_temp.as_service();
select is((select count(*)::int from public.payslip_purge_drafts()), 1, 'purge returns the object of the old draft');
select is((select status::text from public.payslip_batches where id = (select v from ids where k = 'b2')), 'cancelled',
  'the old draft is cancelled');
select is((select status::text from public.payslip_batches where id = (select v from ids where k = 'b1')), 'draft',
  'a recent draft is kept');
select is((select count(*)::int from public.payslip_trash_pending()), 1, 'the purged object waits in the trash');

select ok(pg_temp.audits('payslip.batch_created') = 2 and pg_temp.audits('payslip.item_added') >= 3
  and pg_temp.audits('payslip.item_removed') = 1 and pg_temp.audits('payslip.draft_purged') = 1
  and pg_temp.audits('payslip.settings_updated') = 1 and pg_temp.audits('payslip.match_run') >= 2,
  'every write leaves its audit row');
select ok(not has_function_privilege('authenticated', 'public.payslip_purge_drafts(interval, integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.payslip_trash_pending(integer)', 'execute')
  and not has_function_privilege('authenticated', 'public.payslip_trash_done(text[])', 'execute'),
  'service-role functions are not executable by authenticated');

select * from finish();
rollback;

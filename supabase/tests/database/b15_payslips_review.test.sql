-- B15 security review (T13): 1:1 upload check (decision 20) for every kind of employee
-- document. Employees found by the CUIL fallback (passport / other / no HMAC, CUIL loaded) are
-- accepted as cuil_confirmed; a DNI HMAC that does not match is still a mismatch; cuil_dni always
-- needs the HMAC.
begin;

create extension if not exists pgtap with schema extensions;

select plan(15);

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;

create or replace function pg_temp.pdf(org uuid, fid uuid) returns jsonb language plpgsql security definer as $$
begin
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', org::text || '/payslips/' || fid::text, jsonb_build_object('size', 1000, 'mimetype', 'application/pdf'));
  -- B15 security fixes: the Worker reserves every payslip object it uploads.
  insert into private.payslip_upload_reservations (file_id, organization_id, object_path, sha256, scan_status)
  values (fid, org, org::text || '/payslips/' || fid::text, encode(extensions.digest(fid::text, 'sha256'), 'hex'),
    'not_scanned'::public.file_scan_status);
  return jsonb_build_object('id', fid, 'originalName', 'recibo-2026-11-mensual-1.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 1000, 'sha256', encode(extensions.digest(fid::text, 'sha256'), 'hex'), 'scanStatus', 'not_scanned');
end $$;

create or replace function pg_temp.chk(emp text, m jsonb) returns boolean language sql security definer as $$
  select private.payslip_check_match('10000000-0000-0000-0000-0000000000f1', ('50000000-0000-0000-0000-0000000000' || emp)::uuid, m);
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000f1', 'pe-' || current_setting('test.run') || '@ps-rev.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-0000000000f1', 'Org Rev', 'ps-rev-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000f1', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000f1', 'payslips', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-0000000000f1', 'Ops');

-- d1 DNI with HMAC; p1 passport with CUIL; p2 passport without CUIL; n1 no document, CUIL;
-- n2 nothing; u1 legacy untyped HMAC with CUIL.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  hire_date, stage, department_id) values
  ('50000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000f1', 1, 'Dina', 'Dni', 'd1@ps-rev.com', 'Dev', '2021-01-01', 'active', '40000000-0000-0000-0000-0000000000f1'),
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000f1', 2, 'Pía', 'Pasaporte', 'p1@ps-rev.com', 'Dev', '2021-01-01', 'active', '40000000-0000-0000-0000-0000000000f1'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-0000000000f1', 3, 'Pol', 'Pasaporte', 'p2@ps-rev.com', 'Dev', '2021-01-01', 'active', '40000000-0000-0000-0000-0000000000f1'),
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000f1', 4, 'Nina', 'Cuil', 'n1@ps-rev.com', 'Dev', '2021-01-01', 'active', '40000000-0000-0000-0000-0000000000f1'),
  ('50000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000f1', 5, 'Nico', 'Nada', 'n2@ps-rev.com', 'Dev', '2021-01-01', 'active', '40000000-0000-0000-0000-0000000000f1'),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000f1', 6, 'Uma', 'Legacy', 'u1@ps-rev.com', 'Dev', '2021-01-01', 'active', '40000000-0000-0000-0000-0000000000f1');
insert into public.employee_sensitive (employee_id, organization_id, document_type, document_number, document_hmac, cuil) values
  ('50000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-0000000000f1', 'dni', '11111111', pg_temp.h('dni-d1'), '20111111112'),
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-0000000000f1', 'passport', 'AA1234', pg_temp.h('pass-p1'), '20222222223'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-0000000000f1', 'passport', 'AA5678', pg_temp.h('pass-p2'), null),
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-0000000000f1', null, null, null, '27333333334'),
  ('50000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-0000000000f1', null, null, null, null),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-0000000000f1', null, '44444444', pg_temp.h('legacy-u1'), '20444444445');

select ok(pg_temp.chk('d1', jsonb_build_object('method', 'cuil_confirmed', 'docHmacs', jsonb_build_array(pg_temp.h('dni-d1')))),
  'DNI employee: the matching HMAC passes');
select ok(not pg_temp.chk('d1', jsonb_build_object('method', 'cuil_confirmed', 'docHmacs', jsonb_build_array(pg_temp.h('other')))),
  'DNI employee: cuil_confirmed with another HMAC is a mismatch');
select ok(not pg_temp.chk('d1', '{"method": "cuil_confirmed"}'),
  'DNI employee: cuil_confirmed without HMACs is a mismatch');
select ok(pg_temp.chk('a1', jsonb_build_object('method', 'cuil_confirmed', 'docHmacs', jsonb_build_array(pg_temp.h('dni-x')))),
  'passport employee with CUIL: the Worker-confirmed CUIL passes (fallback of decision 15)');
select ok(not pg_temp.chk('a1', jsonb_build_object('method', 'cuil_dni', 'docHmacs', jsonb_build_array(pg_temp.h('dni-x')))),
  'passport employee: cuil_dni still needs the HMAC');
select ok(not pg_temp.chk('a2', '{"method": "cuil_confirmed", "docHmacs": []}'),
  'passport employee without CUIL: cuil_confirmed is a mismatch');
select ok(pg_temp.chk('c1', '{"method": "cuil_confirmed", "docHmacs": []}'),
  'employee with CUIL and no document: cuil_confirmed passes');
select ok(not pg_temp.chk('c2', '{"method": "cuil_confirmed", "docHmacs": []}'),
  'employee without CUIL nor document: cuil_confirmed is a mismatch');
select is(pg_temp.chk('e1', jsonb_build_object('method', 'cuil_confirmed', 'docHmacs', jsonb_build_array(pg_temp.h('dni-x')))),
  false, 'legacy untyped HMAC with CUIL: another HMAC is a mismatch (false, never null)');

-- End to end through add_payslip_item with the user token.
create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated;
select pg_temp.login('00000000-0000-0000-0000-0000000000f1');
insert into ids values ('b', public.create_payslip_batch('10000000-0000-0000-0000-0000000000f1',
  '{"period": "2026-11-01", "kind": "monthly", "label": "Nov", "documentName": "Recibo", "sourceKind": "zip"}'));
select isnt(public.add_payslip_item('10000000-0000-0000-0000-0000000000f1', (select v from ids where k = 'b'),
  '50000000-0000-0000-0000-0000000000a1', pg_temp.pdf('10000000-0000-0000-0000-0000000000f1', gen_random_uuid()),
  jsonb_build_object('method', 'cuil_confirmed', 'docHmacs', jsonb_build_array(pg_temp.h('dni-x')))), null,
  'add_payslip_item accepts the passport employee confirmed by the Worker');
select is(public.add_payslip_item('10000000-0000-0000-0000-0000000000f1', (select v from ids where k = 'b'),
  '50000000-0000-0000-0000-0000000000d1', pg_temp.pdf('10000000-0000-0000-0000-0000000000f1', gen_random_uuid()),
  jsonb_build_object('method', 'cuil_confirmed', 'docHmacs', jsonb_build_array(pg_temp.h('dni-x')))), null,
  'add_payslip_item still answers match_mismatch for a DNI employee with another HMAC');
-- Decision 19: the oracle only echoes an HMAC that was sent, never the stored one of a row found
-- by file number.
select lives_ok($$ select public.save_payslip_settings('10000000-0000-0000-0000-0000000000f1',
  '{"matchByFileNumber": true}') $$, 'file number matching on');
select is((select matched_hmac from public.payslip_match_candidates('10000000-0000-0000-0000-0000000000f1',
  '{}'::text[], array[1], '2026-11-01') where employee_id = '50000000-0000-0000-0000-0000000000d1'), null,
  'a row found by file number does not reveal its document HMAC');
select is((select matched_hmac from public.payslip_match_candidates('10000000-0000-0000-0000-0000000000f1',
  array[pg_temp.h('dni-d1')], '{}'::int[], '2026-11-01') where employee_id = '50000000-0000-0000-0000-0000000000d1'),
  pg_temp.h('dni-d1'), 'a row found by HMAC echoes the HMAC that was sent');

select throws_ok($$ select private.payslip_check_match('10000000-0000-0000-0000-0000000000f1',
  '50000000-0000-0000-0000-0000000000d1', '{"method": "manual"}') $$, '42501', null,
  'payslip_check_match stays private');

select * from finish();
rollback;

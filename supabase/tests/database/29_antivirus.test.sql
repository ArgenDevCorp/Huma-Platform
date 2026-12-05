-- B10 part C, task C3: antivirus states in the file layer. 'pending' files cannot be downloaded
-- until public.record_file_scan (service role only) marks them clean; infected stays blocked;
-- the verdict only moves files out of 'pending' and is audited in the same transaction.
begin;

create extension if not exists pgtap with schema extensions;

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

create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log where organization_id = '1a000000-0000-0000-0000-000000000001' and action = act;
$$;

create or replace function pg_temp.scan(p_id uuid) returns text language sql security definer as $$
  select scan_status::text from public.stored_files where id = p_id;
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000a0a01', ('av-viewer-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000a0a02', ('av-noperm-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('1a000000-0000-0000-0000-000000000001', 'AV One', 'av-one-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('2a000000-0000-0000-0000-0000000000a1', '1a000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000a0a01', 'member'),
  ('2a000000-0000-0000-0000-0000000000a2', '1a000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000a0a02', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('2a000000-0000-0000-0000-0000000000a1', 'records', 'view');
insert into public.departments (id, organization_id, name) values
  ('4a000000-0000-0000-0000-0000000000a1', '1a000000-0000-0000-0000-000000000001', 'Engineering');
insert into public.employees (id, organization_id, first_name, last_name, work_email, department_id, hire_date, stage) values
  ('5a000000-0000-0000-0000-0000000000a1', '1a000000-0000-0000-0000-000000000001', 'Ana', 'Av', 'ana@av.test',
   '4a000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active');
insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type, size_bytes, sha256,
  uploaded_via, scan_status) values
  ('6a000000-0000-0000-0000-0000000000a1', '1a000000-0000-0000-0000-000000000001', 'employees', '5a000000-0000-0000-0000-0000000000a1',
   '1a000000-0000-0000-0000-000000000001/employees/5a000000-0000-0000-0000-0000000000a1/6a000000-0000-0000-0000-0000000000a1',
   'a.pdf', 'application/pdf', 100, repeat('ab', 32), 'app', 'pending'),
  ('6a000000-0000-0000-0000-0000000000a2', '1a000000-0000-0000-0000-000000000001', 'employees', '5a000000-0000-0000-0000-0000000000a1',
   '1a000000-0000-0000-0000-000000000001/employees/5a000000-0000-0000-0000-0000000000a1/6a000000-0000-0000-0000-0000000000a2',
   'b.pdf', 'application/pdf', 100, repeat('ab', 32), 'app', 'pending'),
  ('6a000000-0000-0000-0000-0000000000a3', '1a000000-0000-0000-0000-000000000001', 'employees', '5a000000-0000-0000-0000-0000000000a1',
   '1a000000-0000-0000-0000-000000000001/employees/5a000000-0000-0000-0000-0000000000a1/6a000000-0000-0000-0000-0000000000a3',
   'c.pdf', 'application/pdf', 100, repeat('ab', 32), 'app', 'not_scanned');
insert into public.employee_files (id, organization_id, employee_id, file_id, name, category, source) values
  ('6b000000-0000-0000-0000-0000000000a1', '1a000000-0000-0000-0000-000000000001', '5a000000-0000-0000-0000-0000000000a1',
   '6a000000-0000-0000-0000-0000000000a1', 'A', 'personal', 'record'),
  ('6b000000-0000-0000-0000-0000000000a2', '1a000000-0000-0000-0000-000000000001', '5a000000-0000-0000-0000-0000000000a1',
   '6a000000-0000-0000-0000-0000000000a2', 'B', 'personal', 'record'),
  ('6b000000-0000-0000-0000-0000000000a3', '1a000000-0000-0000-0000-000000000001', '5a000000-0000-0000-0000-0000000000a1',
   '6a000000-0000-0000-0000-0000000000a3', 'C', 'personal', 'record');

select plan(19);

-- Download gate
select pg_temp.login('00000000-0000-0000-0000-0000000a0a01');
select throws_ok($$select * from public.authorize_file_download('1a000000-0000-0000-0000-000000000001', 'employee_file', '6b000000-0000-0000-0000-0000000000a1')$$,
  'P0001', 'file_pending_scan', 'a pending file cannot be downloaded');
select lives_ok($$select * from public.authorize_file_download('1a000000-0000-0000-0000-000000000001', 'employee_file', '6b000000-0000-0000-0000-0000000000a3')$$,
  'a not_scanned file (no scanner configured) is still downloadable');
select pg_temp.login('00000000-0000-0000-0000-0000000a0a02');
select throws_ok($$select * from public.authorize_file_download('1a000000-0000-0000-0000-000000000001', 'employee_file', '6b000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'permission is still checked before the scan state');

-- record_file_scan is service-role only
select pg_temp.login('00000000-0000-0000-0000-0000000a0a01');
select throws_ok($$select public.record_file_scan('6a000000-0000-0000-0000-0000000000a1', 'clean', 'x')$$,
  '42501', null, 'authenticated cannot call record_file_scan');
select pg_temp.logout();
set local role anon;
select throws_ok($$select public.record_file_scan('6a000000-0000-0000-0000-0000000000a1', 'clean', 'x')$$,
  '42501', null, 'anon cannot call record_file_scan');
reset role;

select pg_temp.as_service();
select throws_ok($$select public.record_file_scan('6a000000-0000-0000-0000-0000000000a1', 'not_scanned', 'x')$$,
  '22023', null, 'only clean / infected / pending verdicts are accepted');
select throws_ok($$select public.record_file_scan('6a000000-0000-0000-0000-0000000000ff', 'clean', 'x')$$,
  'P0002', 'not_found', 'unknown file is not_found');
select is(public.record_file_scan('6a000000-0000-0000-0000-0000000000a1', 'pending', 'x'), false, 'a pending verdict changes nothing');
select is(public.record_file_scan('6a000000-0000-0000-0000-0000000000a1', 'clean', 'ClamAV 1.4'), true, 'pending -> clean');
select is(public.record_file_scan('6a000000-0000-0000-0000-0000000000a2', 'infected', 'ClamAV 1.4'), true, 'pending -> infected');
select is(public.record_file_scan('6a000000-0000-0000-0000-0000000000a2', 'clean', 'x'), false, 'an infected file cannot be cleared');
select is(public.record_file_scan('6a000000-0000-0000-0000-0000000000a3', 'clean', 'x'), false, 'a not_scanned file is not touched');
select pg_temp.logout();

select is(pg_temp.scan('6a000000-0000-0000-0000-0000000000a1'), 'clean', 'stored as clean');
select is(pg_temp.scan('6a000000-0000-0000-0000-0000000000a2'), 'infected', 'stored as infected');
select is(pg_temp.scan('6a000000-0000-0000-0000-0000000000a3'), 'not_scanned', 'not_scanned untouched');
select is(pg_temp.audits('file.scan_clean') || '|' || pg_temp.audits('file.scan_infected'), '1|1', 'each verdict audited once');

select pg_temp.login('00000000-0000-0000-0000-0000000a0a01');
select lives_ok($$select * from public.authorize_file_download('1a000000-0000-0000-0000-000000000001', 'employee_file', '6b000000-0000-0000-0000-0000000000a1')$$,
  'a clean file can be downloaded');
select throws_ok($$select * from public.authorize_file_download('1a000000-0000-0000-0000-000000000001', 'employee_file', '6b000000-0000-0000-0000-0000000000a2')$$,
  'P0001', 'file_blocked', 'an infected file stays blocked');
select pg_temp.logout();
select is(pg_temp.audits('file.downloaded'), 2, 'only successful downloads audited');

select * from finish();
rollback;

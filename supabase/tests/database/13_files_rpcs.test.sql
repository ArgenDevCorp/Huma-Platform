-- B3 record-file RPCs: module permissions, foreign organizations, storage object check,
-- folders, audit written in the same transaction and download authorisation (docs/B3-DESIGN.md 1.7).
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

-- Per-run suffix for slugs and mails, so the file does not depend on an empty database.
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

-- Real service_role session (JWT role claim + database role), as the server's admin client.
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

-- Rows of `rel` visible to the current role, optionally restricted to one organization.
create or replace function pg_temp.visible(rel text, org uuid default null) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*)::int from %s where $1 is null or organization_id = $1', rel) into n using org;
  return n;
end $$;

-- Storage object row as the Storage API writes it (metadata keys size / mimetype).
create or replace function pg_temp.put_object(path text, size bigint, mime text, bucket text default 'org-files')
returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
  values (bucket, path, jsonb_build_object('size', size, 'mimetype', mime));
$$;

create or replace function pg_temp.file_json(id uuid, size bigint, mime text) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'originalName', 'doc.pdf', 'mimeType', mime, 'sizeBytes', size,
    'sha256', repeat('ab', 32), 'scanStatus', 'not_scanned');
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', ('owner1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', ('recview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', ('recedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', ('payedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', ('payview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', ('docview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a7', ('docedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a8', ('onbview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a9', ('noperm-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000aa', ('onbedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', ('owner2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'org-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'org-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role)
select ('20000000-0000-0000-0000-0000000000' || right(u.id::text, 2))::uuid,
  case when right(u.id::text, 2) = 'b1' then '10000000-0000-0000-0000-000000000002'::uuid
       else '10000000-0000-0000-0000-000000000001'::uuid end,
  u.id,
  case when right(u.id::text, 2) in ('a1', 'b1') then 'owner'::public.member_role else 'member'::public.member_role end
from auth.users u where u.email like '%-' || current_setting('test.run') || '@test.local';

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'payroll', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'payroll', 'view'),
  ('20000000-0000-0000-0000-0000000000a6', 'documents', 'view'),
  ('20000000-0000-0000-0000-0000000000a7', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000000a8', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000aa', 'onboarding', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');
insert into public.employees (id, organization_id, first_name, last_name, work_email, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ana', 'Uno', 'ana@one.test',
   '40000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Beto', 'Uno', 'beto@one.test',
   '40000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'Caro', 'Uno', 'caro@one.test',
   '40000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Ana', 'Dos', 'ana@two.test',
   '40000000-0000-0000-0000-0000000000b1', '2024-01-10', 'active');

-- One row of every B3 table in each organization (inserted as postgres, no storage objects needed).
insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type, size_bytes, sha256, uploaded_via) values
  ('60000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'employees', '50000000-0000-0000-0000-0000000000a1',
   '10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/60000000-0000-0000-0000-0000000000a1',
   'dni.pdf', 'application/pdf', 100, repeat('ab', 32), 'app'),
  ('60000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'documents', null,
   '10000000-0000-0000-0000-000000000001/documents/60000000-0000-0000-0000-0000000000a2',
   'contrato.pdf', 'application/pdf', 100, repeat('ab', 32), 'app'),
  ('60000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'employees', '50000000-0000-0000-0000-0000000000b1',
   '10000000-0000-0000-0000-000000000002/employees/50000000-0000-0000-0000-0000000000b1/60000000-0000-0000-0000-0000000000b1',
   'dni.pdf', 'application/pdf', 100, repeat('ab', 32), 'app'),
  ('60000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000002', 'documents', null,
   '10000000-0000-0000-0000-000000000002/documents/60000000-0000-0000-0000-0000000000b2',
   'contrato.pdf', 'application/pdf', 100, repeat('ab', 32), 'app');
insert into public.employee_folders (id, organization_id, employee_id, name) values
  ('61000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'Varios'),
  ('61000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1', 'Varios');
insert into public.employee_files (id, organization_id, employee_id, file_id, name, category, folder_id, source) values
  ('62000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
   '60000000-0000-0000-0000-0000000000a1', 'DNI', 'personal', null, 'record'),
  ('62000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
   null, 'Nota', null, '61000000-0000-0000-0000-0000000000a1', 'record'),
  ('62000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1',
   '60000000-0000-0000-0000-0000000000b1', 'DNI', 'personal', null, 'record');
insert into public.documents (id, organization_id, name, category, file_id, due_date) values
  ('63000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Contrato.pdf', 'employment',
   '60000000-0000-0000-0000-0000000000a2', null),
  ('63000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Contrato.pdf', 'employment',
   '60000000-0000-0000-0000-0000000000b2', null);
insert into public.document_recipients (id, organization_id, document_id, employee_id, sent_on) values
  ('64000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-0000000000a1',
   '50000000-0000-0000-0000-0000000000a1', current_date),
  ('64000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '63000000-0000-0000-0000-0000000000b1',
   '50000000-0000-0000-0000-0000000000b1', current_date);
insert into public.preboarding_links (id, organization_id, employee_id, token_hash, expires_at) values
  ('65000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
   repeat('a', 64), now() + interval '7 days'),
  ('65000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1',
   repeat('b', 64), now() + interval '7 days');
insert into public.preboarding_submissions (id, organization_id, employee_id, link_id, consent_version, consent_locale,
  consent_text_sha256, consent_org_name) values
  ('66000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
   '65000000-0000-0000-0000-0000000000a1', '2026-12-v1', 'es', repeat('c', 64), 'Org One'),
  ('66000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1',
   '65000000-0000-0000-0000-0000000000b1', '2026-12-v1', 'es', repeat('c', 64), 'Org Two');
insert into public.org_notifications (id, organization_id, kind, module, employee_id, params) values
  ('67000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'preboarding_submitted', 'onboarding',
   '50000000-0000-0000-0000-0000000000a1', '{"employeeName":"Ana Uno","files":0,"fields":1}'),
  ('67000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'preboarding_submitted', 'onboarding',
   '50000000-0000-0000-0000-0000000000b1', '{"employeeName":"Ana Dos","files":0,"fields":1}');
insert into public.org_notification_states (notification_id, user_id, read_at) values
  ('67000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1', now()),
  ('67000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a8', now()),
  ('67000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000b1', now());

create or replace function pg_temp.emp_path(emp uuid, id uuid) returns text language sql as $$
  select '10000000-0000-0000-0000-000000000001/employees/' || emp || '/' || id;
$$;

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = act;
$$;

-- Objects the "Storage API" already wrote (org one, employee a1).
select pg_temp.put_object(pg_temp.emp_path('50000000-0000-0000-0000-0000000000a1', '70000000-0000-0000-0000-000000000001'), 1234, 'application/pdf');
select pg_temp.put_object(pg_temp.emp_path('50000000-0000-0000-0000-0000000000a1', '70000000-0000-0000-0000-000000000002'), 2048,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
select pg_temp.put_object(pg_temp.emp_path('50000000-0000-0000-0000-0000000000a1', '70000000-0000-0000-0000-000000000003'), 500, 'image/png');
select pg_temp.put_object(pg_temp.emp_path('50000000-0000-0000-0000-0000000000a2', '70000000-0000-0000-0000-000000000004'), 500, 'application/pdf');
-- Object without metadata (garbage) must not raise a cast error.
insert into storage.objects (bucket_id, name, metadata)
values ('org-files', pg_temp.emp_path('50000000-0000-0000-0000-0000000000a1', '70000000-0000-0000-0000-000000000005'), '{"size":"lots"}');

select plan(48);

-- ---------------------------------------------------------------------------
-- create_employee_file: permissions
-- ---------------------------------------------------------------------------
select pg_temp.login(u.id) from (values ('00000000-0000-0000-0000-0000000000a9'::uuid)) u (id);
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  null, 'Nota', 'personal', null)$$, '42501', null, 'member without permissions cannot create_employee_file');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  null, 'Nota', 'personal', null)$$, '42501', null, 'records:view cannot create_employee_file');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  null, 'Nota', 'personal', null)$$, '42501', null, 'payroll:view cannot create_employee_file');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  null, 'Nota', 'personal', null)$$, '42501', null, 'owner of another org cannot create_employee_file in org one');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000a1',
  null, 'Nota', 'personal', null)$$, 'P0002', 'not_found', 'an employee of another org is not_found under the own org');

-- payroll:edit may upload (wizard), but cannot read the result.
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select lives_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000001', 1234, 'application/pdf'), 'DNI', 'personal', null, '10.0.0.1')$$,
  'payroll:edit can create_employee_file with a stored object');
select is((select count(*)::int from public.employee_files), 0, 'payroll:edit cannot read the file it uploaded');
select pg_temp.logout();
select is((select format('%s|%s|%s|%s|%s', sf.area, sf.uploaded_via, sf.uploaded_by, sf.scan_status, ef.source)
  from public.employee_files ef join public.stored_files sf on sf.id = ef.file_id
  where ef.file_id = '70000000-0000-0000-0000-000000000001'),
  'employees|app|00000000-0000-0000-0000-0000000000a4|not_scanned|record', 'stored_files and employee_files rows written');
select is((select format('%s|%s|%s', a.actor_user_id, a.ip, a.metadata ->> 'fileId') from public.audit_log a where a.organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and a.action = 'employee_file.uploaded'),
  '00000000-0000-0000-0000-0000000000a4|10.0.0.1|70000000-0000-0000-0000-000000000001', 'employee_file.uploaded audited with actor, ip and file id');
select ok((select not (a.metadata ? 'name') from public.audit_log a where a.organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and a.action = 'employee_file.uploaded'),
  'upload audit carries no file name');

-- ---------------------------------------------------------------------------
-- create_employee_file: object check and input validation (records:edit)
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-0000000000ff', 10, 'application/pdf'), 'X', 'personal', null)$$,
  'P0001', 'object_mismatch', 'missing object -> object_mismatch');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000003', 501, 'image/png'), 'X', 'personal', null)$$,
  'P0001', 'object_mismatch', 'wrong size -> object_mismatch');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000003', 500, 'image/jpeg'), 'X', 'personal', null)$$,
  'P0001', 'object_mismatch', 'wrong mime -> object_mismatch');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000004', 500, 'application/pdf'), 'X', 'personal', null)$$,
  'P0001', 'object_mismatch', 'object stored under another employee -> object_mismatch');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000005', 10, 'application/pdf'), 'X', 'personal', null)$$,
  'P0001', 'object_mismatch', 'object with unusable metadata -> object_mismatch (no cast error)');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000001', 1234, 'application/pdf'), 'X', 'personal', null)$$,
  '23505', null, 'an object cannot be registered twice');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000003', 500, 'text/html'), 'X', 'personal', null)$$,
  '22023', null, 'mime outside the allowlist -> 22023');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000003', 500, 'image/png') || '{"scanStatus":"infected"}', 'X', 'personal', null)$$,
  '22023', null, 'infected files are never registered');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000003', 500, 'image/png') || '{"path":"x"}', 'X', 'personal', null)$$,
  '22023', null, 'unknown file keys are rejected');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  null, 'X', 'secret', null)$$, '23514', null, 'unknown category slug is rejected');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  null, 'X', null, null)$$, '23514', null, 'category or folder is required');
select lives_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000002', 2048, 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'),
  'Contrato', 'employment', null)$$, 'records:edit can register a docx');
select lives_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  null, 'Constancia', 'training', null)$$, 'metadata-only entries are allowed');
select is((select count(*)::int from public.employee_file_rows where employee_id = '50000000-0000-0000-0000-0000000000a1'), 5,
  'records:edit reads the new entries (2 fixture + docx + metadata-only; payroll upload included)');

-- ---------------------------------------------------------------------------
-- Folders
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.create_employee_folder('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'Otra')$$,
  '42501', null, 'payroll:edit cannot create folders');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.create_employee_folder('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'Otra')$$,
  '42501', null, 'owner of another org cannot create folders in org one');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select isnt(public.create_employee_folder('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', 'Recibos', '10.0.0.2'),
  null, 'records:edit creates a folder');
select is(pg_temp.audits('employee_folder.created'), 1, 'employee_folder.created audited');
select throws_ok($$select public.create_employee_folder('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', ' VARIOS ')$$,
  '23505', 'duplicate key value violates unique constraint "employee_folders_employee_name_key"',
  'duplicate custom folder (case-insensitive, trimmed) hits the named constraint');
select lives_ok($$select public.create_employee_folder('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', 'Varios')$$,
  'the same folder name is fine for another employee');
select throws_ok($$select public.create_employee_folder('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '   ')$$,
  '23514', null, 'blank folder name is rejected');
select throws_ok(format($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  null, 'X', null, %L)$$, (select id from public.employee_folders where name = 'Recibos')),
  'P0002', 'not_found', 'a folder of another employee is rejected');
select throws_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000b1',
  null, 'X', null, '61000000-0000-0000-0000-0000000000b1')$$,
  'P0002', 'not_found', 'an employee and folder of another org are not_found');
select lives_ok($$select public.create_employee_file('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('70000000-0000-0000-0000-000000000003', 500, 'image/png'), 'Foto', null, '61000000-0000-0000-0000-0000000000a1')$$,
  'a file can go into a custom folder of the same employee');
select is((select folder_name from public.employee_file_rows where name = 'Foto'), 'Varios', 'the file shows its folder name');
select is(pg_temp.audits('employee_file.uploaded'), 4, 'one audit row per successful upload, none for failed calls');

-- ---------------------------------------------------------------------------
-- authorize_file_download
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select format('%s|%s|%s', object_path, download_name, mime_type)
  from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'employee_file', '62000000-0000-0000-0000-0000000000a1', '10.0.0.3')),
  '10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/60000000-0000-0000-0000-0000000000a1|dni.pdf|application/pdf',
  'records:view gets path, name and mime of an employee file');
select pg_temp.logout();
select is((select format('%s|%s|%s|%s', actor_user_id, target_type, target_id, metadata ->> 'fileId') from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = 'file.downloaded'),
  '00000000-0000-0000-0000-0000000000a2|employee_file|62000000-0000-0000-0000-0000000000a1|60000000-0000-0000-0000-0000000000a1',
  'file.downloaded audited with kind, id and file id');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'employee_file', '62000000-0000-0000-0000-0000000000a2')$$,
  'P0002', 'not_found', 'metadata-only entry has nothing to download');
select throws_ok($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'employee_file', '62000000-0000-0000-0000-0000000000b1')$$,
  'P0002', 'not_found', 'an employee file of another org is not_found under the own org');
select throws_ok($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'document_recipient', '64000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'records:view cannot download through a document recipient');
select throws_ok($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'stored_file', '60000000-0000-0000-0000-0000000000a1')$$,
  '22023', null, 'unknown kind is rejected');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'employee_file', '62000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'documents:view cannot download employee files');
select is((select object_path from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'document_recipient', '64000000-0000-0000-0000-0000000000a1')),
  '10000000-0000-0000-0000-000000000001/documents/60000000-0000-0000-0000-0000000000a2', 'documents:view downloads the document of a recipient');
select pg_temp.login('00000000-0000-0000-0000-0000000000a9');
select throws_ok($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'employee_file', '62000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'member without permissions cannot download');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'employee_file', '62000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'owner of another org cannot download org one files');
select pg_temp.logout();
update public.stored_files set scan_status = 'infected' where id = '60000000-0000-0000-0000-0000000000a1';
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'employee_file', '62000000-0000-0000-0000-0000000000a1')$$,
  'P0001', 'file_blocked', 'infected files are blocked');
select is(pg_temp.audits('file.downloaded'), 2, 'only successful authorisations are audited');

select * from finish();
rollback;

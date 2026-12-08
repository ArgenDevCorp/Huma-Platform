-- B16 security fixes (20270114000000_b16_security_fixes.sql): sensitive PDFs sent for signature,
-- real item state in job RPCs, job management rights, payslips gate on generated_documents.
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

-- o owner, h documents:edit + records:edit, l documents:edit + records:view,
-- v documents:view, r documents:view + records:view, d documents:edit.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000b1600a1', 'o-' || current_setting('test.run') || '@b16s.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000b1600a2', 'h-' || current_setting('test.run') || '@b16s.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000b1600a3', 'l-' || current_setting('test.run') || '@b16s.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000b1600a4', 'v-' || current_setting('test.run') || '@b16s.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000b1600a5', 'r-' || current_setting('test.run') || '@b16s.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000b1600a6', 'd-' || current_setting('test.run') || '@b16s.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-00000b160001', 'B16S', 'b16s-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-00000b1600a1', '10000000-0000-0000-0000-00000b160001', '00000000-0000-0000-0000-00000b1600a1', 'owner'),
  ('20000000-0000-0000-0000-00000b1600a2', '10000000-0000-0000-0000-00000b160001', '00000000-0000-0000-0000-00000b1600a2', 'member'),
  ('20000000-0000-0000-0000-00000b1600a3', '10000000-0000-0000-0000-00000b160001', '00000000-0000-0000-0000-00000b1600a3', 'member'),
  ('20000000-0000-0000-0000-00000b1600a4', '10000000-0000-0000-0000-00000b160001', '00000000-0000-0000-0000-00000b1600a4', 'member'),
  ('20000000-0000-0000-0000-00000b1600a5', '10000000-0000-0000-0000-00000b160001', '00000000-0000-0000-0000-00000b1600a5', 'member'),
  ('20000000-0000-0000-0000-00000b1600a6', '10000000-0000-0000-0000-00000b160001', '00000000-0000-0000-0000-00000b1600a6', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-00000b1600a2', 'documents', 'edit'),
  ('20000000-0000-0000-0000-00000b1600a2', 'records', 'edit'),
  ('20000000-0000-0000-0000-00000b1600a3', 'documents', 'edit'),
  ('20000000-0000-0000-0000-00000b1600a3', 'records', 'view'),
  ('20000000-0000-0000-0000-00000b1600a4', 'documents', 'view'),
  ('20000000-0000-0000-0000-00000b1600a5', 'documents', 'view'),
  ('20000000-0000-0000-0000-00000b1600a5', 'records', 'view'),
  ('20000000-0000-0000-0000-00000b1600a6', 'documents', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-00000b160001', '10000000-0000-0000-0000-00000b160001', 'Area');
insert into public.employees (id, organization_id, first_name, last_name, work_email, hire_date, stage, department_id) values
  ('50000000-0000-0000-0000-00000b160001', '10000000-0000-0000-0000-00000b160001', 'Ana', 'Sec', 'ana-' || current_setting('test.run') || '@b16s.com', '2020-01-10', 'active', '40000000-0000-0000-0000-00000b160001'),
  ('50000000-0000-0000-0000-00000b160002', '10000000-0000-0000-0000-00000b160001', 'Beto', 'Sec', 'beto-' || current_setting('test.run') || '@b16s.com', '2020-01-10', 'active', '40000000-0000-0000-0000-00000b160001'),
  ('50000000-0000-0000-0000-00000b160003', '10000000-0000-0000-0000-00000b160001', 'Caro', 'Sec', 'caro-' || current_setting('test.run') || '@b16s.com', '2020-01-10', 'active', '40000000-0000-0000-0000-00000b160001');

create or replace function pg_temp.put_object(path text) returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', path, jsonb_build_object('size', 1200, 'mimetype', 'application/pdf'));
$$;
create or replace function pg_temp.file_json(id uuid) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'originalName', 'doc.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 1200, 'sha256', repeat('cd', 32), 'scanStatus', 'skipped');
$$;
create or replace function pg_temp.emp_file(emp uuid) returns jsonb language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  perform pg_temp.put_object('10000000-0000-0000-0000-00000b160001/employees/' || emp || '/' || v);
  return pg_temp.file_json(v);
end $$;
create or replace function pg_temp.doc_file() returns jsonb language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  perform pg_temp.put_object('10000000-0000-0000-0000-00000b160001/documents/' || v);
  return pg_temp.file_json(v);
end $$;
create or replace function pg_temp.link() returns jsonb language sql as $$
  select jsonb_build_object('tokenNonce', substr(replace(gen_random_uuid()::text, '-', '') || 'abcdefgh', 1, 22),
    'tokenHash', encode(extensions.digest(gen_random_uuid()::text, 'sha256'), 'hex'));
$$;
grant execute on function pg_temp.put_object(text), pg_temp.file_json(uuid), pg_temp.emp_file(uuid),
  pg_temp.doc_file(), pg_temp.link() to authenticated;

create or replace function pg_temp.mk(name text, category text, body text) returns uuid language plpgsql as $$
declare t uuid;
begin
  t := public.create_document_template('10000000-0000-0000-0000-00000b160001',
    jsonb_build_object('name', name, 'category', category, 'defaultLocale', 'es'));
  perform public.save_document_template_draft('10000000-0000-0000-0000-00000b160001', t, jsonb_build_object(
    'settings', '{"pageSize": "A4"}'::jsonb, 'customFields', '[]'::jsonb,
    'contents', jsonb_build_array(jsonb_build_object('locale', 'es', 'title', name || ' {{nombre}}', 'body', body))), 1);
  perform public.publish_document_template('10000000-0000-0000-0000-00000b160001', t, 2);
  return (select current_version_id from public.document_templates where id = t);
end $$;
create or replace function pg_temp.item(job uuid, emp uuid) returns uuid language sql as $$
  select id from public.document_generation_items where job_id = job and employee_id = emp;
$$;

select plan(30);

select pg_temp.login('00000000-0000-0000-0000-00000b1600a1');
select set_config('test.vs', pg_temp.mk('Contrato', 'employment', '<p>DNI {{numero_documento}} CUIL {{cuil}}</p>')::text, true);
select set_config('test.vn', pg_temp.mk('Constancia', 'employment', '<p>Hola {{nombre}}</p>')::text, true);
select set_config('test.vp', pg_temp.mk('Recibo', 'payslips', '<p>Recibo {{nombre}}</p>')::text, true);
select set_config('test.vx', pg_temp.mk('Archivable', 'employment', '<p>x {{nombre}}</p>')::text, true);

-- ---------------------------------------------------------------------------
-- 1. Sensitive PDFs sent for signature: record scope to download.
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000b1600a2');
select set_config('test.rs', (public.send_generated_document_for_signature('10000000-0000-0000-0000-00000b160001',
  gen_random_uuid(), current_setting('test.vs')::uuid, 'es', '50000000-0000-0000-0000-00000b160001', 'Contrato Ana',
  '{numero_documento,cuil,nombre}', pg_temp.doc_file(), pg_temp.link(), '{"expiresInDays": 30}', null) ->> 'recipientId'), true);
select set_config('test.rn', (public.send_generated_document_for_signature('10000000-0000-0000-0000-00000b160001',
  gen_random_uuid(), current_setting('test.vn')::uuid, 'es', '50000000-0000-0000-0000-00000b160001', 'Constancia Ana',
  '{nombre}', pg_temp.doc_file(), pg_temp.link(), '{"expiresInDays": 30}', null) ->> 'recipientId'), true);

select pg_temp.login('00000000-0000-0000-0000-00000b1600a4');
select throws_ok($$ select * from public.authorize_file_download('10000000-0000-0000-0000-00000b160001', 'document_recipient',
  current_setting('test.rs')::uuid) $$, '42501', null, 'documents:view alone cannot download a sensitive generated PDF');
select is((select count(*)::int from public.authorize_file_download('10000000-0000-0000-0000-00000b160001', 'document_recipient',
  current_setting('test.rn')::uuid)), 1, 'documents:view still downloads a generated PDF without sensitive data');
select is((select count(*)::int from public.generated_documents where uses_sensitive), 0,
  'documents:view alone does not see sensitive generated rows');
select is((select count(*)::int from public.generated_documents where mode = 'sign' and not uses_sensitive), 1,
  'documents:view sees the other sign rows');

select pg_temp.login('00000000-0000-0000-0000-00000b1600a5');
select is((select count(*)::int from public.authorize_file_download('10000000-0000-0000-0000-00000b160001', 'document_recipient',
  current_setting('test.rs')::uuid)), 1, 'documents:view + records:view downloads it (record scope, decision 11)');
select is((select count(*)::int from public.generated_documents where uses_sensitive), 1,
  'documents:view + records:view sees the sensitive row');

select pg_temp.login('00000000-0000-0000-0000-00000b1600a6');
select throws_ok($$ select * from public.authorize_file_download('10000000-0000-0000-0000-00000b160001', 'signature_offline',
  current_setting('test.rs')::uuid) $$, '42501', null, 'paper scan of a sensitive document needs records:view');
select throws_ok($$ select * from public.authorize_file_download('10000000-0000-0000-0000-00000b160001', 'signature_offline',
  current_setting('test.rn')::uuid) $$, 'P0002', null, 'paper scan of another document: only documents:edit (no scan yet)');

-- ---------------------------------------------------------------------------
-- 2. Job items report their real state.
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000b1600a2');
select set_config('test.job', public.create_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.vn')::uuid,
  'es', 'save', array['50000000-0000-0000-0000-00000b160001', '50000000-0000-0000-0000-00000b160002',
  '50000000-0000-0000-0000-00000b160003']::uuid[], null)::text, true);
select set_config('test.i1', pg_temp.item(current_setting('test.job')::uuid, '50000000-0000-0000-0000-00000b160001')::text, true);
select set_config('test.i2', pg_temp.item(current_setting('test.job')::uuid, '50000000-0000-0000-0000-00000b160002')::text, true);
select set_config('test.i3', pg_temp.item(current_setting('test.job')::uuid, '50000000-0000-0000-0000-00000b160003')::text, true);

select lives_ok($$ select public.mark_generation_item_failed('10000000-0000-0000-0000-00000b160001',
  current_setting('test.i2')::uuid, 'layout_failed') $$, 'item 2 marked failed');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-00000b160001', gen_random_uuid(),
  current_setting('test.vn')::uuid, 'es', '50000000-0000-0000-0000-00000b160002', 'Constancia Beto', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-00000b160002'), current_setting('test.i2')::uuid) $$,
  'P0001', 'item_not_pending', 'a failed item is not reported as already_done');
select lives_ok($$ select public.register_generated_document('10000000-0000-0000-0000-00000b160001', gen_random_uuid(),
  current_setting('test.vn')::uuid, 'es', '50000000-0000-0000-0000-00000b160001', 'Constancia Ana', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-00000b160001'), current_setting('test.i1')::uuid) $$, 'item 1 generated');
select lives_ok($$ select public.cancel_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.job')::uuid) $$,
  'cancel the job');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-00000b160001', gen_random_uuid(),
  current_setting('test.vn')::uuid, 'es', '50000000-0000-0000-0000-00000b160003', 'Constancia Caro', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-00000b160003'), current_setting('test.i3')::uuid) $$,
  'P0001', 'job_closed', 'a skipped item of a cancelled job → job_closed');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-00000b160001', gen_random_uuid(),
  current_setting('test.vn')::uuid, 'es', '50000000-0000-0000-0000-00000b160001', 'Constancia Ana', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-00000b160001'), current_setting('test.i1')::uuid) $$,
  'P0001', 'already_done', 'replaying a generated item stays already_done, even after cancel');
select is((select count(*)::int from public.generated_documents where job_id = current_setting('test.job')::uuid), 1,
  'only the generated item has a document');

-- Done job: the replay of its last item is still already_done.
select set_config('test.job2', public.create_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.vn')::uuid,
  'es', 'save', array['50000000-0000-0000-0000-00000b160003']::uuid[], null)::text, true);
select set_config('test.j2i', pg_temp.item(current_setting('test.job2')::uuid, '50000000-0000-0000-0000-00000b160003')::text, true);
select lives_ok($$ select public.register_generated_document('10000000-0000-0000-0000-00000b160001', gen_random_uuid(),
  current_setting('test.vn')::uuid, 'es', '50000000-0000-0000-0000-00000b160003', 'Constancia Caro', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-00000b160003'), current_setting('test.j2i')::uuid) $$, 'last item generated');
select is((select status::text from public.document_generation_jobs where id = current_setting('test.job2')::uuid), 'done', 'job done');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-00000b160001', gen_random_uuid(),
  current_setting('test.vn')::uuid, 'es', '50000000-0000-0000-0000-00000b160003', 'Constancia Caro', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-00000b160003'), current_setting('test.j2i')::uuid) $$,
  'P0001', 'already_done', 'replay after the job is done → already_done');

-- ---------------------------------------------------------------------------
-- 3. Managing a job needs the rights to create it.
-- ---------------------------------------------------------------------------
select set_config('test.jobs', public.create_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.vs')::uuid,
  'es', 'sign', array['50000000-0000-0000-0000-00000b160002']::uuid[], '{"expiresInDays": 30}')::text, true);
select set_config('test.jsi', pg_temp.item(current_setting('test.jobs')::uuid, '50000000-0000-0000-0000-00000b160002')::text, true);
select set_config('test.jobv', public.create_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.vn')::uuid,
  'es', 'save', array['50000000-0000-0000-0000-00000b160002']::uuid[], null)::text, true);

select pg_temp.login('00000000-0000-0000-0000-00000b1600a3');
select throws_ok($$ select public.mark_generation_item_failed('10000000-0000-0000-0000-00000b160001',
  current_setting('test.jsi')::uuid, 'sabotage') $$, '42501', null, 'sensitive job: mark failed needs records:edit');
select throws_ok($$ select public.retry_generation_items('10000000-0000-0000-0000-00000b160001', current_setting('test.jobs')::uuid) $$,
  '42501', null, 'sensitive job: retry needs records:edit');
select throws_ok($$ select public.cancel_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.jobs')::uuid) $$,
  '42501', null, 'sensitive job: cancel needs records:edit');
select throws_ok($$ select public.cancel_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.jobv')::uuid) $$,
  '42501', null, 'save job: cancel needs records/payroll:edit');
select is((select status::text from public.document_generation_items where id = current_setting('test.jsi')::uuid), 'pending',
  'the sensitive item is untouched');

-- The creator can still cancel a job whose template was archived meanwhile.
select pg_temp.login('00000000-0000-0000-0000-00000b1600a2');
select set_config('test.jobx', public.create_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.vx')::uuid,
  'es', 'save', array['50000000-0000-0000-0000-00000b160001']::uuid[], null)::text, true);
select pg_temp.login('00000000-0000-0000-0000-00000b1600a1');
select public.archive_document_template('10000000-0000-0000-0000-00000b160001',
  (select template_id from public.document_template_versions where id = current_setting('test.vx')::uuid), true);
select pg_temp.login('00000000-0000-0000-0000-00000b1600a2');
select lives_ok($$ select public.cancel_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.jobx')::uuid) $$,
  'a job of an archived template can still be cancelled');
select lives_ok($$ select public.cancel_generation_job('10000000-0000-0000-0000-00000b160001', current_setting('test.jobs')::uuid) $$,
  'records:edit cancels the sensitive job');

-- ---------------------------------------------------------------------------
-- 4. Payslip-category documents in generated_documents need payslips:view (as the record).
-- ---------------------------------------------------------------------------
select lives_ok($$ select public.register_generated_document('10000000-0000-0000-0000-00000b160001', gen_random_uuid(),
  current_setting('test.vp')::uuid, 'es', '50000000-0000-0000-0000-00000b160001', 'Recibo Ana', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-00000b160001'), null) $$, 'payslips-category document saved');
select pg_temp.login('00000000-0000-0000-0000-00000b1600a3');
select is((select count(*)::int from public.generated_documents where version_id = current_setting('test.vp')::uuid), 0,
  'records:view without payslips:view does not see it');
select ok((select count(*) > 0 from public.generated_documents where mode = 'save'), 'records:view still sees other save rows');
select pg_temp.login('00000000-0000-0000-0000-00000b1600a1');
select is((select count(*)::int from public.generated_documents where version_id = current_setting('test.vp')::uuid), 1,
  'the owner sees it');

select pg_temp.logout();
select ok(not has_function_privilege('authenticated', 'private.require_doc_job_access(uuid, public.document_generation_jobs)', 'execute')
  and not has_function_privilege('authenticated', 'private.doc_recipient_sensitive(uuid, uuid)', 'execute'),
  'new private helpers are not executable by authenticated');

select * from finish();
rollback;

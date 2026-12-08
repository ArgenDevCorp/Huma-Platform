-- B16 T1: generation RPCs (save to record, send for signature through B6, jobs).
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

-- a1 owner, a3 documents:edit, a5 documents:edit + records:view, a6 documents:edit + records:edit,
-- a7 documents:edit + records:view + payroll:edit, a8 documents:view, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000017a1', 'o-' || current_setting('test.run') || '@b16g-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000017a3', 'd-' || current_setting('test.run') || '@b16g-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000017a5', 'dv-' || current_setting('test.run') || '@b16g-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000017a6', 'de-' || current_setting('test.run') || '@b16g-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000017a7', 'dp-' || current_setting('test.run') || '@b16g-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000017a8', 'v-' || current_setting('test.run') || '@b16g-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000017b1', 'o2-' || current_setting('test.run') || '@b16g-two.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000001701', 'B16G One', 'b16g-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000001702', 'B16G Two', 'b16g-two-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000017a1', '10000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-0000000017a1', 'owner'),
  ('20000000-0000-0000-0000-0000000017a3', '10000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-0000000017a3', 'member'),
  ('20000000-0000-0000-0000-0000000017a5', '10000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-0000000017a5', 'member'),
  ('20000000-0000-0000-0000-0000000017a6', '10000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-0000000017a6', 'member'),
  ('20000000-0000-0000-0000-0000000017a7', '10000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-0000000017a7', 'member'),
  ('20000000-0000-0000-0000-0000000017a8', '10000000-0000-0000-0000-000000001701', '00000000-0000-0000-0000-0000000017a8', 'member'),
  ('20000000-0000-0000-0000-0000000017b1', '10000000-0000-0000-0000-000000001702', '00000000-0000-0000-0000-0000000017b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000017a3', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000017a5', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000017a5', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000017a6', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000017a6', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000017a7', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000017a7', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000017a7', 'payroll', 'edit'),
  ('20000000-0000-0000-0000-0000000017a8', 'documents', 'view');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000017a1', '10000000-0000-0000-0000-000000001701', 'Area A'),
  ('40000000-0000-0000-0000-0000000017b1', '10000000-0000-0000-0000-000000001702', 'Area B');
-- e1 work mail, e2 no mail, e3 exited with mail, f1 org2.
insert into public.employees (id, organization_id, first_name, last_name, work_email, hire_date, stage, exit_date, department_id) values
  ('50000000-0000-0000-0000-000000001701', '10000000-0000-0000-0000-000000001701', 'Ana', 'Gen', 'ana-' || current_setting('test.run') || '@b16g-one.com', '2020-01-10', 'active', null, '40000000-0000-0000-0000-0000000017a1'),
  ('50000000-0000-0000-0000-000000001702', '10000000-0000-0000-0000-000000001701', 'Beto', 'Gen', null, '2020-01-10', 'active', null, '40000000-0000-0000-0000-0000000017a1'),
  ('50000000-0000-0000-0000-000000001703', '10000000-0000-0000-0000-000000001701', 'Caro', 'Gen', 'caro-' || current_setting('test.run') || '@b16g-one.com', '2020-01-10', 'exited', '2024-01-10', '40000000-0000-0000-0000-0000000017a1'),
  ('50000000-0000-0000-0000-0000000017f1', '10000000-0000-0000-0000-000000001702', 'Fede', 'Dos', 'fede-' || current_setting('test.run') || '@b16g-two.com', '2020-01-10', 'active', null, '40000000-0000-0000-0000-0000000017b1');

create or replace function pg_temp.put_object(path text) returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', path, jsonb_build_object('size', 1200, 'mimetype', 'application/pdf'));
$$;
create or replace function pg_temp.file_json(id uuid) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'originalName', 'constancia.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 1200, 'sha256', repeat('cd', 32), 'scanStatus', 'skipped');
$$;
-- Puts an object for the employee area (save) or the documents area (sign) and returns p_file.
create or replace function pg_temp.emp_file(emp uuid) returns jsonb language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  perform pg_temp.put_object('10000000-0000-0000-0000-000000001701/employees/' || emp || '/' || v);
  return pg_temp.file_json(v);
end $$;
create or replace function pg_temp.doc_file() returns jsonb language plpgsql as $$
declare v uuid := gen_random_uuid();
begin
  perform pg_temp.put_object('10000000-0000-0000-0000-000000001701/documents/' || v);
  return pg_temp.file_json(v);
end $$;
create or replace function pg_temp.link() returns jsonb language sql as $$
  select jsonb_build_object('tokenNonce', substr(replace(gen_random_uuid()::text, '-', '') || 'abcdefgh', 1, 22),
    'tokenHash', encode(extensions.digest(gen_random_uuid()::text, 'sha256'), 'hex'));
$$;
grant execute on function pg_temp.put_object(text), pg_temp.file_json(uuid), pg_temp.emp_file(uuid),
  pg_temp.doc_file(), pg_temp.link() to authenticated;

create or replace function pg_temp.mk(name text, body text) returns uuid language plpgsql as $$
declare t uuid;
begin
  t := public.create_document_template('10000000-0000-0000-0000-000000001701',
    jsonb_build_object('name', name, 'category', 'employment', 'defaultLocale', 'es'));
  perform public.save_document_template_draft('10000000-0000-0000-0000-000000001701', t, jsonb_build_object(
    'settings', '{"pageSize": "A4"}'::jsonb, 'customFields', '[]'::jsonb,
    'contents', jsonb_build_array(jsonb_build_object('locale', 'es', 'title', name || ' {{nombre}}', 'body', body))), 1);
  perform public.publish_document_template('10000000-0000-0000-0000-000000001701', t, 2);
  return t;
end $$;

select plan(42);

select pg_temp.login('00000000-0000-0000-0000-0000000017a1');
select set_config('test.ta', pg_temp.mk('Constancia', '<p>Hola {{nombre}}</p>')::text, true);
select set_config('test.ts', pg_temp.mk('Contrato', '<p>CUIL {{cuil}}</p>')::text, true);
select set_config('test.tx', pg_temp.mk('Archivada', '<p>x</p>')::text, true);
select public.archive_document_template('10000000-0000-0000-0000-000000001701', current_setting('test.tx')::uuid, true);
select set_config('test.va', (select current_version_id::text from public.document_templates where id = current_setting('test.ta')::uuid), true);
select set_config('test.vs', (select current_version_id::text from public.document_templates where id = current_setting('test.ts')::uuid), true);
select set_config('test.vx', (select current_version_id::text from public.document_templates where id = current_setting('test.tx')::uuid), true);
select set_config('test.td', public.create_document_template('10000000-0000-0000-0000-000000001701',
  '{"name": "Borrador", "category": "other"}')::text, true);
select set_config('test.vd', (select id::text from public.document_template_versions where template_id = current_setting('test.td')::uuid), true);

-- 1. Permissions in save mode.
select pg_temp.login('00000000-0000-0000-0000-0000000017a3');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'Constancia Ana', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, '42501', null, 'documents:edit alone cannot save');
select pg_temp.login('00000000-0000-0000-0000-0000000017a5');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'Constancia Ana', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, '42501', null, 'documents:edit + records:view cannot save');
select pg_temp.login('00000000-0000-0000-0000-0000000017a6');
select set_config('test.g1', gen_random_uuid()::text, true);
select lives_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', current_setting('test.g1')::uuid,
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'Constancia Ana', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, 'with records:edit it saves');
select pg_temp.login('00000000-0000-0000-0000-0000000017a7');
select lives_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'Constancia Ana', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, 'with payroll:edit it saves');

-- 5. Record row and immutability.
select pg_temp.logout();
select is((select ef.source::text from public.generated_documents g join public.employee_files ef on ef.id = g.employee_file_id
  where g.id = current_setting('test.g1')::uuid), 'generated', 'employee_files row with source generated');
select throws_ok($$ update public.generated_documents set title = 'x' where id = current_setting('test.g1')::uuid $$,
  '42501', null, 'generated_documents is immutable');
select throws_ok($$ delete from public.generated_documents where id = current_setting('test.g1')::uuid $$,
  '42501', null, 'generated_documents cannot be deleted while the org exists');

-- Same p_id again → already_done.
select pg_temp.login('00000000-0000-0000-0000-0000000017a6');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', current_setting('test.g1')::uuid,
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'Constancia Ana', '{nombre}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, 'P0001', 'already_done', 'same request id → already_done');

-- 2. Sensitive version needs records:edit.
select pg_temp.login('00000000-0000-0000-0000-0000000017a7');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.vs')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'Contrato Ana', '{cuil}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, '42501', null, 'sensitive version without records:edit');
select pg_temp.login('00000000-0000-0000-0000-0000000017a5');
select throws_ok($$ select public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.vs')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'Contrato Ana', '{cuil}',
  pg_temp.doc_file(), pg_temp.link(), '{"expiresInDays": 30}', null) $$, '42501', null, 'sensitive sign without records:edit');

-- 3. Draft, archived, other org.
select pg_temp.login('00000000-0000-0000-0000-0000000017a6');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.vd')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'x', '{}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, 'P0001', 'not_published', 'draft cannot generate');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.vx')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'x', '{}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, 'P0001', 'template_archived', 'archived cannot generate');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-0000000017f1', 'x', '{}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, 'P0002', null, 'employee of another org');
select pg_temp.login('00000000-0000-0000-0000-0000000017b1');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001702', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-0000000017f1', 'x', '{}', null, null) $$,
  'P0001', 'not_published', 'version of another org');

-- 4. Missing object.
select pg_temp.login('00000000-0000-0000-0000-0000000017a6');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'x', '{}',
  pg_temp.file_json(gen_random_uuid()), null) $$, 'P0001', 'object_mismatch', 'missing object → object_mismatch');

-- 6. Sign mode with documents:edit + records:view.
select pg_temp.login('00000000-0000-0000-0000-0000000017a5');
select set_config('test.l1', pg_temp.link()::text, true);
select set_config('test.s1', public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'Constancia Ana', '{nombre}',
  pg_temp.doc_file(), current_setting('test.l1')::jsonb, '{"expiresInDays": 30}', null)::text, true);
select pg_temp.logout();
-- Planted link (20270121000000_link_hash_verification.sql): the pair the caller chose is stored as
-- is; the Worker reads that nonce, cannot re-derive the hash and answers /sign invalid
-- (link_hash_verification.test.sql, src/server/signatures/planted-link.test.ts).
select is(public.link_token_nonce('signature', current_setting('test.l1')::jsonb ->> 'tokenHash'),
  jsonb_build_object('found', true, 'nonce', current_setting('test.l1')::jsonb ->> 'tokenNonce'),
  'the Worker reads the nonce the caller passed to send_generated_document_for_signature');
select ok((select d.signature_required from public.documents d where d.id = (current_setting('test.s1')::jsonb ->> 'documentId')::uuid),
  'sign creates a signature_required document');
select is((select count(*)::int from public.document_recipients r where r.document_id = (current_setting('test.s1')::jsonb ->> 'documentId')::uuid),
  1, 'one recipient');
select is((select count(*)::int from public.email_outbox o where o.kind = 'signature_request'
  and o.params ->> 'documentId' = current_setting('test.s1')::jsonb ->> 'documentId'), 1, 'one signature_request outbox');

-- 7. Exited, no mail.
select pg_temp.login('00000000-0000-0000-0000-0000000017a6');
select throws_ok($$ select public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001703', 'x', '{}',
  pg_temp.doc_file(), pg_temp.link(), '{"expiresInDays": 30}', null) $$, 'P0001', 'employee_exited', 'exited in sign mode');
select lives_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001703', 'x', '{}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001703'), null) $$, 'exited in save mode works');
select throws_ok($$ select public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001702', 'x', '{}',
  pg_temp.doc_file(), pg_temp.link(), '{"expiresInDays": 30}', null) $$, 'P0001', 'recipient_without_email', 'no mail');
select throws_ok($$ select public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'x', '{}',
  pg_temp.doc_file(), pg_temp.link(), '{"expiresInDays": 30, "dueDate": "2020-01-01"}', null) $$, 'P0001', 'due_date_past', 'due date in the past');

-- 8. Jobs.
select throws_ok($$ select public.create_generation_job('10000000-0000-0000-0000-000000001701', current_setting('test.va')::uuid,
  'es', 'save', (select array_agg(gen_random_uuid()) from generate_series(1, 201)), null) $$, '22023', null, 'more than 200 employees');
select throws_ok($$ select public.create_generation_job('10000000-0000-0000-0000-000000001701', current_setting('test.va')::uuid,
  'es', 'sign', array['50000000-0000-0000-0000-000000001703']::uuid[], '{"expiresInDays": 30}') $$, 'P0002', null, 'exited cannot be in a sign job');
select set_config('test.job', public.create_generation_job('10000000-0000-0000-0000-000000001701', current_setting('test.va')::uuid,
  'es', 'sign', array['50000000-0000-0000-0000-000000001701', '50000000-0000-0000-0000-000000001702']::uuid[],
  '{"expiresInDays": 20}')::text, true);
select set_config('test.i1', (select id::text from public.document_generation_items where job_id = current_setting('test.job')::uuid
  and employee_id = '50000000-0000-0000-0000-000000001701'), true);
select set_config('test.i2', (select id::text from public.document_generation_items where job_id = current_setting('test.job')::uuid
  and employee_id = '50000000-0000-0000-0000-000000001702'), true);
select throws_ok($$ select public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'x', '{}',
  pg_temp.doc_file(), pg_temp.link(), '{"expiresInDays": 30}', current_setting('test.i1')::uuid) $$, '22023', null, 'p_sign with a job item');
select throws_ok($$ select public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001702', 'x', '{}',
  pg_temp.doc_file(), pg_temp.link(), null, current_setting('test.i1')::uuid) $$, 'P0001', 'invalid', 'item of another employee');

-- 9. Version fixed: publishing v2 does not stop the job.
select pg_temp.login('00000000-0000-0000-0000-0000000017a1');
select public.save_document_template_draft('10000000-0000-0000-0000-000000001701', current_setting('test.ta')::uuid, jsonb_build_object(
  'settings', '{"pageSize": "A4"}'::jsonb, 'contents', '[{"locale": "es", "title": "Constancia v2", "body": "<p>v2</p>"}]'::jsonb), null);
select public.publish_document_template('10000000-0000-0000-0000-000000001701', current_setting('test.ta')::uuid, 1);
select pg_temp.login('00000000-0000-0000-0000-0000000017a6');
select lives_ok($$ select public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'Constancia Ana', '{nombre}',
  pg_temp.doc_file(), pg_temp.link(), null, current_setting('test.i1')::uuid) $$, 'job item keeps v1 after v2 is published');
select is((select status::text from public.document_generation_items where id = current_setting('test.i1')::uuid), 'sent', 'item sent');
select throws_ok($$ select public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'x', '{}',
  pg_temp.doc_file(), pg_temp.link(), null, current_setting('test.i1')::uuid) $$, 'P0001', 'already_done', 'second call with the item');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001701', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001701', 'x', '{}',
  pg_temp.emp_file('50000000-0000-0000-0000-000000001701'), null) $$, 'P0001', 'not_published', 'individual request with old v1');

select lives_ok($$ select public.mark_generation_item_failed('10000000-0000-0000-0000-000000001701', current_setting('test.i2')::uuid,
  'recipient_without_email') $$, 'mark failed from pending');
select is((select status::text from public.document_generation_jobs where id = current_setting('test.job')::uuid), 'done', 'job done');
select is(public.retry_generation_items('10000000-0000-0000-0000-000000001701', current_setting('test.job')::uuid), 1, 'retry failed → pending');
select lives_ok($$ select public.cancel_generation_job('10000000-0000-0000-0000-000000001701', current_setting('test.job')::uuid) $$, 'cancel');
select is((select status::text from public.document_generation_items where id = current_setting('test.i2')::uuid), 'skipped', 'cancel skips pending');

-- Expired job.
select set_config('test.job2', public.create_generation_job('10000000-0000-0000-0000-000000001701',
  (select current_version_id from public.document_templates where id = current_setting('test.ta')::uuid),
  'es', 'save', array['50000000-0000-0000-0000-000000001701']::uuid[], null)::text, true);
select pg_temp.logout();
update public.document_generation_jobs set created_at = now() - interval '8 days' where id = current_setting('test.job2')::uuid;
select pg_temp.login('00000000-0000-0000-0000-0000000017a6');
select throws_ok($$ select public.cancel_generation_job('10000000-0000-0000-0000-000000001701', current_setting('test.job2')::uuid) $$,
  'P0001', 'job_expired', 'job older than 7 days → job_expired');

-- 10, 11. Rate limit counter and audit.
select pg_temp.logout();
select ok((select hits >= 2 from private.rate_limits where bucket = 'docgen:sign:10000000-0000-0000-0000-000000001701' order by window_start desc limit 1),
  'the per-company sign bucket counts');
select ok((select count(*) > 0 from public.audit_log where organization_id = '10000000-0000-0000-0000-000000001701'
  and action = 'document.generated' and metadata ? 'usesSensitive' and not (metadata ? 'title')), 'document.generated audit without title');

-- RLS by mode.
select pg_temp.login('00000000-0000-0000-0000-0000000017a8');
select is((select count(*)::int from public.generated_documents where mode = 'save'), 0, 'documents:view does not see save rows');
select ok((select count(*) > 0 from public.generated_documents where mode = 'sign'), 'documents:view sees sign rows');

-- Org deletion removes everything.
select pg_temp.logout();
delete from public.organizations where id = '10000000-0000-0000-0000-000000001701';
select is((select count(*)::int from public.generated_documents where organization_id = '10000000-0000-0000-0000-000000001701')
  + (select count(*)::int from public.document_template_versions where organization_id = '10000000-0000-0000-0000-000000001701'),
  0, 'deleting the organization removes versions and generated documents');

select * from finish();
rollback;

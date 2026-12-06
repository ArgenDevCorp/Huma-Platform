-- B16 security review: cross-organization calls on every RPC, ids of another organization with
-- the caller's own p_org, sensitive versions without records:edit, drafts hidden from
-- documents:edit, direct DML denied, forced RLS, anon without execute and variable keys only in
-- generated_documents.variables.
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

-- a1 owner, a3 documents:edit, a5 documents:edit + records:view, b1 owner of org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000018a1', 'o-' || current_setting('test.run') || '@b16r-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000018a3', 'd-' || current_setting('test.run') || '@b16r-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000018a5', 'dv-' || current_setting('test.run') || '@b16r-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000018b1', 'o2-' || current_setting('test.run') || '@b16r-two.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000001801', 'B16R One', 'b16r-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000001802', 'B16R Two', 'b16r-two-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000018a1', '10000000-0000-0000-0000-000000001801', '00000000-0000-0000-0000-0000000018a1', 'owner'),
  ('20000000-0000-0000-0000-0000000018a3', '10000000-0000-0000-0000-000000001801', '00000000-0000-0000-0000-0000000018a3', 'member'),
  ('20000000-0000-0000-0000-0000000018a5', '10000000-0000-0000-0000-000000001801', '00000000-0000-0000-0000-0000000018a5', 'member'),
  ('20000000-0000-0000-0000-0000000018b1', '10000000-0000-0000-0000-000000001802', '00000000-0000-0000-0000-0000000018b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000018a3', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000018a5', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000018a5', 'records', 'view');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000018a1', '10000000-0000-0000-0000-000000001801', 'Area A'),
  ('40000000-0000-0000-0000-0000000018b1', '10000000-0000-0000-0000-000000001802', 'Area B');
insert into public.employees (id, organization_id, first_name, last_name, work_email, hire_date, stage, department_id) values
  ('50000000-0000-0000-0000-000000001801', '10000000-0000-0000-0000-000000001801', 'Ana', 'Rev', 'ana-' || current_setting('test.run') || '@b16r-one.com', '2020-01-10', 'active', '40000000-0000-0000-0000-0000000018a1'),
  ('50000000-0000-0000-0000-0000000018f1', '10000000-0000-0000-0000-000000001802', 'Fede', 'Rev', 'fede-' || current_setting('test.run') || '@b16r-two.com', '2020-01-10', 'active', '40000000-0000-0000-0000-0000000018b1');

create or replace function pg_temp.emp_file(emp uuid) returns jsonb language plpgsql security definer as $$
declare v uuid := gen_random_uuid();
begin
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', '10000000-0000-0000-0000-000000001801/employees/' || emp || '/' || v,
    jsonb_build_object('size', 1200, 'mimetype', 'application/pdf'));
  return jsonb_build_object('id', v, 'originalName', 'constancia.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 1200, 'sha256', repeat('cd', 32), 'scanStatus', 'skipped');
end $$;
grant execute on function pg_temp.emp_file(uuid) to authenticated;

create or replace function pg_temp.draft(title text, body text) returns jsonb language sql as $$
  select jsonb_build_object('settings', '{"pageSize": "A4"}'::jsonb, 'customFields', '[]'::jsonb,
    'contents', jsonb_build_array(jsonb_build_object('locale', 'es', 'title', title, 'body', body)));
$$;
grant execute on function pg_temp.draft(text, text) to authenticated;

create or replace function pg_temp.mk(name text, body text) returns uuid language plpgsql as $$
declare t uuid;
begin
  t := public.create_document_template('10000000-0000-0000-0000-000000001801',
    jsonb_build_object('name', name, 'category', 'employment', 'defaultLocale', 'es'));
  perform public.save_document_template_draft('10000000-0000-0000-0000-000000001801', t, pg_temp.draft(name, body), 1);
  perform public.publish_document_template('10000000-0000-0000-0000-000000001801', t, 2);
  return t;
end $$;

select plan(55);

-- Fixtures in org1: a basic and a sensitive published template, a draft on top of the basic
-- one, a block and a save job with one item.
select pg_temp.login('00000000-0000-0000-0000-0000000018a1');
select set_config('test.ta', pg_temp.mk('Constancia', '<p>Hola {{nombre}}</p>')::text, true);
select set_config('test.ts', pg_temp.mk('Contrato', '<p>CUIL {{cuil}}</p>')::text, true);
select set_config('test.va', (select current_version_id::text from public.document_templates where id = current_setting('test.ta')::uuid), true);
select set_config('test.vs', (select current_version_id::text from public.document_templates where id = current_setting('test.ts')::uuid), true);
select public.save_document_template_draft('10000000-0000-0000-0000-000000001801', current_setting('test.ta')::uuid,
  pg_temp.draft('Borrador', '<p>Borrador {{nombre}}</p>'), null);
select set_config('test.blk', public.upsert_template_block('10000000-0000-0000-0000-000000001801', null,
  '{"key": "firma", "kind": "signature", "name": "Firma", "body": "<p>{{empresa}}</p>"}')::text, true);
select set_config('test.job', public.create_generation_job('10000000-0000-0000-0000-000000001801', current_setting('test.va')::uuid,
  'es', 'save', array['50000000-0000-0000-0000-000000001801']::uuid[], null)::text, true);
select set_config('test.item', (select id::text from public.document_generation_items where job_id = current_setting('test.job')::uuid), true);

-- 1. A member of another organization is rejected by every RPC (42501 before anything else).
select pg_temp.login('00000000-0000-0000-0000-0000000018b1');
select throws_ok($$ select public.create_document_template('10000000-0000-0000-0000-000000001801', '{"name": "x", "category": "other"}') $$,
  '42501', null, 'other org: create_document_template');
select throws_ok($$ select public.copy_document_template('10000000-0000-0000-0000-000000001801', 'k', '{}') $$,
  '42501', null, 'other org: copy_document_template');
select throws_ok($$ select public.update_document_template('10000000-0000-0000-0000-000000001801', current_setting('test.ta')::uuid, '{}') $$,
  '42501', null, 'other org: update_document_template');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001801', current_setting('test.ta')::uuid,
  pg_temp.draft('x', '<p>x</p>'), 1) $$, '42501', null, 'other org: save_document_template_draft');
select throws_ok($$ select public.publish_document_template('10000000-0000-0000-0000-000000001801', current_setting('test.ta')::uuid, 1) $$,
  '42501', null, 'other org: publish_document_template');
select throws_ok($$ select public.discard_document_template_draft('10000000-0000-0000-0000-000000001801', current_setting('test.ta')::uuid) $$,
  '42501', null, 'other org: discard_document_template_draft');
select throws_ok($$ select public.restore_document_template_version('10000000-0000-0000-0000-000000001801', current_setting('test.ta')::uuid,
  current_setting('test.va')::uuid, 1) $$, '42501', null, 'other org: restore_document_template_version');
select throws_ok($$ select public.archive_document_template('10000000-0000-0000-0000-000000001801', current_setting('test.ta')::uuid, true) $$,
  '42501', null, 'other org: archive_document_template');
select throws_ok($$ select public.upsert_template_block('10000000-0000-0000-0000-000000001801', null,
  '{"key": "x_y", "kind": "custom", "name": "x", "body": "<p>x</p>"}') $$, '42501', null, 'other org: upsert_template_block');
select throws_ok($$ select public.archive_template_block('10000000-0000-0000-0000-000000001801', current_setting('test.blk')::uuid, true) $$,
  '42501', null, 'other org: archive_template_block');
select throws_ok($$ select public.log_document_preview('10000000-0000-0000-0000-000000001801', current_setting('test.va')::uuid,
  '50000000-0000-0000-0000-000000001801') $$, '42501', null, 'other org: log_document_preview');
select throws_ok($$ select public.create_generation_job('10000000-0000-0000-0000-000000001801', current_setting('test.va')::uuid,
  'es', 'save', array['50000000-0000-0000-0000-000000001801']::uuid[], null) $$, '42501', null, 'other org: create_generation_job');
select throws_ok($$ select public.cancel_generation_job('10000000-0000-0000-0000-000000001801', current_setting('test.job')::uuid) $$,
  '42501', null, 'other org: cancel_generation_job');
select throws_ok($$ select public.retry_generation_items('10000000-0000-0000-0000-000000001801', current_setting('test.job')::uuid) $$,
  '42501', null, 'other org: retry_generation_items');
select throws_ok($$ select public.mark_generation_item_failed('10000000-0000-0000-0000-000000001801', current_setting('test.item')::uuid, 'x') $$,
  '42501', null, 'other org: mark_generation_item_failed');
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001801', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001801', 't', '{}', null, null) $$,
  '42501', null, 'other org: register_generated_document');
select throws_ok($$ select public.send_generated_document_for_signature('10000000-0000-0000-0000-000000001801', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001801', 't', '{}', null, null, null, null) $$,
  '42501', null, 'other org: send_generated_document_for_signature');

-- 2. Ids of org1 with the caller's own org2 → not found (nothing crosses organizations).
select throws_ok($$ select public.update_document_template('10000000-0000-0000-0000-000000001802', current_setting('test.ta')::uuid,
  '{"name": "x"}') $$, 'P0002', null, 'foreign template: update');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001802', current_setting('test.ta')::uuid,
  pg_temp.draft('x', '<p>x</p>'), 1) $$, 'P0002', null, 'foreign template: save draft');
select throws_ok($$ select public.publish_document_template('10000000-0000-0000-0000-000000001802', current_setting('test.ta')::uuid, 1) $$,
  'P0002', null, 'foreign template: publish');
select throws_ok($$ select public.discard_document_template_draft('10000000-0000-0000-0000-000000001802', current_setting('test.ta')::uuid) $$,
  'P0002', null, 'foreign template: discard');
select throws_ok($$ select public.restore_document_template_version('10000000-0000-0000-0000-000000001802', current_setting('test.ta')::uuid,
  current_setting('test.va')::uuid, null) $$, 'P0002', null, 'foreign template: restore');
select throws_ok($$ select public.archive_document_template('10000000-0000-0000-0000-000000001802', current_setting('test.ta')::uuid, true) $$,
  'P0002', null, 'foreign template: archive');
select throws_ok($$ select public.upsert_template_block('10000000-0000-0000-0000-000000001802', current_setting('test.blk')::uuid,
  '{"name": "x", "body": "<p>x</p>"}') $$, 'P0002', null, 'foreign block: update');
select throws_ok($$ select public.archive_template_block('10000000-0000-0000-0000-000000001802', current_setting('test.blk')::uuid, true) $$,
  'P0002', null, 'foreign block: archive');
select throws_ok($$ select public.log_document_preview('10000000-0000-0000-0000-000000001802', current_setting('test.va')::uuid,
  '50000000-0000-0000-0000-0000000018f1') $$, 'P0002', null, 'foreign version: preview');
select throws_ok($$ select public.create_generation_job('10000000-0000-0000-0000-000000001802', current_setting('test.va')::uuid,
  'es', 'save', array['50000000-0000-0000-0000-0000000018f1']::uuid[], null) $$, 'P0001', 'not_published', 'foreign version: job');
select throws_ok($$ select public.cancel_generation_job('10000000-0000-0000-0000-000000001802', current_setting('test.job')::uuid) $$,
  'P0002', null, 'foreign job: cancel');
select throws_ok($$ select public.retry_generation_items('10000000-0000-0000-0000-000000001802', current_setting('test.job')::uuid) $$,
  'P0002', null, 'foreign job: retry');
select throws_ok($$ select public.mark_generation_item_failed('10000000-0000-0000-0000-000000001802', current_setting('test.item')::uuid, 'x') $$,
  'P0002', null, 'foreign item: mark failed');

-- 3. Sensitive version without records:edit: preview and job are refused too.
select pg_temp.login('00000000-0000-0000-0000-0000000018a5');
select throws_ok($$ select public.log_document_preview('10000000-0000-0000-0000-000000001801', current_setting('test.vs')::uuid,
  '50000000-0000-0000-0000-000000001801') $$, '42501', null, 'sensitive preview without records:edit');
select throws_ok($$ select public.create_generation_job('10000000-0000-0000-0000-000000001801', current_setting('test.vs')::uuid,
  'es', 'sign', array['50000000-0000-0000-0000-000000001801']::uuid[], '{"expiresInDays": 30}') $$,
  '42501', null, 'sensitive job without records:edit');

-- 4. documents:edit alone sees published versions but never the draft.
select pg_temp.login('00000000-0000-0000-0000-0000000018a3');
select ok((select count(*) > 0 from public.document_template_versions where published_at is not null), 'documents:edit sees published versions');
select is((select count(*)::int from public.document_template_versions where published_at is null), 0, 'documents:edit does not see drafts');
select is((select count(*)::int from public.document_template_contents where title = 'Borrador'), 0, 'documents:edit does not see draft contents');

-- 5. Direct writes are denied even to the owner (only select is granted).
select pg_temp.login('00000000-0000-0000-0000-0000000018a1');
select throws_ok($$ insert into public.template_blocks (organization_id, key, kind, name, body)
  values ('10000000-0000-0000-0000-000000001801', 'zz', 'custom', 'x', 'x') $$, '42501', null, 'insert template_blocks denied');
select throws_ok($$ insert into public.document_generation_items (organization_id, job_id, employee_id)
  values ('10000000-0000-0000-0000-000000001801', current_setting('test.job')::uuid, '50000000-0000-0000-0000-000000001801') $$,
  '42501', null, 'insert document_generation_items denied');
select throws_ok($$ update public.template_blocks set name = 'x' $$, '42501', null, 'update template_blocks denied');
select throws_ok($$ update public.document_templates set name = 'x' $$, '42501', null, 'update document_templates denied');
select throws_ok($$ update public.document_template_versions set uses_sensitive = false $$, '42501', null, 'update versions denied');
select throws_ok($$ update public.document_template_contents set body = 'x' $$, '42501', null, 'update contents denied');
select throws_ok($$ update public.document_generation_jobs set status = 'open' $$, '42501', null, 'update jobs denied');
select throws_ok($$ update public.document_generation_items set status = 'pending' $$, '42501', null, 'update items denied');
select throws_ok($$ update public.generated_documents set title = 'x' $$, '42501', null, 'update generated_documents denied');
select throws_ok($$ delete from public.template_blocks $$, '42501', null, 'delete template_blocks denied');
select throws_ok($$ delete from public.document_templates $$, '42501', null, 'delete document_templates denied');
select throws_ok($$ delete from public.document_template_versions $$, '42501', null, 'delete versions denied');
select throws_ok($$ delete from public.document_template_contents $$, '42501', null, 'delete contents denied');
select throws_ok($$ delete from public.document_generation_jobs $$, '42501', null, 'delete jobs denied');
select throws_ok($$ delete from public.document_generation_items $$, '42501', null, 'delete items denied');
select throws_ok($$ delete from public.generated_documents $$, '42501', null, 'delete generated_documents denied');

-- 6. generated_documents.variables only takes variable keys.
select throws_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001801', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001801', 'Constancia Ana', array['20-12345678-3'],
  pg_temp.emp_file('50000000-0000-0000-0000-000000001801'), null) $$, '22023', 'invalid variables', 'free text in variables is refused');
select lives_ok($$ select public.register_generated_document('10000000-0000-0000-0000-000000001801', gen_random_uuid(),
  current_setting('test.va')::uuid, 'es', '50000000-0000-0000-0000-000000001801', 'Constancia Ana', array['nombre', 'campo_fin'],
  pg_temp.emp_file('50000000-0000-0000-0000-000000001801'), null) $$, 'catalog and field keys are accepted');

-- 7. Forced RLS on the 7 tables and no execute for anon.
select pg_temp.logout();
select is((select count(*)::int from pg_class c where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
  and c.relname in ('template_blocks', 'document_templates', 'document_template_versions', 'document_template_contents',
                    'document_generation_jobs', 'document_generation_items', 'generated_documents')
  and c.relrowsecurity and c.relforcerowsecurity), 7, 'RLS enabled and forced on the 7 tables');
select is((select count(*)::int from pg_proc p where p.pronamespace = 'public'::regnamespace
  and p.proname in ('create_document_template', 'copy_document_template', 'update_document_template',
    'save_document_template_draft', 'publish_document_template', 'discard_document_template_draft',
    'restore_document_template_version', 'archive_document_template', 'upsert_template_block', 'archive_template_block',
    'log_document_preview', 'create_generation_job', 'cancel_generation_job', 'retry_generation_items',
    'mark_generation_item_failed', 'register_generated_document', 'send_generated_document_for_signature')
  and has_function_privilege('anon', p.oid, 'execute')), 0, 'anon cannot execute any B16 RPC');

select * from finish();
rollback;

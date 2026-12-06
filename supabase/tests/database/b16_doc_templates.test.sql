-- B16 T1: document templates, versions, contents and company blocks (docs/B16-DESIGN.md).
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

-- a1 owner org1, a2 templates:view, a3 documents:edit only, a4 nothing, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000016a1', 'owner1-' || current_setting('test.run') || '@b16-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000016a2', 'tview-' || current_setting('test.run') || '@b16-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000016a3', 'dedit-' || current_setting('test.run') || '@b16-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000016a4', 'none-' || current_setting('test.run') || '@b16-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000016b1', 'owner2-' || current_setting('test.run') || '@b16-two.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000001601', 'B16 One', 'b16-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000001602', 'B16 Two', 'b16-two-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000016a1', '10000000-0000-0000-0000-000000001601', '00000000-0000-0000-0000-0000000016a1', 'owner'),
  ('20000000-0000-0000-0000-0000000016a2', '10000000-0000-0000-0000-000000001601', '00000000-0000-0000-0000-0000000016a2', 'member'),
  ('20000000-0000-0000-0000-0000000016a3', '10000000-0000-0000-0000-000000001601', '00000000-0000-0000-0000-0000000016a3', 'member'),
  ('20000000-0000-0000-0000-0000000016a4', '10000000-0000-0000-0000-000000001601', '00000000-0000-0000-0000-0000000016a4', 'member'),
  ('20000000-0000-0000-0000-0000000016b1', '10000000-0000-0000-0000-000000001602', '00000000-0000-0000-0000-0000000016b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000016a2', 'templates', 'view'),
  ('20000000-0000-0000-0000-0000000016a3', 'documents', 'edit');

create or replace function pg_temp.draft(p_body_es text, p_title_es text default 'Constancia {{nombre}}',
  p_fields jsonb default '[]'::jsonb, p_body_en text default null) returns jsonb language sql as $$
  select jsonb_build_object(
    'settings', jsonb_build_object('pageSize', 'A4', 'margins', 'normal', 'font', 'sans', 'fontSize', 11),
    'customFields', p_fields,
    'contents', jsonb_build_array(jsonb_build_object('locale', 'es', 'title', p_title_es, 'body', p_body_es))
      || case when p_body_en is null then '[]'::jsonb
              else jsonb_build_array(jsonb_build_object('locale', 'en', 'title', 'Certificate', 'body', p_body_en)) end);
$$;

select plan(43);

-- ---------------------------------------------------------------------------
-- Create, save, publish
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000016a1');
select set_config('test.tpl', public.create_document_template('10000000-0000-0000-0000-000000001601',
  '{"name": "Constancia", "category": "employment", "defaultLocale": "es"}')::text, true);
select is((select count(*)::int from public.document_template_versions where template_id = current_setting('test.tpl')::uuid and published_at is null),
  1, 'create_document_template creates the empty draft');

select is(public.save_document_template_draft('10000000-0000-0000-0000-000000001601', current_setting('test.tpl')::uuid,
  pg_temp.draft('<p>Hola {{nombre}}</p>'), 1), 2, 'saving the draft bumps the revision');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>x</p>'), 1) $$, 'P0001', 'stale_revision', 'old revision → stale_revision');

select is(public.publish_document_template('10000000-0000-0000-0000-000000001601', current_setting('test.tpl')::uuid, 2),
  1, 'first publication is version 1');
select is((select t.current_version_id from public.document_templates t where t.id = current_setting('test.tpl')::uuid),
  (select v.id from public.document_template_versions v where v.template_id = current_setting('test.tpl')::uuid and v.version_no = 1),
  'publish sets current_version_id');
select set_config('test.v1', (select v.id::text from public.document_template_versions v
  where v.template_id = current_setting('test.tpl')::uuid and v.version_no = 1), true);

-- Second version, with {{cuil}} only in the English body.
select is(public.save_document_template_draft('10000000-0000-0000-0000-000000001601', current_setting('test.tpl')::uuid,
  pg_temp.draft('<p>Hola</p>', 'Constancia', '[]', '<p>CUIL {{cuil}}</p>'), null), 1,
  'a new draft from a published template starts at revision 1');
select ok((select uses_sensitive from public.document_template_versions where template_id = current_setting('test.tpl')::uuid and published_at is null),
  'uses_sensitive is true with {{cuil}} in the en body');
select is(public.publish_document_template('10000000-0000-0000-0000-000000001601', current_setting('test.tpl')::uuid, 1),
  2, 'second publication is version 2');
select ok((select uses_sensitive from public.document_template_versions where id <> current_setting('test.v1')::uuid
  and template_id = current_setting('test.tpl')::uuid and version_no = 2), 'published v2 keeps uses_sensitive');
select ok(not (select uses_sensitive from public.document_template_versions where id = current_setting('test.v1')::uuid),
  'v1 without sensitive variables is false');

-- uses_sensitive cannot come from the payload.
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>x</p>') || '{"usesSensitive": false}', null) $$,
  '22023', null, 'unknown draft keys (usesSensitive) are rejected');

-- Entities do not count as variables.
select lives_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>&#123;&#123;cuil&#125;&#125;</p>'), null) $$, 'entity braces save');
select ok(not (select uses_sensitive from public.document_template_versions where template_id = current_setting('test.tpl')::uuid and published_at is null),
  'entity-encoded braces do not mark uses_sensitive');

-- Text checks.
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>x</p>', 'T {{cuil}}'), 1) $$, '22023', 'restricted_variables_in_title', 'cuil in title');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>x</p>', 'T {{fecha_nacimiento}}'), 1) $$, '22023', 'restricted_variables_in_title', 'personal in title');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>x</p>', 'T {{campo_x}}', '[{"key":"campo_x","label":"X","type":"text","required":true}]'), 1) $$,
  '22023', 'restricted_variables_in_title', 'custom field in title');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>{{no_existe}}</p>'), 1) $$, '22023', 'unknown_variables', 'unknown variable');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>{{campo_x}}</p>'), 1) $$, '22023', 'undeclared_field', 'undeclared field');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>x</p>', 'T', '[{"key":"campo_1","label":"X","type":"text","required":true}]'), 1) $$,
  '22023', null, 'digits in a field key are rejected');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>x</p>') || '{"settings": {"pageSize": "A3"}}', 1) $$,
  '22023', null, 'invalid settings are rejected');
select throws_ok(format($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft('<p>x</p>', 'T', %L), 1) $$,
  (select jsonb_agg(jsonb_build_object('key', 'campo_' || repeat('a', g), 'label', 'L', 'type', 'text', 'required', false))
   from generate_series(1, 21) g)), '22023', null, 'more than 20 fields are rejected');
select throws_ok($$ select public.save_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, pg_temp.draft(repeat('a', 50001)), 1) $$, '22023', null, 'body over 50,000 chars');

-- Publish without a default-locale body.
select set_config('test.tpl2', public.create_document_template('10000000-0000-0000-0000-000000001601',
  '{"name": "Vacía", "category": "other", "defaultLocale": "es"}')::text, true);
select throws_ok($$ select public.publish_document_template('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl2')::uuid, 1) $$, '22023', 'missing_default_body', 'publishing without body fails');

-- Restore v1 into the draft, discard.
select lives_ok($$ select public.restore_document_template_version('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid, current_setting('test.v1')::uuid,
  (select revision from public.document_template_versions where template_id = current_setting('test.tpl')::uuid and published_at is null)) $$,
  'restore a version into the draft');
select lives_ok($$ select public.discard_document_template_draft('10000000-0000-0000-0000-000000001601',
  current_setting('test.tpl')::uuid) $$, 'discard the draft');
select is((select count(*)::int from public.document_template_versions where template_id = current_setting('test.tpl')::uuid and published_at is null),
  0, 'a published template can have no draft');

-- Immutability (as table owner).
select pg_temp.logout();
select throws_ok($$ update public.document_template_versions set settings = settings where id = current_setting('test.v1')::uuid $$,
  '42501', null, 'published version cannot be updated');
select throws_ok($$ update public.document_template_contents set title = 'x' where version_id = current_setting('test.v1')::uuid $$,
  '42501', null, 'published content cannot be updated');
select throws_ok($$ delete from public.document_template_versions where id = current_setting('test.v1')::uuid $$,
  '42501', null, 'published version cannot be deleted while the org exists');
select throws_ok($$ truncate public.document_template_contents cascade $$, '42501', null, 'truncate is blocked');

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000016a1');
select set_config('test.tpl3', public.create_document_template('10000000-0000-0000-0000-000000001601',
  '{"name": "Solo borrador", "category": "other", "defaultLocale": "es"}')::text, true);
select pg_temp.login('00000000-0000-0000-0000-0000000016a2');
select is((select count(*)::int from public.document_template_versions where organization_id = '10000000-0000-0000-0000-000000001601'),
  (select 4), 'templates:view sees every version, drafts included');
select pg_temp.login('00000000-0000-0000-0000-0000000016a3');
select is((select count(*)::int from public.document_template_versions where organization_id = '10000000-0000-0000-0000-000000001601'),
  2, 'documents:edit sees only published versions');
select is((select count(*)::int from public.document_template_contents where version_id in
  (select id from public.document_template_versions where template_id = current_setting('test.tpl3')::uuid)), 0,
  'documents:edit cannot read draft contents');
select pg_temp.login('00000000-0000-0000-0000-0000000016a4');
select is((select count(*)::int from public.document_templates), 0, 'no permission → no templates');
select pg_temp.login('00000000-0000-0000-0000-0000000016b1');
select is((select count(*)::int from public.document_templates where organization_id = '10000000-0000-0000-0000-000000001601'),
  0, 'other org sees nothing');
select pg_temp.login('00000000-0000-0000-0000-0000000016a2');
select throws_ok($$ select public.create_document_template('10000000-0000-0000-0000-000000001601',
  '{"name": "x", "category": "other"}') $$, '42501', null, 'templates:view cannot create');
select throws_ok($$ select public.upsert_template_block('10000000-0000-0000-0000-000000001601', null,
  '{"key": "firma", "kind": "signature", "name": "Firma", "body": "<p>x</p>"}') $$, '42501', null, 'templates:view cannot write blocks');

-- ---------------------------------------------------------------------------
-- Blocks
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000016a1');
select lives_ok($$ select public.upsert_template_block('10000000-0000-0000-0000-000000001601', null,
  '{"key": "pie_legal", "kind": "legal_footer", "name": "Pie", "body": "<p>{{razon_social}} {{cuit_empresa}}</p>"}') $$,
  'company variables are accepted in blocks');
select throws_ok($$ select public.upsert_template_block('10000000-0000-0000-0000-000000001601', null,
  '{"key": "malo", "kind": "custom", "name": "M", "body": "<p>{{legajo}}</p>"}') $$, '22023', 'block_variables', 'person variables rejected');
select throws_ok($$ select public.upsert_template_block('10000000-0000-0000-0000-000000001601', null,
  '{"key": "malo", "kind": "custom", "name": "M", "body": "<div data-block=\"x\"></div>"}') $$, '22023', 'nested_block', 'nested block rejected');
select throws_ok($$ select public.upsert_template_block('10000000-0000-0000-0000-000000001601', null,
  '{"key": "pie_legal", "kind": "custom", "name": "Dup", "body": "<p>x</p>"}') $$, '23505', null, 'block keys are unique');

-- Parity with the literal catalog of docs/B16-DESIGN.md.
select is(
  (select array_agg(k || ':' || private.doc_template_variable_class(k) order by (k || ':' || private.doc_template_variable_class(k)) collate "C") from unnest(array[
    'nombre','apellido','nombre_completo','legajo','puesto','area','ubicacion','modalidad','tipo_contrato','jornada',
    'fecha_ingreso','fecha_egreso','antiguedad','jefe','mail_laboral','empresa','razon_social','cuit_empresa','fecha_hoy',
    'fecha_nacimiento','nacionalidad','mail_personal','telefono','tipo_documento','numero_documento','cuil',
    'campo_remuneracion','no_existe']) k),
  (select array_agg(x order by x collate "C") from unnest(array[
    'nombre:basic','apellido:basic','nombre_completo:basic','legajo:basic','puesto:basic','area:basic','ubicacion:basic',
    'modalidad:basic','tipo_contrato:basic','jornada:basic','fecha_ingreso:basic','fecha_egreso:basic','antiguedad:basic',
    'jefe:basic','mail_laboral:basic','empresa:basic','razon_social:basic','cuit_empresa:basic','fecha_hoy:basic',
    'fecha_nacimiento:personal','nacionalidad:personal','mail_personal:personal','telefono:personal',
    'tipo_documento:sensitive','numero_documento:sensitive','cuil:sensitive','campo_remuneracion:custom','no_existe:unknown']) x),
  'variable classes match the catalog');

select pg_temp.logout();
select ok((select count(*) > 0 from public.audit_log where organization_id = '10000000-0000-0000-0000-000000001601'
  and action = 'document_template.published' and not (metadata::text ~ 'Hola')), 'audit without body text');

select * from finish();
rollback;

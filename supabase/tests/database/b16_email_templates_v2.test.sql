-- B16 T9: mail templates v2 (body_format, versions, test send, render extras).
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

-- c1 owner org1, c2 templates:view, c3 nothing, d1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000016c1', 'mowner-' || current_setting('test.run') || '@b16m-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000016c2', 'mview-' || current_setting('test.run') || '@b16m-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000016c3', 'mnone-' || current_setting('test.run') || '@b16m-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000016d1', 'mowner2-' || current_setting('test.run') || '@b16m-two.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug, legal_name, tax_id) values
  ('10000000-0000-0000-0000-000000001611', 'B16M One', 'b16m-one-' || current_setting('test.run'), 'Uno SA', '30712345678'),
  ('10000000-0000-0000-0000-000000001612', 'B16M Two', 'b16m-two-' || current_setting('test.run'), null, null);
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000016c1', '10000000-0000-0000-0000-000000001611', '00000000-0000-0000-0000-0000000016c1', 'owner'),
  ('20000000-0000-0000-0000-0000000016c2', '10000000-0000-0000-0000-000000001611', '00000000-0000-0000-0000-0000000016c2', 'member'),
  ('20000000-0000-0000-0000-0000000016c3', '10000000-0000-0000-0000-000000001611', '00000000-0000-0000-0000-0000000016c3', 'member'),
  ('20000000-0000-0000-0000-0000000016d1', '10000000-0000-0000-0000-000000001612', '00000000-0000-0000-0000-0000000016d1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000016c2', 'templates', 'view');

select plan(32);

-- ---------------------------------------------------------------------------
-- 1. Backfill helper (same detection as before B16)
-- ---------------------------------------------------------------------------
select is(private.email_body_format('<p>Hola</p>'), 'html', 'HTML body → html');
select is(private.email_body_format('Hola {{nombre}}'), 'text', 'plain text → text');
select is(private.email_body_format('  <h2>T</h2>'), 'html', 'leading spaces and a heading → html');

-- ---------------------------------------------------------------------------
-- 2. Create / update with bodyFormat
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000016c1');
select set_config('test.t1', public.create_email_template('10000000-0000-0000-0000-000000001611',
  '{"name": "Bienvenida", "subject": "Hola", "body": "<p>Hola {{nombre}}</p>"}')::text, true);
select is((select body_format from public.email_templates where id = current_setting('test.t1')::uuid), 'html',
  'create without bodyFormat derives html from a <p> body');
select set_config('test.t2', public.create_email_template('10000000-0000-0000-0000-000000001611',
  '{"name": "Texto", "subject": "Hola", "body": "<p>literal</p>", "bodyFormat": "text"}')::text, true);
select is((select body_format from public.email_templates where id = current_setting('test.t2')::uuid), 'text',
  'explicit bodyFormat wins over the detection');
select throws_ok($$ select public.create_email_template('10000000-0000-0000-0000-000000001611',
  '{"name": "X", "subject": "S", "body": "b", "bodyFormat": "markdown"}') $$, '22023', null, 'invalid bodyFormat → 22023');
select throws_ok($$ select public.create_email_template('10000000-0000-0000-0000-000000001611',
  '{"name": "X", "subject": "S", "body": "b", "kind": "huma"}') $$, '22023', null, 'unknown keys still rejected');
select lives_ok($$ select public.update_email_template('10000000-0000-0000-0000-000000001611', current_setting('test.t2')::uuid,
  '{"body": "<p>ahora html</p>"}') $$, 'update without bodyFormat');
select is((select body_format from public.email_templates where id = current_setting('test.t2')::uuid), 'html',
  'update of the body without bodyFormat derives it from the content');
select lives_ok($$ select public.update_email_template('10000000-0000-0000-0000-000000001611', current_setting('test.t2')::uuid,
  '{"name": "Texto 2"}') $$, 'update of the name only');
select is((select body_format from public.email_templates where id = current_setting('test.t2')::uuid), 'html',
  'an update without body keeps the format');
select set_config('test.t3', public.copy_email_template('10000000-0000-0000-0000-000000001611', 'huma.welcome',
  '{"name": "Copia", "subject": "S", "body": "Texto plano"}')::text, true);
select is((select body_format from public.email_templates where id = current_setting('test.t3')::uuid), 'text',
  'copy derives text');

-- ---------------------------------------------------------------------------
-- 3. Versions
-- ---------------------------------------------------------------------------
select is((select array_agg(version order by version) from public.email_template_versions
           where template_id = current_setting('test.t1')::uuid), array[1], 'create → version 1');
select is((select array_agg(version order by version) from public.email_template_versions
           where template_id = current_setting('test.t2')::uuid), array[1, 2, 3], 'each update adds a version');
select is((select name from public.email_template_versions where template_id = current_setting('test.t2')::uuid and version = 3),
  'Texto 2', 'the version is a copy of the row after the update');
do $$ begin
  for i in 1..52 loop
    perform public.update_email_template('10000000-0000-0000-0000-000000001611', current_setting('test.t1')::uuid,
      jsonb_build_object('subject', 'Asunto ' || i));
  end loop;
end $$;
select is((select count(*)::int from public.email_template_versions where template_id = current_setting('test.t1')::uuid), 50,
  '53 versions are pruned to the last 50');
select is((select min(version) from public.email_template_versions where template_id = current_setting('test.t1')::uuid), 4,
  'the oldest ones are pruned');
select ok(exists (select 1 from public.audit_log where target_id = current_setting('test.t1') and action = 'email_template.updated'
  and (metadata ->> 'version') = '53'), 'audit_log keeps the version number of each edit');

select pg_temp.login('00000000-0000-0000-0000-0000000016c2');
select ok((select count(*) from public.email_template_versions where template_id = current_setting('test.t2')::uuid) = 3,
  'templates:view reads the versions');
select pg_temp.login('00000000-0000-0000-0000-0000000016c3');
select is((select count(*)::int from public.email_template_versions), 0, 'without templates:view → 0 rows');
select pg_temp.login('00000000-0000-0000-0000-0000000016d1');
select is((select count(*)::int from public.email_template_versions where organization_id = '10000000-0000-0000-0000-000000001611'),
  0, 'another org sees nothing');
select pg_temp.logout();
select ok(not has_table_privilege('authenticated', 'public.email_template_versions', 'insert')
  and not has_table_privilege('authenticated', 'public.email_template_versions', 'update')
  and not has_table_privilege('service_role', 'public.email_template_versions', 'delete')
  and has_table_privilege('service_role', 'public.email_template_versions', 'select'),
  'authenticated / service_role: select only');

-- ---------------------------------------------------------------------------
-- 4. Send me a test
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000016c2');
select throws_ok($$ select public.send_email_template_test('10000000-0000-0000-0000-000000001611', current_setting('test.t1')::uuid) $$,
  '42501', null, 'templates:view cannot send a test');
select pg_temp.login('00000000-0000-0000-0000-0000000016c1');
select set_config('test.o1', public.send_email_template_test('10000000-0000-0000-0000-000000001611', current_setting('test.t1')::uuid)::text, true);
select pg_temp.logout();
select is((select kind::text || '|' || recipient_type::text || '|' || recipient_id::text || '|' || to_address::text
           from public.email_outbox where id = current_setting('test.o1')::uuid),
  'template_test|member|00000000-0000-0000-0000-0000000016c1|mowner-' || current_setting('test.run') || '@b16m-one.com',
  'one outbox to the caller, kind template_test');
select pg_temp.login('00000000-0000-0000-0000-0000000016c1');
do $$ begin
  for i in 2..10 loop
    perform public.send_email_template_test('10000000-0000-0000-0000-000000001611', current_setting('test.t1')::uuid);
  end loop;
end $$;
select throws_ok($$ select public.send_email_template_test('10000000-0000-0000-0000-000000001611', current_setting('test.t1')::uuid) $$,
  'P0001', 'rate_limited', 'the 11th test in the hour → rate_limited');
select pg_temp.login('00000000-0000-0000-0000-0000000016d1');
select throws_ok($$ select public.send_email_template_test('10000000-0000-0000-0000-000000001611', current_setting('test.t1')::uuid) $$,
  '42501', null, 'another org owner cannot send it');

-- ---------------------------------------------------------------------------
-- 5. Render extras
-- ---------------------------------------------------------------------------
select pg_temp.logout();
insert into public.template_blocks (id, organization_id, key, kind, name, body) values
  ('30000000-0000-0000-0000-0000000016e1', '10000000-0000-0000-0000-000000001611', 'firma', 'signature', 'Firma', '<p>RRHH {{razon_social}}</p>'),
  ('30000000-0000-0000-0000-0000000016e2', '10000000-0000-0000-0000-000000001611', 'pie', 'legal_footer', 'Pie', '<p>Pie</p>'),
  ('30000000-0000-0000-0000-0000000016e3', '10000000-0000-0000-0000-000000001611', 'viejo', 'custom', 'Viejo', '<p>Viejo</p>');
update public.template_blocks set archived_at = now() where key = 'viejo' and organization_id = '10000000-0000-0000-0000-000000001611';
update public.email_templates set body = '<p>Hola</p><div data-block="firma"></div><div data-block="viejo"></div>', body_format = 'html'
where id = current_setting('test.t3')::uuid;
insert into public.email_outbox (id, organization_id, kind, template_id, recipient_type, recipient_id, to_address, idempotency_key) values
  ('40000000-0000-0000-0000-0000000016f1', '10000000-0000-0000-0000-000000001611', 'template', current_setting('test.t3')::uuid,
   'member', '00000000-0000-0000-0000-0000000016c1', 'x@b16m-one.com', 'b16m-x1-' || current_setting('test.run')),
  ('40000000-0000-0000-0000-0000000016f2', '10000000-0000-0000-0000-000000001611', 'automation', null,
   'member', '00000000-0000-0000-0000-0000000016c1', 'x@b16m-one.com', 'b16m-x2-' || current_setting('test.run')),
  ('40000000-0000-0000-0000-0000000016f3', '10000000-0000-0000-0000-000000001611', 'signature_request', null,
   'member', '00000000-0000-0000-0000-0000000016c1', 'x@b16m-one.com', 'b16m-x3-' || current_setting('test.run'));
set local role service_role;
select is(public.email_template_render_extras('40000000-0000-0000-0000-0000000016f1'),
  jsonb_build_object('bodyFormat', 'html', 'blocks', jsonb_build_object('firma', '<p>RRHH {{razon_social}}</p>'),
    'variables', jsonb_build_object('razon_social', 'Uno SA', 'cuit_empresa', '30712345678')),
  'template outbox: format, only the used non-archived blocks and the company variables');
select is(public.email_template_render_extras(current_setting('test.o1')::uuid) -> 'template' ->> 'subject', 'Asunto 52',
  'template_test also returns the saved template');
select is(public.email_template_render_extras('40000000-0000-0000-0000-0000000016f2'),
  jsonb_build_object('variables', jsonb_build_object('razon_social', 'Uno SA', 'cuit_empresa', '30712345678')),
  'automation without template (leader alert): variables only');
select is(public.email_template_render_extras('40000000-0000-0000-0000-0000000016f3'), '{}'::jsonb,
  'signature_request → {}');
reset role;
select pg_temp.login('00000000-0000-0000-0000-0000000016c1');
select throws_ok($$ select public.email_template_render_extras('40000000-0000-0000-0000-0000000016f1') $$,
  '42501', null, 'authenticated cannot call the extras');
select pg_temp.logout();
select ok(not has_function_privilege('anon', 'public.send_email_template_test(uuid, uuid, inet)', 'execute')
  and not has_function_privilege('anon', 'public.email_template_render_extras(uuid)', 'execute'),
  'anon has no execute');

select * from finish();
rollback;

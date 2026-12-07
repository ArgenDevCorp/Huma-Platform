-- B3 documents: creation, recipients of other organizations, transitions, signed documents
-- filed in the record, derived expired status and audit (docs/B3-DESIGN.md 1.4-1.7).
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

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = act;
$$;

create or replace function pg_temp.today() returns date language sql as $$
  select private.org_today('10000000-0000-0000-0000-000000000001');
$$;

select pg_temp.put_object('10000000-0000-0000-0000-000000000001/documents/73000000-0000-0000-0000-000000000001', 4096, 'application/pdf');
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/documents/73000000-0000-0000-0000-000000000002', 300, 'image/png');
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/73000000-0000-0000-0000-000000000003', 300, 'application/pdf');

-- Due-date boundary rows (inserted directly, like the seed).
insert into public.documents (id, organization_id, name, category, due_date) values
  ('63000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Hoy', 'other', pg_temp.today()),
  ('63000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'Ayer', 'other', pg_temp.today() - 1);
insert into public.document_recipients (id, organization_id, document_id, employee_id, sent_on) values
  ('64000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-0000000000a2',
   '50000000-0000-0000-0000-0000000000a1', pg_temp.today() - 10),
  ('64000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-0000000000a3',
   '50000000-0000-0000-0000-0000000000a1', pg_temp.today() - 10);

select plan(38);

-- ---------------------------------------------------------------------------
-- create_document
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"X","category":"other"}',
  array['50000000-0000-0000-0000-0000000000a1']::uuid[], null)$$, '42501', null, 'documents:view cannot create_document');
select throws_ok($$select public.remind_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'documents:view cannot remind');
select throws_ok($$select public.mark_document_signed_offline('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a1', null)$$,
  '42501', null, 'documents:view cannot mark signed offline');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"X","category":"other"}',
  array['50000000-0000-0000-0000-0000000000a1']::uuid[], null)$$, '42501', null, 'owner of another org cannot create documents in org one');
select throws_ok($$select public.cancel_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'owner of another org cannot cancel org one recipients');

select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select throws_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"X","category":"other"}',
  array['50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b1']::uuid[], null)$$,
  'P0002', 'not_found', 'a recipient of another org -> not_found');
select throws_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"X","category":"other"}',
  '{}'::uuid[], null)$$, '22023', null, 'at least one recipient');
select throws_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"X","category":"other"}',
  (select array_agg(gen_random_uuid()) from generate_series(1, 201)), null)$$, '22023', null, 'at most 200 recipients');
select throws_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"X","category":"other","owner":"me"}',
  array['50000000-0000-0000-0000-0000000000a1']::uuid[], null)$$, '22023', null, 'unknown document keys are rejected');
select throws_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"X","category":"Contratos"}',
  array['50000000-0000-0000-0000-0000000000a1']::uuid[], null)$$, '23514', null, 'category must be a slug');
select throws_ok(format($$select public.create_document('10000000-0000-0000-0000-000000000001', %L,
  array['50000000-0000-0000-0000-0000000000a1']::uuid[], null)$$, jsonb_build_object('name', 'X', 'category', 'other', 'dueDate', pg_temp.today() - 1)),
  '22023', null, 'due date in the past is rejected');
select throws_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"X","category":"other"}',
  array['50000000-0000-0000-0000-0000000000a1']::uuid[], pg_temp.file_json('73000000-0000-0000-0000-000000000002', 300, 'image/png'))$$,
  '22023', null, 'documents accept PDF only');
select throws_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"X","category":"other"}',
  array['50000000-0000-0000-0000-0000000000a1']::uuid[], pg_temp.file_json('73000000-0000-0000-0000-000000000003', 300, 'application/pdf'))$$,
  'P0001', 'object_mismatch', 'a document file must live under the documents prefix');

select isnt(public.create_document('10000000-0000-0000-0000-000000000001',
  jsonb_build_object('name', 'Política.pdf', 'category', 'employment', 'message', 'Firmar', 'dueDate', pg_temp.today() + 5),
  array['50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000a1']::uuid[],
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf'), '10.0.0.5'), null,
  'documents:edit creates a document with a file');
select is((select count(*)::int from public.document_recipients r join public.documents d on d.id = r.document_id
  where d.name = 'Política.pdf' and r.status = 'pending' and r.sent_on = pg_temp.today()), 2,
  'duplicate recipients removed; recipients pending, sent today');
select pg_temp.logout();
select is((select format('%s|%s|%s', metadata ->> 'recipients', metadata ->> 'hasFile', ip) from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = 'document.created'),
  '2|true|10.0.0.5', 'document.created audited with recipient count and file flag');
select pg_temp.login('00000000-0000-0000-0000-0000000000a7');
select lives_ok($$select public.create_document('10000000-0000-0000-0000-000000000001', '{"name":"Sin archivo","category":"other"}',
  array['50000000-0000-0000-0000-0000000000a2']::uuid[], null)$$, 'a document can be sent without a stored file');

-- ---------------------------------------------------------------------------
-- Transitions
-- ---------------------------------------------------------------------------
select isnt(public.remind_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a1'), null,
  'remind a pending recipient returns the timestamp');
select ok((select reminded_at is not null from public.document_recipients where id = '64000000-0000-0000-0000-0000000000a1'),
  'reminded_at stored');
select throws_ok($$select public.remind_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000b1')$$,
  'P0002', 'not_found', 'a recipient of another org is not_found under the own org');

select lives_ok($$select public.cancel_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a2')$$,
  'cancel a pending recipient');
select throws_ok($$select public.cancel_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a2')$$,
  'P0001', 'invalid_transition', 'cannot cancel twice');
select throws_ok($$select public.remind_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a2')$$,
  'P0001', 'invalid_transition', 'cannot remind a cancelled recipient');
-- B6: the manual mark is gone; a paper signature needs a scan (documents:edit + records:edit).
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.mark_document_signed_offline('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a2',
  pg_temp.file_json('73000000-0000-0000-0000-000000000003', 300, 'application/pdf'))$$,
  'P0001', 'invalid_transition', 'cannot sign a cancelled recipient');
select throws_ok($$select public.mark_document_signed_offline('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a3', null)$$,
  '22023', null, 'a paper signature without scan is rejected');
select is(public.mark_document_signed_offline('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('73000000-0000-0000-0000-000000000003', 300, 'application/pdf'), '10.0.0.6'),
  pg_temp.today(), 'mark a pending recipient as signed offline (returns org today)');
select throws_ok($$select public.mark_document_signed_offline('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a1',
  pg_temp.file_json('73000000-0000-0000-0000-000000000003', 300, 'application/pdf'))$$,
  'P0001', 'invalid_transition', 'cannot sign twice');
select throws_ok($$select public.cancel_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a1')$$,
  'P0001', 'invalid_transition', 'cannot cancel a signed recipient');
select throws_ok($$select public.remind_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a1')$$,
  'P0001', 'invalid_transition', 'cannot remind a signed recipient');

select pg_temp.logout();
select is((select count(*)::int from public.employee_files where document_recipient_id = '64000000-0000-0000-0000-0000000000a1'), 2,
  'a paper signature files the document and the scan');
select is((select format('%s|%s|%s|%s|%s', ef.employee_id, ef.name, ef.category, ef.source, ef.file_id)
  from public.employee_files ef where ef.document_recipient_id = '64000000-0000-0000-0000-0000000000a1' and ef.source = 'signature'),
  '50000000-0000-0000-0000-0000000000a1|Contrato|employment|signature|60000000-0000-0000-0000-0000000000a2',
  'signed entry references the document file, without the .pdf suffix');
select is((select count(*)::int from public.stored_files where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002')), 6, 'signing does not copy the stored file (only the scan is new)');
select is((select count(*)::int from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action in ('document.reminded', 'document.cancelled', 'document.signed_offline')), 3,
  'one audit row per successful transition');

-- The signed document appears in Records (records:view reads the documents-area file through the view).
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select original_name from public.employee_file_rows where document_recipient_id = '64000000-0000-0000-0000-0000000000a1' and source = 'signature'),
  'contrato.pdf', 'records:view sees the signed document file in the record');

-- ---------------------------------------------------------------------------
-- Derived expired status
-- ---------------------------------------------------------------------------
select pg_temp.logout();
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is((select display_status from public.document_rows where document_id = '63000000-0000-0000-0000-0000000000a3'), 'expired',
  'pending with due date yesterday -> expired');
select pg_temp.logout();
insert into public.document_recipients (organization_id, document_id, employee_id, sent_on) values
  ('10000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000a2', pg_temp.today());
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is((select display_status from public.document_rows where document_id = '63000000-0000-0000-0000-0000000000a2' and status = 'pending'), 'pending',
  'pending with due date today -> pending');
select is((select display_status from public.document_rows where document_id = '63000000-0000-0000-0000-0000000000a2' and status = 'cancelled'),
  'cancelled', 'cancelled stays cancelled even when overdue');
select is((select count(*)::int from public.document_rows where display_status = 'signed_offline'), 1, 'signed rows keep their status');

select * from finish();
rollback;

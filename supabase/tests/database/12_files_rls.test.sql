-- B3 tables: RLS forced, anon locked out, read-only for authenticated, tenant isolation,
-- per-module visibility and integrity rules (docs/B3-DESIGN.md 1.4-1.6).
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

create temp table b3_tables (rel text) on commit drop;
insert into b3_tables values
  ('public.stored_files'), ('public.employee_folders'), ('public.employee_files'), ('public.documents'),
  ('public.document_recipients'), ('public.preboarding_submissions'), ('public.org_notifications');
create temp table b3_relations (rel text) on commit drop;
insert into b3_relations select rel from b3_tables;
insert into b3_relations values ('public.org_notification_states'), ('public.employee_file_rows'), ('public.document_rows');
create temp table b3_functions (fn regprocedure) on commit drop;
insert into b3_functions values
  ('public.create_employee_file(uuid, uuid, jsonb, text, text, uuid, inet)'),
  ('public.create_employee_folder(uuid, uuid, text, inet)'),
  ('public.create_document(uuid, jsonb, uuid[], jsonb, inet)'),
  ('public.remind_document(uuid, uuid, inet)'),
  ('public.cancel_document(uuid, uuid, inet)'),
  ('public.mark_document_signed_offline(uuid, uuid, jsonb, inet)'),
  ('public.authorize_file_download(uuid, text, uuid, inet)'),
  ('public.mark_org_notifications(uuid, uuid[], text)'),
  ('public.issue_preboarding_link(uuid, uuid, text, timestamptz, inet, boolean)'),
  ('public.preboarding_resolve(text, inet)'),
  ('public.preboarding_consent(text, text, text, text, text, inet)'),
  ('public.preboarding_reserve_upload(text, integer, inet)'),
  ('public.preboarding_commit_upload(text, jsonb, text, text, inet)'),
  ('public.preboarding_submit(text, jsonb, jsonb, inet)'),
  ('private.stored_files_guard()'),
  ('private.preboarding_submissions_guard()'),
  ('private.is_uuid(text)'),
  ('private.register_stored_file(uuid, public.file_area, uuid, jsonb, text, text[])'),
  ('private.rate_limit_hit(text, integer, integer)'),
  ('private.rate_limit_peek(text, integer, integer)'),
  ('private.pb_ip_bucket(text, inet)'),
  ('private.pb_link_status(public.preboarding_links)'),
  ('private.apply_personal_patch(uuid, uuid, jsonb, text[], uuid, text)'),
  ('private.apply_sensitive_patch(uuid, uuid, jsonb, text[], uuid, text)'),
  ('private.lock_document_recipient(uuid, uuid)'),
  ('private.pb_invalid_ok(inet)'),
  ('private.pb_count_invalid(inet)');
grant select on b3_tables, b3_relations, b3_functions to anon, authenticated;

select plan(73);

-- ---------------------------------------------------------------------------
-- RLS enabled and forced, views are security invoker
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = rel::regclass), rel || ' RLS forced')
from b3_tables;
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.org_notification_states'::regclass),
  'org_notification_states RLS forced');
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'private.rate_limits'::regclass),
  'private.rate_limits RLS forced');
select ok((select 'security_invoker=true' = any (reloptions) from pg_class where oid = v::regclass), v || ' is security_invoker')
from unnest(array['public.employee_file_rows', 'public.document_rows']) v;

-- ---------------------------------------------------------------------------
-- anon has nothing; PUBLIC has nothing; preboarding RPCs are service_role only
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'anon' and table_schema || '.' || table_name in (select rel from b3_relations)),
  0, 'anon has no grants on B3 tables or views');
select is((select count(*)::int from information_schema.role_table_grants
  where grantee in ('anon', 'authenticated', 'service_role') and table_schema = 'private' and table_name = 'rate_limits'),
  0, 'no API role has grants on private.rate_limits');
select is((select count(*)::int from b3_functions where has_function_privilege('anon', fn, 'execute')), 0,
  'anon cannot execute any B3 function');
select is((select count(*)::int from b3_functions
  where exists (select 1 from pg_proc p, aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                where p.oid = fn and a.grantee = 0 and a.privilege_type = 'EXECUTE')), 0,
  'PUBLIC cannot execute any B3 function');
select is((select array_agg(fn::text order by fn::text) from b3_functions where has_function_privilege('authenticated', fn, 'execute')),
  array[
    'authorize_file_download(uuid,text,uuid,inet)', 'cancel_document(uuid,uuid,inet)',
    'create_document(uuid,jsonb,uuid[],jsonb,inet)', 'create_employee_file(uuid,uuid,jsonb,text,text,uuid,inet)',
    'create_employee_folder(uuid,uuid,text,inet)', 'issue_preboarding_link(uuid,uuid,text,timestamp with time zone,inet,boolean)',
    'mark_document_signed_offline(uuid,uuid,jsonb,inet)', 'mark_org_notifications(uuid,uuid[],text)',
    'remind_document(uuid,uuid,inet)'
  ],
  'authenticated executes exactly the authenticated RPCs');
select is((select array_agg(fn::text order by fn::text) from b3_functions where has_function_privilege('service_role', fn, 'execute')),
  array[
    'preboarding_commit_upload(text,jsonb,text,text,inet)', 'preboarding_consent(text,text,text,text,text,inet)',
    'preboarding_reserve_upload(text,integer,inet)', 'preboarding_resolve(text,inet)',
    'preboarding_submit(text,jsonb,jsonb,inet)'
  ],
  'service_role executes exactly the preboarding RPCs');
select ok(not exists (select 1 from pg_proc p where p.proname = 'issue_preboarding_link' and p.pronargs = 5),
  'the B2 5-argument issue_preboarding_link is gone (no overload)');

select pg_temp.logout();
set local role anon;
select throws_ok(format('select * from %s', rel), '42501', null, 'anon cannot read ' || rel) from b3_relations;
select throws_ok($$select public.preboarding_resolve(repeat('a', 64), null)$$, '42501', null, 'anon cannot call preboarding_resolve');
reset role;

-- ---------------------------------------------------------------------------
-- authenticated is read-only
-- ---------------------------------------------------------------------------
select is(
  (select count(*)::int from information_schema.role_table_grants
   where grantee = 'authenticated' and privilege_type <> 'SELECT'
     and table_schema || '.' || table_name in (select rel from b3_relations)),
  0, 'authenticated has only SELECT on B3 relations');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$insert into public.employee_folders (organization_id, employee_id, name)
  values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'X')$$,
  '42501', null, 'owner cannot insert folders directly');
select throws_ok($$update public.employee_files set name = 'X'$$, '42501', null, 'owner cannot update employee_files directly');
select throws_ok($$delete from public.documents$$, '42501', null, 'owner cannot delete documents directly');
select throws_ok($$update public.document_recipients set status = 'signed', signed_on = current_date$$, '42501', null,
  'owner cannot sign directly');
select throws_ok($$update public.stored_files set scan_status = 'clean'$$, '42501', null, 'owner cannot change scan status');
select throws_ok($$insert into public.org_notification_states (notification_id, user_id)
  values ('67000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1')$$,
  '42501', null, 'owner cannot write notification states directly');
select throws_ok($$select public.preboarding_submit(repeat('a', 64), '{}', null, null)$$, '42501', null,
  'authenticated cannot call preboarding RPCs');

-- ---------------------------------------------------------------------------
-- Tenant isolation
-- ---------------------------------------------------------------------------
select is((select sum(pg_temp.visible(rel, '10000000-0000-0000-0000-000000000002'))::int from b3_relations
  where rel <> 'public.org_notification_states'), 0, 'org one owner sees no org two rows in any B3 table or view');
select is((select count(*)::int from b3_relations where rel <> 'public.org_notification_states' and pg_temp.visible(rel) = 0), 0,
  'org one owner sees own rows in every B3 table and view');
select is((select count(*)::int from public.org_notification_states), 1, 'owner sees only own notification state');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select sum(pg_temp.visible(rel, '10000000-0000-0000-0000-000000000001'))::int from b3_relations
  where rel <> 'public.org_notification_states'), 0, 'org two owner sees no org one rows in any B3 table or view');
select is((select count(*)::int from public.org_notification_states s
  where s.notification_id = '67000000-0000-0000-0000-0000000000a1'), 0, 'org two owner sees no org one notification states');

-- ---------------------------------------------------------------------------
-- Visibility per module
-- ---------------------------------------------------------------------------
-- records:view: record files, folders, both file areas (signed documents appear in records), submissions.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(pg_temp.visible('public.stored_files'), 2, 'records:view reads stored files of both areas');
select is(pg_temp.visible('public.employee_files'), 2, 'records:view reads employee_files');
select is(pg_temp.visible('public.employee_folders'), 1, 'records:view reads employee_folders');
select is((select count(*)::int from public.employee_file_rows where original_name is not null), 1,
  'records:view reads file columns through employee_file_rows');
select is((select folder_name from public.employee_file_rows where id = '62000000-0000-0000-0000-0000000000a2'), 'Varios',
  'employee_file_rows resolves the custom folder name');
select is(pg_temp.visible('public.documents') + pg_temp.visible('public.document_recipients') + pg_temp.visible('public.document_rows'), 0,
  'records:view reads no documents');
select is(pg_temp.visible('public.preboarding_submissions'), 1, 'records:view reads preboarding submissions');
select is(pg_temp.visible('public.org_notifications'), 0, 'records:view reads no onboarding notifications');

-- documents:view: documents, recipients, only the documents area of stored files.
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is(pg_temp.visible('public.documents'), 1, 'documents:view reads documents');
select is(pg_temp.visible('public.document_recipients'), 1, 'documents:view reads recipients');
select is((select recipient_name || '|' || recipient_email::text || '|' || original_name from public.document_rows),
  'Ana Uno|ana@one.test|contrato.pdf', 'documents:view reads document_rows with recipient and file');
select is((select string_agg(area::text, ',') from public.stored_files), 'documents', 'documents:view reads only documents-area files');
select is(pg_temp.visible('public.employee_files') + pg_temp.visible('public.employee_folders') + pg_temp.visible('public.employee_file_rows'), 0,
  'documents:view reads no record files');
select is(pg_temp.visible('public.preboarding_submissions'), 0, 'documents:view reads no submissions');

-- onboarding:view: submissions and onboarding notifications only.
select pg_temp.login('00000000-0000-0000-0000-0000000000a8');
select is(pg_temp.visible('public.preboarding_submissions'), 1, 'onboarding:view reads submissions');
select is(pg_temp.visible('public.org_notifications'), 1, 'onboarding:view reads onboarding notifications');
select is(pg_temp.visible('public.stored_files') + pg_temp.visible('public.employee_files') + pg_temp.visible('public.documents'), 0,
  'onboarding:view reads no files or documents');

-- payroll:edit uploads at hire but reads nothing afterwards.
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is(pg_temp.visible('public.stored_files') + pg_temp.visible('public.employee_files'), 0, 'payroll:edit reads no record files');

-- no permissions: nothing.
select pg_temp.login('00000000-0000-0000-0000-0000000000a9');
select is((select sum(pg_temp.visible(rel))::int from b3_relations where rel <> 'public.org_notification_states'), 0,
  'member without permissions reads no B3 rows');

-- suspended members lose everything.
select pg_temp.logout();
update public.memberships set status = 'suspended' where id = '20000000-0000-0000-0000-0000000000a2';
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(pg_temp.visible('public.stored_files') + pg_temp.visible('public.employee_files'), 0, 'suspended member reads no record files');

-- ---------------------------------------------------------------------------
-- Integrity rules
-- ---------------------------------------------------------------------------
select pg_temp.logout();
select throws_ok($$insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type, size_bytes, sha256, uploaded_via)
  values ('60000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', 'employees', null,
   '10000000-0000-0000-0000-000000000001/documents/60000000-0000-0000-0000-0000000000c1', 'x.pdf', 'application/pdf', 1, repeat('ab', 32), 'app')$$,
  '23514', null, 'employees-area file requires an employee');
select throws_ok($$insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type, size_bytes, sha256, uploaded_via)
  values ('60000000-0000-0000-0000-0000000000c2', '10000000-0000-0000-0000-000000000001', 'documents', null,
   '10000000-0000-0000-0000-000000000002/documents/60000000-0000-0000-0000-0000000000c2', 'x.pdf', 'application/pdf', 1, repeat('ab', 32), 'app')$$,
  '23514', null, 'object path must match the organization / area / id layout');
select throws_ok($$insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type, size_bytes, sha256, uploaded_via)
  values ('60000000-0000-0000-0000-0000000000c3', '10000000-0000-0000-0000-000000000001', 'documents', null,
   '10000000-0000-0000-0000-000000000001/documents/60000000-0000-0000-0000-0000000000c3', 'x.svg', 'image/svg+xml', 1, repeat('ab', 32), 'app')$$,
  '23514', null, 'mime type outside the allowlist is rejected');
select throws_ok($$update public.stored_files set original_name = 'other.pdf' where id = '60000000-0000-0000-0000-0000000000a1'$$,
  '42501', 'stored_files metadata is immutable', 'stored file metadata is immutable even for postgres');
select lives_ok($$update public.stored_files set scan_status = 'clean', scanned_at = now(), scan_engine = 'test'
  where id = '60000000-0000-0000-0000-0000000000a1'$$, 'scan columns can change');
select throws_ok($$update public.employee_folders set organization_id = '10000000-0000-0000-0000-000000000002'
  where id = '61000000-0000-0000-0000-0000000000a1'$$, '42501', null, 'organization_id is immutable');
select throws_ok($$insert into public.employee_files (organization_id, employee_id, name, category, folder_id, source)
  values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'X', 'personal',
   '61000000-0000-0000-0000-0000000000a1', 'record')$$, '23514', null, 'category and folder are exclusive');
select throws_ok($$insert into public.employee_files (organization_id, employee_id, name, category, source)
  values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'X', 'personal', 'signature')$$,
  '23514', null, 'signature entries need a recipient');
select throws_ok($$insert into public.employee_files (organization_id, employee_id, file_id, name, category, source)
  values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1',
   '60000000-0000-0000-0000-0000000000b1', 'X', 'personal', 'record')$$,
  '23503', null, 'an employee file cannot point to a stored file of another organization');
select throws_ok($$delete from public.employee_folders where id = '61000000-0000-0000-0000-0000000000a1'$$,
  '23503', null, 'a folder holding files cannot be deleted');

-- Organization deletion cascades through folders, files, consent rows and notifications.
insert into public.employee_files (organization_id, employee_id, name, folder_id, source)
values ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1', 'En carpeta',
  '61000000-0000-0000-0000-0000000000b1', 'record');
delete from public.organizations where id = '10000000-0000-0000-0000-000000000002';
select is((select count(*)::int from public.stored_files where organization_id = '10000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.employee_files where organization_id = '10000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.employee_folders where organization_id = '10000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.preboarding_submissions where organization_id = '10000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.org_notifications where organization_id = '10000000-0000-0000-0000-000000000002'),
  0, 'deleting an organization cascades through every B3 table');

select * from finish();
rollback;

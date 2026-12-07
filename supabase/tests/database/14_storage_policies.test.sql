-- storage.objects for bucket org-files: no policy for anon or authenticated (only the server's
-- secret-key client touches objects), private bucket allowlist, no update/delete (docs/B3-DESIGN.md 2).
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

insert into storage.buckets (id, name, public) values ('other-bucket', 'other-bucket', false);
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/71000000-0000-0000-0000-000000000001', 100, 'application/pdf');
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/documents/71000000-0000-0000-0000-000000000002', 100, 'application/pdf');
select pg_temp.put_object('10000000-0000-0000-0000-000000000002/employees/50000000-0000-0000-0000-0000000000b1/71000000-0000-0000-0000-000000000003', 100, 'application/pdf');
select pg_temp.put_object('10000000-0000-0000-0000-000000000002/documents/71000000-0000-0000-0000-000000000004', 100, 'application/pdf');
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/71000000-0000-0000-0000-000000000005', 100,
  'application/pdf', 'other-bucket');

-- Objects of the test fixture visible to the current role, optionally under one prefix.
create or replace function pg_temp.objects(prefix text default '') returns int language sql as $$
  select count(*)::int from storage.objects
  where bucket_id in ('org-files', 'other-bucket') and name like prefix || '%';
$$;

-- Inserts an object as the current role (no RETURNING, so no SELECT policy is involved).
create or replace function pg_temp.ins(path text, bucket text default 'org-files') returns void language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, metadata) values (bucket, path, '{"size":1,"mimetype":"application/pdf"}');
end $$;

create or replace function pg_temp.size_of(path text) returns text language sql security definer as $$
  select metadata ->> 'size' from storage.objects where bucket_id = 'org-files' and name = path;
$$;

create or replace function pg_temp.exists_obj(path text) returns boolean language sql security definer as $$
  select exists (select 1 from storage.objects where bucket_id = 'org-files' and name = path);
$$;

grant execute on function pg_temp.objects(text), pg_temp.ins(text, text) to anon, authenticated, service_role;

-- Every app-side identity that could hold a Supabase access token.
create temp table who (uid uuid, label text) on commit drop;
insert into who values
  ('00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('00000000-0000-0000-0000-0000000000a2', 'records:view'),
  ('00000000-0000-0000-0000-0000000000a3', 'records:edit'),
  ('00000000-0000-0000-0000-0000000000a4', 'payroll:edit'),
  ('00000000-0000-0000-0000-0000000000a6', 'documents:view'),
  ('00000000-0000-0000-0000-0000000000a7', 'documents:edit'),
  ('00000000-0000-0000-0000-0000000000b1', 'org two owner');
grant select on who to authenticated;

-- Runs `fn(path)` as every identity in `who`; returns the labels for which it did NOT raise 42501.
create or replace function pg_temp.inserters(path text) returns text[] language plpgsql as $$
declare r record; ok text[] := '{}';
begin
  for r in select * from who loop
    perform pg_temp.login(r.uid);
    begin
      perform pg_temp.ins(path);
      ok := ok || r.label;
    exception when insufficient_privilege then null;
    end;
  end loop;
  perform pg_temp.logout();
  return ok;
end $$;

create or replace function pg_temp.readers() returns text[] language plpgsql as $$
declare r record; seen text[] := '{}';
begin
  for r in select * from who loop
    perform pg_temp.login(r.uid);
    if pg_temp.objects() > 0 then seen := seen || r.label; end if;
  end loop;
  perform pg_temp.logout();
  return seen;
end $$;

select plan(16);

select ok((select relrowsecurity from pg_class where oid = 'storage.objects'::regclass), 'RLS is enabled on storage.objects');
-- Regression (B3 security review): a policy for authenticated let a member with their own access
-- token upload unsniffed bytes, list objects and self-sign multi-year URLs. Only the server's
-- secret-key client may touch org-files.
select is((select count(*)::int from pg_policy where polrelid = 'storage.objects'::regclass
  and coalesce(pg_get_expr(polqual, polrelid), '') || coalesce(pg_get_expr(polwithcheck, polrelid), '') like '%org-files%'),
  0, 'no storage.objects policy mentions org-files');
select is((select count(*)::int from pg_policy p where p.polrelid = 'storage.objects'::regclass
  and (p.polroles && array['authenticated'::regrole::oid, 'anon'::regrole::oid, 0::oid])), 0,
  'no storage.objects policy applies to anon, authenticated or public');
select is((select public::text || '|' || file_size_limit || '|' || cardinality(allowed_mime_types) from storage.buckets where id = 'org-files'),
  'false|10485760|6', 'org-files bucket is private, 10 MiB, six mime types');
select ok(not exists (select 1 from storage.buckets b, unnest(b.allowed_mime_types) m
  where b.id = 'org-files' and (m like '%html%' or m like '%svg%' or m like '%xml' or m like 'text/%')),
  'no html/svg/xml/text types in the bucket allowlist');

-- ---------------------------------------------------------------------------
-- SELECT: nobody but the server
-- ---------------------------------------------------------------------------
select is(pg_temp.readers(), '{}'::text[], 'no member (any role, any module level, any org) can read objects');
set local role anon;
select is(pg_temp.objects(), 0, 'anon sees no objects');
reset role;
select pg_temp.as_service();
select is(pg_temp.objects(), 5, 'service_role (server) sees every object');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- INSERT: nobody but the server, whatever the path
-- ---------------------------------------------------------------------------
select is(pg_temp.inserters('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/72000000-0000-0000-0000-000000000001'),
  '{}'::text[], 'no member can upload to an employee path directly');
select is(pg_temp.inserters('10000000-0000-0000-0000-000000000001/documents/72000000-0000-0000-0000-000000000002'),
  '{}'::text[], 'no member can upload to a documents path directly');
select is(pg_temp.inserters('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/../72000000-0000-0000-0000-000000000003'),
  '{}'::text[], 'no member can upload to a traversal path');
set local role anon;
select throws_ok($$select pg_temp.ins('10000000-0000-0000-0000-000000000001/documents/72000000-0000-0000-0000-000000000004')$$,
  '42501', null, 'anon cannot insert objects');
reset role;

-- ---------------------------------------------------------------------------
-- No UPDATE / DELETE for members
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
update storage.objects set metadata = '{"size":999,"mimetype":"application/pdf"}'
where name = '10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/71000000-0000-0000-0000-000000000001';
select is(pg_temp.size_of('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/71000000-0000-0000-0000-000000000001'),
  '100', 'owner cannot update an own object');
set local storage.allow_delete_query = 'true';
delete from storage.objects where name like '10000000-0000-0000-0000-000000000001/%';
select ok(pg_temp.exists_obj('10000000-0000-0000-0000-000000000001/documents/71000000-0000-0000-0000-000000000002'),
  'owner cannot delete own objects');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
delete from storage.objects where name like '10000000-0000-0000-0000-000000000001/%';
select ok(pg_temp.exists_obj('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000a1/71000000-0000-0000-0000-000000000001'),
  'org two owner cannot delete org one objects');
reset storage.allow_delete_query;
select pg_temp.logout();
select throws_ok($$delete from storage.objects where bucket_id = 'org-files'$$, '42501', null,
  'SQL deletes are blocked by the storage trigger unless explicitly allowed');

select * from finish();
rollback;

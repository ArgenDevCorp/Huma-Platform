-- B3 org notifications: visibility by module, read state per user, mark_org_notifications
-- touches only rows visible to the caller (docs/B3-DESIGN.md 1.4, 1.6).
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

insert into public.org_notifications (id, organization_id, kind, module, employee_id, params) values
  ('67000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'preboarding_submitted', 'documents',
   '50000000-0000-0000-0000-0000000000a2', '{"employeeName":"Beto Uno","files":1,"fields":0}');

create or replace function pg_temp.state(n uuid, u uuid) returns text language sql security definer as $$
  select format('%s|%s', read_at is not null, dismissed_at is not null) from public.org_notification_states
  where notification_id = n and user_id = u;
$$;

create or replace function pg_temp.states_of(u uuid) returns int language sql security definer as $$
  select count(*)::int from public.org_notification_states where user_id = u;
$$;

select plan(22);

-- ---------------------------------------------------------------------------
-- Visibility by module
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select array_agg(id::text order by id) from public.org_notifications),
  array['67000000-0000-0000-0000-0000000000a1', '67000000-0000-0000-0000-0000000000a2'], 'owner sees every notification of the own org');
select pg_temp.login('00000000-0000-0000-0000-0000000000a8');
select is((select array_agg(id::text) from public.org_notifications), array['67000000-0000-0000-0000-0000000000a1'],
  'onboarding:view sees onboarding notifications only');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is((select array_agg(id::text) from public.org_notifications), array['67000000-0000-0000-0000-0000000000a2'],
  'documents:view sees documents notifications only');
select pg_temp.login('00000000-0000-0000-0000-0000000000a9');
select is((select count(*)::int from public.org_notifications), 0, 'member without permissions sees no notifications');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select array_agg(id::text) from public.org_notifications), array['67000000-0000-0000-0000-0000000000b1'],
  'org two owner sees only org two notifications');

-- ---------------------------------------------------------------------------
-- States only for self
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a8');
select is((select array_agg(user_id::text) from public.org_notification_states), array['00000000-0000-0000-0000-0000000000a8'],
  'a member reads only own notification states');
select throws_ok($$update public.org_notification_states set dismissed_at = now()$$, '42501', null, 'states are not writable directly');

-- ---------------------------------------------------------------------------
-- mark_org_notifications
-- ---------------------------------------------------------------------------
select is(public.mark_org_notifications('10000000-0000-0000-0000-000000000001', null, 'read'), 1,
  'null ids touch only the notifications visible to the caller');
select is(pg_temp.states_of('00000000-0000-0000-0000-0000000000a8'), 1, 'no state row created for a hidden notification');
select is(public.mark_org_notifications('10000000-0000-0000-0000-000000000001', array['67000000-0000-0000-0000-0000000000a2']::uuid[], 'dismiss'), 0,
  'explicit ids of hidden notifications are ignored');
select is(pg_temp.state('67000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a8'), null,
  'still no state for the hidden notification');
select is(public.mark_org_notifications('10000000-0000-0000-0000-000000000001', array['67000000-0000-0000-0000-0000000000a1']::uuid[], 'dismiss'), 1,
  'dismiss a visible notification');
select is(pg_temp.state('67000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a8'), 't|t',
  'dismiss keeps read and sets dismissed');
select is(pg_temp.state('67000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a1'), 't|f',
  'another user''s state is untouched');
select throws_ok($$select public.mark_org_notifications('10000000-0000-0000-0000-000000000001', null, 'delete')$$,
  '22023', null, 'unknown action rejected');
select throws_ok($$select public.mark_org_notifications('10000000-0000-0000-0000-000000000002', null, 'read')$$,
  '42501', null, 'cannot mark notifications of an org the caller does not belong to');

select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is(public.mark_org_notifications('10000000-0000-0000-0000-000000000001', null, 'read'), 1, 'documents:view marks its visible notification');
select is(pg_temp.state('67000000-0000-0000-0000-0000000000a2', '00000000-0000-0000-0000-0000000000a6'), 't|f', 'read state created for self');
select is(pg_temp.state('67000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000a6'), null,
  'no state for the onboarding notification it cannot see');

select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is(public.mark_org_notifications('10000000-0000-0000-0000-000000000002', null, 'dismiss'), 1, 'org two owner marks only org two');
select is(pg_temp.states_of('00000000-0000-0000-0000-0000000000b1'), 1, 'org two owner has no state on org one notifications');

select pg_temp.logout();
set local role anon;
select throws_ok($$select public.mark_org_notifications('10000000-0000-0000-0000-000000000001', null, 'read')$$,
  '42501', null, 'anon cannot mark notifications');
reset role;

select * from finish();
rollback;

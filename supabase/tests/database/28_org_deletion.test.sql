-- B10 part B, task B4: public.delete_organization / org_deletion_preview (admin:delete-org).
-- A populated organization (folders with files, documents, lifecycle events, preboarding,
-- notifications, org_keys, audit) is deleted whole; a second organization is untouched;
-- a deletion record survives outside the deleted organization.
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

-- Rows of one org in every organization-scoped table (from the catalog), plus the tables keyed
-- through a parent (module_permissions, org_notification_states).
create or replace function pg_temp.org_rows(p_org uuid) returns bigint language plpgsql as $$
declare r record; v bigint; total bigint := 0;
begin
  for r in
    select c.table_schema, c.table_name from information_schema.columns c
    join information_schema.tables t on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema in ('public', 'private') and c.column_name = 'organization_id' and t.table_type = 'BASE TABLE'
  loop
    execute format('select count(*) from %I.%I where organization_id = $1', r.table_schema, r.table_name) into v using p_org;
    total := total + v;
  end loop;
  total := total
    + (select count(*) from public.module_permissions mp join public.memberships m on m.id = mp.membership_id
       where m.organization_id = p_org)
    + (select count(*) from public.org_notification_states s join public.org_notifications n on n.id = s.notification_id
       where n.organization_id = p_org);
  return total;
end $$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000d0a01', ('del-owner1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000d0a02', ('del-member1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000d0b01', ('del-owner2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('1d000000-0000-0000-0000-000000000001', 'Del One', 'del-one-' || current_setting('test.run')),
  ('1d000000-0000-0000-0000-000000000002', 'Del Two', 'del-two-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('2d000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000d0a01', 'owner'),
  ('2d000000-0000-0000-0000-0000000000a2', '1d000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000d0a02', 'member'),
  ('2d000000-0000-0000-0000-0000000000b1', '1d000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000d0b01', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('2d000000-0000-0000-0000-0000000000a2', 'records', 'view');
insert into public.departments (id, organization_id, name) values
  ('4d000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', 'Engineering'),
  ('4d000000-0000-0000-0000-0000000000b1', '1d000000-0000-0000-0000-000000000002', 'Engineering');
insert into public.employees (id, organization_id, first_name, last_name, department_id, hire_date, stage) values
  ('5d000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', 'Ana', 'Uno',
   '4d000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('5d000000-0000-0000-0000-0000000000b1', '1d000000-0000-0000-0000-000000000002', 'Ana', 'Dos',
   '4d000000-0000-0000-0000-0000000000b1', '2024-01-10', 'active');
insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date, to_stage)
select e.organization_id, e.id, 'hired', e.hire_date, 'active' from public.employees e
where e.id in ('5d000000-0000-0000-0000-0000000000a1', '5d000000-0000-0000-0000-0000000000b1');
insert into public.employee_sensitive (employee_id, organization_id, document_type, document_number, document_hmac) values
  ('5d000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', 'dni',
   'v1.1.AAAAAAAAAAAAAAAA.' || repeat('a', 22), repeat('a', 64)),
  ('5d000000-0000-0000-0000-0000000000b1', '1d000000-0000-0000-0000-000000000002', 'dni',
   'v1.1.AAAAAAAAAAAAAAAA.' || repeat('b', 22), repeat('a', 64));
insert into public.org_keys (organization_id, purpose, version, kek_id, wrapped_key, status) values
  ('1d000000-0000-0000-0000-000000000001', 'data', 1, 'k1', repeat('A', 16) || '.' || repeat('a', 64), 'active'),
  ('1d000000-0000-0000-0000-000000000002', 'data', 1, 'k1', repeat('A', 16) || '.' || repeat('b', 64), 'active');
insert into public.employee_drafts (organization_id, payload) values
  ('1d000000-0000-0000-0000-000000000001', '{"firstName":"Draft"}');
insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type, size_bytes, sha256, uploaded_via) values
  ('6d000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', 'employees', '5d000000-0000-0000-0000-0000000000a1',
   '1d000000-0000-0000-0000-000000000001/employees/5d000000-0000-0000-0000-0000000000a1/6d000000-0000-0000-0000-0000000000a1',
   'dni.pdf', 'application/pdf', 100, repeat('ab', 32), 'app'),
  ('6d000000-0000-0000-0000-0000000000a2', '1d000000-0000-0000-0000-000000000001', 'documents', null,
   '1d000000-0000-0000-0000-000000000001/documents/6d000000-0000-0000-0000-0000000000a2',
   'contrato.pdf', 'application/pdf', 100, repeat('ab', 32), 'app'),
  ('6d000000-0000-0000-0000-0000000000b1', '1d000000-0000-0000-0000-000000000002', 'employees', '5d000000-0000-0000-0000-0000000000b1',
   '1d000000-0000-0000-0000-000000000002/employees/5d000000-0000-0000-0000-0000000000b1/6d000000-0000-0000-0000-0000000000b1',
   'dni.pdf', 'application/pdf', 100, repeat('ab', 32), 'app');
-- Custom folder holding a file: employee_files -> employee_folders is ON DELETE RESTRICT.
insert into public.employee_folders (id, organization_id, employee_id, name) values
  ('7d000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', '5d000000-0000-0000-0000-0000000000a1', 'Varios');
insert into public.employee_files (id, organization_id, employee_id, file_id, name, category, folder_id, source) values
  ('8d000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', '5d000000-0000-0000-0000-0000000000a1',
   '6d000000-0000-0000-0000-0000000000a1', 'DNI', null, '7d000000-0000-0000-0000-0000000000a1', 'record'),
  ('8d000000-0000-0000-0000-0000000000b1', '1d000000-0000-0000-0000-000000000002', '5d000000-0000-0000-0000-0000000000b1',
   '6d000000-0000-0000-0000-0000000000b1', 'DNI', 'personal', null, 'record');
insert into public.documents (id, organization_id, name, category, file_id) values
  ('9d000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', 'Contrato.pdf', 'employment',
   '6d000000-0000-0000-0000-0000000000a2');
insert into public.document_recipients (organization_id, document_id, employee_id, sent_on) values
  ('1d000000-0000-0000-0000-000000000001', '9d000000-0000-0000-0000-0000000000a1', '5d000000-0000-0000-0000-0000000000a1', current_date);
insert into public.preboarding_links (id, organization_id, employee_id, token_hash, expires_at) values
  ('ad000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', '5d000000-0000-0000-0000-0000000000a1',
   repeat('d', 64), now() + interval '7 days');
insert into public.preboarding_submissions (organization_id, link_id, employee_id, consent_version, consent_locale,
  consent_text_sha256, consent_org_name, submitted_at)
values ('1d000000-0000-0000-0000-000000000001', 'ad000000-0000-0000-0000-0000000000a1',
  '5d000000-0000-0000-0000-0000000000a1', '2026-12-v1', 'es', repeat('c', 64), 'Del One', now());
insert into public.org_notifications (id, organization_id, kind, module, employee_id, params) values
  ('bd000000-0000-0000-0000-0000000000a1', '1d000000-0000-0000-0000-000000000001', 'preboarding_submitted', 'onboarding',
   '5d000000-0000-0000-0000-0000000000a1', '{"files":0,"fields":1}');
insert into public.org_notification_states (notification_id, user_id, read_at) values
  ('bd000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000d0a01', now());
insert into public.audit_log (organization_id, action) values
  ('1d000000-0000-0000-0000-000000000001', 'test.one'),
  ('1d000000-0000-0000-0000-000000000002', 'test.two');

insert into public.email_member_subscriptions (organization_id, user_id, type) values
  ('1d000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000d0b01', 'preboarding_submitted');

select plan(21);

-- Privileges
select ok(not has_function_privilege('authenticated', 'public.delete_organization(uuid, text, text, text, integer)', 'execute')
  and not has_function_privilege('anon', 'public.delete_organization(uuid, text, text, text, integer)', 'execute'),
  'delete_organization is not executable by authenticated or anon');
select ok(not has_function_privilege('authenticated', 'public.org_deletion_preview(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.org_deletion_preview(uuid)', 'execute'),
  'org_deletion_preview is not executable by authenticated or anon');
select ok(has_function_privilege('service_role', 'public.delete_organization(uuid, text, text, text, integer)', 'execute'),
  'service_role executes delete_organization');

select ok(not has_function_privilege('authenticated', 'public.org_export_email_rows(uuid, text, integer, integer)', 'execute')
  and not has_function_privilege('anon', 'public.org_export_email_rows(uuid, text, integer, integer)', 'execute')
  and has_function_privilege('service_role', 'public.org_export_email_rows(uuid, text, integer, integer)', 'execute'),
  'org_export_email_rows is service_role only');

select pg_temp.as_service();
select is((select count(*)::int from public.org_export_email_rows('1d000000-0000-0000-0000-000000000002', 'email_member_subscriptions', 0, 100)), 1,
  'export reads the mail rows of the organization');
select is((select count(*)::int from public.org_export_email_rows('1d000000-0000-0000-0000-000000000001', 'email_member_subscriptions', 0, 100)), 0,
  'and not those of another organization');
select throws_ok($$select * from public.org_export_email_rows('1d000000-0000-0000-0000-000000000001', 'org_keys', 0, 100)$$,
  '22023', null, 'only the allowlisted mail tables');

select pg_temp.login('00000000-0000-0000-0000-0000000d0a01');
select throws_ok(format($$select public.delete_organization(%L, %L, 'x', 'contract_end', 0)$$,
  '1d000000-0000-0000-0000-000000000001', 'del-one-' || current_setting('test.run')), '42501', null,
  'an owner cannot call delete_organization');

-- audit_log is still append-only for a live organization, even for the table owner.
select pg_temp.logout();
select throws_ok($$delete from public.audit_log where action = 'test.one'$$, '42501', null,
  'audit_log rows of a live organization cannot be deleted');

select pg_temp.as_service();
select ok((public.org_deletion_preview('1d000000-0000-0000-0000-000000000001') ->> 'public.employees')::int = 1,
  'preview counts the employees');
select throws_ok($$select public.org_deletion_preview('1d000000-0000-0000-0000-00000000ffff')$$, 'P0002', null,
  'preview of a missing organization');
select throws_ok(format($$select public.delete_organization(%L, 'wrong-slug', 'ops', 'contract_end', 0)$$,
  '1d000000-0000-0000-0000-000000000001'), '22023', null, 'wrong slug is rejected');
select throws_ok(format($$select public.delete_organization(%L, %L, 'ops@huma.test', 'contract_end', 0)$$,
  '1d000000-0000-0000-0000-000000000001', 'del-one-' || current_setting('test.run')), '22023', null,
  'operator label cannot be an e-mail');

select pg_temp.logout();
create temp table before_two as select pg_temp.org_rows('1d000000-0000-0000-0000-000000000002') as n;
select ok((select n from before_two) > 0 and pg_temp.org_rows('1d000000-0000-0000-0000-000000000001') > 10,
  'fixture populated');

select pg_temp.as_service();
select lives_ok(format($$select public.delete_organization(%L, %L, 'ops', 'contract_end', 3)$$,
  '1d000000-0000-0000-0000-000000000001', 'del-one-' || current_setting('test.run')),
  'service_role deletes a populated organization (restrict folder, lifecycle, submissions, audit)');

select pg_temp.logout();
select is(pg_temp.org_rows('1d000000-0000-0000-0000-000000000001'), 0::bigint, 'nothing of the organization is left');
select is((select count(*)::int from public.organizations where id = '1d000000-0000-0000-0000-000000000001'), 0,
  'organization row deleted');
select is(pg_temp.org_rows('1d000000-0000-0000-0000-000000000002'), (select n from before_two),
  'the other organization is untouched');
select is((select count(*)::int from auth.users where id = '00000000-0000-0000-0000-0000000d0a02'), 1,
  'auth users are not deleted by the function (the script decides)');
select ok(exists (select 1 from public.audit_log where organization_id is null and action = 'organization.deleted'
    and target_id = '1d000000-0000-0000-0000-000000000001'
    and metadata ->> 'operator' = 'ops' and (metadata ->> 'storage_objects_deleted')::int = 3
    and (metadata -> 'row_counts' ->> 'public.employees')::int = 1
    and metadata -> 'orphan_user_ids' = '["00000000-0000-0000-0000-0000000d0a01", "00000000-0000-0000-0000-0000000d0a02"]'::jsonb
    and metadata::text not like '%Del One%' and metadata::text not like '%del-one%'),
  'deletion record outside the organization: ids, counts and orphan user ids only');
select throws_ok($$delete from public.audit_log where action = 'organization.deleted'$$, '42501', null,
  'the deletion record itself is append-only');

select * from finish();
rollback;

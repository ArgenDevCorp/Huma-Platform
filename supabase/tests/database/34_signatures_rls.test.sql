-- B6 tables: forced RLS, no direct access to links and consents, events readable with
-- documents:view, function grants, document_rows link columns, append-only evidence and
-- organization deletion (docs/B6-DESIGN.md §2.2, §2.3, §10).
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

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

-- Users: a1 owner org1, a2 documents:view, a3 documents:edit, a4 documents:edit + records:edit,
-- a5 no permissions, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner1-' || current_setting('test.run') || '@sig-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'docview-' || current_setting('test.run') || '@sig-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'docedit-' || current_setting('test.run') || '@sig-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'recedit-' || current_setting('test.run') || '@sig-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'noperm-' || current_setting('test.run') || '@sig-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner2-' || current_setting('test.run') || '@sig-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'sig-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'sig-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'documents', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Area A'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Area B');

-- e1 work mail, e2 personal mail only, e3 no mail, e4 exited, f1 org2.
insert into public.employees (id, organization_id, first_name, last_name, work_email, hire_date, stage, exit_date, department_id) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Ana', 'Uno', 'ana-' || current_setting('test.run') || '@sig-one.com', '2020-01-10', 'active', null, '40000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Beto', 'Uno', null, '2020-01-10', 'active', null, '40000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Caro', 'Uno', null, '2020-01-10', 'active', null, '40000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'Dani', 'Uno', 'dani-' || current_setting('test.run') || '@sig-one.com', '2020-01-10', 'exited', '2024-01-10', '40000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000002', 'Fede', 'Dos', 'fede-' || current_setting('test.run') || '@sig-two.com', '2020-01-10', 'active', null, '40000000-0000-0000-0000-0000000000b1');
insert into public.employee_personal (employee_id, organization_id, personal_email) values
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'beto-' || current_setting('test.run') || '@personal-sig.com');

create or replace function pg_temp.put_object(path text, size bigint, mime text) returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', path, jsonb_build_object('size', size, 'mimetype', mime));
$$;

create or replace function pg_temp.file_json(id uuid, size bigint, mime text, sha text default repeat('ab', 32)) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'originalName', 'politica.pdf', 'mimeType', mime, 'sizeBytes', size,
    'sha256', sha, 'scanStatus', 'not_scanned');
$$;

-- Token hash used by a link of (employee, tag); the nonce is any valid 22-char string.
create or replace function pg_temp.tok(emp uuid, tag text) returns text language sql as $$
  select encode(extensions.digest('tok-' || emp || '-' || tag, 'sha256'), 'hex');
$$;
create or replace function pg_temp.links(emps uuid[], tag text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('employeeId', e, 'tokenNonce', substr(md5(e || tag), 1, 22),
    'tokenHash', pg_temp.tok(e, tag)))
  from unnest(emps) e;
$$;
create or replace function pg_temp.doc(name text) returns jsonb language sql as $$
  select jsonb_build_object('name', name, 'category', 'employment', 'message', 'Leelo');
$$;

select pg_temp.put_object('10000000-0000-0000-0000-000000000001/documents/73000000-0000-0000-0000-000000000001', 4096, 'application/pdf');
select pg_temp.put_object('10000000-0000-0000-0000-000000000002/documents/73000000-0000-0000-0000-000000000002', 4096, 'application/pdf');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select 1 from public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('Politica.pdf'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf'),
  pg_temp.links(array['50000000-0000-0000-0000-000000000001']::uuid[], 'p'), now() + interval '30 days');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select 1 from public.send_document_for_signature('10000000-0000-0000-0000-000000000002', pg_temp.doc('Two.pdf'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000002', 4096, 'application/pdf'),
  pg_temp.links(array['50000000-0000-0000-0000-0000000000f1']::uuid[], 'q'), now() + interval '30 days');
select pg_temp.logout();

create temp table sig_tables (rel text) on commit drop;
insert into sig_tables values ('public.signature_links'), ('public.signature_events'), ('public.signature_consents');

select plan(25);

select is((select count(*)::int from pg_class c where c.oid in (select rel::regclass from sig_tables)
  and c.relrowsecurity and c.relforcerowsecurity), 3, 'RLS enabled and forced on the B6 tables');
select is((select count(*)::int from information_schema.role_table_grants
  where grantee in ('authenticated', 'anon') and privilege_type <> 'SELECT'
    and table_schema || '.' || table_name in (select rel from sig_tables)), 0, 'no write grants for authenticated / anon');
select is((select count(*)::int from information_schema.role_table_grants
  where grantee = 'service_role' and table_schema || '.' || table_name in (select rel from sig_tables)
    and not (privilege_type = 'SELECT' and table_name in ('signature_events', 'signature_consents'))), 0,
  'service_role only reads events and consents (export), never links');
select ok(not exists (select 1 from pg_proc where proname = 'mark_document_signed'), 'the manual mark without proof is gone');

-- Function grants.
select is((select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and (p.proname like 'signature\_%' or p.proname in ('send_document_for_signature',
    'issue_signature_link', 'mark_document_signed_offline', 'list_signature_events'))
    and has_function_privilege('authenticated', p.oid, 'execute')),
  array['issue_signature_link', 'list_signature_events', 'mark_document_signed_offline', 'send_document_for_signature',
        'signature_send_preview'], 'authenticated executes exactly the company RPCs');
select is((select array_agg(p.proname::text order by p.proname) from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname like 'signature\_%' and has_function_privilege('service_role', p.oid, 'execute')),
  array['signature_attach_evidence', 'signature_decline', 'signature_evidence_context', 'signature_evidence_file', 'signature_pending_evidence',
        'signature_request_otp', 'signature_resolve', 'signature_sign', 'signature_verify_otp', 'signature_view_document'],
  'service_role executes exactly the public flow RPCs');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname in ('public', 'private') and (p.proname like 'signature\_%' or p.proname like 'sig\_%')
    and has_function_privilege('anon', p.oid, 'execute')), 0, 'anon executes none of them');

-- Reads.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select * from public.signature_links$$, '42501', null, 'owner cannot read links (tokens, code hashes)');
select throws_ok($$select * from public.signature_consents$$, '42501', null, 'owner cannot read consents directly');
select throws_ok($$insert into public.signature_events (organization_id, recipient_id, type)
  select organization_id, id, 'signed' from public.document_recipients limit 1$$, '42501', null, 'owner cannot forge events');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.signature_events), 0, 'documents:view cannot read events directly (IP, user agent)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.signature_events), 2, 'documents:edit reads the events of its org only');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select signer_email from public.document_rows where name = 'Politica.pdf'),
  'ana-' || current_setting('test.run') || '@sig-one.com', 'document_rows shows the address of the live link');
select ok((select link_expires_at > now() and link_viewed_at is null and signature_required from public.document_rows
  where name = 'Politica.pdf'), 'document_rows shows link expiry, viewed flag and signature_required');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is((select count(*)::int from public.signature_events), 0, 'no documents permission -> no events');
select is((select count(*)::int from public.document_rows), 0, 'no documents permission -> no rows');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.signature_events where organization_id = '10000000-0000-0000-0000-000000000001'), 0,
  'owner of another org sees no events of org one');
select pg_temp.logout();
set local role anon;
select throws_ok($$select * from public.signature_events$$, '42501', null, 'anon cannot read events');
reset role;

-- Derived statuses in document_rows.
update public.signature_links set expires_at = now() - interval '1 minute'
where recipient_id = (select id from public.document_recipients where employee_id = '50000000-0000-0000-0000-000000000001');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select display_status from public.document_rows where name = 'Politica.pdf'), 'expired', 'pending with expired link -> expired');
select pg_temp.logout();

-- Append-only evidence, even for the table owner.
select throws_ok($$update public.signature_events set data = '{}'$$, '42501', null, 'events cannot be updated');
select throws_ok($$delete from public.signature_events$$, '42501', null, 'events cannot be deleted');
select throws_ok($$truncate public.signature_events$$, '42501', null, 'events cannot be truncated');

-- The only update allowed is the FK "on delete set null" of actor / link_id (user deletion).
select lives_ok($$update public.signature_events set actor = null where actor is not null$$,
  'actor can be nulled (auth user deleted)');

-- Org deletion (B10) still removes everything, events and links included.
select lives_ok(format($$select public.delete_organization('10000000-0000-0000-0000-000000000002', %L, 'tester', 'contract_end', 0)$$,
  'sig-two-' || current_setting('test.run')), 'an organization with signature data can be deleted');
select is((select count(*)::int from public.signature_events where organization_id = '10000000-0000-0000-0000-000000000002')
  + (select count(*)::int from public.signature_links where organization_id = '10000000-0000-0000-0000-000000000002'), 0,
  'no signature rows of the deleted organization remain');

select * from finish();
rollback;

-- B6 company RPCs: send for signature, preview, remind (rate limit), offline, cancel, link
-- reissue, events and downloads (docs/B6-DESIGN.md §2.4).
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
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-000000000002/73000000-0000-0000-0000-000000000009', 500, 'image/png');

select plan(44);

-- ---------------------------------------------------------------------------
-- send_document_for_signature / preview
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('X'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf'),
  pg_temp.links(array['50000000-0000-0000-0000-000000000001']::uuid[], 'x'), now() + interval '30 days')$$,
  '42501', null, 'documents:view cannot send for signature');
select throws_ok($$select * from public.signature_send_preview('10000000-0000-0000-0000-000000000001', array['50000000-0000-0000-0000-000000000001']::uuid[])$$,
  '42501', null, 'documents:view cannot preview recipients');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select array_agg(format('%s|%s|%s', right(employee_id::text, 2), has_email, uses_personal) order by employee_id)
  from public.signature_send_preview('10000000-0000-0000-0000-000000000001',
    array['50000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-000000000003',
          '50000000-0000-0000-0000-000000000004', '50000000-0000-0000-0000-0000000000f1']::uuid[])),
  array['01|t|f', '02|t|t', '03|f|f'], 'preview: mail flags, no exited, no other org');
select throws_ok($$select public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('X'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf'),
  pg_temp.links(array['50000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000003']::uuid[], 'x'), now() + interval '30 days')$$,
  'P0001', 'recipient_without_email', 'a recipient without mail is rejected');
select throws_ok($$select public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('X'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf'),
  pg_temp.links(array['50000000-0000-0000-0000-0000000000f1']::uuid[], 'x'), now() + interval '30 days')$$,
  'P0002', 'not_found', 'a recipient of another org is not_found');
select throws_ok($$select public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('X'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf'),
  pg_temp.links(array['50000000-0000-0000-0000-000000000004']::uuid[], 'x'), now() + interval '30 days')$$,
  'P0002', 'not_found', 'an exited employee cannot receive a request');
select throws_ok($$select public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('X'), null,
  pg_temp.links(array['50000000-0000-0000-0000-000000000001']::uuid[], 'x'), now() + interval '30 days')$$,
  '22023', null, 'a PDF is mandatory');
select throws_ok($$select public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('X'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf'),
  pg_temp.links(array['50000000-0000-0000-0000-000000000001']::uuid[], 'x') || pg_temp.links(array['50000000-0000-0000-0000-000000000001']::uuid[], 'y'),
  now() + interval '30 days')$$, '22023', null, 'repeated employees are rejected');
select throws_ok($$select public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('X'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf'),
  pg_temp.links(array['50000000-0000-0000-0000-000000000001']::uuid[], 'x'), now() + interval '91 days')$$,
  '22023', null, 'link expiry over 90 days is rejected');
select throws_ok($$select public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('X'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'image/png'),
  pg_temp.links(array['50000000-0000-0000-0000-000000000001']::uuid[], 'x'), now() + interval '30 days')$$,
  '22023', null, 'only PDF documents');

select ok((public.send_document_for_signature('10000000-0000-0000-0000-000000000001',
  jsonb_build_object('name', 'Politica.pdf', 'category', 'employment', 'dueDate', private.org_today('10000000-0000-0000-0000-000000000001') + 5),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf', repeat('cd', 32)),
  pg_temp.links(array['50000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002']::uuid[], 'p'),
  now() + interval '60 days', '10.0.0.5') ->> 'documentId') is not null, 'documents:edit sends a PDF to two employees');

select pg_temp.logout();
create temp table sent as
  select r.id as recipient_id, r.employee_id, l.id as link_id, l.signer_email::text as email, l.document_sha256, l.expires_at, d.due_date
  from public.document_recipients r
  join public.documents d on d.id = r.document_id
  join public.signature_links l on l.recipient_id = r.id
  where d.name = 'Politica.pdf';
grant select on sent to authenticated;
select is((select count(*)::int from sent), 2, 'one recipient and one link per employee');
select ok((select bool_and(document_sha256 = repeat('cd', 32)) from sent), 'links copy the stored file SHA-256');
select is((select email from sent where employee_id = '50000000-0000-0000-0000-000000000002'),
  'beto-' || current_setting('test.run') || '@personal-sig.com', 'personal address used when there is no work address');
select ok((select bool_and(expires_at <= (due_date + 1)::timestamp at time zone 'America/Argentina/Buenos_Aires') from sent),
  'link expiry capped at the end of the due date');
select ok((select signature_required from public.documents where name = 'Politica.pdf'), 'document requires signature');
select is((select count(*)::int from public.email_outbox o join sent s on o.link_id = s.link_id
  where o.kind = 'signature_request' and o.link_table = 'signature_links' and o.status = 'queued'), 2, 'one request mail per link');
select is((select array_agg(e.type::text order by e.id) from public.signature_events e
  where e.recipient_id = (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000001')),
  array['link_issued', 'request_sent'], 'link_issued and request_sent events');
select is((select format('%s|%s', metadata ->> 'recipients', metadata ->> 'sha256') from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = 'document.signature_requested'),
  '2|' || repeat('cd', 32), 'document.signature_requested audited');
select throws_ok($$update public.documents set file_id = null where name = 'Politica.pdf'$$, '42501', null,
  'a sent document cannot change its file');
select throws_ok($$update public.documents set name = 'Otra' where name = 'Politica.pdf'$$, '42501', null,
  'a sent document cannot be renamed');

-- ---------------------------------------------------------------------------
-- remind / offline / cancel / issue link
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select isnt(public.remind_document('10000000-0000-0000-0000-000000000001',
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000001')), null, 'remind a pending recipient');
select throws_ok(format($$select public.remind_document('10000000-0000-0000-0000-000000000001', %L)$$,
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000001')),
  'P0001', 'rate_limited', 'a second reminder within the hour is rate limited');
select pg_temp.logout();
select is((select count(*)::int from public.email_outbox o join sent s on o.link_id = s.link_id where o.kind = 'signature_reminder'), 1,
  'the reminder of a recipient with a live link carries the link');
select is((select count(*)::int from public.signature_events e join sent s on s.recipient_id = e.recipient_id where e.type = 'reminded'), 1,
  'reminded event recorded');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$select public.mark_document_signed_offline('10000000-0000-0000-0000-000000000001', %L,
  pg_temp.file_json('73000000-0000-0000-0000-000000000009', 500, 'image/png'))$$,
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002')),
  '42501', null, 'paper signature needs records:edit too');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is(public.mark_document_signed_offline('10000000-0000-0000-0000-000000000001',
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000009', 500, 'image/png'), '10.0.0.7'),
  private.org_today('10000000-0000-0000-0000-000000000001'), 'documents:edit + records:edit registers a paper signature');
select pg_temp.logout();
select is((select format('%s|%s|%s', r.status, l.revoked_at is not null, r.offline_file_id) from public.document_recipients r
  join sent s on s.recipient_id = r.id join public.signature_links l on l.id = s.link_id
  where s.employee_id = '50000000-0000-0000-0000-000000000002'),
  'signed_offline|t|73000000-0000-0000-0000-000000000009', 'offline: status, link revoked, scan stored');
select is((select array_agg(ef.source::text order by ef.source::text) from public.employee_files ef join sent s on s.recipient_id = ef.document_recipient_id
  where s.employee_id = '50000000-0000-0000-0000-000000000002'), array['signature', 'signature_offline'],
  'offline files the document and the scan in the record');
select throws_ok(format($$update public.document_recipients set status = 'pending', signed_on = null, offline_file_id = null where id = %L$$,
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002')), '42501', null,
  'terminal states never change (even for the table owner)');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok(format($$select public.cancel_document('10000000-0000-0000-0000-000000000001', %L)$$,
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000001')), 'cancel a pending recipient');
select pg_temp.logout();
select ok((select l.revoked_at is not null from public.signature_links l join sent s on s.link_id = l.id
  where s.employee_id = '50000000-0000-0000-0000-000000000001'), 'cancel revokes the live link');

-- Legacy document (PDF, no link) gets a link with issue_signature_link.
insert into public.stored_files (id, organization_id, area, object_path, original_name, mime_type, size_bytes, sha256, uploaded_via) values
  ('73000000-0000-0000-0000-0000000000aa', '10000000-0000-0000-0000-000000000001', 'documents',
   '10000000-0000-0000-0000-000000000001/documents/73000000-0000-0000-0000-0000000000aa', 'old.pdf', 'application/pdf', 10, repeat('ef', 32), 'app');
insert into public.documents (id, organization_id, name, category, file_id) values
  ('63000000-0000-0000-0000-0000000000aa', '10000000-0000-0000-0000-000000000001', 'Legacy', 'other', '73000000-0000-0000-0000-0000000000aa'),
  ('63000000-0000-0000-0000-0000000000ab', '10000000-0000-0000-0000-000000000001', 'Sin PDF', 'other', null);
insert into public.document_recipients (id, organization_id, document_id, employee_id, sent_on) values
  ('64000000-0000-0000-0000-0000000000aa', '10000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-0000000000aa', '50000000-0000-0000-0000-000000000001', current_date),
  ('64000000-0000-0000-0000-0000000000ab', '10000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-0000000000ab', '50000000-0000-0000-0000-000000000001', current_date);
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.issue_signature_link('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000ab',
  repeat('n', 22), repeat('1', 64), now() + interval '10 days')$$, 'P0001', 'document_without_file', 'no link without a PDF');
select isnt(public.issue_signature_link('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000aa',
  repeat('n', 22), repeat('2', 64), now() + interval '10 days'), null, 'legacy document gets a link');
select isnt(public.issue_signature_link('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000aa',
  repeat('m', 22), repeat('3', 64), now() + interval '10 days'), null, 'a new link replaces the live one');
select pg_temp.logout();
select is((select format('%s|%s', count(*) filter (where revoked_at is null), count(*)) from public.signature_links
  where recipient_id = '64000000-0000-0000-0000-0000000000aa'), '1|2', 'only one live link per recipient');
select ok((select d.signature_required and l.document_sha256 = repeat('ef', 32) from public.documents d
  join public.signature_links l on l.recipient_id = '64000000-0000-0000-0000-0000000000aa' and l.revoked_at is null
  where d.id = '63000000-0000-0000-0000-0000000000aa'), 'legacy document now requires signature; link has its SHA-256');

-- ---------------------------------------------------------------------------
-- list_signature_events / downloads / cross-org
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select ok((select bool_and(ip is null and user_agent is null) and count(*) > 0 from public.list_signature_events('10000000-0000-0000-0000-000000000001',
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002'))), 'documents:view sees events without IP');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select ok((select count(*) filter (where ip = '10.0.0.7') = 1 from public.list_signature_events('10000000-0000-0000-0000-000000000001',
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002'))), 'documents:edit sees the IP');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'signature_offline', %L)$$,
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002')), '42501', null,
  'documents:view cannot download the paper scan');
select throws_ok(format($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'signature_evidence', %L)$$,
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002')), '42501', null,
  'documents:view cannot download the constancia (IP, user agent)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select object_path from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'signature_offline',
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002'))),
  '10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-000000000002/73000000-0000-0000-0000-000000000009',
  'documents:edit downloads the paper scan');
select throws_ok(format($$select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'signature_evidence', %L)$$,
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002')), 'P0002', 'not_found',
  'no constancia for a paper signature');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok(format($$select * from public.list_signature_events('10000000-0000-0000-0000-000000000001', %L)$$,
  (select recipient_id from sent where employee_id = '50000000-0000-0000-0000-000000000002')), '42501', null,
  'owner of another org cannot read the events');
select pg_temp.logout();

select * from finish();
rollback;

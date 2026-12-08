-- B15 T2: payslips on the B6 flow. Module per document (decision 33) in RLS, link summary,
-- downloads and B6 RPCs; decision 34 on record downloads; dispatch (documents, links, outbox
-- with params.payslip, idempotency, failures, batch sent + notification, service actor and
-- pause); consent letter per kind; no document_signed for payslips; decline notification with
-- module payslips; replace, retry, void, cancel; fair queue and scan timeout; generic reminder
-- and daily cap; the org mail sandbox still applies (outbox rows only).
begin;

create extension if not exists pgtap with schema extensions;

select plan(66);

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

create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;

create or replace function pg_temp.n(t text) returns text language sql immutable as $$
  select left(rpad(translate(encode(extensions.digest(t, 'sha256'), 'base64'), '+/=', 'AB'), 22, 'N'), 22);
$$;

create or replace function pg_temp.pdf(org uuid, fid uuid, scan text default 'not_scanned')
returns jsonb language plpgsql security definer as $$
begin
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', org::text || '/payslips/' || fid::text, jsonb_build_object('size', 1000, 'mimetype', 'application/pdf'));
  -- B15 security fixes: the Worker reserves every payslip object it uploads.
  insert into private.payslip_upload_reservations (file_id, organization_id, object_path, sha256, scan_status)
  values (fid, org, org::text || '/payslips/' || fid::text, encode(extensions.digest(fid::text, 'sha256'), 'hex'),
    scan::public.file_scan_status);
  return jsonb_build_object('id', fid, 'originalName', 'recibo-2026-11-monthly-1.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 1000, 'sha256', encode(extensions.digest(fid::text, 'sha256'), 'hex'), 'scanStatus', scan);
end $$;

create or replace function pg_temp.links(items uuid[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('itemId', i, 'tokenNonce', pg_temp.n(i::text), 'tokenHash', pg_temp.h(i::text)))
  from unnest(items) i;
$$;

create or replace function pg_temp.su(q text) returns bigint language plpgsql security definer as $$
declare v bigint; begin execute q into v; return v; end $$;

-- a1 owner, a2 payslips:view, a3 payslips:edit + records:edit, a4 documents:edit + records:edit,
-- a5 records:view only, a6 payslips:edit only, b1 owner org2.
insert into auth.users (id, email, aud, role)
select ('00000000-0000-0000-0000-0000000000' || k)::uuid, k || '-' || current_setting('test.run') || '@pb.com',
  'authenticated', 'authenticated'
from unnest(array['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'b1']) k;

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'pb-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'pb-two-' || current_setting('test.run'), 'Europe/Madrid');

insert into public.memberships (id, organization_id, user_id, role)
select ('20000000-0000-0000-0000-0000000000' || k)::uuid,
  case when k = 'b1' then '10000000-0000-0000-0000-000000000002' else '10000000-0000-0000-0000-000000000001' end::uuid,
  ('00000000-0000-0000-0000-0000000000' || k)::uuid,
  case when k in ('a1', 'b1') then 'owner' else 'member' end::public.member_role
from unnest(array['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'b1']) k;

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'payslips', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'payslips', 'edit'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a6', 'payslips', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ops'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Ops');

-- e1..e5 active with mail; e6 active without mail; e7 exited recently (personal mail only); x1 org2.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Uno', 'e1@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Leo', 'Dos', 'e2@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Ana', 'Tres', 'e3@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 4, 'Bea', 'Cuatro', 'e4@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 5, 'Ciro', 'Cinco', 'e5@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-000000000001', 6, 'Sin', 'Mail', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-000000000001', 7, 'Ida', 'Baja', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '2019-01-01', '2026-11-20', 'exited'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'x1@pb-two.com', 'Dev', '40000000-0000-0000-0000-0000000000b1', '2021-01-01', null, 'active');
insert into public.employee_sensitive (employee_id, organization_id) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001');
insert into public.employee_personal (employee_id, organization_id, personal_email)
select '50000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-000000000001', 'ida.personal@pb-mail.com'
where not exists (select 1 from public.employee_personal where employee_id = '50000000-0000-0000-0000-0000000000e7');

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated, service_role;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v from ids where k = key $$;

-- Batch b1 (org1) with 7 items; b2 (org2) with 1 item.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
insert into ids values ('b1', public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-11-01", "kind": "monthly", "label": "Nov", "documentName": "Recibo Nov", "sourceKind": "files",
    "dueDate": "2099-01-01"}'));
insert into ids select 'i' || g, public.add_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  ('50000000-0000-0000-0000-0000000000e' || g)::uuid,
  pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid(), case when g = 5 then 'pending' else 'not_scanned' end),
  '{"method": "manual"}')
from generate_series(1, 7) g;

select lives_ok($$ select public.start_payslip_batch_send('10000000-0000-0000-0000-000000000001', pg_temp.id('b1')) $$,
  'start_payslip_batch_send moves the draft to sending');
select throws_ok($$ select public.start_payslip_batch_send('10000000-0000-0000-0000-000000000001', pg_temp.id('b1')) $$,
  'P0001', 'batch_not_draft', 'a batch cannot be started twice');

create temporary table r1 as
select public.dispatch_payslip_items('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  pg_temp.links(array[pg_temp.id('i1'), pg_temp.id('i2'), pg_temp.id('i3'), pg_temp.id('i5'), pg_temp.id('i6'),
                      pg_temp.id('i7')])) as r;
grant select on r1 to authenticated, service_role;
select is((select (r ->> 'dispatched')::int from r1), 4, 'four items dispatched (i1, i2, i3, exited i7)');
select is((select (r ->> 'failed')::int from r1), 1, 'the item without mail failed');
select is((select (r ->> 'skipped')::int from r1), 1, 'the item waiting for the antivirus was skipped');
select is((select error_code from public.payslip_batch_items where id = pg_temp.id('i6')), 'no_email',
  'failed with no_email');
select is(pg_temp.su($q$select count(*) from public.documents d join public.payslip_batch_items i on i.document_id = d.id
  where i.batch_id = '$q$ || pg_temp.id('b1') || $q$' and d.batch_id = i.batch_id and d.category = 'payslips'
  and d.file_id = i.file_id$q$), 4::bigint, 'one payslips document per item, with its own file and batch_id');
select is(pg_temp.su($q$select count(*) from public.email_outbox o join public.payslip_batch_items i
  on (o.params ->> 'recipientId')::uuid = i.recipient_id
  where i.batch_id = '$q$ || pg_temp.id('b1') || $q$' and o.kind = 'signature_request' and (o.params ->> 'payslip')::boolean$q$),
  4::bigint, 'each dispatched item queued a signature_request with params.payslip');
select is(pg_temp.su($q$select count(*) from public.email_outbox o where o.kind = 'signature_request'
  and o.to_address = 'ida.personal@pb-mail.com'$q$), 1::bigint, 'the exited employee gets the personal mail');
select ok(pg_temp.su($q$select count(*) from public.signature_links l join public.payslip_batch_items i
  on i.recipient_id = l.recipient_id where i.id = '$q$ || pg_temp.id('i1') || $q$'
  and l.expires_at between now() + interval '29 days' and now() + interval '31 days'$q$) = 1,
  'the link expires after link_days');
select is((select (public.dispatch_payslip_items('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  pg_temp.links(array[pg_temp.id('i1')])) ->> 'skipped')::int), 1, 'dispatch is idempotent');

-- ---------------------------------------------------------------------------
-- Permissions by module
-- ---------------------------------------------------------------------------
insert into ids select 'r1', recipient_id from public.payslip_batch_items where id = pg_temp.id('i1');
insert into ids select 'r2', recipient_id from public.payslip_batch_items where id = pg_temp.id('i2');
insert into ids select 'r3', recipient_id from public.payslip_batch_items where id = pg_temp.id('i3');

select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$ select public.remind_document('10000000-0000-0000-0000-000000000001', pg_temp.id('r1')) $$,
  '42501', null, 'documents:edit cannot remind a payslip');
select throws_ok($$ select public.cancel_document('10000000-0000-0000-0000-000000000001', pg_temp.id('r1')) $$,
  '42501', null, 'documents:edit cannot cancel a payslip');
select throws_ok($$ select public.issue_signature_link('10000000-0000-0000-0000-000000000001', pg_temp.id('r1'),
  pg_temp.n('x1'), pg_temp.h('x1'), now() + interval '5 days') $$, '42501', null,
  'documents:edit cannot reissue a payslip link');
select throws_ok($$ select public.mark_document_signed_offline('10000000-0000-0000-0000-000000000001', pg_temp.id('r1'), '{}') $$,
  '42501', null, 'documents:edit cannot mark a payslip signed on paper');
select throws_ok($$ select * from public.list_signature_events('10000000-0000-0000-0000-000000000001', pg_temp.id('r1')) $$,
  '42501', null, 'documents:edit cannot list payslip events');
select throws_ok($$ select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001',
  'document_recipient', pg_temp.id('r1')) $$, '42501', null, 'documents:edit cannot download a payslip');
select throws_ok($$ select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001',
  'signature_evidence', pg_temp.id('r1')) $$, '42501', null, 'documents:edit cannot download a payslip constancia');
select is((select count(*)::int from public.document_rows where batch_id is not null)
  + (select count(*)::int from public.documents where batch_id is not null)
  + (select count(*)::int from public.document_recipients where id = pg_temp.id('r1'))
  + (select count(*)::int from public.signature_events where recipient_id = pg_temp.id('r1')), 0,
  'documents:edit sees no payslip in documents, recipients, rows or events');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select ok((select link_expires_at is not null from public.payslip_item_rows where id = pg_temp.id('i1')),
  'payslips:view gets the link summary in payslip_item_rows');
select is((select count(*)::int from public.signature_events where recipient_id = pg_temp.id('r1')), 0,
  'payslips:view does not read signature events (IP and agent need edit)');
select lives_ok($$ select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001',
  'document_recipient', pg_temp.id('r1')) $$, 'payslips:view downloads the payslip');

select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$ select public.mark_document_signed_offline('10000000-0000-0000-0000-000000000001', pg_temp.id('r1'), '{}') $$,
  '42501', null, 'paper signature needs records:edit too');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select ok((select count(*) from public.list_signature_events('10000000-0000-0000-0000-000000000001', pg_temp.id('r1'))) >= 2,
  'payslips:edit lists the events');

-- remind: live link works, expired link -> link_expired, no generic reminder
select lives_ok($$ select public.remind_document('10000000-0000-0000-0000-000000000001', pg_temp.id('r1')) $$,
  'payslips:edit reminds a payslip with a live link');
select is(pg_temp.su($q$select count(*) from public.email_outbox where kind = 'signature_reminder'
  and (params ->> 'recipientId')::uuid = '$q$ || pg_temp.id('r1') || $q$' and (params ->> 'payslip')::boolean$q$),
  1::bigint, 'the reminder carries params.payslip');
reset role;
update public.signature_links set expires_at = now() - interval '1 minute' where recipient_id = pg_temp.id('r2');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.remind_document('10000000-0000-0000-0000-000000000001', pg_temp.id('r2')) $$,
  'P0001', 'link_expired', 'a payslip without live link answers link_expired');
select is(pg_temp.su($q$select count(*) from public.email_outbox where kind = 'document_reminder'$q$), 0::bigint,
  'no generic document_reminder for payslips');
select is((select display_status from public.payslip_item_rows where id = pg_temp.id('i2')), 'expired',
  'expired comes from the link');
select is((public.reissue_payslip_links('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  jsonb_build_array(jsonb_build_object('recipientId', pg_temp.id('r2'), 'tokenNonce', pg_temp.n('re2'),
                                       'tokenHash', pg_temp.h('re2')))) ->> 'issued')::int, 1,
  'reissue_payslip_links issues a new link');
select is((select display_status from public.payslip_item_rows where id = pg_temp.id('i2')), 'pending',
  'after reissue the payslip is pending again');

-- ---------------------------------------------------------------------------
-- Public flow: consent letter, notifications
-- ---------------------------------------------------------------------------
reset role;
update public.signature_links set viewed_at = now(), otp_verified_at = now()
where recipient_id in (pg_temp.id('r1'), pg_temp.id('r3')) and revoked_at is null;
create or replace function pg_temp.consent(rid uuid, ver text) returns jsonb language sql security definer as $$
  select jsonb_build_object('version', ver, 'locale', 'es', 'text', t, 'textSha256', pg_temp.h(t))
  from (select 'Constancia de recepcion del recibo ' || left(l.document_sha256, 16) as t
        from public.signature_links l where l.recipient_id = rid and l.revoked_at is null) x;
$$;
create or replace function pg_temp.token(rid uuid) returns text language sql security definer as $$
  select l.token_hash from public.signature_links l where l.recipient_id = rid and l.revoked_at is null;
$$;
create or replace function pg_temp.sha(rid uuid) returns text language sql security definer as $$
  select l.document_sha256 from public.signature_links l where l.recipient_id = rid and l.revoked_at is null;
$$;
create temporary table tok as select pg_temp.token(pg_temp.id('r1')) as t1, pg_temp.sha(pg_temp.id('r1')) as s1,
  pg_temp.consent(pg_temp.id('r1'), '2026-12-v1') as cv, pg_temp.consent(pg_temp.id('r1'), '2027-01-p1') as cp,
  pg_temp.token(pg_temp.id('r3')) as t3;
grant select on tok to service_role;
select pg_temp.as_service();
select is((select public.signature_resolve(t1, '10.9.0.1') -> 'document' ->> 'kind' from tok), 'payslip',
  'signature_resolve says it is a payslip');
select is((select public.signature_sign(t1, s1, 'Eva Uno', cv, '10.9.0.1', 'ua') ->> 'status' from tok),
  'consent_mismatch', 'a document consent (v) is rejected for a payslip');
select is((select public.signature_sign(t1, s1, 'Eva Uno', cp, '10.9.0.1', 'ua') ->> 'status' from tok),
  'signed', 'the payslip consent (p) signs');
select is(pg_temp.su($q$select count(*) from public.org_notifications where kind = 'document_signed'$q$), 0::bigint,
  'signing a payslip creates no document_signed');
select is((select public.signature_decline(t3, 'No es mi recibo', '10.9.0.1', 'ua') ->> 'status' from tok), 'declined',
  'a payslip can be declined');
select is(pg_temp.su($q$select count(*) from public.org_notifications where kind = 'document_declined'
  and module = 'payslips' and params ? 'batchId'$q$), 1::bigint, 'the decline notifies the payslips module');

-- decision 34 on the record copy
reset role;
insert into ids select 'ef1', id from public.employee_files where document_recipient_id = pg_temp.id('r1');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001',
  'employee_file', pg_temp.id('ef1')) $$,
  '42501', null, 'records:view without payslips:view cannot download the signed payslip from the record');

-- ---------------------------------------------------------------------------
-- Replace, void, retry
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.replace_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i1'),
  pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()), '{"method": "manual"}') $$,
  'P0001', 'already_signed', 'a signed payslip cannot be replaced');
insert into ids values ('i3b', public.replace_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i3'),
  pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()), '{"method": "manual"}'));
select is((select status::text from public.document_recipients where id = pg_temp.id('r3')), 'declined',
  'replacing a declined payslip keeps the recipient declined');
select is((select status::text from public.payslip_batch_items where id = pg_temp.id('i3')), 'replaced',
  'the old item is replaced');
insert into ids values ('i2b', public.replace_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i2'),
  pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()), '{"method": "manual"}'));
select is((select status::text from public.document_recipients where id = pg_temp.id('r2')), 'cancelled',
  'replacing a pending payslip cancels the old recipient');
select is(pg_temp.su($q$select count(*) from public.signature_links where recipient_id = '$q$ || pg_temp.id('r2')
  || $q$' and revoked_at is null$q$), 0::bigint, 'and revokes its link');

select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$ select public.void_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i1'), 'persona equivocada') $$,
  '42501', null, 'void needs records:edit too');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$ select public.void_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i1'), 'persona equivocada') $$,
  'payslips:edit + records:edit voids a signed payslip');
select is(pg_temp.su($q$select count(*) from public.employee_files where document_recipient_id = '$q$ || pg_temp.id('r1') || $q$'$q$),
  0::bigint, 'the record copies of that recipient are gone');
select is(pg_temp.su($q$select count(*) from public.document_recipients r join public.signature_consents c on c.recipient_id = r.id
  where r.id = '$q$ || pg_temp.id('r1') || $q$' and r.status = 'signed'$q$), 1::bigint,
  'the recipient and its consent stay as evidence');

-- a constancia that arrives after the void is stored but not filed in the wrong record
reset role;
create or replace function pg_temp.epdf(rid uuid, fid uuid) returns jsonb language plpgsql security definer as $$
declare v_org uuid; v_emp uuid;
begin
  select r.organization_id, r.employee_id into v_org, v_emp from public.document_recipients r where r.id = rid;
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', v_org::text || '/employees/' || v_emp::text || '/' || fid::text,
          jsonb_build_object('size', 1000, 'mimetype', 'application/pdf'));
  return jsonb_build_object('id', fid, 'originalName', 'constancia.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 1000, 'sha256', encode(extensions.digest(fid::text, 'sha256'), 'hex'));
end $$;
create temporary table ev as select pg_temp.epdf(pg_temp.id('r1'), gen_random_uuid()) as f;
grant select on ev to service_role;
select pg_temp.as_service();
select ok((select public.signature_attach_evidence(pg_temp.id('r1'), f) from ev) is not null,
  'the constancia of a voided payslip is still stored');
select is(pg_temp.su($q$select count(*) from public.employee_files where document_recipient_id = '$q$ || pg_temp.id('r1') || $q$'$q$),
  0::bigint, 'but it is never filed in the record of the wrong person');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');

reset role;
update public.payslip_batch_items set error_code = 'file_infected' where id = pg_temp.id('i6');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.retry_payslip_items('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'), array[pg_temp.id('i6')]), 0,
  'file_infected is never retried');
reset role;
update public.payslip_batch_items set error_code = 'no_email' where id = pg_temp.id('i6');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.retry_payslip_items('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'), array[pg_temp.id('i6')]), 1,
  'no_email is retried');

-- ---------------------------------------------------------------------------
-- Queue, service dispatch, pause, scan timeout
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
insert into ids values ('b2', public.create_payslip_batch('10000000-0000-0000-0000-000000000002',
  '{"period": "2026-11-01", "kind": "monthly", "label": "Nov", "documentName": "R", "sourceKind": "files"}'));
insert into ids values ('x1', public.add_payslip_item('10000000-0000-0000-0000-000000000002', pg_temp.id('b2'),
  '50000000-0000-0000-0000-0000000000b1', pg_temp.pdf('10000000-0000-0000-0000-000000000002', gen_random_uuid()),
  '{"method": "manual"}'));
select public.start_payslip_batch_send('10000000-0000-0000-0000-000000000002', pg_temp.id('b2'));
select pg_temp.as_service();
select is((select count(distinct batch_id)::int from public.payslip_dispatch_queue(40)), 2,
  'the queue serves both companies');
reset role;
delete from public.module_permissions where membership_id = '20000000-0000-0000-0000-0000000000a3' and module = 'payslips';
select pg_temp.as_service();
select is(public.payslip_dispatch_items_service(pg_temp.id('b1'), pg_temp.links(array[pg_temp.id('i4')])) ->> 'paused',
  'true', 'a sender that lost the permission pauses the cron dispatch');
select is((select count(*)::int from public.payslip_dispatch_queue(40) where batch_id = pg_temp.id('b1')), 0,
  'a paused batch takes no share of the queue');
select is((public.payslip_dispatch_items_service(pg_temp.id('b2'), pg_temp.links(array[pg_temp.id('x1')])) ->> 'dispatched')::int,
  1, 'the cron dispatches on behalf of send_started_by');
select is((select status::text from public.payslip_batches where id = pg_temp.id('b2')), 'sent',
  'a batch without ready items becomes sent');
select is(pg_temp.su($q$select count(*) from public.org_notifications where kind = 'payslip_batch_sent'
  and organization_id = '10000000-0000-0000-0000-000000000002'$q$), 1::bigint, 'and notifies payslip_batch_sent');
reset role;
update public.payslip_batches set send_started_at = now() - interval '25 hours' where id = pg_temp.id('b1');
select pg_temp.as_service();
select is((select count(*)::int from public.payslip_dispatch_queue(40) where item_id = pg_temp.id('i5')), 0,
  'an item pending scan is not queued');
select is((select error_code from public.payslip_batch_items where id = pg_temp.id('i5')), 'scan_timeout',
  'after 24 h it fails with scan_timeout');

-- ---------------------------------------------------------------------------
-- Cancel, cap, automations
-- ---------------------------------------------------------------------------
reset role;
insert into public.module_permissions (membership_id, module, access)
values ('20000000-0000-0000-0000-0000000000a3', 'payslips', 'edit');
update public.signature_links set viewed_at = now() where recipient_id = (select recipient_id from public.payslip_batch_items
  where id = pg_temp.id('i7'));
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
create temporary table c1 as select public.cancel_payslip_batch('10000000-0000-0000-0000-000000000001', pg_temp.id('b1')) as r;
select is((select (r ->> 'viewedCount')::int from c1), 1, 'cancelling reports pending payslips already viewed');
select ok((select jsonb_array_length(r -> 'objectPaths') >= 1 from c1), 'cancelling returns the paths of unsent files');
select is((select status::text from public.document_recipients where id = (select recipient_id from public.payslip_batch_items
  where id = pg_temp.id('i7'))), 'cancelled', 'pending payslips are cancelled');
select is((select (public.dispatch_payslip_items('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  pg_temp.links(array[pg_temp.id('i4')])) ->> 'dispatched')::int), 0, 'a dispatch after cancel creates nothing');

reset role;
insert into public.email_outbox (organization_id, kind, template_key, recipient_type, to_address, params, status,
  idempotency_key, link_table, link_id, link_purpose, sent_at)
select '10000000-0000-0000-0000-000000000001', 'signature_request', 'signature_request', 'employee',
  'bulk' || g || '@pb-one.com', '{}', 'sent', 'bulk-cap-' || g || '-' || current_setting('test.run'),
  'signature_links', (select id from public.signature_links limit 1), 'signature', now()
from generate_series(1, 600) g;
select ok(private.email_daily_cap('10000000-0000-0000-0000-000000000001') >= 1100,
  'signature mails do not consume the daily cap');

-- Planted links (20270121000000_link_hash_verification.sql): dispatch_payslip_items and
-- reissue_payslip_links stored the pairs the caller chose; the Worker reads those nonces, cannot
-- re-derive the hashes from them and answers /sign invalid (link_hash_verification.test.sql,
-- src/server/signatures/planted-link.test.ts).
select pg_temp.as_service();
select is(public.link_token_nonce('signature', pg_temp.h(pg_temp.id('i1')::text)),
  jsonb_build_object('found', true, 'nonce', pg_temp.n(pg_temp.id('i1')::text)),
  'the Worker reads the nonce the caller passed to dispatch_payslip_items');
select is(public.link_token_nonce('signature', pg_temp.h('re2')), jsonb_build_object('found', true, 'nonce', pg_temp.n('re2')),
  'the Worker reads the nonce the caller passed to reissue_payslip_links');
reset role;

select * from finish();
rollback;

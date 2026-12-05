-- B6 public signing flow (service_role only): read-only resolve, view before code, code
-- requests and verification (single use, lock, rate limit), consent and SHA-256 checks,
-- signature, evidence attach and decline (docs/B6-DESIGN.md §2.5, §3).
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
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-000000000001/73000000-0000-0000-0000-0000000000e1', 2000, 'application/pdf');

-- Two recipients of one PDF (e1 signs, e2 declines), sent by documents:edit.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select 1 from public.send_document_for_signature('10000000-0000-0000-0000-000000000001', pg_temp.doc('Politica.pdf'),
  pg_temp.file_json('73000000-0000-0000-0000-000000000001', 4096, 'application/pdf', repeat('cd', 32)),
  pg_temp.links(array['50000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000002']::uuid[], 'p'),
  now() + interval '30 days');
select pg_temp.logout();

create temp table t as select
  pg_temp.tok('50000000-0000-0000-0000-000000000001', 'p') as h1,
  pg_temp.tok('50000000-0000-0000-0000-000000000002', 'p') as h2,
  (select r.id from public.document_recipients r where r.employee_id = '50000000-0000-0000-0000-000000000001') as r1,
  (select r.id from public.document_recipients r where r.employee_id = '50000000-0000-0000-0000-000000000002') as r2;
grant select on t to service_role;

-- sha256(token_hash || ':' || code) as the server computes it.
create or replace function pg_temp.otp(h text, code text) returns text language sql as $$
  select encode(extensions.digest(h || ':' || code, 'sha256'), 'hex');
$$;
create or replace function pg_temp.consent(txt text) returns jsonb language sql as $$
  select jsonb_build_object('version', '2026-12-v1', 'locale', 'es', 'text', txt,
    'textSha256', encode(extensions.digest(convert_to(txt, 'UTF8'), 'sha256'), 'hex'));
$$;
create or replace function pg_temp.events(r uuid) returns text[] language sql security definer as $$
  select coalesce(array_agg(type::text order by id), '{}') from public.signature_events where recipient_id = r;
$$;

select plan(50);

-- ---------------------------------------------------------------------------
-- Access
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.signature_resolve(repeat('a', 64), null)$$, '42501', null, 'authenticated cannot resolve');
select throws_ok($$select public.signature_evidence_context(gen_random_uuid())$$, '42501', null,
  'authenticated cannot read the evidence context');

-- ---------------------------------------------------------------------------
-- resolve (read only)
-- ---------------------------------------------------------------------------
select pg_temp.as_service();
select is(public.signature_resolve(repeat('a', 64), '10.1.0.1') ->> 'status', 'invalid', 'unknown hash -> invalid');
select is(public.signature_resolve('not-a-hash', '10.1.0.1') ->> 'status', 'invalid', 'malformed hash -> invalid');
select is((select public.signature_resolve(h1, '10.1.0.2') from t) #>> '{status}', 'pending', 'live link -> pending');
select is((select public.signature_resolve(h1, '10.1.0.2') from t) #>> '{signer,emailMasked}', 'a***@s***.com', 'masked mail only');
select is((select jsonb_object_keys_sorted from (select array(select jsonb_object_keys(public.signature_resolve(h1, '10.1.0.2') -> 'signer') order by 1) as jsonb_object_keys_sorted from t) x),
  array['emailMasked', 'firstName'], 'signer: first name and masked mail only');
select is((select public.signature_resolve(h1, '10.1.0.2') from t) #>> '{document,sha256}', repeat('cd', 32), 'document SHA-256 shown');
select is((select pg_temp.events(r1) from t), array['link_issued', 'request_sent'], 'GET (resolve) writes no event');

-- ---------------------------------------------------------------------------
-- code before viewing / view / code
-- ---------------------------------------------------------------------------
select is((select public.signature_request_otp(h1, repeat('A', 22), pg_temp.otp(h1, '123456'), '10.1.0.2', 'ua') from t) ->> 'status',
  'view_first', 'no code before opening the document');
select is((select public.signature_sign(h1, repeat('cd', 32), 'Ana Uno', pg_temp.consent('x'), '10.1.0.2', 'ua') from t) ->> 'status',
  'view_first', 'no signature before opening the document');
select is((select public.signature_view_document(h1, '10.1.0.2', 'Mozilla/5.0') from t) ->> 'object_path',
  '10000000-0000-0000-0000-000000000001/documents/73000000-0000-0000-0000-000000000001', 'view returns the PDF object');
select is((select pg_temp.events(r1) from t), array['link_issued', 'request_sent', 'document_viewed'], 'document_viewed recorded');
select is((select public.signature_sign(h1, repeat('cd', 32), 'Ana Uno', pg_temp.consent('x'), '10.1.0.2', 'ua') from t) ->> 'status',
  'otp_required', 'no signature without a verified code');
select is((select public.signature_request_otp(h1, repeat('A', 22), pg_temp.otp(h1, '123456'), '10.1.0.2', 'ua') from t) ->> 'status',
  'sent', 'code requested');
-- The mail tables are closed to service_role: read them as the owner.
select pg_temp.logout();
select is((select o.status::text || '|' || (o.params ? 'code') || '|' || (o.params ? 'otp') from public.email_outbox o
  where o.kind = 'signature_otp'), 'queued|false|false', 'the code mail is queued without the code');
select is((select public.email_render_context(o.id) #>> '{otp,nonce}' from public.email_outbox o where o.kind = 'signature_otp'),
  repeat('A', 22), 'render context carries the live code nonce');
select is((select public.signature_request_otp(h1, repeat('B', 22), pg_temp.otp(h1, '654321'), '10.1.0.2', 'ua') from t) ->> 'status',
  'sent', 'a second code replaces the first');
select ok((select jsonb_typeof(public.email_render_context(o.id) -> 'otp') = 'null' from public.email_outbox o
  where o.kind = 'signature_otp' and o.params ->> 'n' = '1'), 'the replaced code is never mailed');
select is((select public.signature_request_otp(h1, repeat('C', 22), pg_temp.otp(h1, '111111'), '10.1.0.2', 'ua') from t) ->> 'status',
  'sent', 'third code within 10 minutes');
select is((select public.signature_request_otp(h1, repeat('D', 22), pg_temp.otp(h1, '222222'), '10.1.0.2', 'ua') from t) ->> 'status',
  'rate_limited', 'fourth code within 10 minutes is rate limited');

-- ---------------------------------------------------------------------------
-- verify
-- ---------------------------------------------------------------------------
select is((select public.signature_verify_otp(h1, pg_temp.otp(h1, '654321'), '10.1.0.2', 'ua') from t),
  '{"status": "otp_invalid", "remaining": 4}'::jsonb, 'an older code no longer works');
select is((select public.signature_verify_otp(h1, pg_temp.otp(h1, '000000'), '10.1.0.2', 'ua') from t) ->> 'remaining',
  '3', 'wrong code counts attempts');
select is((select public.signature_verify_otp(h1, pg_temp.otp(h1, '111111'), '10.1.0.2', 'ua') from t) ->> 'status',
  'verified', 'the live code verifies');
select is((select public.signature_verify_otp(h1, pg_temp.otp(h1, '111111'), '10.1.0.2', 'ua') from t) ->> 'status',
  'otp_expired', 'a code is single use');

-- Lock after 5 failures (e2).
select public.signature_view_document(h2, '10.1.0.3', 'ua') from t;
select public.signature_request_otp(h2, repeat('E', 22), pg_temp.otp(h2, '999999'), '10.1.0.3', 'ua') from t;
select public.signature_verify_otp(h2, pg_temp.otp(h2, '000001'), '10.1.0.3', 'ua') from t, generate_series(1, 4);
select is((select public.signature_verify_otp(h2, pg_temp.otp(h2, '000001'), '10.1.0.3', 'ua') from t) ->> 'status',
  'otp_locked', 'fifth failure locks the code');
select is((select public.signature_verify_otp(h2, pg_temp.otp(h2, '999999'), '10.1.0.3', 'ua') from t) ->> 'status',
  'otp_expired', 'after the lock even the right code needs a new request');

-- ---------------------------------------------------------------------------
-- sign
-- ---------------------------------------------------------------------------
select is((select public.signature_sign(h1, repeat('cd', 32), 'Ana Uno',
  pg_temp.consent('Declaro que recibí el documento y presto conformidad, sin huella'), '10.1.0.2', 'ua') from t) ->> 'status',
  'consent_mismatch', 'consent text must carry the document fingerprint');
select is((select public.signature_sign(h1, repeat('cd', 32), 'Ana Uno',
  jsonb_set(pg_temp.consent('Conformidad con huella ' || repeat('cd', 8)), '{textSha256}', to_jsonb(repeat('0', 64))), '10.1.0.2', 'ua') from t) ->> 'status',
  'consent_mismatch', 'consent hash must match the text');
select is((select public.signature_sign(h1, repeat('ee', 32), 'Ana Uno',
  pg_temp.consent('Conformidad con huella ' || repeat('cd', 8)), '10.1.0.2', 'ua') from t) ->> 'status',
  'document_changed', 'a different SHA-256 than the one sent -> document_changed');
select is((select public.signature_sign(h1, repeat('cd', 32), 'A',
  pg_temp.consent('Conformidad con huella ' || repeat('cd', 8)), '10.1.0.2', 'ua') from t) ->> 'status',
  'invalid_input', 'typed name of 3 to 150 characters');
select is((select public.signature_sign(h1, repeat('cd', 32), '  Ana María Uno  ',
  pg_temp.consent('Conformidad con huella ' || repeat('cd', 8)), '10.1.0.9', 'Mozilla/5.0 (X11)') from t) ->> 'status',
  'signed', 'signature accepted');
select is((select public.signature_sign(h1, repeat('cd', 32), 'Ana Uno',
  pg_temp.consent('Conformidad con huella ' || repeat('cd', 8)), '10.1.0.2', 'ua') from t) ->> 'status',
  'signed', 'a second signature attempt changes nothing (state already signed)');
select pg_temp.logout();
select is((select format('%s|%s|%s', r.status, r.signed_at is not null, r.signed_on = private.org_today(r.organization_id))
  from public.document_recipients r join t on r.id = t.r1), 'signed|t|t', 'recipient signed with exact time');
select is((select format('%s|%s', c.signed_name, c.registered_name) from public.signature_consents c join t on c.recipient_id = t.r1),
  'Ana María Uno|Ana Uno', 'typed and registered names stored');
select is((select format('%s|%s|%s', host(e.ip), e.user_agent, e.data ->> 'method') from public.signature_events e join t on e.recipient_id = t.r1
  where e.type = 'signed'), '10.1.0.9|Mozilla/5.0 (X11)|huma_electronic', 'signed event with IP, UA and method');
select is((select count(*)::int from public.email_outbox o where o.kind = 'signature_receipt'), 1, 'receipt mail queued');
select is((select count(*)::int from public.org_notifications n where n.kind = 'document_signed'), 1, 'HR notification');
select is((select (actor_user_id is null)::text || '|' || (metadata ->> 'documentSha256') from public.audit_log where action = 'document.signed_electronic'),
  'true|' || repeat('cd', 32), 'audited with null actor and the document SHA-256');
select throws_ok($$update public.signature_events set ip = null$$, '42501', null, 'events are append-only');
select throws_ok($$delete from public.signature_consents$$, '42501', null, 'consents are append-only');

-- ---------------------------------------------------------------------------
-- evidence
-- ---------------------------------------------------------------------------
select pg_temp.as_service();
select is((select public.signature_evidence_context(r1) #>> '{signer,email}' from t),
  'ana-' || current_setting('test.run') || '@sig-one.com', 'evidence context has the full signer mail');
select is((select public.signature_attach_evidence(r1, jsonb_build_object('id', '73000000-0000-0000-0000-0000000000e1',
  'originalName', 'constancia.pdf', 'mimeType', 'application/pdf', 'sizeBytes', 2000, 'sha256', repeat('12', 32),
  'scanStatus', 'skipped')) from t), '73000000-0000-0000-0000-0000000000e1'::uuid, 'constancia attached');
select is((select public.signature_attach_evidence(r1, jsonb_build_object('id', gen_random_uuid())) from t),
  '73000000-0000-0000-0000-0000000000e1'::uuid, 'attach is idempotent');
select is((select count(*)::int from public.signature_pending_evidence(100)), 0, 'nothing pending once attached');
select is((select public.signature_evidence_file(h1, '10.1.0.2') ->> 'object_path' from t),
  '10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-000000000001/73000000-0000-0000-0000-0000000000e1',
  'the signer downloads the constancia with the link');
select is((select public.signature_evidence_file(h2, '10.1.0.3') ->> 'status' from t), 'not_ready',
  'no constancia for an unsigned recipient');

-- ---------------------------------------------------------------------------
-- decline
-- ---------------------------------------------------------------------------
select public.signature_request_otp(h2, repeat('F', 22), pg_temp.otp(h2, '424242'), '10.1.0.3', 'ua') from t;
select public.signature_verify_otp(h2, pg_temp.otp(h2, '424242'), '10.1.0.3', 'ua') from t;
select is((select public.signature_decline(h2, 'no', '10.1.0.3', 'ua') from t) ->> 'status', 'invalid_input', 'reason of 3+ characters');
select is((select public.signature_decline(h2, 'No estoy de acuerdo con la cláusula 4', '10.1.0.3', 'ua') from t) ->> 'status',
  'declined', 'decline accepted');
select is((select public.signature_resolve(h2, '10.1.0.3') from t) ->> 'status', 'declined', 'link shows declined afterwards');

select * from finish();
rollback;

-- Derived links checked at use time (20270121000000_link_hash_verification.sql).
--
-- A member with documents:edit calls send_document_for_signature / issue_signature_link
-- directly with a {tokenNonce, tokenHash} of their choosing: the database stores it (it never
-- sees LINK_SIGNING_SECRET). The Worker then reads the stored nonce with link_token_nonce
-- (service_role only) and re-derives the token; pg_temp.issued mirrors checkIssuedLink of
-- src/server/links/index.ts with a test secret, so a planted hash is rejected and a derived one
-- passes. The rejection itself (no public RPC is called) is covered by vitest.
begin;
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

select plan(21);

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;
create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

-- sha256(base64url(HMAC-SHA256(secret, purpose || ':' || nonce))): deriveLinkToken + hashLinkToken.
create or replace function pg_temp.link_hash(secret text, purpose text, nonce text) returns text
language sql immutable as $$
  select encode(extensions.digest(rtrim(translate(encode(extensions.hmac(convert_to(purpose || ':' || nonce, 'UTF8'),
    convert_to(secret, 'UTF8'), 'sha256'), 'base64'), '+/', '-_'), '='), 'sha256'), 'hex');
$$;
-- checkIssuedLink with the test secret: the stored nonce must re-derive the hash.
create or replace function pg_temp.issued(purpose text, hash text) returns boolean language plpgsql as $$
declare
  r jsonb := public.link_token_nonce(purpose, hash);
begin
  return coalesce((r ->> 'found')::boolean, false) and r ->> 'nonce' is not null
    and pg_temp.link_hash('link-test-secret', purpose, r ->> 'nonce') = hash;
end $$;
create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;

-- a1 owner, a3 documents:edit only (the attacker).
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner-' || current_setting('test.run') || '@lhv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'docedit-' || current_setting('test.run') || '@lhv-one.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'lhv-one-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a3', 'documents', 'edit');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Area A');
insert into public.employees (id, organization_id, first_name, last_name, work_email, hire_date, stage, department_id) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Ana', 'Uno', 'ana-' || current_setting('test.run') || '@lhv-one.com', '2020-01-10', 'active', '40000000-0000-0000-0000-0000000000a1'),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Beto', 'Dos', 'beto-' || current_setting('test.run') || '@lhv-one.com', '2020-01-10', 'active', '40000000-0000-0000-0000-0000000000a1');

create or replace function pg_temp.put_object(path text, size bigint, mime text) returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', path, jsonb_build_object('size', size, 'mimetype', mime));
$$;
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/documents/73000000-0000-0000-0000-000000000001', 4096, 'application/pdf');

-- ---------------------------------------------------------------------------
-- The SQL mirror derives exactly like the Worker (fixed vectors of links/index.test.ts)
-- ---------------------------------------------------------------------------
select is(pg_temp.link_hash('huma-test-link-signing-secret-0123456789', 'invitation', 'AAECAwQFBgcICQoLDA0ODw'),
  'f6272d9608c4f3399d98e3db2490f1bcbf182914ead58e16020665b58ba947c5', 'mirror matches the invitation vector');
select is(pg_temp.link_hash('huma-test-link-signing-secret-0123456789', 'preboarding', 'AAECAwQFBgcICQoLDA0ODw'),
  'f129c06cd583b87068cfb9addd916dddf51c2ca2416e9daead60a945ee7fc104', 'mirror matches the preboarding vector');

-- ---------------------------------------------------------------------------
-- link_token_nonce: service_role only
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.link_token_nonce('signature', repeat('a', 64))$$, '42501', null,
  'authenticated cannot read stored nonces');
select pg_temp.as_anon();
select throws_ok($$select public.link_token_nonce('signature', repeat('a', 64))$$, '42501', null,
  'anon cannot read stored nonces');

-- ---------------------------------------------------------------------------
-- The attack: documents:edit plants the hash of a token it chose (Ana) next to a real link (Beto)
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select ok((public.send_document_for_signature('10000000-0000-0000-0000-000000000001',
  jsonb_build_object('name', 'Politica.pdf', 'category', 'employment'),
  jsonb_build_object('id', '73000000-0000-0000-0000-000000000001', 'originalName', 'politica.pdf',
    'mimeType', 'application/pdf', 'sizeBytes', 4096, 'sha256', repeat('ab', 32), 'scanStatus', 'not_scanned'),
  jsonb_build_array(
    jsonb_build_object('employeeId', '50000000-0000-0000-0000-000000000001', 'tokenNonce', repeat('P', 22),
      'tokenHash', pg_temp.h('AttackerChosenToken_0123456789abcdefghijklm')),
    jsonb_build_object('employeeId', '50000000-0000-0000-0000-000000000002', 'tokenNonce', repeat('D', 22),
      'tokenHash', pg_temp.link_hash('link-test-secret', 'signature', repeat('D', 22)))),
  now() + interval '30 days') ->> 'documentId') is not null,
  'send_document_for_signature stores whatever pair the caller passes');
select ok(public.issue_signature_link('10000000-0000-0000-0000-000000000001',
  (select r.id from public.document_recipients r where r.employee_id = '50000000-0000-0000-0000-000000000001'),
  repeat('Q', 22), pg_temp.h('AttackerReissuedToken_123456789abcdefghijk'), now() + interval '10 days') is not null,
  'issue_signature_link stores whatever pair the caller passes');

select pg_temp.as_service();
select is(public.link_token_nonce('signature', pg_temp.h('AttackerChosenToken_0123456789abcdefghijklm')),
  jsonb_build_object('found', true, 'nonce', repeat('P', 22)), 'the Worker reads the planted nonce');
select ok(not pg_temp.issued('signature', pg_temp.h('AttackerChosenToken_0123456789abcdefghijklm')),
  'planted by send_document_for_signature: the nonce does not re-derive the hash (rejected)');
select ok(not pg_temp.issued('signature', pg_temp.h('AttackerReissuedToken_123456789abcdefghijk')),
  'planted by issue_signature_link: rejected');
select ok(pg_temp.issued('signature', pg_temp.link_hash('link-test-secret', 'signature', repeat('D', 22))),
  'a link derived with the secret still passes (live links keep working)');
select ok(not pg_temp.issued('buddy_kit', pg_temp.link_hash('link-test-secret', 'signature', repeat('D', 22))),
  'a signature link is unknown as a kit link');
select ok(not pg_temp.issued('signature', pg_temp.link_hash('link-test-secret', 'survey', repeat('D', 22))),
  'a token of another purpose for the same nonce is rejected');
select ok(not pg_temp.issued('signature', pg_temp.link_hash('another-secret', 'signature', repeat('D', 22))),
  'a token derived with another secret is rejected');

-- Unknown, malformed and bad purpose.
select is(public.link_token_nonce('signature', repeat('0', 64)), '{"found": false}'::jsonb, 'unknown hash: not found');
select is(public.link_token_nonce('buddy_kit', repeat('0', 64)), '{"found": false}'::jsonb, 'unknown kit hash: not found');
select is(public.link_token_nonce('signature', 'XYZ'), '{"found": false}'::jsonb, 'malformed hash: not found');
select is(public.link_token_nonce('signature', null), '{"found": false}'::jsonb, 'null hash: not found');
select throws_ok($$select public.link_token_nonce('survey', repeat('0', 64))$$, '22023', 'invalid purpose',
  'unsupported purpose is rejected');
select is((select provolatile::text from pg_proc where oid = 'public.link_token_nonce(text, text)'::regprocedure), 's',
  'the lookup has no side effects (stable)');
reset role;
select ok(has_function_privilege('service_role', 'public.link_token_nonce(text, text)', 'execute'),
  'service_role executes the lookup');
select ok(not has_function_privilege('authenticated', 'public.link_token_nonce(text, text)', 'execute')
  and not has_function_privilege('anon', 'public.link_token_nonce(text, text)', 'execute'),
  'nobody else does');

select * from finish();
rollback;

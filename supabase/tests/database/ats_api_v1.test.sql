-- ATS public API v1: credential management (owner/admin, aal2, audit), authentication, and the
-- service-role data RPCs with their negative cases (cross-company, revoked, expired, API off,
-- insufficient scope), idempotency and the move/reject invariants.
begin;
create extension if not exists pgtap with schema extensions;
select plan(110);

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-4000-8000-0000000ab001', 'API QA', 'ats-api-qa', 'UTC'),
  ('10000000-0000-4000-8000-0000000ab002', 'API Other QA', 'ats-api-other', 'UTC');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000ab001', 'api-owner@qa.huma-test.ar', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000ab002', 'api-member@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000ab003', 'api-other-owner@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000ab004', 'api-platform@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000ab001', '10000000-0000-4000-8000-0000000ab001', '20000000-0000-4000-8000-0000000ab001', 'owner'),
  ('30000000-0000-4000-8000-0000000ab002', '10000000-0000-4000-8000-0000000ab001', '20000000-0000-4000-8000-0000000ab002', 'member'),
  ('30000000-0000-4000-8000-0000000ab003', '10000000-0000-4000-8000-0000000ab002', '20000000-0000-4000-8000-0000000ab003', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000ab002', 'recruiting', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled) values
  ('10000000-0000-4000-8000-0000000ab001', true),
  ('10000000-0000-4000-8000-0000000ab002', true);
insert into private.platform_admins (user_id) values ('20000000-0000-4000-8000-0000000ab004');

insert into public.recruiting_jobs (id, organization_id, title, status, capacity) values
  ('40000000-0000-4000-8000-0000000ab001', '10000000-0000-4000-8000-0000000ab001', 'Analista', 'open', 2),
  ('40000000-0000-4000-8000-0000000ab002', '10000000-0000-4000-8000-0000000ab001', 'Cerrada', 'closed', 1),
  ('40000000-0000-4000-8000-0000000ab003', '10000000-0000-4000-8000-0000000ab002', 'Ajena', 'open', 1);
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-4000-8000-0000000ab001', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab001', 'Recibida', 'applied', 0),
  ('50000000-0000-4000-8000-0000000ab002', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab001', 'Preselección', 'screening', 1),
  ('50000000-0000-4000-8000-0000000ab003', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab001', 'Entrevista', 'interview', 2),
  ('50000000-0000-4000-8000-0000000ab004', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab001', 'Contratada', 'hired', 3),
  ('50000000-0000-4000-8000-0000000ab005', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab001', 'Descartada', 'rejected', 4),
  ('50000000-0000-4000-8000-0000000ab006', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab002', 'Recibida', 'applied', 0),
  ('50000000-0000-4000-8000-0000000ab007', '10000000-0000-4000-8000-0000000ab002', '40000000-0000-4000-8000-0000000ab003', 'Recibida', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email) values
  ('60000000-0000-4000-8000-0000000ab001', '10000000-0000-4000-8000-0000000ab002', 'Ajeno', 'Synthetic', 'ajeno@example.invalid');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id) values
  ('70000000-0000-4000-8000-0000000ab001', '10000000-0000-4000-8000-0000000ab002', '40000000-0000-4000-8000-0000000ab003',
   '60000000-0000-4000-8000-0000000ab001', '50000000-0000-4000-8000-0000000ab007');

create temp table keys (name text primary key, id uuid, token text, hash text) on commit drop;
create temp table ids (name text primary key, id uuid, version integer) on commit drop;
create temp table results (name text primary key, body jsonb) on commit drop;
grant all on keys, ids, results to authenticated, service_role;

-- a. Privileges ---------------------------------------------------------------------------------
select is(has_function_privilege('authenticated', 'public.recruiting_api_authenticate(uuid, text)', 'execute'), false,
  'members cannot authenticate credentials');
select is(has_function_privilege('anon', 'public.recruiting_api_list_jobs(uuid, text, integer, timestamptz, uuid)', 'execute'),
  false, 'anonymous callers cannot read through the API RPCs');
select is(has_function_privilege('authenticated',
  'public.recruiting_api_create_application(uuid, text, text, uuid, text, text, text, text)', 'execute'), false,
  'nor write through them');
select is(has_function_privilege('service_role', 'public.recruiting_api_get_job(uuid, uuid)', 'execute'), true,
  'the API Worker identity can');
select is(has_function_privilege('service_role', 'public.recruiting_api_issue_credential(uuid, text, text[], integer)', 'execute'),
  false, 'the Worker cannot issue credentials');
select is(has_table_privilege('service_role', 'private.recruiting_api_credentials', 'select'), false,
  'nor read the credential table');
select is((select api_enabled from private.recruiting_settings where organization_id = '10000000-0000-4000-8000-0000000ab001'),
  false, 'the API is off by default');

-- b. Management ---------------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab002","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select throws_ok($$select public.recruiting_api_overview('10000000-0000-4000-8000-0000000ab001')$$,
  '42501', null, 'a member with recruiting edit cannot see the credentials');
select throws_ok($$select public.recruiting_api_set_enabled('10000000-0000-4000-8000-0000000ab001', true)$$,
  '42501', null, 'nor turn the API on');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab001","role":"authenticated","aal":"aal1"}';
select is((public.recruiting_api_overview('10000000-0000-4000-8000-0000000ab001') ->> 'mfa')::boolean, false,
  'the owner sees the overview without MFA, flagged');
select throws_ok($$select public.recruiting_api_set_enabled('10000000-0000-4000-8000-0000000ab001', true)$$,
  '42501', 'mfa_required', 'turning the API on needs an aal2 session');
select throws_ok($$select * from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001', 'X',
  array['jobs:read'], 30)$$, '42501', 'mfa_required', 'issuing needs an aal2 session');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab001","role":"authenticated","aal":"aal2"}';
select throws_ok($$select * from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001', 'X',
  array['jobs:read'], 30)$$, 'P0001', 'api_disabled', 'no credential while the API is off');
select is((public.recruiting_api_set_enabled('10000000-0000-4000-8000-0000000ab001', true) ->> 'apiEnabled')::boolean, true,
  'the owner turns the API on with MFA');
select throws_ok($$select * from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001', 'X',
  array['jobs:write'], 30)$$, '22023', 'invalid', 'unknown scopes are rejected');
select throws_ok($$select * from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001', 'X',
  array['jobs:read', 'jobs:read'], 30)$$, '22023', 'invalid', 'repeated scopes are rejected');
select throws_ok($$select * from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001', 'X',
  array['jobs:read'], 366)$$, '22023', 'invalid', 'more than a year is rejected');
select throws_ok($$select * from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001', '  ',
  array['jobs:read'], 30)$$, '22023', 'invalid', 'a blank label is rejected');
select throws_ok($$select * from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001', 'X',
  array[]::text[], 30)$$, '22023', 'invalid', 'at least one scope is required');

insert into keys (name, id, token)
  select 'full', credential_id, token from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001',
    'ATS externo', array['jobs:read', 'applications:read', 'applications:write', 'candidates:read'], 90);
insert into keys (name, id, token)
  select 'apps', credential_id, token from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001',
    'Sin candidatos', array['applications:read', 'jobs:read'], 30);
insert into keys (name, id, token)
  select 'jobs', credential_id, token from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001',
    'Solo vacantes', array['jobs:read'], 30);
insert into keys (name, id, token)
  select 'revoked', credential_id, token from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001',
    'Revocada', array['jobs:read'], 30);
insert into keys (name, id, token)
  select 'expired', credential_id, token from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001',
    'Vencida', array['jobs:read'], 1);
select ok((select bool_and(token ~ ('^huma_' || id::text || '[.][0-9a-f]{64}$')) from keys),
  'tokens are huma_<id>.<64 hex>');
select lives_ok($$select public.recruiting_api_revoke_credential('10000000-0000-4000-8000-0000000ab001',
  (select id from keys where name = 'revoked'))$$, 'the owner revokes a credential');
select lives_ok($$select public.recruiting_api_revoke_credential('10000000-0000-4000-8000-0000000ab001',
  (select id from keys where name = 'revoked'))$$, 'revoking twice is a no-op');
select throws_ok($$select public.recruiting_api_revoke_credential('10000000-0000-4000-8000-0000000ab001',
  '90000000-0000-4000-8000-0000000ab001')$$, 'P0002', 'not_found', 'an unknown credential is not found');
select is(jsonb_array_length(public.recruiting_api_overview('10000000-0000-4000-8000-0000000ab001') -> 'credentials'), 5,
  'the overview lists the five credentials');
select ok(not (public.recruiting_api_overview('10000000-0000-4000-8000-0000000ab001')::text ~* 'secret|hash|huma_'),
  'and never a secret, hash or token');
select is(public.recruiting_api_overview('10000000-0000-4000-8000-0000000ab001') -> 'credentials' -> 0 ->> 'createdBy',
  null, 'an owner without a profile name shows no author');
select is((public.recruiting_api_overview('10000000-0000-4000-8000-0000000ab001') -> 'credentials' -> 0 ->> 'creatorActive')::boolean,
  true, 'a credential of an active owner is not flagged');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab003","role":"authenticated","aal":"aal2"}';
select throws_ok($$select public.recruiting_api_revoke_credential('10000000-0000-4000-8000-0000000ab001',
  (select id from keys where name = 'full'))$$, '42501', null, 'another company owner cannot revoke it');
select throws_ok($$select public.recruiting_api_revoke_credential('10000000-0000-4000-8000-0000000ab002',
  (select id from keys where name = 'full'))$$, 'P0002', 'not_found', 'nor reach it through their own company');
reset role;

update private.recruiting_api_credentials set created_at = now() - interval '3 days', expires_at = now() - interval '1 day'
where id = (select id from keys where name = 'expired');
update keys set hash = encode(extensions.digest(split_part(token, '.', 2), 'sha256'), 'hex');
select is((select c.secret_hash from private.recruiting_api_credentials c where c.id = (select id from keys where name = 'full')),
  (select decode(hash, 'hex') from keys where name = 'full'), 'only the SHA-256 of the secret is stored');
select is((select count(*) from public.audit_log where organization_id = '10000000-0000-4000-8000-0000000ab001'
  and action = 'recruiting.api_credential.issued'), 5::bigint, 'every issue is audited');
select is((select count(*) from public.audit_log where organization_id = '10000000-0000-4000-8000-0000000ab001'
  and action = 'recruiting.api_credential.revoked'), 1::bigint, 'one revocation audited (the repeat is not)');
select is((select metadata from public.audit_log where organization_id = '10000000-0000-4000-8000-0000000ab001'
  and action = 'recruiting.api.set_enabled'), '{"enabled": true}'::jsonb, 'the switch is audited');

-- c. Authentication -----------------------------------------------------------------------------
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select is((select organization_id from public.recruiting_api_authenticate((select id from keys where name = 'full'),
  (select hash from keys where name = 'full'))), '10000000-0000-4000-8000-0000000ab001'::uuid,
  'a valid key authenticates with its company');
select is((select count(*) from public.recruiting_api_authenticate((select id from keys where name = 'full'),
  repeat('0', 64))), 0::bigint, 'a wrong secret does not');
select is((select count(*) from public.recruiting_api_authenticate((select id from keys where name = 'full'),
  'not-hex')), 0::bigint, 'nor a malformed one');
select is((select count(*) from public.recruiting_api_authenticate((select id from keys where name = 'revoked'),
  (select hash from keys where name = 'revoked'))), 0::bigint, 'nor a revoked key');
select is((select count(*) from public.recruiting_api_authenticate((select id from keys where name = 'expired'),
  (select hash from keys where name = 'expired'))), 0::bigint, 'nor an expired key');
reset role;
select isnt((select last_used_at from private.recruiting_api_credentials where id = (select id from keys where name = 'full')),
  null, 'a successful authentication records the last use');

-- Narrow credentials for the scope-leak cases (inserted directly; the issue path is covered above).
insert into private.recruiting_api_credentials (id, organization_id, label, secret_hash, scopes, expires_at)
values
  ('90000000-0000-4000-8000-0000000ab002', '10000000-0000-4000-8000-0000000ab001', 'Escritura sin candidatos',
   extensions.digest('writer', 'sha256'), array['applications:read', 'applications:write'], now() + interval '30 days'),
  ('90000000-0000-4000-8000-0000000ab003', '10000000-0000-4000-8000-0000000ab001', 'Solo candidatos',
   extensions.digest('cands', 'sha256'), array['candidates:read'], now() + interval '30 days');
insert into keys (name, id) values
  ('writer', '90000000-0000-4000-8000-0000000ab002'), ('cands', '90000000-0000-4000-8000-0000000ab003');

-- d. Reads --------------------------------------------------------------------------------------
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select is(jsonb_array_length(public.recruiting_api_list_jobs((select id from keys where name = 'full')) -> 'data'), 2,
  'the list holds only the jobs of the credential company');
select is(public.recruiting_api_list_jobs((select id from keys where name = 'full'), 'open') -> 'data' -> 0 ->> 'id',
  '40000000-0000-4000-8000-0000000ab001', 'filtered by status');
select throws_ok($$select public.recruiting_api_list_jobs((select id from keys where name = 'full'), 'deleted')$$,
  '22023', 'invalid', 'an unknown status is rejected');
select throws_ok($$select public.recruiting_api_list_jobs((select id from keys where name = 'full'), null, 101)$$,
  '22023', 'invalid', 'pages hold up to 100 rows');
select throws_ok($$select public.recruiting_api_list_jobs((select id from keys where name = 'full'), null, 10, now(), null)$$,
  '22023', 'invalid', 'a half cursor is rejected');
insert into results select 'page1', public.recruiting_api_list_jobs((select id from keys where name = 'full'), null, 1);
select isnt(results.body -> 'next', 'null'::jsonb, 'a full page returns the next position') from results where name = 'page1';
select is(jsonb_array_length(public.recruiting_api_list_jobs((select id from keys where name = 'full'), null, 1,
  (select (body -> 'next' ->> 'created_at')::timestamptz from results where name = 'page1'),
  (select (body -> 'next' ->> 'id')::uuid from results where name = 'page1')) -> 'data'), 1, 'and the cursor reads the rest');
select is(jsonb_array_length(public.recruiting_api_get_job((select id from keys where name = 'jobs'),
  '40000000-0000-4000-8000-0000000ab001') -> 'stages'), 5, 'a job comes with its stages');
select throws_ok($$select public.recruiting_api_get_job((select id from keys where name = 'full'),
  '40000000-0000-4000-8000-0000000ab003')$$, 'P0002', 'not_found', 'a job of another company is not found');
select throws_ok($$select public.recruiting_api_list_jobs((select id from keys where name = 'revoked'))$$,
  '28000', 'invalid_credential', 'a revoked credential reads nothing');
select throws_ok($$select public.recruiting_api_list_jobs((select id from keys where name = 'expired'))$$,
  '28000', 'invalid_credential', 'nor an expired one');
select throws_ok($$select public.recruiting_api_list_jobs('90000000-0000-4000-8000-0000000ab001')$$,
  '28000', 'invalid_credential', 'nor an unknown one');
select throws_ok($$select public.recruiting_api_list_applications((select id from keys where name = 'jobs'))$$,
  '42501', 'insufficient_scope', 'jobs:read does not list applications');
select throws_ok($$select public.recruiting_api_get_candidate((select id from keys where name = 'apps'),
  '60000000-0000-4000-8000-0000000ab001')$$, '42501', 'insufficient_scope', 'candidates need candidates:read');
select is(jsonb_array_length(public.recruiting_api_rejection_reasons((select id from keys where name = 'apps'))), 7,
  'the built-in reasons are listed');

-- e. Create -------------------------------------------------------------------------------------
select throws_ok($$select public.recruiting_api_create_application((select id from keys where name = 'apps'), 'key-00000001',
  repeat('a', 64), '40000000-0000-4000-8000-0000000ab001', 'Ada', 'Synthetic', 'ada@example.invalid')$$,
  '42501', 'insufficient_scope', 'creating needs applications:write');
insert into results select 'create', public.recruiting_api_create_application((select id from keys where name = 'full'),
  'key-00000001', repeat('a', 64), '40000000-0000-4000-8000-0000000ab001', ' Ada ', 'Synthetic', 'ADA@example.invalid', 'LinkedIn');
select is((body ->> 'status')::integer, 201, 'a new application answers 201') from results where name = 'create';
select is(body -> 'body' ->> 'source', 'LinkedIn', 'with its source') from results where name = 'create';
select ok(not (body ? 'candidate') and not (body -> 'body' ? 'candidate'), 'write responses carry no candidate data')
  from results where name = 'create';
select ok(body -> 'body' ? 'candidate_id', 'but the candidate id when the credential has candidates:read')
  from results where name = 'create';
insert into ids select 'app', (body -> 'body' ->> 'id')::uuid, (body -> 'body' ->> 'version')::integer from results where name = 'create';
select is((public.recruiting_api_create_application((select id from keys where name = 'full'), 'key-00000001',
  repeat('a', 64), '40000000-0000-4000-8000-0000000ab001', 'Ada', 'Synthetic', 'ada@example.invalid') ->> 'replayed')::boolean,
  true, 'the same key and body replay the stored answer');
select throws_ok($$select public.recruiting_api_create_application((select id from keys where name = 'full'), 'key-00000001',
  repeat('b', 64), '40000000-0000-4000-8000-0000000ab001', 'Otra', 'Persona', 'otra@example.invalid')$$,
  'P0001', 'idempotency_conflict', 'the same key with another body is a conflict');
select is(public.recruiting_api_create_application((select id from keys where name = 'full'), 'key-00000002',
  repeat('c', 64), '40000000-0000-4000-8000-0000000ab001', 'Ada', 'Synthetic', 'ada@example.invalid') -> 'body' ->> 'id',
  (select id::text from ids where name = 'app'), 'the same person and job return the existing application');
insert into results select 'reuse', public.recruiting_api_create_application((select id from keys where name = 'writer'),
  'key-writer-01', repeat('c', 64), '40000000-0000-4000-8000-0000000ab001', 'Ada', 'Synthetic', 'ada@example.invalid');
select is((body ->> 'status')::integer, 200, 'reusing an application answers 200, not 201') from results where name = 'reuse';
select ok(not (body -> 'body' ? 'candidate_id'), 'without candidates:read the write response has no candidate id')
  from results where name = 'reuse';
select ok(not exists (select 1 from jsonb_array_elements(public.recruiting_api_list_applications(
    (select id from keys where name = 'writer')) -> 'data') e where e ? 'candidate_id'),
  'nor do the lists');
select ok(public.recruiting_api_list_applications((select id from keys where name = 'full')) -> 'data' -> 0 ? 'candidate_id',
  'with candidates:read the lists carry it');
select ok(public.recruiting_api_get_candidate((select id from keys where name = 'full'),
  (select (body -> 'body' ->> 'candidate_id')::uuid from results where name = 'create')) ? 'applications',
  'a candidate comes with their applications given applications:read');
select ok(not (public.recruiting_api_get_candidate((select id from keys where name = 'cands'),
  (select (body -> 'body' ->> 'candidate_id')::uuid from results where name = 'create')) ? 'applications'),
  'and without it only with name and e-mail');
select throws_ok($$select public.recruiting_api_create_application((select id from keys where name = 'full'), 'key-00000003',
  repeat('d', 64), '40000000-0000-4000-8000-0000000ab003', 'Ada', 'Synthetic', 'ada@example.invalid')$$,
  'P0002', 'not_found', 'a job of another company is not found');
select throws_ok($$select public.recruiting_api_create_application((select id from keys where name = 'full'), 'key-00000004',
  repeat('e', 64), '40000000-0000-4000-8000-0000000ab002', 'Ada', 'Synthetic', 'ada2@example.invalid')$$,
  'P0001', 'job_not_open', 'a closed job takes no applications');
select throws_ok($$select public.recruiting_api_create_application((select id from keys where name = 'full'), 'short',
  repeat('e', 64), '40000000-0000-4000-8000-0000000ab001', 'Ada', 'Synthetic', 'ada3@example.invalid')$$,
  '22023', 'invalid', 'idempotency keys have at least 8 characters');
select throws_ok($$select public.recruiting_api_create_application((select id from keys where name = 'full'), 'key-00000005',
  repeat('e', 64), '40000000-0000-4000-8000-0000000ab001', 'Ada', 'Synthetic', 'not-an-email')$$,
  '22023', 'invalid', 'an invalid e-mail is rejected');
reset role;
insert into public.recruiting_jobs (id, organization_id, title, status, capacity) values
  ('40000000-0000-4000-8000-0000000ab004', '10000000-0000-4000-8000-0000000ab001', 'Cupo cubierto', 'draft', 1);
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-4000-8000-0000000ab008', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab004', 'Recibida', 'applied', 0),
  ('50000000-0000-4000-8000-0000000ab009', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab004', 'Contratada', 'hired', 1);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email) values
  ('60000000-0000-4000-8000-0000000ab002', '10000000-0000-4000-8000-0000000ab001', 'Eva', 'Synthetic', 'eva@example.invalid');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id, status) values
  ('70000000-0000-4000-8000-0000000ab002', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab004',
   '60000000-0000-4000-8000-0000000ab002', '50000000-0000-4000-8000-0000000ab009', 'hired');
update public.recruiting_jobs set status = 'open' where id = '40000000-0000-4000-8000-0000000ab004';
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select throws_ok($$select public.recruiting_api_create_application((select id from keys where name = 'full'), 'key-00000006',
  repeat('f', 64), '40000000-0000-4000-8000-0000000ab004', 'Fede', 'Synthetic', 'fede@example.invalid')$$,
  'P0001', 'capacity_reached', 'a job with every opening hired takes no applications');

select is(public.recruiting_api_get_application((select id from keys where name = 'full'), (select id from ids where name = 'app'))
  -> 'candidate' ->> 'email', 'ada@example.invalid', 'with candidates:read the application shows the person');
select ok(not (public.recruiting_api_get_application((select id from keys where name = 'apps'), (select id from ids where name = 'app'))
  ? 'candidate'), 'without it, it does not');
select is((public.recruiting_api_get_application((select id from keys where name = 'apps'), (select id from ids where name = 'app'))
  ->> 'has_cv')::boolean, false, 'only whether there is a CV, never the file');
select ok(not (public.recruiting_api_list_applications((select id from keys where name = 'apps'))::text ~ 'ada@'),
  'lists without candidates:read carry no e-mail');
select is(jsonb_array_length(public.recruiting_api_list_applications((select id from keys where name = 'full')) -> 'data'), 2,
  'the list holds only the applications of the credential company (Ada and the hired one)');
select throws_ok($$select public.recruiting_api_get_application((select id from keys where name = 'full'),
  '70000000-0000-4000-8000-0000000ab001')$$, 'P0002', 'not_found', 'an application of another company is not found');
select throws_ok($$select public.recruiting_api_get_candidate((select id from keys where name = 'full'),
  '60000000-0000-4000-8000-0000000ab001')$$, 'P0002', 'not_found', 'nor a candidate of another company');

-- f. Move and reject ----------------------------------------------------------------------------
select throws_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'move-0001',
  repeat('1', 64), (select id from ids where name = 'app'), 'move', 7, '50000000-0000-4000-8000-0000000ab002')$$,
  '40001', 'conflict', 'a stale version is a conflict');
select throws_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'move-0002',
  repeat('1', 64), (select id from ids where name = 'app'), 'move', 1, '50000000-0000-4000-8000-0000000ab003')$$,
  '22023', 'invalid', 'a move cannot skip an open stage');
select throws_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'move-0003',
  repeat('1', 64), (select id from ids where name = 'app'), 'move', 1, '50000000-0000-4000-8000-0000000ab004')$$,
  '22023', 'invalid', 'a move cannot hire');
select throws_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'move-0004',
  repeat('1', 64), (select id from ids where name = 'app'), 'move', 1, '50000000-0000-4000-8000-0000000ab007')$$,
  '22023', 'invalid', 'nor go to a stage of another job');
select throws_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'move-0005',
  repeat('1', 64), '70000000-0000-4000-8000-0000000ab001', 'move', 1, '50000000-0000-4000-8000-0000000ab007')$$,
  'P0002', 'not_found', 'an application of another company is not found');
select throws_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'apps'), 'move-0006',
  repeat('1', 64), (select id from ids where name = 'app'), 'move', 1, '50000000-0000-4000-8000-0000000ab002')$$,
  '42501', 'insufficient_scope', 'moving needs applications:write');
select is((public.recruiting_api_transition_application((select id from keys where name = 'full'), 'move-0007',
  repeat('1', 64), (select id from ids where name = 'app'), 'move', 1, '50000000-0000-4000-8000-0000000ab002')
  -> 'body' ->> 'version')::integer, 2, 'the move to the next stage bumps the version');
select is((public.recruiting_api_transition_application((select id from keys where name = 'full'), 'move-0007',
  repeat('1', 64), (select id from ids where name = 'app'), 'move', 1, '50000000-0000-4000-8000-0000000ab002')
  ->> 'replayed')::boolean, true, 'a retried move replays instead of failing on the version');
select throws_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'reject-01',
  repeat('2', 64), (select id from ids where name = 'app'), 'reject', 2, null, 'made_up')$$,
  '22023', 'invalid', 'a rejection needs an active reason');
select throws_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'reject-02',
  repeat('2', 64), (select id from ids where name = 'app'), 'reject', 2, null, 'other', repeat('x', 501))$$,
  '22023', 'invalid', 'notes hold up to 500 characters');
select is(public.recruiting_api_transition_application((select id from keys where name = 'full'), 'reject-03',
  repeat('2', 64), (select id from ids where name = 'app'), 'reject', 2, null, 'profile_mismatch', 'Sin experiencia en SQL')
  -> 'body' ->> 'status', 'rejected', 'a rejection without stage uses the rejected stage');
reset role;
select is((select reason_code from public.recruiting_application_history
  where application_id = (select id from ids where name = 'app') and application_version = 3), 'profile_mismatch',
  'the reason code is kept in the history');
select is((select count(*) from public.audit_log where target_id = (select id::text from ids where name = 'app')
  and metadata ->> 'via' = 'api' and actor_user_id is null), 3::bigint,
  'creation, move and rejection are audited as API calls without a user');
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select throws_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'move-0008',
  repeat('3', 64), (select id from ids where name = 'app'), 'move', 3, '50000000-0000-4000-8000-0000000ab002')$$,
  '22023', 'invalid', 'a rejected application cannot be moved through the API');

-- f2. Rejection mail from the API (service_role, no user) --------------------------------------
reset role;
update private.recruiting_settings set rejection_mail_enabled = true
where organization_id = '10000000-0000-4000-8000-0000000ab001';
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
insert into ids select 'mail', (public.recruiting_api_create_application((select id from keys where name = 'full'),
  'key-mail-0001', repeat('4', 64), '40000000-0000-4000-8000-0000000ab001', 'Bea', 'Synthetic', 'bea@example.invalid')
  -> 'body' ->> 'id')::uuid, 1;
insert into ids select 'withdrew', (public.recruiting_api_create_application((select id from keys where name = 'full'),
  'key-mail-0002', repeat('5', 64), '40000000-0000-4000-8000-0000000ab001', 'Ceci', 'Synthetic', 'ceci@example.invalid')
  -> 'body' ->> 'id')::uuid, 1;
reset role;
update public.recruiting_jobs set status = 'paused' where id = '40000000-0000-4000-8000-0000000ab001';
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select is((public.recruiting_api_transition_application((select id from keys where name = 'full'), 'move-paused',
  repeat('8', 64), (select id from ids where name = 'withdrew'), 'move', 1, '50000000-0000-4000-8000-0000000ab002')
  -> 'body' ->> 'version')::integer, 2, 'applications of a paused job can still be moved');
reset role;
update public.recruiting_jobs set status = 'open' where id = '40000000-0000-4000-8000-0000000ab001';
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select lives_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'reject-mail-1',
  repeat('6', 64), (select id from ids where name = 'mail'), 'reject', 1, null, 'position_filled')$$,
  'an API rejection with the rejection mail on works without a user');
select lives_ok($$select public.recruiting_api_transition_application((select id from keys where name = 'full'), 'reject-mail-2',
  repeat('7', 64), (select id from ids where name = 'withdrew'), 'reject', 2, null, 'withdrew')$$,
  'and so does one for a withdrawal');
reset role;
select is((select count(*) from public.email_outbox where kind = 'recruiting_rejection'
  and organization_id = '10000000-0000-4000-8000-0000000ab001' and to_address = 'bea@example.invalid'), 1::bigint,
  'the rejection mail is queued');
select is((select count(*) from public.email_outbox where kind = 'recruiting_rejection'
  and to_address = 'ceci@example.invalid'), 0::bigint, 'but not for a withdrawal');
update private.recruiting_settings set rejection_mail_enabled = false
where organization_id = '10000000-0000-4000-8000-0000000ab001';

-- g. Switches -----------------------------------------------------------------------------------
reset role;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab001","role":"authenticated","aal":"aal1"}';
set local role authenticated;
select lives_ok($$select public.recruiting_api_revoke_credential('10000000-0000-4000-8000-0000000ab001',
  (select id from keys where name = 'jobs'))$$, 'the owner revokes a credential without MFA (emergency)');
select is((public.recruiting_api_set_enabled('10000000-0000-4000-8000-0000000ab001', false) ->> 'apiEnabled')::boolean, false,
  'and turns the API off without MFA');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab002","role":"authenticated","aal":"aal2"}';
select throws_ok($$select public.recruiting_api_set_enabled('10000000-0000-4000-8000-0000000ab001', false)$$,
  '42501', null, 'a member cannot turn it off');
reset role;
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select is((select count(*) from public.recruiting_api_authenticate((select id from keys where name = 'full'),
  (select hash from keys where name = 'full'))), 0::bigint, 'with the API off no key authenticates');
select throws_ok($$select public.recruiting_api_list_jobs((select id from keys where name = 'full'))$$,
  '28000', 'invalid_credential', 'and the data RPCs refuse it as well');
reset role;
update private.recruiting_settings set api_enabled = true where organization_id = '10000000-0000-4000-8000-0000000ab001';
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab004","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select lives_ok($$select public.platform_set_recruiting_enabled('10000000-0000-4000-8000-0000000ab001', false)$$,
  'the platform turns the pilot off');
select lives_ok($$select public.platform_set_recruiting_enabled('10000000-0000-4000-8000-0000000ab001', true)$$,
  'and on again');
reset role;
select is((select api_enabled from private.recruiting_settings where organization_id = '10000000-0000-4000-8000-0000000ab001'),
  false, 'turning the pilot off turns the API off and re-enabling does not reopen it');

-- h. Limits and purge ---------------------------------------------------------------------------
update private.recruiting_settings set api_enabled = true where organization_id = '10000000-0000-4000-8000-0000000ab001';
insert into private.recruiting_api_credentials (organization_id, label, secret_hash, scopes, expires_at)
  select '10000000-0000-4000-8000-0000000ab001', 'Relleno ' || g, extensions.digest(g::text, 'sha256'), array['jobs:read'],
    now() + interval '1 day'
  from generate_series(1, 7) g;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab001","role":"authenticated","aal":"aal2"}';
set local role authenticated;
select throws_ok($$select * from public.recruiting_api_issue_credential('10000000-0000-4000-8000-0000000ab001', 'Once',
  array['jobs:read'], 30)$$, 'P0001', 'credential_limit', 'up to ten usable credentials per company');
reset role;
update private.recruiting_api_idempotency set created_at = now() - interval '25 hours'
where idempotency_key in ('key-00000001', 'key-00000002');
set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select is((public.recruiting_api_create_application((select id from keys where name = 'full'), 'key-00000002',
  repeat('9', 64), '40000000-0000-4000-8000-0000000ab001', 'Dora', 'Synthetic', 'dora@example.invalid') ->> 'status')::integer,
  201, 'a key older than 24 hours counts as new even before the purge');
reset role;
select is(public.recruiting_api_purge_idempotency(), 1, 'replays older than a day are purged');

select * from finish();
rollback;

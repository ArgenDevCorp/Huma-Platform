-- B10 part B (phase 1): org_keys isolation, create_org_keys, envelope checks, blind index
-- uniqueness, document pairing and change detection (docs/B10-ENCRYPTION.md §2, §3, §4.2, §5, §8).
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

-- Valid-looking envelopes (the database cannot tell them from real ones) and blind indexes.
create or replace function pg_temp.env(c text) returns text language sql as $$
  select 'v1.1.AAAAAAAAAAAAAAAA.' || repeat(c, 22);
$$;
create or replace function pg_temp.h(c text) returns text language sql as $$ select repeat(c, 64); $$;
create or replace function pg_temp.wk(c text) returns text language sql as $$
  select repeat('A', 16) || '.' || repeat(c, 64);
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-00000000e0a1', ('enc-owner1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000e0b1', ('enc-owner2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('1e000000-0000-0000-0000-000000000001', 'Enc One', 'enc-one-' || current_setting('test.run')),
  ('1e000000-0000-0000-0000-000000000002', 'Enc Two', 'enc-two-' || current_setting('test.run'));
insert into public.memberships (organization_id, user_id, role) values
  ('1e000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-00000000e0a1', 'owner'),
  ('1e000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-00000000e0b1', 'owner');
insert into public.departments (id, organization_id, name) values
  ('4e000000-0000-0000-0000-0000000000a1', '1e000000-0000-0000-0000-000000000001', 'Engineering'),
  ('4e000000-0000-0000-0000-0000000000b1', '1e000000-0000-0000-0000-000000000002', 'Engineering');
insert into public.employees (id, organization_id, first_name, last_name, department_id, hire_date, stage) values
  ('5e000000-0000-0000-0000-0000000000a1', '1e000000-0000-0000-0000-000000000001', 'Ana', 'Uno',
   '4e000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('5e000000-0000-0000-0000-0000000000a2', '1e000000-0000-0000-0000-000000000001', 'Beto', 'Uno',
   '4e000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('5e000000-0000-0000-0000-0000000000b1', '1e000000-0000-0000-0000-000000000002', 'Ana', 'Dos',
   '4e000000-0000-0000-0000-0000000000b1', '2024-01-10', 'active');
insert into public.preboarding_links (id, organization_id, employee_id, token_hash, expires_at, collect_sensitive) values
  ('6e000000-0000-0000-0000-000000000001', '1e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-0000000000a2',
   repeat('e', 64), now() + interval '7 days', true);
insert into public.preboarding_submissions (organization_id, link_id, employee_id, consent_version, consent_locale,
  consent_text_sha256, consent_org_name)
values ('1e000000-0000-0000-0000-000000000001', '6e000000-0000-0000-0000-000000000001',
  '5e000000-0000-0000-0000-0000000000a2', '2026-12-v1', 'es', repeat('c', 64), 'Enc One');

select plan(33);

-- ---------------------------------------------------------------------------
-- org_keys: RLS forced, no access for users, no policies
-- ---------------------------------------------------------------------------
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.org_keys'::regclass),
  'org_keys RLS enabled and forced');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'org_keys'), 0,
  'org_keys has no policies');
select is((select count(*)::int from information_schema.role_table_grants
  where table_schema = 'public' and table_name = 'org_keys' and grantee in ('anon', 'authenticated', 'PUBLIC')), 0,
  'anon/authenticated/PUBLIC have no grants on org_keys');
select ok(not has_table_privilege('authenticated', 'public.org_keys', 'select')
  and not has_table_privilege('anon', 'public.org_keys', 'select'), 'no select on org_keys for users');
select ok(not has_table_privilege('service_role', 'public.org_keys', 'delete')
  and not has_table_privilege('service_role', 'public.org_keys', 'truncate'),
  'service_role cannot delete or truncate org_keys (only delete_retired_org_key)');
select ok(not has_function_privilege('authenticated', 'public.create_org_keys(uuid, text, text, text)', 'execute')
  and not has_function_privilege('anon', 'public.create_org_keys(uuid, text, text, text)', 'execute'),
  'create_org_keys is not executable by authenticated or anon');
select ok(has_function_privilege('service_role', 'public.create_org_keys(uuid, text, text, text)', 'execute'),
  'service_role executes create_org_keys');

select pg_temp.login('00000000-0000-0000-0000-00000000e0a1');
select throws_ok($$select * from public.org_keys$$, '42501', null, 'owner cannot read org_keys');
select throws_ok(format($$select * from public.create_org_keys(%L, %L, %L, 'k1')$$,
  '1e000000-0000-0000-0000-000000000001', pg_temp.wk('a'), pg_temp.wk('b')), '42501', null,
  'owner cannot call create_org_keys');

-- ---------------------------------------------------------------------------
-- create_org_keys: lazy, idempotent, first writer wins, audited once without key material
-- ---------------------------------------------------------------------------
select pg_temp.as_service();
select is((select count(*)::int from public.create_org_keys('1e000000-0000-0000-0000-000000000001', pg_temp.wk('a'), pg_temp.wk('b'), 'k1')),
  2, 'first call creates the data and index keys');
select is((select string_agg(purpose || ':' || version || ':' || right(wrapped_key, 1), ',' order by purpose)
  from public.create_org_keys('1e000000-0000-0000-0000-000000000001', pg_temp.wk('c'), pg_temp.wk('d'), 'k2')),
  'data:1:a,index:1:b', 'a second (racing) call gets the stored keys back, never its own');
select throws_ok($$select * from public.create_org_keys('1e000000-0000-0000-0000-0000000000ff', pg_temp.wk('a'), pg_temp.wk('b'), 'k1')$$,
  'P0002', null, 'unknown organization -> not_found');
select throws_ok($$select * from public.create_org_keys('1e000000-0000-0000-0000-000000000002', 'plain-key', pg_temp.wk('b'), 'k1')$$,
  '23514', null, 'a malformed wrapped key is rejected');
select pg_temp.logout();
select is((select count(*)::int from public.audit_log where organization_id = '1e000000-0000-0000-0000-000000000001'
  and action = 'org_keys.created'), 1, 'org_keys.created audited once');
select ok((select bool_and(metadata::text !~ 'AAAAAAAAAAAAAAAA') from public.audit_log
  where organization_id = '1e000000-0000-0000-0000-000000000001' and action = 'org_keys.created'),
  'the audit entry carries no key material');
select throws_ok($$insert into public.org_keys (organization_id, purpose, version, kek_id, wrapped_key)
  values ('1e000000-0000-0000-0000-000000000001', 'data', 2, 'k1', repeat('A', 16) || '.' || repeat('z', 64))$$,
  '23505', null, 'only one active key per purpose');

-- ---------------------------------------------------------------------------
-- employee_sensitive checks
-- ---------------------------------------------------------------------------
select throws_ok($$insert into public.employee_sensitive (employee_id, organization_id, cuil)
  values ('5e000000-0000-0000-0000-0000000000a1', '1e000000-0000-0000-0000-000000000001', 'not a cuil or envelope')$$,
  '23514', null, 'a value that is neither an envelope nor the legacy format is rejected');
select throws_ok($$insert into public.employee_sensitive (employee_id, organization_id, bank_alias)
  values ('5e000000-0000-0000-0000-0000000000a1', '1e000000-0000-0000-0000-000000000001', 'v2.1.AAAAAAAAAAAAAAAA.' || repeat('B', 22))$$,
  '23514', null, 'an unknown envelope prefix is rejected');
select throws_ok($$insert into public.employee_sensitive (employee_id, organization_id, emergency_contacts)
  values ('5e000000-0000-0000-0000-0000000000a1', '1e000000-0000-0000-0000-000000000001', 'v1.1.AAAAAAAAAAAAAAAA.' || repeat('B', 5000))$$,
  '23514', null, 'envelopes have a length limit');
select throws_ok($$insert into public.employee_sensitive (employee_id, organization_id, document_type, document_number)
  values ('5e000000-0000-0000-0000-0000000000a1', '1e000000-0000-0000-0000-000000000001', 'dni', pg_temp.env('B'))$$,
  '23514', null, 'an encrypted document without its blind index is rejected');

-- ---------------------------------------------------------------------------
-- RPCs: pairing, uniqueness on the blind index, change detection
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-00000000e0a1');
select throws_ok(format($$select public.update_employee_sensitive(%L, %L, %L)$$,
  '1e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-0000000000a1',
  jsonb_build_object('documentType', 'dni', 'documentNumber', pg_temp.env('B'))), '22023', null,
  'document without documentHmac -> 22023');
select throws_ok(format($$select public.update_employee_sensitive(%L, %L, %L)$$,
  '1e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-0000000000a1',
  jsonb_build_object('documentHmac', pg_temp.h('1'))), '22023', null, 'documentHmac without document -> 22023');
select lives_ok(format($$select public.update_employee_sensitive(%L, %L, %L)$$,
  '1e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-0000000000a1',
  jsonb_build_object('documentType', 'dni', 'documentNumber', pg_temp.env('B'), 'documentHmac', pg_temp.h('1'),
    'cuil', pg_temp.env('C'), 'bankName', 'Banco', 'emergencyContacts', pg_temp.env('E'))),
  'owner stores envelopes with the blind index');
select is((select changes -> 'fields' from public.employment_lifecycle_events
  where employee_id = '5e000000-0000-0000-0000-0000000000a1' and event_type = 'sensitive_updated' order by id desc limit 1),
  '["bank_name", "cuil", "document_number", "document_type", "emergency_contacts"]'::jsonb,
  'event lists field names only, never document_hmac');
select lives_ok(format($$select public.update_employee_sensitive(%L, %L, %L)$$,
  '1e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-0000000000a1',
  jsonb_build_object('bankName', 'Banco', 'cuil', pg_temp.env('D'))), 'second update');
select is((select metadata -> 'fields' from public.audit_log where organization_id = '1e000000-0000-0000-0000-000000000001'
  and action = 'employee_sensitive.updated' order by id desc limit 1), '["cuil"]'::jsonb,
  'an encrypted field received always counts as changed; plain fields are compared');
select throws_ok(format($$select public.update_employee_sensitive(%L, %L, %L)$$,
  '1e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-0000000000a1',
  jsonb_build_object('documentType', 'passport')), '22023', null,
  'changing the type of a stored document needs a fresh blind index');
select throws_ok(format($$select public.update_employee_sensitive(%L, %L, %L)$$,
  '1e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-0000000000a2',
  jsonb_build_object('documentType', 'dni', 'documentNumber', pg_temp.env('F'), 'documentHmac', pg_temp.h('1'))),
  '23505', 'duplicate key value violates unique constraint "employee_sensitive_org_document_hmac_key"',
  'same blind index in the same org -> unique violation');
select lives_ok(format($$select public.update_employee_sensitive(%L, %L, %L)$$,
  '1e000000-0000-0000-0000-000000000001', '5e000000-0000-0000-0000-0000000000a1',
  jsonb_build_object('documentNumber', null)), 'clearing the document');
select is((select format('%s|%s', document_number is null, document_hmac is null) from public.employee_sensitive
  where employee_id = '5e000000-0000-0000-0000-0000000000a1'), 't|t', 'clearing the document clears its blind index');

select pg_temp.login('00000000-0000-0000-0000-00000000e0b1');
select lives_ok(format($$select public.update_employee_sensitive(%L, %L, %L)$$,
  '1e000000-0000-0000-0000-000000000002', '5e000000-0000-0000-0000-0000000000b1',
  jsonb_build_object('documentType', 'dni', 'documentNumber', pg_temp.env('G'), 'documentHmac', pg_temp.h('1'))),
  'the same blind index in another org is allowed');

-- ---------------------------------------------------------------------------
-- Preboarding: document_hmac accepted, never listed
-- ---------------------------------------------------------------------------
select pg_temp.as_service();
select is(public.preboarding_submit(repeat('e', 64), null,
  jsonb_build_object('documentType', 'dni', 'documentNumber', pg_temp.env('H'), 'documentHmac', pg_temp.h('2'),
    'cuil', pg_temp.env('I')), '10.9.0.1') ->> 'status', 'ok', 'preboarding submit with envelopes');
select pg_temp.logout();
select is((select fields_submitted from public.preboarding_submissions where link_id = '6e000000-0000-0000-0000-000000000001'),
  array['cuil', 'document_number', 'document_type'], 'fields_submitted never lists document_hmac');

select * from finish();
rollback;

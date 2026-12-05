-- B10 part B, task B3: encryption maintenance RPCs (reseal_sensitive_row, reseal_draft, rotate_org_key,
-- rewrap_org_key, delete_retired_org_key): service_role only, compare-and-swap, envelopes only,
-- audit without values.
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

insert into public.organizations (id, name, slug) values
  ('1f000000-0000-0000-0000-000000000001', 'Maint One', 'maint-one-' || current_setting('test.run')),
  ('1f000000-0000-0000-0000-000000000002', 'Maint Two', 'maint-two-' || current_setting('test.run'));
insert into public.departments (id, organization_id, name) values
  ('4f000000-0000-0000-0000-0000000000a1', '1f000000-0000-0000-0000-000000000001', 'Ops');
insert into public.employees (id, organization_id, first_name, last_name, department_id, hire_date, stage) values
  ('5f000000-0000-0000-0000-0000000000a1', '1f000000-0000-0000-0000-000000000001', 'Ana', 'M',
   '4f000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('5f000000-0000-0000-0000-0000000000a2', '1f000000-0000-0000-0000-000000000001', 'Beto', 'M',
   '4f000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active');
-- Legacy plaintext rows (phase 1 accepts them).
insert into public.employee_sensitive (employee_id, organization_id, document_type, document_number, cuil, emergency_contacts) values
  ('5f000000-0000-0000-0000-0000000000a1', '1f000000-0000-0000-0000-000000000001', 'dni', '12.345.678', '20-12345678-6',
   '[{"name":"X"}]'),
  ('5f000000-0000-0000-0000-0000000000a2', '1f000000-0000-0000-0000-000000000001', 'dni', '12345678', null, null);
insert into public.employee_drafts (id, organization_id, payload) values
  ('7f000000-0000-0000-0000-000000000001', '1f000000-0000-0000-0000-000000000001',
   '{"docType":"dni","docNumber":"30111222","cuil":"20301112223","emergency":[{"name":"Y"}],"firstName":"Z"}');
insert into public.org_keys (organization_id, purpose, version, kek_id, wrapped_key) values
  ('1f000000-0000-0000-0000-000000000001', 'data', 1, 'k1', pg_temp.wk('a')),
  ('1f000000-0000-0000-0000-000000000001', 'index', 1, 'k1', pg_temp.wk('b'));

select plan(26);

-- Grants: nothing for users.
select ok(not has_function_privilege('authenticated', p.oid, 'execute')
  and not has_function_privilege('anon', p.oid, 'execute')
  and has_function_privilege('service_role', p.oid, 'execute'),
  p.proname || ': service_role only')
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('reseal_sensitive_row', 'reseal_draft', 'rotate_org_key', 'rewrap_org_key', 'delete_retired_org_key')
order by p.proname;

select pg_temp.as_service();

-- reseal_sensitive_row
select throws_ok($$ select public.reseal_sensitive_row('1f000000-0000-0000-0000-000000000001',
  '5f000000-0000-0000-0000-0000000000a1', '{"cuil":"20-12345678-6"}', '{"cuil":"20123456786"}', 'encrypted') $$,
  '22023', null, 'plaintext values are rejected');
select throws_ok($$ select public.reseal_sensitive_row('1f000000-0000-0000-0000-000000000001',
  '5f000000-0000-0000-0000-0000000000a1', '{"document_number":"12.345.678"}',
  jsonb_build_object('document_number', pg_temp.env('d')), 'encrypted') $$,
  '22023', null, 'document without hmac is rejected');
select throws_ok($$ select public.reseal_sensitive_row('1f000000-0000-0000-0000-000000000001',
  '5f000000-0000-0000-0000-0000000000a1', '{}', jsonb_build_object('bank_name', pg_temp.env('d')), 'encrypted') $$,
  '22023', null, 'columns outside the encrypted set are rejected');
select throws_ok($$ select public.reseal_sensitive_row('1f000000-0000-0000-0000-000000000002',
  '5f000000-0000-0000-0000-0000000000a1', '{}', jsonb_build_object('cuil', pg_temp.env('c')), 'encrypted') $$,
  'P0002', null, 'a row of another organization is not found');

select is(public.reseal_sensitive_row('1f000000-0000-0000-0000-000000000001',
  '5f000000-0000-0000-0000-0000000000a1',
  jsonb_build_object('document_number', '12.345.678', 'cuil', '20-12345678-6',
    'emergency_contacts', (select emergency_contacts from public.employee_sensitive
                           where employee_id = '5f000000-0000-0000-0000-0000000000a1')),
  jsonb_build_object('document_number', pg_temp.env('d'), 'document_hmac', pg_temp.h('1'),
    'cuil', pg_temp.env('c'), 'emergency_contacts', pg_temp.env('e')), 'encrypted'),
  array['cuil', 'document_number', 'emergency_contacts'], 'legacy values replaced by envelopes');
select ok((select document_number = pg_temp.env('d') and document_hmac = pg_temp.h('1') and cuil = pg_temp.env('c')
  and emergency_contacts = pg_temp.env('e')
  from public.employee_sensitive where employee_id = '5f000000-0000-0000-0000-0000000000a1'), 'row holds the envelopes');
select is(public.reseal_sensitive_row('1f000000-0000-0000-0000-000000000001',
  '5f000000-0000-0000-0000-0000000000a1', '{"cuil":"20-12345678-6"}', jsonb_build_object('cuil', pg_temp.env('x')), 'encrypted'),
  '{}'::text[], 'compare-and-swap: a stale expected value changes nothing (rerun is a no-op)');
select is((select cuil from public.employee_sensitive where employee_id = '5f000000-0000-0000-0000-0000000000a1'),
  pg_temp.env('c'), 'the newer value was kept');
select throws_ok($$ select public.reseal_sensitive_row('1f000000-0000-0000-0000-000000000001',
  '5f000000-0000-0000-0000-0000000000a2', '{"document_number":"12345678"}',
  jsonb_build_object('document_number', pg_temp.env('f'), 'document_hmac', pg_temp.h('1')), 'encrypted') $$,
  '23505', null, 'same blind index in the same organization violates uniqueness');
select ok((select count(*) = 1 and bool_and(metadata = '{"fields": ["cuil", "document_number", "emergency_contacts"]}'::jsonb)
  from public.audit_log where organization_id = '1f000000-0000-0000-0000-000000000001'
    and action = 'employee_sensitive.encrypted'), 'one audit entry with field names only');

-- reseal_draft
select is(public.reseal_draft('1f000000-0000-0000-0000-000000000001', '7f000000-0000-0000-0000-000000000001',
  '{"docNumber":"30111222","emergency":[{"name":"Y"}]}',
  jsonb_build_object('docNumber', pg_temp.env('n'), 'emergency', pg_temp.env('m')), 'encrypted'),
  array['docNumber', 'emergency'], 'draft keys replaced');
select ok((select payload ->> 'docNumber' = pg_temp.env('n') and payload ->> 'cuil' = '20301112223'
  and payload ->> 'firstName' = 'Z' from public.employee_drafts where id = '7f000000-0000-0000-0000-000000000001'),
  'other draft keys untouched');
select throws_ok($$ select public.reseal_draft('1f000000-0000-0000-0000-000000000001',
  '7f000000-0000-0000-0000-000000000001', '{}', '{"firstName":"v1.1.AAAAAAAAAAAAAAAA.AAAAAAAAAAAAAAAAAAAAAA"}', 'encrypted') $$,
  '22023', null, 'non-sensitive draft keys are rejected');

-- org_keys rotation
select throws_ok($$ select public.rotate_org_key('1f000000-0000-0000-0000-000000000001', 'data', 2, pg_temp.wk('c'), 'k1') $$,
  '40001', null, 'rotation from a stale version fails');
select is(public.rotate_org_key('1f000000-0000-0000-0000-000000000001', 'data', 1, pg_temp.wk('c'), 'k1'), 2,
  'rotation creates version 2');
select is((select string_agg(version || ':' || status, ',' order by version) from public.org_keys
  where organization_id = '1f000000-0000-0000-0000-000000000001' and purpose = 'data'), '1:retired,2:active',
  'old version retired, new one active');
select throws_ok($$ select public.delete_retired_org_key('1f000000-0000-0000-0000-000000000001', 'data', 1) $$,
  '55006', null, 'a retired DEK still used by envelopes cannot be deleted');
select is(public.delete_retired_org_key('1f000000-0000-0000-0000-000000000001', 'data', 2), false,
  'the active key is never deleted');
select is(public.delete_retired_org_key('1f000000-0000-0000-0000-000000000001', 'index', 1), false,
  'an active index key is never deleted');

-- rewrap
select is(public.rewrap_org_key('1f000000-0000-0000-0000-000000000001', 'index', 1, 'k0', pg_temp.wk('d'), 'k2'), false,
  'rewrap does nothing when the kek_id does not match');
select is(public.rewrap_org_key('1f000000-0000-0000-0000-000000000001', 'index', 1, 'k1', pg_temp.wk('d'), 'k2'), true,
  'rewrap replaces the wrapped key and kek_id');

select * from finish();
rollback;

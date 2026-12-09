begin;
create extension if not exists pgtap with schema extensions;
select plan(23);

insert into public.organizations (id, name, slug)
values ('10000000-0000-4000-8000-0000000b1901', 'North', 'b12-a02-north'), ('10000000-0000-4000-8000-0000000b1902', 'South', 'b12-a02-south');
insert into auth.users (id, email, aud, role)
values ('20000000-0000-4000-8000-0000000b1901', 'a02-north-owner@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-4000-8000-0000000b1902', 'a02-south-owner@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-4000-8000-0000000b1903', 'a02-north-recruiter@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role)
values ('30000000-0000-4000-8000-0000000b1901', '10000000-0000-4000-8000-0000000b1901', '20000000-0000-4000-8000-0000000b1901', 'owner'),
       ('30000000-0000-4000-8000-0000000b1902', '10000000-0000-4000-8000-0000000b1902', '20000000-0000-4000-8000-0000000b1902', 'owner'),
       ('30000000-0000-4000-8000-0000000b1903', '10000000-0000-4000-8000-0000000b1901', '20000000-0000-4000-8000-0000000b1903', 'member');
insert into public.module_permissions (membership_id, module, access)
values ('30000000-0000-4000-8000-0000000b1903', 'recruiting', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled, api_enabled)
values ('10000000-0000-4000-8000-0000000b1901', true, false), ('10000000-0000-4000-8000-0000000b1902', true, true);
insert into private.recruiting_api_credentials (id, organization_id, environment, label, secret_hash, scopes, created_at, expires_at)
values ('40000000-0000-4000-8000-0000000b1901', '10000000-0000-4000-8000-0000000b1902', 'sandbox', 'expired fixture',
  decode(repeat('a', 64), 'hex'), array['jobs:read']::private.recruiting_api_scope[],
  now() - interval '2 days', now() - interval '1 day');

create function pg_temp.store_a02_fixture(p_name text, p_id uuid, p_token text)
returns void language plpgsql security definer set search_path = '' as $$
begin
  if p_token !~ ('^huma_' || p_id::text || '[.][0-9a-f]{64}$') then
    raise exception 'invalid generated token format';
  end if;
  perform set_config('test.a02_id' || p_name, p_id::text, true);
  perform set_config('test.a02_hash' || p_name,
    encode(extensions.digest(split_part(p_token, '.', 2), 'sha256'), 'hex'), true);
end;
$$;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b1901","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select * from private.recruiting_issue_api_credential(
  '10000000-0000-4000-8000-0000000b1901', 'sandbox', 'Disabled', array['jobs:read']::private.recruiting_api_scope[], now() + interval '1 day')$$,
  '42501', 'forbidden', 'API must be explicitly enabled');
reset role;
update private.recruiting_settings set api_enabled = true where organization_id = '10000000-0000-4000-8000-0000000b1901';

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b1903","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select * from private.recruiting_issue_api_credential(
  '10000000-0000-4000-8000-0000000b1901', 'sandbox', 'Recruiter', array['jobs:read']::private.recruiting_api_scope[], now() + interval '1 day')$$,
  '42501', 'forbidden', 'recruiting edit cannot issue machine credentials');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b1901","role":"authenticated"}';
select throws_ok($$select * from private.recruiting_issue_api_credential(
  '10000000-0000-4000-8000-0000000b1902', 'sandbox', 'Foreign', array['jobs:read']::private.recruiting_api_scope[], now() + interval '1 day')$$,
  '42501', 'forbidden', 'owner cannot issue in another organization');
select throws_ok($$select * from private.recruiting_issue_api_credential(
  '10000000-0000-4000-8000-0000000b1901', 'sandbox', 'Repeated', array['jobs:read','jobs:read']::private.recruiting_api_scope[], now() + interval '1 day')$$,
  '22023', 'invalid', 'scopes are unique');
select throws_ok($$select * from private.recruiting_issue_api_credential(
  '10000000-0000-4000-8000-0000000b1901', 'sandbox', 'Expired', array['jobs:read']::private.recruiting_api_scope[], now())$$,
  '22023', 'invalid', 'new credential expiry must be in the future');
select lives_ok($$
  select pg_temp.store_a02_fixture('1', credential_id, token)
  from private.recruiting_issue_api_credential('10000000-0000-4000-8000-0000000b1901', 'sandbox', 'North key',
    array['jobs:read', 'applications:read']::private.recruiting_api_scope[], now() + interval '30 days')$$,
  'owner issues token in one-time format');
select throws_ok($$select * from private.recruiting_api_credentials$$,
  '42501', null, 'owner cannot read stored hashes');
select throws_ok($$select * from public.recruiting_authenticate_api_credential(current_setting('test.a02_id1')::uuid, current_setting('test.a02_hash1'), 'sandbox')$$,
  '42501', null, 'ordinary session cannot call API auth RPC');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b1902","role":"authenticated"}';
select lives_ok($$
  select pg_temp.store_a02_fixture('2', credential_id, token)
  from private.recruiting_issue_api_credential('10000000-0000-4000-8000-0000000b1902', 'sandbox', 'South key',
    array['assessments:read']::private.recruiting_api_scope[], now() + interval '10 days')$$,
  'South can issue their own key');
select throws_ok($$select private.recruiting_revoke_api_credential('10000000-0000-4000-8000-0000000b1902', current_setting('test.a02_id1')::uuid)$$,
  'P0002', 'not_found', 'foreign key ID cannot be revoked through own organization');

reset role;
set local role service_role;
select is((select organization_id from public.recruiting_authenticate_api_credential(current_setting('test.a02_id1')::uuid, current_setting('test.a02_hash1'), 'sandbox')), '10000000-0000-4000-8000-0000000b1901'::uuid, 'API derives North tenant from key');
select is((select organization_id from public.recruiting_authenticate_api_credential(current_setting('test.a02_id2')::uuid, current_setting('test.a02_hash2'), 'sandbox')), '10000000-0000-4000-8000-0000000b1902'::uuid, 'API derives South tenant from key');
select is((select scopes from public.recruiting_authenticate_api_credential(current_setting('test.a02_id1')::uuid, current_setting('test.a02_hash1'), 'sandbox')), array['jobs:read','applications:read'], 'returns only the granted North scopes');
select is((select scopes from public.recruiting_authenticate_api_credential(current_setting('test.a02_id2')::uuid, current_setting('test.a02_hash2'), 'sandbox')), array['assessments:read'], 'returns only the granted South scope');
select is((select count(*) from public.recruiting_authenticate_api_credential(current_setting('test.a02_id1')::uuid, current_setting('test.a02_hash2'), 'sandbox')), 0::bigint, 'another key digest fails');
select is((select count(*) from public.recruiting_authenticate_api_credential(current_setting('test.a02_id1')::uuid, current_setting('test.a02_hash1'), 'live')), 0::bigint, 'sandbox key cannot authenticate in live');
select is((select count(*) from public.recruiting_authenticate_api_credential('40000000-0000-4000-8000-0000000b1901', repeat('a',64), 'sandbox')),
  0::bigint, 'expired credential cannot authenticate');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b1901","role":"authenticated"}';
set local role authenticated;
select lives_ok($$
  select pg_temp.store_a02_fixture('3', credential_id, token)
  from private.recruiting_rotate_api_credential('10000000-0000-4000-8000-0000000b1901', current_setting('test.a02_id1')::uuid, now() + interval '30 days')$$,
  'owner rotates credential atomically');
reset role;
set local role service_role;
select is((select count(*) from public.recruiting_authenticate_api_credential(current_setting('test.a02_id1')::uuid, current_setting('test.a02_hash1'), 'sandbox')), 0::bigint, 'rotation invalidates the prior token');
select is((select scopes from public.recruiting_authenticate_api_credential(current_setting('test.a02_id3')::uuid, current_setting('test.a02_hash3'), 'sandbox')), array['jobs:read','applications:read'], 'rotated token keeps scope and environment');
reset role;

update private.recruiting_settings set api_enabled = false where organization_id = '10000000-0000-4000-8000-0000000b1901';
set local role authenticated;
select lives_ok($$select private.recruiting_revoke_api_credential('10000000-0000-4000-8000-0000000b1901', current_setting('test.a02_id3')::uuid)$$,
  'owner can revoke even with API disabled');
reset role;
update private.recruiting_settings set api_enabled = true where organization_id = '10000000-0000-4000-8000-0000000b1901';
set local role service_role;
select is((select count(*) from public.recruiting_authenticate_api_credential(current_setting('test.a02_id3')::uuid, current_setting('test.a02_hash3'), 'sandbox')), 0::bigint, 'explicitly revoked key stays invalid after re-enable');
reset role;
select is((select count(*) from public.audit_log
  where organization_id = '10000000-0000-4000-8000-0000000b1901' and actor_user_id = '20000000-0000-4000-8000-0000000b1901'
    and action in ('recruiting.api_credential.issued', 'recruiting.api_credential.rotated', 'recruiting.api_credential.revoked')
    and metadata::text not like '%huma_%'), 3::bigint, 'credential lifecycle is audited without bearer values');

select * from finish();
rollback;

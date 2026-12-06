-- Org mail sandbox: owner-only toggle with audit, allowlist validation, worker policy and mark,
-- the simulated copy (owner/admin, own org only), the daily cap and the purge of the copy.
begin;

create extension if not exists pgtap with schema extensions;

select plan(24);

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

-- a1 owner org1, a2 admin org1, a3 member org1, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@sb-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ad-' || current_setting('test.run') || '@sb-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'me-' || current_setting('test.run') || '@sb-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@sb-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'sb-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'sb-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'admin'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

create or replace function pg_temp.enq(p_key text, p_to text) returns uuid language sql as $$
  select private.email_enqueue('10000000-0000-0000-0000-000000000001', 'template', null, null, 'system',
    null, p_to, '{}'::jsonb, null, null, null, p_key, false);
$$;
create or replace function pg_temp.audits() returns bigint language sql security definer as $$
  select count(*) from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = 'organization.email_sandbox_updated';
$$;
create or replace function pg_temp.outbox(p_key text) returns public.email_outbox language sql security definer as $$
  select * from public.email_outbox where idempotency_key = p_key;
$$;

-- Defaults
select is((select email_sandbox from public.organizations where id = '10000000-0000-0000-0000-000000000001'),
  false, 'sandbox is off by default');

-- Toggle: owner only
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.set_email_sandbox('10000000-0000-0000-0000-000000000001', true, '{}') $$,
  '42501', null, 'admin cannot toggle');
select is((public.get_email_sandbox('10000000-0000-0000-0000-000000000001') ->> 'enabled'), 'false',
  'admin can read the setting');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.get_email_sandbox('10000000-0000-0000-0000-000000000001') $$,
  '42501', null, 'member cannot read the setting');
select throws_ok($$ select public.set_email_sandbox('10000000-0000-0000-0000-000000000001', true, '{}') $$,
  '42501', null, 'member cannot toggle');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$ select public.set_email_sandbox('10000000-0000-0000-0000-000000000001', true, '{}') $$,
  '42501', null, 'owner of another org cannot toggle');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.set_email_sandbox('10000000-0000-0000-0000-000000000001', true, array['not a domain']) $$,
  '22023', null, 'invalid allowlist entry is rejected');
select is(public.set_email_sandbox('10000000-0000-0000-0000-000000000001', true,
    array['Staging-Mail.sekai.com.ar', '@acme.com', 'Owner@Real.io', 'acme.com']) -> 'allowlist',
  '["*@staging-mail.sekai.com.ar", "*@acme.com", "owner@real.io"]'::jsonb,
  'owner enables it; allowlist normalized and deduped');
select pg_temp.logout();
select is(pg_temp.audits(), 1::bigint, 'the change is audited');

-- Privileges
select ok(not has_function_privilege('authenticated', 'public.email_mark_sandboxed(uuid, text, text)', 'execute'),
  'users cannot mark rows');
select ok(not has_function_privilege('authenticated', 'public.email_sandbox_policy(uuid)', 'execute'),
  'users cannot read the worker policy');
select ok(not has_function_privilege('anon', 'public.get_email_sandbox_copy(uuid, uuid)', 'execute'),
  'anon cannot read copies');

-- Worker policy and mark
select pg_temp.enq('sb-1', 'ficticio@gmail.com');
select pg_temp.as_service();
select is(public.email_sandbox_policy((select id from pg_temp.outbox('sb-1'))) ->> 'enabled', 'true',
  'policy says enabled for the row org');
select lives_ok($$ select public.email_mark_sandboxed((select id from pg_temp.outbox('sb-1')), 'Hola', 'Cuerpo simulado') $$,
  'service marks the row');
select pg_temp.logout();
select is((pg_temp.outbox('sb-1')).status, 'suppressed'::public.email_status, 'status suppressed');
select is((pg_temp.outbox('sb-1')).last_error_code, 'org_sandbox', 'reason org_sandbox');
select is((pg_temp.outbox('sb-1')).sandbox_text, 'Cuerpo simulado', 'copy kept');

-- Copy: owner/admin of the org only
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.get_email_sandbox_copy('10000000-0000-0000-0000-000000000001',
  (select id from pg_temp.outbox('sb-1'))) ->> 'subject', 'Hola', 'admin reads the copy');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is(public.get_email_sandbox_copy('10000000-0000-0000-0000-000000000002',
  (select id from pg_temp.outbox('sb-1'))), null, 'other org cannot read it through its own org');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.get_email_sandbox_copy('10000000-0000-0000-0000-000000000001', gen_random_uuid()) $$,
  '42501', null, 'member cannot read copies');
select pg_temp.logout();

-- Daily cap: simulated rows do not count (enqueue counts queued/sending/sent/failed only).
select is((select count(*) from public.email_outbox o
           where o.organization_id = '10000000-0000-0000-0000-000000000001'
             and o.status in ('queued', 'sending', 'sent', 'failed')), 0::bigint,
  'simulated row does not count toward the daily cap');

-- A row already sent cannot be re-marked as simulated.
select pg_temp.enq('sb-2', 'real@staging-mail.sekai.com.ar');
update public.email_outbox set status = 'sent', sent_at = now(), provider_message_id = 'm-sb-2'
  where idempotency_key = 'sb-2';
select pg_temp.as_service();
select public.email_mark_sandboxed((select id from pg_temp.outbox('sb-2')), 'x', 'y');
select pg_temp.logout();
select is((pg_temp.outbox('sb-2')).status, 'sent'::public.email_status, 'sent rows are not touched');

-- Purge drops the copy with the address.
select pg_temp.as_service();
select public.email_purge(now() + interval '91 days');
select pg_temp.logout();
select is((pg_temp.outbox('sb-1')).sandbox_text, null, 'purge removes the copy');
select is((pg_temp.outbox('sb-1')).to_address, null, 'purge removes the address');

select * from finish();
rollback;

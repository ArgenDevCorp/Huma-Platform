-- MAIL security fixes: sandbox columns not readable through PostgREST, per-org quota lock, audit
-- of sandbox copies and of allowlist changes.
begin;

create extension if not exists pgtap with schema extensions;

select plan(21);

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

-- c1 owner, c2 admin, c3 member, c4 leader of org C.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000023c1', 'o-' || current_setting('test.run') || '@msf.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000023c2', 'a-' || current_setting('test.run') || '@msf.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000023c3', 'm-' || current_setting('test.run') || '@msf.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000023c4', 'l-' || current_setting('test.run') || '@msf.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-0000000023c0', 'Org MSF', 'msf-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000023c1', '10000000-0000-0000-0000-0000000023c0', '00000000-0000-0000-0000-0000000023c1', 'owner'),
  ('20000000-0000-0000-0000-0000000023c2', '10000000-0000-0000-0000-0000000023c0', '00000000-0000-0000-0000-0000000023c2', 'admin'),
  ('20000000-0000-0000-0000-0000000023c3', '10000000-0000-0000-0000-0000000023c0', '00000000-0000-0000-0000-0000000023c3', 'member'),
  ('20000000-0000-0000-0000-0000000023c4', '10000000-0000-0000-0000-0000000023c0', '00000000-0000-0000-0000-0000000023c4', 'leader');

create or replace function pg_temp.last_audit(p_action text) returns jsonb language sql security definer as $$
  select metadata from public.audit_log
  where organization_id = '10000000-0000-0000-0000-0000000023c0' and action = p_action
  order by id desc limit 1;
$$;
create or replace function pg_temp.audit_count(p_action text) returns bigint language sql security definer as $$
  select count(*) from public.audit_log
  where organization_id = '10000000-0000-0000-0000-0000000023c0' and action = p_action;
$$;

-- ---------------------------------------------------------------------------
-- 1. Sandbox columns are not readable by authenticated
-- ---------------------------------------------------------------------------
select ok(not has_column_privilege('authenticated', 'public.organizations', 'email_sandbox', 'select'),
  'authenticated cannot select email_sandbox');
select ok(not has_column_privilege('authenticated', 'public.organizations', 'email_sandbox_allowlist', 'select'),
  'authenticated cannot select email_sandbox_allowlist');
select ok(not has_table_privilege('authenticated', 'public.organizations', 'select'),
  'no table-level select on organizations');
-- A new column must be granted on purpose: the only non-readable columns are these two.
select is(
  (select array_agg(a.attname::text order by a.attname) from pg_attribute a
   where a.attrelid = 'public.organizations'::regclass and a.attnum > 0 and not a.attisdropped
     and not has_column_privilege('authenticated', 'public.organizations', a.attname, 'select')),
  array['email_sandbox', 'email_sandbox_allowlist'],
  'every other organizations column stays readable');

select pg_temp.login('00000000-0000-0000-0000-0000000023c1');
select lives_ok($$ select public.set_email_sandbox('10000000-0000-0000-0000-0000000023c0', true,
  array['maria.gonzalez@gmail.com', 'consultora-externa.com.ar']) $$, 'owner enables the sandbox');

select pg_temp.login('00000000-0000-0000-0000-0000000023c3');
select throws_ok($$ select email_sandbox_allowlist from public.organizations
                    where id = '10000000-0000-0000-0000-0000000023c0' $$,
  '42501', null, 'member cannot read the allowlist directly');
select throws_ok($$ select email_sandbox from public.organizations
                    where id = '10000000-0000-0000-0000-0000000023c0' $$,
  '42501', null, 'member cannot read the sandbox flag directly');
select is((select name from public.organizations where id = '10000000-0000-0000-0000-0000000023c0'),
  'Org MSF', 'member still reads the other organization columns');
select pg_temp.login('00000000-0000-0000-0000-0000000023c4');
select throws_ok($$ select email_sandbox_allowlist from public.organizations $$,
  '42501', null, 'leader cannot read the allowlist directly');
select pg_temp.login('00000000-0000-0000-0000-0000000023c2');
select throws_ok($$ select email_sandbox_allowlist from public.organizations $$,
  '42501', null, 'admin goes through get_email_sandbox too');
select is(public.get_email_sandbox('10000000-0000-0000-0000-0000000023c0') -> 'allowlist',
  '["maria.gonzalez@gmail.com", "*@consultora-externa.com.ar"]'::jsonb, 'admin reads it through the RPC');
select pg_temp.logout();

-- ---------------------------------------------------------------------------
-- 3. Allowlist changes are audited entry by entry (addresses masked)
-- ---------------------------------------------------------------------------
select is(pg_temp.last_audit('organization.email_sandbox_updated') -> 'allowlist_added',
  '["*@consultora-externa.com.ar", "m***@gmail.com"]'::jsonb, 'added entries: domain in clear, address masked');
select pg_temp.login('00000000-0000-0000-0000-0000000023c1');
select lives_ok($$ select public.set_email_sandbox('10000000-0000-0000-0000-0000000023c0', true,
  array['consultora-externa.com.ar', 'gmail.com']) $$, 'owner swaps an address for a whole domain');
select pg_temp.logout();
select is(pg_temp.last_audit('organization.email_sandbox_updated') -> 'allowlist_added',
  '["*@gmail.com"]'::jsonb, 'widening to a domain is visible in the audit');
select is(pg_temp.last_audit('organization.email_sandbox_updated') -> 'allowlist_removed',
  '["m***@gmail.com"]'::jsonb, 'the removed address is recorded masked');

create or replace function pg_temp.copy_id() returns uuid language sql security definer as $$
  select id from public.email_outbox where idempotency_key = 'msf-copy-' || current_setting('test.run');
$$;
-- Reading a rendered copy is audited (only when a copy is returned).
insert into public.email_outbox (organization_id, kind, template_key, recipient_type, to_address, params,
  status, last_error_code, idempotency_key, sandbox_subject, sandbox_text)
values ('10000000-0000-0000-0000-0000000023c0', 'template', 'x', 'system', 'eva@ficticia.com', '{}',
  'suppressed', 'org_sandbox', 'msf-copy-' || current_setting('test.run'), 'Hola', 'Cuerpo');
select pg_temp.login('00000000-0000-0000-0000-0000000023c2');
select is(public.get_email_sandbox_copy('10000000-0000-0000-0000-0000000023c0', gen_random_uuid()), null,
  'unknown id: no copy');
select is(public.get_email_sandbox_copy('10000000-0000-0000-0000-0000000023c0',
  pg_temp.copy_id()) ->> 'text',
  'Cuerpo', 'admin reads the copy');
select pg_temp.logout();
select is(pg_temp.audit_count('email_outbox.sandbox_copy_viewed'), 1::bigint,
  'one audit row per copy returned, none for a miss');

-- ---------------------------------------------------------------------------
-- 2. Quota checks run under the per-org lock
-- ---------------------------------------------------------------------------
create or replace function pg_temp.quota_lock_held() returns boolean language sql as $$
  select exists (
    select 1 from pg_locks l
    where l.locktype = 'advisory' and l.pid = pg_backend_pid() and l.objsubid = 1
      and ((l.classid::bigint << 32) | l.objid::bigint)
          = hashtextextended('email_quota:' || '10000000-0000-0000-0000-0000000023c0', 0));
$$;
select lives_ok($$ select private.email_enqueue('10000000-0000-0000-0000-0000000023c0', 'template', null, null,
  'system', null, 'ana@ficticia.com', '{}'::jsonb, null, null, null, 'msf-q-' || current_setting('test.run'), true) $$,
  'quota-enforced enqueue');
select ok(pg_temp.quota_lock_held(), 'the enqueue took the org quota lock (held until commit)');

select ok(pg_get_functiondef('public.create_portal_invitations(uuid, jsonb, inet)'::regprocedure) ~ 'email_quota_lock',
  'portal invitations read their capacity under the same lock');

select * from finish();
rollback;

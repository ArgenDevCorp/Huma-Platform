-- B21 T3: own sessions (list_my_sessions / revoke_my_session).
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid, sid uuid, aal text) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated',
    'aal', aal, 'session_id', sid)::text, true);
  set local role authenticated;
end $$;

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-00000021e5a1', 'ses-a-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated', '{}'),
  ('00000000-0000-0000-0000-00000021e5a2', 'ses-b-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated', '{}');

insert into auth.sessions (id, user_id, created_at, updated_at, aal, user_agent, ip) values
  ('30000000-0000-0000-0000-00000021e501', '00000000-0000-0000-0000-00000021e5a1', now() - interval '2 hours', now(), 'aal1', 'Mozilla/5.0 Chrome', '203.0.113.9'),
  ('30000000-0000-0000-0000-00000021e502', '00000000-0000-0000-0000-00000021e5a1', now() - interval '1 day', now() - interval '1 hour', 'aal1', repeat('x', 300), null),
  ('30000000-0000-0000-0000-00000021e503', '00000000-0000-0000-0000-00000021e5a2', now(), now(), 'aal1', 'Other', '198.51.100.1'),
  ('30000000-0000-0000-0000-00000021e504', '00000000-0000-0000-0000-00000021e5a2', now(), now(), 'aal2', 'Other 2', null);

select plan(16);

select ok(not has_function_privilege('anon', 'public.list_my_sessions()', 'execute'), 'anon cannot list sessions');
select ok(not has_function_privilege('anon', 'public.revoke_my_session(uuid, inet)', 'execute'), 'anon cannot revoke sessions');

select pg_temp.login('00000000-0000-0000-0000-00000021e5a1', '30000000-0000-0000-0000-00000021e501', 'aal1');
select is((select count(*)::int from public.list_my_sessions()), 2, 'only own sessions are listed');
select is((select id from public.list_my_sessions() where is_current), '30000000-0000-0000-0000-00000021e501'::uuid, 'is_current marks the JWT session');
select is((select max(length(user_agent)) from public.list_my_sessions()), 200, 'user agent truncated to 200');
select is((select ip from public.list_my_sessions() where is_current), '203.0.113.9', 'ip as text');

select is(public.revoke_my_session('30000000-0000-0000-0000-00000021e501', null), false, 'the current session is not closed here');
select is(public.revoke_my_session('30000000-0000-0000-0000-00000021e503', null), false, 'another user''s session is not closed');
select is(public.revoke_my_session('30000000-0000-0000-0000-00000021e502', '192.0.2.1'), true, 'an own other session is closed');
reset role;
select is((select count(*)::int from auth.sessions where id in ('30000000-0000-0000-0000-00000021e502')), 0, 'row deleted');
select is((select count(*)::int from auth.sessions where id = '30000000-0000-0000-0000-00000021e503'), 1, 'other user''s session untouched');
select is((select count(*)::int from public.audit_log where action = 'auth.session_revoked'
  and actor_user_id = '00000000-0000-0000-0000-00000021e5a1' and organization_id is null), 1, 'revocation audited without organization');

-- The token of a closed session can no longer list or close the user's other sessions.
select pg_temp.login('00000000-0000-0000-0000-00000021e5a1', '30000000-0000-0000-0000-00000021e502', 'aal1');
select throws_ok($$ select * from public.list_my_sessions() $$, '42501', 'forbidden', 'a revoked session cannot list sessions');
select throws_ok($$ select public.revoke_my_session('30000000-0000-0000-0000-00000021e501', null) $$, '42501', 'forbidden', 'a revoked session cannot close the others');
reset role;

-- With a verified TOTP factor, aal1 cannot list or revoke.
insert into auth.mfa_factors (id, user_id, friendly_name, factor_type, status, created_at, updated_at)
values (gen_random_uuid(), '00000000-0000-0000-0000-00000021e5a2', 'totp', 'totp', 'verified', now(), now());
select pg_temp.login('00000000-0000-0000-0000-00000021e5a2', '30000000-0000-0000-0000-00000021e503', 'aal1');
select throws_ok($$ select * from public.list_my_sessions() $$, '42501', 'forbidden', 'aal1 with TOTP cannot list');
select pg_temp.login('00000000-0000-0000-0000-00000021e5a2', '30000000-0000-0000-0000-00000021e504', 'aal2');
select is((select count(*)::int from public.list_my_sessions()), 2, 'aal2 with TOTP lists');

select * from finish();
rollback;

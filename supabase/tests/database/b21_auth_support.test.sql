-- B21 T14: support helper to revoke every session of a user.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email, aud, role, raw_user_meta_data) values
  ('00000000-0000-0000-0000-0000000021e1', 'support-' || gen_random_uuid() || '@x.com', 'authenticated', 'authenticated', '{}');
insert into auth.sessions (id, user_id, created_at, updated_at) values
  ('30000000-0000-0000-0000-0000000021e1', '00000000-0000-0000-0000-0000000021e1', now(), now()),
  ('30000000-0000-0000-0000-0000000021e2', '00000000-0000-0000-0000-0000000021e1', now(), now());

select ok(not has_function_privilege('authenticated', 'public.auth_support_revoke_sessions(uuid)', 'execute'),
  'authenticated cannot call the support helper');
select ok(not has_function_privilege('anon', 'public.auth_support_revoke_sessions(uuid)', 'execute'),
  'anon cannot call the support helper');
select is(public.auth_support_revoke_sessions('00000000-0000-0000-0000-0000000021e1'), 2, 'revokes every session');
select is((select count(*)::int from public.audit_log where action = 'auth.support_sessions_revoked'
  and target_id = '00000000-0000-0000-0000-0000000021e1'), 1, 'and audits it');

select * from finish();
rollback;

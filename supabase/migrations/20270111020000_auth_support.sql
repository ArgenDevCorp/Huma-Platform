-- B21 T14: support helper behind scripts/auth-support.ts (incident: revoke every session of a
-- user). service_role only; Supabase Auth's admin API can only sign out one JWT at a time.
create or replace function public.auth_support_revoke_sessions(p_user_id uuid)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_user_id is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  delete from auth.sessions s where s.user_id = p_user_id;
  get diagnostics v_count = row_count;
  -- Without a session the SSO proofs are useless; drop them now instead of waiting for the cron.
  delete from public.auth_session_sso a where a.user_id = p_user_id;
  insert into public.audit_log (organization_id, action, target_type, target_id, metadata)
  values (null, 'auth.support_sessions_revoked', 'user', p_user_id::text,
          jsonb_build_object('sessions', v_count, 'source', 'auth-support'));
  return v_count;
end;
$$;
revoke all on function public.auth_support_revoke_sessions(uuid) from public, anon, authenticated;
grant execute on function public.auth_support_revoke_sessions(uuid) to service_role;

-- B21 T3: the user's own sessions in "Mi cuenta" (decision 33).
--
-- P6 (local): auth.sessions keeps the User-Agent and the X-Forwarded-For the Worker sends when
-- it creates the session (src/server/auth/clients.ts forwards the browser's), deleting a row
-- kills both the refresh token and getUser at once (session_not_found), and the session_id is
-- stable across refreshes. So there is no auth_session_meta table (plan B of P6). The hosted
-- check (P6b) is still pending: if the hosted proxy rewrites the IP, the list shows the
-- Worker's, which the screen tolerates.
--
-- Both RPCs act on the caller only (auth.uid()), so they take no organization. A user with a
-- verified TOTP factor needs an aal2 session (with aal1 no IPs are shown and nothing is closed).

create or replace function private.own_sessions_allowed()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
    and (private.session_aal() = 'aal2'
         or not exists (select 1 from auth.mfa_factors f
                        where f.user_id = (select auth.uid()) and f.status = 'verified'
                          and f.factor_type = 'totp'));
$$;
revoke all on function private.own_sessions_allowed() from public, anon;
grant execute on function private.own_sessions_allowed() to authenticated, service_role;

create or replace function public.list_my_sessions()
returns table (id uuid, created_at timestamptz, refreshed_at timestamptz, user_agent text,
  ip text, aal text, is_current boolean)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_current uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
begin
  if not private.own_sessions_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
    select s.id, s.created_at, coalesce((s.refreshed_at at time zone 'utc'), s.updated_at, s.created_at),
           left(s.user_agent, 200), host(s.ip), s.aal::text, s.id = v_current
    from auth.sessions s
    where s.user_id = (select auth.uid())
      and (s.not_after is null or s.not_after > now())
    order by (s.id = v_current) desc, coalesce((s.refreshed_at at time zone 'utc'), s.updated_at, s.created_at) desc
    limit 50;
end;
$$;
revoke all on function public.list_my_sessions() from public, anon;
grant execute on function public.list_my_sessions() to authenticated;

-- Closes one of the caller's other sessions. The current one is closed with "Salir".
create or replace function public.revoke_my_session(p_session_id uuid, p_ip inet)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_current uuid := nullif((select auth.jwt()) ->> 'session_id', '')::uuid;
  v_deleted uuid;
begin
  if not private.own_sessions_allowed() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_session_id is null or p_session_id = v_current then
    return false;
  end if;
  delete from auth.sessions s
  where s.id = p_session_id and s.user_id = (select auth.uid())
  returning s.id into v_deleted;
  if v_deleted is null then
    return false;
  end if;
  perform private.write_audit(null, 'auth.session_revoked', 'user', (select auth.uid())::text,
    '{}'::jsonb, p_ip, (select auth.uid()));
  return true;
end;
$$;
revoke all on function public.revoke_my_session(uuid, inet) from public, anon;
grant execute on function public.revoke_my_session(uuid, inet) to authenticated;

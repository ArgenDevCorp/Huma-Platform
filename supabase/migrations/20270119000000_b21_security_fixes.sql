-- B21 security review fixes.
--
-- 1. Session liveness (medium): revoking a session (runbook `--revoke-sessions`, "Mi cuenta",
--    Supabase sign-out) deletes its auth.sessions row, but the access token stays valid for up
--    to an hour and the Data API kept answering with it. private.session_alive() now gates
--    is_member, has_role, can_access, can_view_people, shares_org, current_employee and the own
--    session RPCs. A JWT without session_id (only mintable with the JWT secret: scripts, tests)
--    counts as alive. Each redefinition starts from the latest version by timestamp in develop:
--    20270111010100_sso_policy.sql (has_role, can_access, can_view_people, shares_org,
--    current_employee), 20261204000100_auth_tenancy.sql (is_member),
--    20270111000100_auth_sessions.sql (own_sessions_allowed).
-- 2. sso_record_login (high, defense in depth): the newest identity of the user (by last use,
--    greatest of last_sign_in_at / updated_at, since GoTrue only bumps updated_at on a repeat
--    login) must belong to the provider being recorded and have been used for this session. An
--    edited authorize URL (provider=google on a "Continuar con Microsoft" flow) can no longer
--    record old Entra claims. Starts from 20270111010100_sso_policy.sql.
-- 3. Holiday / labor-agreement-day policies (low): the four is_member policies get the SSO gate
--    through private.is_member_gated (same exemption as has_role: owners).
-- 4. save_sso_connection / disable_sso_connection (low): lock the organizations row first, so
--    they serialize with set_sso_enforcement (write skew that left SSO in force without an
--    active connection). The audit rows now carry what changed (before / after identifiers and
--    status); sso.connection_activated carries the activated identifiers.
-- 5. Retention (low): sso_purge_stale also drops links and proofs of users who no longer have a
--    membership row nor a live portal account in the organization (suspended members keep them,
--    so the subject binding survives a reactivation).
-- 6. Backfill for decision 21 bis (identity acknowledgement, src/server/auth/identity-claims.ts):
--    provider identities that exist when this migration runs count as reviewed, so the new
--    "unreviewed link" check does not reset every account that linked Google / Microsoft before.

-- ---------------------------------------------------------------------------
-- 1. Session liveness
-- ---------------------------------------------------------------------------
create or replace function private.session_alive()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    -- No session_id: not a GoTrue user token (only the JWT secret mints these).
    when coalesce((select auth.jwt()) ->> 'session_id', '') = '' then true
    when ((select auth.jwt()) ->> 'session_id')
         !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then false
    else exists (
      select 1 from auth.sessions s
      where s.id = ((select auth.jwt()) ->> 'session_id')::uuid
        and s.user_id = (select auth.uid())
        and (s.not_after is null or s.not_after > now())
    )
  end;
$$;
revoke all on function private.session_alive() from public, anon;
grant execute on function private.session_alive() to authenticated, service_role;

create or replace function private.is_member(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org and m.user_id = (select auth.uid()) and m.status = 'active'
  ) and private.session_alive();
$$;

create or replace function private.has_role(org uuid, roles public.member_role[])
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org and m.user_id = (select auth.uid())
      and m.status = 'active' and m.role = any (roles)
      and (m.role not in ('owner', 'admin') or private.mfa_satisfied(org))
      and (m.role = 'owner' or private.sso_satisfied(org))
  ) and private.session_alive();
$$;

create or replace function private.can_access(org uuid, module public.app_module, level public.access_level)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    left join public.module_permissions p on p.membership_id = m.id and p.module = can_access.module
    where m.organization_id = org and m.user_id = (select auth.uid()) and m.status = 'active'
      and (
        (m.role in ('owner', 'admin') and private.mfa_satisfied(org))
        or (m.role not in ('owner', 'admin') and coalesce(p.access, 'none'::public.access_level) >= level)
      )
      and (m.role = 'owner' or private.sso_satisfied(org))
  ) and private.session_alive();
$$;

create or replace function private.can_view_people(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org and m.user_id = (select auth.uid()) and m.status = 'active'
      and (
        (m.role in ('owner', 'admin') and private.mfa_satisfied(org))
        or (m.role not in ('owner', 'admin') and exists (
          select 1 from public.module_permissions p
          where p.membership_id = m.id
            and p.module in ('home', 'payroll', 'records', 'onboarding', 'offboarding', 'calendar',
                             'analytics', 'surveys', 'documents', 'templates', 'absences', 'payslips')
            and p.access >= 'view'
        ))
      )
      and (m.role = 'owner' or private.sso_satisfied(org))
  ) and private.session_alive();
$$;

create or replace function private.shares_org(other uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1
    from public.memberships mine
    join public.memberships theirs on theirs.organization_id = mine.organization_id
    where mine.user_id = (select auth.uid()) and mine.status = 'active'
      and theirs.user_id = other and theirs.status = 'active'
      and (mine.role = 'owner' or private.sso_satisfied(mine.organization_id))
  ) and private.session_alive();
$$;

create or replace function private.current_employee(p_org uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select a.employee_id
  from public.employee_accounts a
  join public.employees e on e.organization_id = a.organization_id and e.id = a.employee_id
  where p_org is not null and a.organization_id = p_org and a.user_id = (select auth.uid())
    and a.revoked_at is null and e.stage <> 'exited'
    and (e.exit_date is null or e.exit_date >= private.org_today(p_org))
    and private.sso_satisfied(p_org)
    and private.session_alive()
  limit 1;
$$;

-- A revoked token can no longer list or close the user's other sessions.
create or replace function private.own_sessions_allowed()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select (select auth.uid()) is not null
    and private.session_alive()
    and (private.session_aal() = 'aal2'
         or not exists (select 1 from auth.mfa_factors f
                        where f.user_id = (select auth.uid()) and f.status = 'verified'
                          and f.factor_type = 'totp'));
$$;

-- ---------------------------------------------------------------------------
-- 3. Holiday and labor-agreement-day policies behind the SSO gate
-- ---------------------------------------------------------------------------

-- Active member whose session is alive and, unless owner, satisfies the SSO requirement (no MFA
-- gate: is_member never had one, these tables are calendar data for every member).
create or replace function private.is_member_gated(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org and m.user_id = (select auth.uid()) and m.status = 'active'
      and (m.role = 'owner' or private.sso_satisfied(org))
  ) and private.session_alive();
$$;
revoke all on function private.is_member_gated(uuid) from public, anon;
grant execute on function private.is_member_gated(uuid) to authenticated, service_role;

drop policy org_time_off_settings_select on public.org_time_off_settings;
create policy org_time_off_settings_select on public.org_time_off_settings for select to authenticated
  using ((select private.is_member_gated(organization_id)));
drop policy org_holidays_select on public.org_holidays;
create policy org_holidays_select on public.org_holidays for select to authenticated
  using ((select private.is_member_gated(organization_id)));
drop policy org_holiday_overrides_select on public.org_holiday_overrides;
create policy org_holiday_overrides_select on public.org_holiday_overrides for select to authenticated
  using ((select private.is_member_gated(organization_id)));
drop policy labor_agreement_days_select on public.labor_agreement_days;
create policy labor_agreement_days_select on public.labor_agreement_days for select to authenticated
  using ((select private.is_member_gated(organization_id)));

-- ---------------------------------------------------------------------------
-- 4. SSO connection RPCs: organization lock first, audit with what changed
-- ---------------------------------------------------------------------------
create or replace function public.save_sso_connection(
  p_org uuid,
  p_provider public.sso_provider,
  p_google_domains text[],
  p_microsoft_tenant uuid,
  p_ip inet
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_domains text[];
  v_conn public.org_sso_connections;
  v_before jsonb;
  v_changed boolean;
begin
  if p_org is null or not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.require_sso_owner(p_org);
  if p_provider is null then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;
  -- Same lock as set_sso_enforcement: the requirement cannot change under this edit.
  perform 1 from public.organizations o where o.id = p_org for update;
  if exists (select 1 from public.organizations o where o.id = p_org and o.sso_required_at is not null) then
    raise exception 'sso_enforced_locked' using errcode = 'P0001';
  end if;
  if p_provider = 'google' then
    select array_agg(distinct lower(trim(d)) order by lower(trim(d))) into v_domains
    from unnest(coalesce(p_google_domains, '{}'::text[])) as d where trim(d) <> '';
    if v_domains is null or cardinality(v_domains) not between 1 and 10
       or exists (select 1 from unnest(v_domains) d where d !~ '^[a-z0-9-]+(\.[a-z0-9-]+)+$' or length(d) > 253)
       or p_microsoft_tenant is not null then
      raise exception 'invalid_domains' using errcode = 'P0001';
    end if;
  else
    if p_microsoft_tenant is null or p_google_domains is not null then
      raise exception 'invalid_tenant' using errcode = 'P0001';
    end if;
  end if;

  select * into v_conn from public.org_sso_connections c
  where c.organization_id = p_org and c.provider = p_provider for update;
  if not found then
    v_before := null;
    insert into public.org_sso_connections (organization_id, provider, google_hosted_domains,
      microsoft_tenant_id, created_by)
    values (p_org, p_provider, v_domains, p_microsoft_tenant, (select auth.uid()))
    returning * into v_conn;
    v_changed := true;
  else
    v_before := jsonb_build_object('google_domains', v_conn.google_hosted_domains,
      'microsoft_tenant', v_conn.microsoft_tenant_id, 'status', v_conn.status);
    v_changed := v_conn.google_hosted_domains is distinct from v_domains
      or v_conn.microsoft_tenant_id is distinct from p_microsoft_tenant;
    if v_changed or v_conn.status = 'disabled' then
      delete from public.user_sso_identities i where i.organization_id = p_org and i.connection_id = v_conn.id;
      delete from public.auth_session_sso s where s.organization_id = p_org and s.connection_id = v_conn.id;
      update public.org_sso_connections c
      set google_hosted_domains = v_domains, microsoft_tenant_id = p_microsoft_tenant,
          status = 'pending', activated_by = null, activated_at = null,
          disabled_by = null, disabled_at = null
      where c.id = v_conn.id
      returning * into v_conn;
      v_changed := true;
    end if;
  end if;
  if v_changed then
    -- Organization configuration, not personal data: kept so an incident can be reconstructed.
    perform private.write_audit(p_org, 'sso.connection_saved', 'sso_connection', v_conn.id::text,
      jsonb_build_object('provider', p_provider, 'before', v_before,
        'after', jsonb_build_object('google_domains', v_conn.google_hosted_domains,
          'microsoft_tenant', v_conn.microsoft_tenant_id, 'status', v_conn.status)), p_ip);
  end if;
  return v_conn.id;
end;
$$;

create or replace function public.disable_sso_connection(p_org uuid, p_provider public.sso_provider, p_ip inet)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_conn public.org_sso_connections;
begin
  if p_org is null or not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.require_sso_owner(p_org);
  -- Two concurrent disables (or a disable and set_sso_enforcement) serialize here, so the
  -- last-active check below sees the other's result.
  perform 1 from public.organizations o where o.id = p_org for update;
  select * into v_conn from public.org_sso_connections c
  where c.organization_id = p_org and c.provider = p_provider for update;
  if not found or v_conn.status = 'disabled' then
    return false;
  end if;
  if v_conn.status = 'active'
     and exists (select 1 from public.organizations o where o.id = p_org and o.sso_required_at is not null)
     and not exists (select 1 from public.org_sso_connections c
                     where c.organization_id = p_org and c.status = 'active' and c.id <> v_conn.id) then
    raise exception 'last_active_connection' using errcode = 'P0001';
  end if;
  update public.org_sso_connections c
  set status = 'disabled', disabled_by = (select auth.uid()), disabled_at = now()
  where c.id = v_conn.id;
  perform private.write_audit(p_org, 'sso.connection_disabled', 'sso_connection', v_conn.id::text,
    jsonb_build_object('provider', p_provider, 'before', jsonb_build_object(
      'google_domains', v_conn.google_hosted_domains, 'microsoft_tenant', v_conn.microsoft_tenant_id,
      'status', v_conn.status)), p_ip);
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. sso_record_login bound to the identity used for the session
-- ---------------------------------------------------------------------------
create or replace function public.sso_record_login(
  p_session_id uuid,
  p_user_id uuid,
  p_provider public.sso_provider,
  p_subject text,
  p_tenant text,
  p_email text,
  p_email_verified boolean,
  p_ip inet
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r record;
  v_conn public.org_sso_connections;
  v_reason text;
  v_identity public.user_sso_identities;
  v_tenant_ok boolean;
  v_satisfied jsonb := '[]'::jsonb;
  v_rejected jsonb := '[]'::jsonb;
  v_session_created timestamptz;
  v_last_provider text;
  v_last_used timestamptz;
begin
  if p_session_id is null or p_user_id is null or p_provider is null
     or p_subject is null or length(p_subject) not between 1 and 255
     or p_tenant is null or length(p_tenant) not between 1 and 255 then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;
  select s.created_at into v_session_created from auth.sessions s
  where s.id = p_session_id and s.user_id = p_user_id
    and s.created_at > now() - interval '10 minutes';
  if not found then
    raise exception 'session_invalid' using errcode = 'P0001';
  end if;
  if not exists (select 1 from auth.mfa_amr_claims a
                 where a.session_id = p_session_id and a.authentication_method = 'oauth') then
    raise exception 'session_not_oauth' using errcode = 'P0001';
  end if;
  -- The identity used for this session is the one used last (GoTrue bumps updated_at on a
  -- repeat login, both columns on a new link). It must be of this provider and recent: an
  -- authorize URL edited to another provider leaves the old identity of this one behind.
  select i.provider, greatest(i.last_sign_in_at, i.updated_at, i.created_at)
  into v_last_provider, v_last_used
  from auth.identities i
  where i.user_id = p_user_id
  order by greatest(i.last_sign_in_at, i.updated_at, i.created_at) desc nulls last
  limit 1;
  if v_last_provider is distinct from (case p_provider when 'google' then 'google' else 'azure' end)
     or v_last_used is null or v_last_used < v_session_created - interval '5 minutes' then
    raise exception 'identity_mismatch' using errcode = 'P0001';
  end if;

  for r in
    select m.organization_id, m.role::text as role from public.memberships m
    where m.user_id = p_user_id and m.status = 'active'
    union
    select a.organization_id, 'employee' from public.employee_accounts a
    where a.user_id = p_user_id and a.revoked_at is null
      and not exists (select 1 from public.memberships m2
                      where m2.organization_id = a.organization_id and m2.user_id = p_user_id
                        and m2.status = 'active')
  loop
    select * into v_conn from public.org_sso_connections c
    where c.organization_id = r.organization_id and c.provider = p_provider
      and c.status in ('pending', 'active');
    if not found then
      continue;
    end if;
    v_reason := null;
    if not coalesce(p_email_verified, false) then
      v_reason := 'email_unverified';
    else
      if p_provider = 'google' then
        v_tenant_ok := lower(p_tenant) = any (v_conn.google_hosted_domains);
      else
        v_tenant_ok := p_tenant ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
          and p_tenant::uuid = v_conn.microsoft_tenant_id;
      end if;
      if not v_tenant_ok then
        v_reason := 'tenant_mismatch';
      end if;
    end if;

    if v_reason is null then
      select * into v_identity from public.user_sso_identities i
      where i.connection_id = v_conn.id and i.user_id = p_user_id;
      if found then
        if v_identity.subject <> p_subject then
          v_reason := 'subject_mismatch';
        else
          update public.user_sso_identities set last_verified_at = now(), tenant = p_tenant
          where id = v_identity.id;
        end if;
      elsif exists (select 1 from public.user_sso_identities i
                    where i.connection_id = v_conn.id and i.subject = p_subject) then
        v_reason := 'subject_mismatch';
      else
        insert into public.user_sso_identities (organization_id, connection_id, user_id, provider, subject, tenant)
        values (r.organization_id, v_conn.id, p_user_id, p_provider, p_subject, p_tenant);
      end if;
    end if;

    if v_reason is not null then
      v_rejected := v_rejected || jsonb_build_object('organizationId', r.organization_id, 'reason', v_reason);
      perform private.write_audit(r.organization_id, 'sso.login_rejected', 'user', p_user_id::text,
        jsonb_build_object('reason', v_reason, 'provider', p_provider), p_ip, p_user_id);
      continue;
    end if;

    insert into public.auth_session_sso (session_id, organization_id, user_id, connection_id, verified_at)
    values (p_session_id, r.organization_id, p_user_id, v_conn.id, now())
    on conflict (session_id, organization_id)
      do update set connection_id = excluded.connection_id, verified_at = excluded.verified_at,
                    user_id = excluded.user_id;
    if v_conn.status = 'pending' and r.role in ('owner', 'admin') then
      update public.org_sso_connections c
      set status = 'active', activated_by = p_user_id, activated_at = now()
      where c.id = v_conn.id;
      perform private.write_audit(r.organization_id, 'sso.connection_activated', 'sso_connection',
        v_conn.id::text, jsonb_build_object('provider', p_provider,
          'google_domains', v_conn.google_hosted_domains,
          'microsoft_tenant', v_conn.microsoft_tenant_id), p_ip, p_user_id);
    end if;
    perform private.write_audit(r.organization_id, 'sso.login', 'user', p_user_id::text,
      jsonb_build_object('provider', p_provider), p_ip, p_user_id);
    v_satisfied := v_satisfied || to_jsonb(r.organization_id);
  end loop;
  return jsonb_build_object('satisfied', v_satisfied, 'rejected', v_rejected);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. Retention: links of people who left the organization
-- ---------------------------------------------------------------------------
create or replace function public.sso_purge_stale()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count integer;
  v_links integer;
begin
  delete from public.auth_session_sso s
  where s.verified_at < now() - interval '30 days'
     or not exists (select 1 from auth.sessions a where a.id = s.session_id)
     or (not exists (select 1 from public.memberships m
                     where m.organization_id = s.organization_id and m.user_id = s.user_id)
         and not exists (select 1 from public.employee_accounts a
                         where a.organization_id = s.organization_id and a.user_id = s.user_id
                           and a.revoked_at is null));
  get diagnostics v_count = row_count;
  -- No membership row (suspended ones keep it) and no live portal account: the IdP subject of
  -- someone who left has no purpose anymore (Ley 25.326 art. 4 inc. 7).
  delete from public.user_sso_identities i
  where not exists (select 1 from public.memberships m
                    where m.organization_id = i.organization_id and m.user_id = i.user_id)
    and not exists (select 1 from public.employee_accounts a
                    where a.organization_id = i.organization_id and a.user_id = i.user_id
                      and a.revoked_at is null);
  get diagnostics v_links = row_count;
  return v_count + v_links;
end;
$$;

-- ---------------------------------------------------------------------------
-- 6. Backfill: provider identities linked before this migration count as reviewed
-- ---------------------------------------------------------------------------
update auth.users u
set raw_app_meta_data = coalesce(u.raw_app_meta_data, '{}'::jsonb)
  || jsonb_build_object('huma_identities_acked', (
       select jsonb_agg(i.id::text order by i.created_at)
       from auth.identities i
       where i.user_id = u.id and i.provider not in ('email', 'phone')))
where exists (select 1 from auth.identities i
              where i.user_id = u.id and i.provider not in ('email', 'phone'));

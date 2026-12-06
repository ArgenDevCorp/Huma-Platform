-- B21 part C (T8): per-organization SSO policy (decisions 23 to 31).
--
-- * org_sso_connections: one Google (hd domains) or Microsoft (tenant id) connection per
--   organization, pending until an owner/admin completes a matching test sign-in.
-- * user_sso_identities: stable link (Google sub, Microsoft oid) per connection; no select
--   policy (data minimization, decision 8 bis).
-- * auth_session_sso: which session (auth.jwt() ->> 'session_id') proved SSO for which
--   organization, written only by sso_record_login (service_role) from the OAuth callback.
-- * organizations.sso_required_at / sso_session_max_hours: the requirement (7-day grace or now)
--   and the maximum age of an SSO proof (no SLO in Supabase).
-- * private.sso_satisfied(org) gates has_role, can_access, can_view_people, shares_org and
--   current_employee (portal, no owner exemption). Owners are exempt elsewhere (break-glass).
--
-- Ordering rule (docs/plan/README.md): each redefinition starts from the latest version by
-- timestamp in develop: has_role / can_access / set_mfa_enforcement from 20261213000000_mfa.sql,
-- can_view_people from 20270102000100_payslips.sql (keeps 'absences' and 'payslips'),
-- shares_org from 20261204000100_auth_tenancy.sql, current_employee from
-- 20270101000100_employee_portal.sql. While no organization sets sso_required_at,
-- sso_satisfied is true and nothing changes.

-- ---------------------------------------------------------------------------
-- Columns and tables
-- ---------------------------------------------------------------------------
alter table public.organizations
  add column sso_required_at timestamptz,
  add column sso_session_max_hours smallint not null default 12
    check (sso_session_max_hours between 1 and 168);

create table public.org_sso_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  provider public.sso_provider not null,
  status public.sso_connection_status not null default 'pending',
  google_hosted_domains text[],
  microsoft_tenant_id uuid,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  activated_by uuid references auth.users (id) on delete set null,
  activated_at timestamptz,
  disabled_by uuid references auth.users (id) on delete set null,
  disabled_at timestamptz,
  updated_at timestamptz not null default now(),
  unique (organization_id, provider),
  unique (organization_id, id),
  check (
    (provider = 'google' and google_hosted_domains is not null and microsoft_tenant_id is null
      and cardinality(google_hosted_domains) between 1 and 10)
    or (provider = 'microsoft' and microsoft_tenant_id is not null and google_hosted_domains is null)
  )
);
create index org_sso_connections_created_by_idx on public.org_sso_connections (created_by);
create index org_sso_connections_activated_by_idx on public.org_sso_connections (activated_by);
create index org_sso_connections_disabled_by_idx on public.org_sso_connections (disabled_by);

create table public.user_sso_identities (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  connection_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  provider public.sso_provider not null,
  subject text not null check (length(subject) between 1 and 255),
  tenant text not null check (length(tenant) between 1 and 255),
  first_verified_at timestamptz not null default now(),
  last_verified_at timestamptz not null default now(),
  unique (connection_id, user_id),
  unique (connection_id, subject),
  foreign key (organization_id, connection_id)
    references public.org_sso_connections (organization_id, id) on delete cascade
);
create index user_sso_identities_user_idx on public.user_sso_identities (user_id);
create index user_sso_identities_org_idx on public.user_sso_identities (organization_id, user_id);

create table public.auth_session_sso (
  session_id uuid not null,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  connection_id uuid not null,
  verified_at timestamptz not null default now(),
  primary key (session_id, organization_id),
  foreign key (organization_id, connection_id)
    references public.org_sso_connections (organization_id, id) on delete cascade
);
create index auth_session_sso_user_idx on public.auth_session_sso (user_id);
create index auth_session_sso_conn_idx on public.auth_session_sso (organization_id, connection_id);

alter table public.org_sso_connections enable row level security;
alter table public.org_sso_connections force row level security;
alter table public.user_sso_identities enable row level security;
alter table public.user_sso_identities force row level security;
alter table public.auth_session_sso enable row level security;
alter table public.auth_session_sso force row level security;

create trigger org_sso_connections_updated_at before update on public.org_sso_connections
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- The gate
-- ---------------------------------------------------------------------------

-- True when the organization does not require SSO yet (null or in the grace period), or the
-- current session proved SSO for it within sso_session_max_hours, through a connection that is
-- still active, and the session still exists (revoking it cuts access at once, also through
-- the Data API). The case keeps the registry lookup off for organizations without requirement.
create or replace function private.sso_satisfied(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when not exists (
      select 1 from public.organizations o
      where o.id = org and o.sso_required_at is not null and o.sso_required_at <= now()
    ) then true
    else exists (
      select 1
      from public.auth_session_sso s
      join public.organizations o on o.id = s.organization_id
      join public.org_sso_connections c
        on c.organization_id = s.organization_id and c.id = s.connection_id and c.status = 'active'
      join auth.sessions a on a.id = s.session_id and a.user_id = s.user_id
      where s.organization_id = org
        and s.user_id = (select auth.uid())
        and s.session_id = nullif((select auth.jwt()) ->> 'session_id', '')::uuid
        and s.verified_at > now() - make_interval(hours => o.sso_session_max_hours)
    )
  end;
$$;
revoke all on function private.sso_satisfied(uuid) from public, anon;
grant execute on function private.sso_satisfied(uuid) to authenticated, service_role;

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
  );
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
  );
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
  );
$$;

-- Names of colleagues (profiles_select): the own membership counts only with SSO (or owner).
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
  );
$$;

-- B14 portal: employees of an organization with SSO required also sign in through SSO
-- (no owner-like exemption).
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
  limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Read policy
-- ---------------------------------------------------------------------------
create policy org_sso_connections_select on public.org_sso_connections for select to authenticated
  using (private.has_role(organization_id, array['owner', 'admin']::public.member_role[]));
grant select on public.org_sso_connections to authenticated;
-- user_sso_identities and auth_session_sso: no policies (only security definer functions).

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------

-- Status of the caller in one organization (member or portal account), for the server step
-- and the login screen. Like mfa_requirement it does not go through the gate (the login needs
-- it), so the parameter is not named p_org.
create or replace function public.sso_requirement(p_organization_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_role text;
  o public.organizations;
begin
  if p_organization_id is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select m.role::text into v_role from public.memberships m
  where m.organization_id = p_organization_id and m.user_id = (select auth.uid()) and m.status = 'active';
  if v_role is null then
    if not exists (select 1 from public.employee_accounts a
                   where a.organization_id = p_organization_id and a.user_id = (select auth.uid())
                     and a.revoked_at is null) then
      raise exception 'forbidden' using errcode = '42501';
    end if;
    v_role := 'employee';
  end if;
  select * into o from public.organizations g where g.id = p_organization_id;
  return jsonb_build_object(
    'role', v_role,
    'required', o.sso_required_at is not null and v_role <> 'owner',
    'in_force', o.sso_required_at is not null and o.sso_required_at <= now() and v_role <> 'owner',
    'required_at', o.sso_required_at,
    'satisfied', v_role = 'owner' or private.sso_satisfied(p_organization_id),
    'providers', coalesce((select jsonb_agg(c.provider order by c.provider)
                           from public.org_sso_connections c
                           where c.organization_id = p_organization_id and c.status = 'active'), '[]'::jsonb),
    'session_max_hours', o.sso_session_max_hours
  );
end;
$$;
revoke all on function public.sso_requirement(uuid) from public, anon;
grant execute on function public.sso_requirement(uuid) to authenticated, service_role;

create or replace function private.require_sso_owner(p_org uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_org is null or not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if private.session_aal() <> 'aal2' then
    raise exception 'mfa required' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.require_sso_owner(uuid) from public, anon;
grant execute on function private.require_sso_owner(uuid) to authenticated, service_role;

-- Creates or edits the connection of a provider (owner, aal2). Editing the identifiers sends
-- it back to pending and drops its links and registry rows. Locked while SSO is required.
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
  v_changed boolean;
begin
  if p_org is null or not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.require_sso_owner(p_org);
  if p_provider is null then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;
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
    insert into public.org_sso_connections (organization_id, provider, google_hosted_domains,
      microsoft_tenant_id, created_by)
    values (p_org, p_provider, v_domains, p_microsoft_tenant, (select auth.uid()))
    returning * into v_conn;
    v_changed := true;
  else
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
    perform private.write_audit(p_org, 'sso.connection_saved', 'sso_connection', v_conn.id::text,
      jsonb_build_object('provider', p_provider), p_ip);
  end if;
  return v_conn.id;
end;
$$;
revoke all on function public.save_sso_connection(uuid, public.sso_provider, text[], uuid, inet) from public, anon;
grant execute on function public.save_sso_connection(uuid, public.sso_provider, text[], uuid, inet) to authenticated;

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
    jsonb_build_object('provider', p_provider), p_ip);
  return true;
end;
$$;
revoke all on function public.disable_sso_connection(uuid, public.sso_provider, inet) from public, anon;
grant execute on function public.disable_sso_connection(uuid, public.sso_provider, inet) to authenticated;

-- Turns the requirement on (7-day grace, or now) or off, and sets the maximum session age.
-- Requires an active connection and the MFA requirement (decision 25: the exempt owner is
-- never only a password).
create or replace function public.set_sso_enforcement(
  p_org uuid,
  p_enabled boolean,
  p_immediate boolean,
  p_session_max_hours integer,
  p_ip inet
)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.organizations;
  v_next timestamptz;
  v_hours smallint;
begin
  if p_org is null or not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform private.require_sso_owner(p_org);
  if p_enabled is null or (p_session_max_hours is not null and p_session_max_hours not between 1 and 168) then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;
  select * into o from public.organizations g where g.id = p_org for update;
  v_hours := coalesce(p_session_max_hours, o.sso_session_max_hours);
  if p_enabled then
    if not exists (select 1 from public.org_sso_connections c where c.organization_id = p_org and c.status = 'active') then
      raise exception 'no_active_connection' using errcode = 'P0001';
    end if;
    if o.mfa_enforced_at is null then
      raise exception 'mfa_enforcement_required' using errcode = 'P0001';
    end if;
    if coalesce(p_immediate, false) then
      v_next := least(coalesce(o.sso_required_at, now()), now());
    else
      v_next := coalesce(o.sso_required_at, now() + interval '7 days');
    end if;
  else
    v_next := null;
  end if;
  if v_next is distinct from o.sso_required_at or v_hours is distinct from o.sso_session_max_hours then
    update public.organizations set sso_required_at = v_next, sso_session_max_hours = v_hours where id = p_org;
    perform private.write_audit(p_org,
      case when v_next is null then 'sso.enforcement_disabled' else 'sso.enforcement_enabled' end,
      'organization', p_org::text,
      jsonb_build_object('sso_required_at', v_next, 'session_max_hours', v_hours), p_ip);
  end if;
  return v_next;
end;
$$;
revoke all on function public.set_sso_enforcement(uuid, boolean, boolean, integer, inet) from public, anon;
grant execute on function public.set_sso_enforcement(uuid, boolean, boolean, integer, inet) to authenticated;

-- Same as 20261213000000_mfa.sql, plus: cannot turn MFA off while SSO is required.
create or replace function public.set_mfa_enforcement(p_org uuid, p_enabled boolean)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_current timestamptz;
  v_sso timestamptz;
  v_next timestamptz;
begin
  if p_org is null or not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'invalid arguments' using errcode = '22023';
  end if;
  if private.session_aal() <> 'aal2' then
    raise exception 'mfa required' using errcode = '42501';
  end if;

  select o.mfa_enforced_at, o.sso_required_at into v_current, v_sso
  from public.organizations o where o.id = p_org for update;

  if not p_enabled and v_sso is not null then
    raise exception 'sso_enforced' using errcode = 'P0001';
  end if;

  if p_enabled then
    v_next := coalesce(v_current, now() + interval '7 days');
  else
    v_next := null;
  end if;

  if v_next is distinct from v_current then
    update public.organizations set mfa_enforced_at = v_next where id = p_org;
    perform private.write_audit(
      p_org,
      case when p_enabled then 'mfa.enforcement_enabled' else 'mfa.enforcement_disabled' end,
      'organization', p_org::text,
      jsonb_build_object('mfa_enforced_at', v_next)
    );
  end if;
  return v_next;
end;
$$;

-- Owner/admin: forget the link (and registry rows) of one member in this organization, for
-- example after a rehire with a new IdP account.
create or replace function public.reset_sso_identity(p_org uuid, p_user_id uuid, p_ip inet)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_user_id is null then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;
  delete from public.user_sso_identities i where i.organization_id = p_org and i.user_id = p_user_id;
  get diagnostics v_count = row_count;
  delete from public.auth_session_sso s where s.organization_id = p_org and s.user_id = p_user_id;
  perform private.write_audit(p_org, 'sso.identity_reset', 'user', p_user_id::text,
    jsonb_build_object('links', v_count), p_ip);
  return v_count;
end;
$$;
revoke all on function public.reset_sso_identity(uuid, uuid, inet) from public, anon;
grant execute on function public.reset_sso_identity(uuid, uuid, inet) to authenticated;

-- Owner/admin: readiness per active member before requiring SSO (decision 31). Never the
-- subject; only "linked yes/no" and the last SSO sign-in.
create or replace function public.sso_readiness(p_org uuid)
returns table (
  user_id uuid,
  first_name text,
  last_name text,
  email text,
  role public.member_role,
  domain_matches boolean,
  linked boolean,
  last_verified_at timestamptz
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_domains text[];
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select c.google_hosted_domains into v_domains from public.org_sso_connections c
  where c.organization_id = p_org and c.provider = 'google' and c.status <> 'disabled';
  return query
    select m.user_id, p.first_name, p.last_name, u.email::text, m.role,
           case when v_domains is null then null
                else lower(split_part(u.email::text, '@', 2)) = any (v_domains) end,
           exists (select 1 from public.user_sso_identities i
                   where i.organization_id = p_org and i.user_id = m.user_id),
           (select max(i.last_verified_at) from public.user_sso_identities i
            where i.organization_id = p_org and i.user_id = m.user_id)
    from public.memberships m
    join auth.users u on u.id = m.user_id
    left join public.profiles p on p.user_id = m.user_id
    where m.organization_id = p_org and m.status = 'active'
    order by (m.role = 'owner'), p.last_name nulls last, p.first_name nulls last;
end;
$$;
revoke all on function public.sso_readiness(uuid) from public, anon;
grant execute on function public.sso_readiness(uuid) to authenticated;

-- Called by the OAuth callback (service_role) after reading the provider claims with the
-- secret key. Defends in depth: the session must exist for that user, be younger than 10
-- minutes and come from OAuth (auth.mfa_amr_claims), so a password session can never be
-- registered as SSO. Audits rejections only in organizations with a connection of that
-- provider, with reason and provider only (never tenant, subject or email).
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
begin
  if p_session_id is null or p_user_id is null or p_provider is null
     or p_subject is null or length(p_subject) not between 1 and 255
     or p_tenant is null or length(p_tenant) not between 1 and 255 then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;
  if not exists (select 1 from auth.sessions s
                 where s.id = p_session_id and s.user_id = p_user_id
                   and s.created_at > now() - interval '10 minutes') then
    raise exception 'session_invalid' using errcode = 'P0001';
  end if;
  if not exists (select 1 from auth.mfa_amr_claims a
                 where a.session_id = p_session_id and a.authentication_method = 'oauth') then
    raise exception 'session_not_oauth' using errcode = 'P0001';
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
        v_conn.id::text, jsonb_build_object('provider', p_provider), p_ip, p_user_id);
    end if;
    perform private.write_audit(r.organization_id, 'sso.login', 'user', p_user_id::text,
      jsonb_build_object('provider', p_provider), p_ip, p_user_id);
    v_satisfied := v_satisfied || to_jsonb(r.organization_id);
  end loop;
  return jsonb_build_object('satisfied', v_satisfied, 'rejected', v_rejected);
end;
$$;
revoke all on function public.sso_record_login(uuid, uuid, public.sso_provider, text, text, text, boolean, inet)
  from public, anon, authenticated;
grant execute on function public.sso_record_login(uuid, uuid, public.sso_provider, text, text, text, boolean, inet)
  to service_role;

-- Daily job: registry rows of sessions that no longer exist or older than 30 days.
create or replace function public.sso_purge_stale()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from public.auth_session_sso s
  where s.verified_at < now() - interval '30 days'
     or not exists (select 1 from auth.sessions a where a.id = s.session_id);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.sso_purge_stale() from public, anon, authenticated;
grant execute on function public.sso_purge_stale() to service_role;

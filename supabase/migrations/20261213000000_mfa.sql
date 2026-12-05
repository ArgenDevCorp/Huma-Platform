-- B10 A4: MFA (TOTP) for owners and admins.
--
-- organizations.mfa_enforced_at is the moment from which owners and admins of the
-- organization must use an aal2 session (null = not enforced, the default). Turning the
-- requirement on stores now() + 7 days: that is the grace period to enroll a factor.
--
-- Enforcement in the database: private.can_access and private.has_role stop counting an
-- owner/admin membership while the session is not aal2 and the requirement is in force.
-- has_role is gated too (not only can_access) because it guards the admin RPCs,
-- invitations and the audit log. is_member is not gated: the login needs to read the
-- user's own memberships before the second step.

alter table public.organizations
  add column mfa_enforced_at timestamptz;

comment on column public.organizations.mfa_enforced_at is
  'From this moment owners and admins need an aal2 (MFA) session. Null = not enforced.';

-- Current session assurance level from the JWT (missing claim counts as aal1).
create or replace function private.session_aal()
returns text
language sql stable set search_path = ''
as $$
  select coalesce(nullif((select auth.jwt()) ->> 'aal', ''), 'aal1');
$$;

-- True when the organization does not (yet) require MFA, or the session is aal2.
create or replace function private.mfa_satisfied(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.session_aal() = 'aal2'
    or not exists (
      select 1 from public.organizations o
      where o.id = org and o.mfa_enforced_at is not null and o.mfa_enforced_at <= now()
    );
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
  );
$$;

-- An owner/admin without the required aal2 gets no access at all (it does not fall back
-- to module_permissions).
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
  );
$$;

-- Same gate for the people-reading helper behind the employees/departments/locations
-- policies (it checks owner/admin inline instead of calling can_access).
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
                             'analytics', 'surveys', 'documents', 'templates')
            and p.access >= 'view'
        ))
      )
  );
$$;

revoke all on function private.session_aal() from public, anon;
revoke all on function private.mfa_satisfied(uuid) from public, anon;
grant execute on function private.session_aal() to authenticated, service_role;
grant execute on function private.mfa_satisfied(uuid) to authenticated, service_role;

-- MFA status of the caller in one organization, for the server middleware and the UI.
-- It reports on the caller only, so it checks plain membership (is_member) instead of
-- has_role: an admin blocked by the requirement must still be able to read it. The
-- parameter is not named p_org on purpose (that name marks permission-gated RPCs).
create or replace function public.mfa_requirement(p_organization_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_organization_id is null or not private.is_member(p_organization_id) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object(
    'role', m.role,
    'enforced_at', o.mfa_enforced_at,
    'required', m.role in ('owner', 'admin') and o.mfa_enforced_at is not null,
    'in_force', m.role in ('owner', 'admin') and o.mfa_enforced_at is not null and o.mfa_enforced_at <= now(),
    'aal', private.session_aal(),
    'satisfied', m.role not in ('owner', 'admin') or private.mfa_satisfied(p_organization_id)
  ) into v_result
  from public.memberships m
  join public.organizations o on o.id = m.organization_id
  where m.organization_id = p_organization_id and m.user_id = (select auth.uid()) and m.status = 'active';
  return v_result;
end;
$$;

revoke all on function public.mfa_requirement(uuid) from public, anon;
grant execute on function public.mfa_requirement(uuid) to authenticated, service_role;

-- Owner only, from an aal2 session (the owner proves MFA works before requiring it).
-- p_enabled = true starts the 7-day grace period (kept if already on); false turns it off.
create or replace function public.set_mfa_enforcement(p_org uuid, p_enabled boolean)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_current timestamptz;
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

  select o.mfa_enforced_at into v_current
  from public.organizations o where o.id = p_org for update;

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

revoke all on function public.set_mfa_enforcement(uuid, boolean) from public, anon;
grant execute on function public.set_mfa_enforcement(uuid, boolean) to authenticated, service_role;

-- HUMA platform admins (HUMA staff, not company members) and the per-company Selección switch.
--
-- Until now the pilot switch (private.recruiting_settings.enabled) was only settable by SQL.
-- A platform admin is a row in private.platform_admins: no grant, no app path to insert, so the
-- first one is added by an operator with direct DB access. Company owners and admins are never
-- platform admins by role; they can't call these functions unless HUMA added them here.
-- Disabling keeps every Selección row (data requests keep working as before), but turns the
-- careers portal and public applications off: re-enabling never republishes postings on its own.
--
-- The role spans every company, so it always needs an MFA (aal2) session, whatever each company
-- enforces for its own owners. The app shell needs a company membership to sign in, so a platform
-- admin is also an active member of some company (usually HUMA's own).

create table private.platform_admins (
  user_id uuid primary key references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
revoke all on private.platform_admins from public, anon, authenticated, service_role;

create function private.is_platform_admin()
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from private.platform_admins a where a.user_id = (select auth.uid()));
$$;
revoke all on function private.is_platform_admin() from public, anon, authenticated, service_role;

create function private.require_platform_admin()
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not private.is_platform_admin() then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if private.session_aal() <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.require_platform_admin() from public, anon, authenticated, service_role;

-- For the app shell: 'none' for everyone but platform admins (no error), 'mfa_required' for a
-- platform admin on a single-factor session, 'ok' otherwise.
create function public.platform_admin_status()
returns text
language sql stable security definer set search_path = ''
as $$
  select case
    when not private.is_platform_admin() then 'none'
    when private.session_aal() <> 'aal2' then 'mfa_required'
    else 'ok'
  end
$$;

create function public.platform_list_organizations()
returns table (id uuid, name text, slug text, recruiting_enabled boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_platform_admin();
  return query
    select o.id, o.name, o.slug, coalesce(s.enabled, false)
    from public.organizations o
    left join private.recruiting_settings s on s.organization_id = o.id
    order by lower(o.name), o.id;
end;
$$;

create function public.platform_set_recruiting_enabled(p_org uuid, p_enabled boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_previous boolean;
  v_portal boolean;
  v_apply boolean;
begin
  perform private.require_platform_admin();
  if p_org is null or p_enabled is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform 1 from public.organizations o where o.id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select s.enabled, s.public_careers_enabled, s.public_apply_enabled
    into v_previous, v_portal, v_apply
    from private.recruiting_settings s
    where s.organization_id = p_org for update;
  -- Turning it off also turns the careers portal off: while disabled the company cannot change
  -- its settings, so re-enabling must not silently republish its postings.
  insert into private.recruiting_settings as s (organization_id, enabled)
  values (p_org, p_enabled)
  on conflict (organization_id) do update set
    enabled = excluded.enabled,
    public_careers_enabled = case when excluded.enabled then s.public_careers_enabled else false end,
    public_apply_enabled = case when excluded.enabled then s.public_apply_enabled else false end;
  -- Direct insert: private.write_audit requires the actor to be a member of the company, and a
  -- platform admin usually is not. The row is the company's, so its owners see it too.
  insert into public.audit_log (organization_id, actor_user_id, action, target_type, target_id, metadata)
  values (p_org, (select auth.uid()), 'platform.recruiting.set_enabled', 'organization', p_org::text,
    jsonb_build_object('enabled', p_enabled, 'previous', coalesce(v_previous, false))
      || case when not p_enabled and (coalesce(v_portal, false) or coalesce(v_apply, false))
           then jsonb_build_object('publicCareersTurnedOff', true) else '{}'::jsonb end);
  return p_enabled;
end;
$$;

revoke all on function public.platform_admin_status(), public.platform_list_organizations(),
  public.platform_set_recruiting_enabled(uuid, boolean) from public, anon, service_role;
grant execute on function public.platform_admin_status(), public.platform_list_organizations(),
  public.platform_set_recruiting_enabled(uuid, boolean) to authenticated;

-- Public links of Selección for anyone who sees the module (not only owners/admins): whether the
-- careers portal is on, and the company slug for its URL.
create function public.recruiting_public_links(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  return (
    select jsonb_build_object(
      'enabled', coalesce(s.enabled, false),
      'publicCareersEnabled', coalesce(s.enabled and s.public_careers_enabled, false),
      'orgSlug', o.slug)
    from public.organizations o
    left join private.recruiting_settings s on s.organization_id = o.id
    where o.id = p_org
  );
end;
$$;
revoke all on function public.recruiting_public_links(uuid) from public, anon;
grant execute on function public.recruiting_public_links(uuid) to authenticated;

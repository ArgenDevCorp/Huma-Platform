-- Auth & multi-tenancy core: organizations, profiles, memberships, module permissions,
-- invitations and an append-only audit log. Every table has RLS enabled and forced.

create extension if not exists citext with schema extensions;

-- ---------------------------------------------------------------------------
-- Enums
-- ---------------------------------------------------------------------------
create type public.member_role as enum ('owner', 'admin', 'leader', 'member');
create type public.membership_status as enum ('active', 'suspended');
create type public.app_module as enum (
  'home', 'onboarding', 'payroll', 'records', 'documents', 'offboarding',
  'calendar', 'analytics', 'surveys', 'templates', 'admin', 'settings'
);
-- Order matters: comparisons rely on none < view < edit.
create type public.access_level as enum ('none', 'view', 'edit');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  slug text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  first_name text,
  last_name text,
  nickname text,
  locale text not null default 'es' check (locale in ('es', 'en')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.memberships (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  role public.member_role not null default 'member',
  status public.membership_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, user_id)
);
create index memberships_user_id_idx on public.memberships (user_id);

create table public.module_permissions (
  membership_id uuid not null references public.memberships (id) on delete cascade,
  module public.app_module not null,
  access public.access_level not null default 'none',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (membership_id, module)
);

create table public.invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  email extensions.citext not null,
  role public.member_role not null default 'member',
  invited_by uuid references auth.users (id) on delete set null,
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index invitations_organization_id_idx on public.invitations (organization_id);
create index invitations_invited_by_idx on public.invitations (invited_by);
create index invitations_email_idx on public.invitations (email);

-- No foreign keys on purpose: audit rows must outlive deleted orgs/users and can never
-- be rewritten by ON DELETE actions.
create table public.audit_log (
  id bigint generated always as identity primary key,
  organization_id uuid,
  actor_user_id uuid,
  action text not null,
  target_type text,
  target_id text,
  metadata jsonb not null default '{}'::jsonb,
  ip inet,
  created_at timestamptz not null default now()
);
create index audit_log_organization_id_idx on public.audit_log (organization_id, created_at desc);
create index audit_log_actor_user_id_idx on public.audit_log (actor_user_id);

-- ---------------------------------------------------------------------------
-- Helper functions (schema private, never exposed by the Data API)
-- ---------------------------------------------------------------------------
create or replace function private.is_member(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = org and m.user_id = (select auth.uid()) and m.status = 'active'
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
        m.role in ('owner', 'admin')
        or coalesce(p.access, 'none'::public.access_level) >= level
      )
  );
$$;

-- Organization that owns a membership (used by module_permissions policies).
create or replace function private.membership_org(membership uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select m.organization_id from public.memberships m where m.id = membership;
$$;

-- True when the current user and `other` are both active members of a common org.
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
  );
$$;

-- Append-only audit writer. Authenticated callers are recorded as themselves and may
-- only write entries for orgs they belong to; service_role may write anything.
create or replace function private.write_audit(
  p_organization_id uuid,
  p_action text,
  p_target_type text default null,
  p_target_id text default null,
  p_metadata jsonb default '{}'::jsonb,
  p_ip inet default null,
  p_actor_user_id uuid default null
)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor uuid := p_actor_user_id;
  v_id bigint;
begin
  -- Trusted callers: service_role, or a direct DB session without JWT claims.
  if (select auth.role()) is distinct from 'service_role'
     and ((select auth.role()) is not null or (select auth.uid()) is not null) then
    v_actor := (select auth.uid());
    if v_actor is null then
      raise exception 'write_audit requires an authenticated user' using errcode = '42501';
    end if;
    if p_organization_id is not null and not private.is_member(p_organization_id) then
      raise exception 'not a member of organization %', p_organization_id using errcode = '42501';
    end if;
  end if;

  insert into public.audit_log (organization_id, actor_user_id, action, target_type, target_id, metadata, ip)
  values (p_organization_id, v_actor, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb), p_ip)
  returning id into v_id;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create trigger organizations_set_updated_at before update on public.organizations
  for each row execute function private.set_updated_at();
create trigger profiles_set_updated_at before update on public.profiles
  for each row execute function private.set_updated_at();
create trigger memberships_set_updated_at before update on public.memberships
  for each row execute function private.set_updated_at();
create trigger module_permissions_set_updated_at before update on public.module_permissions
  for each row execute function private.set_updated_at();
create trigger invitations_set_updated_at before update on public.invitations
  for each row execute function private.set_updated_at();

-- Profile auto-creation on sign-up / invite.
create or replace function private.handle_new_user()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into public.profiles (user_id, first_name, last_name, locale)
  values (
    new.id,
    nullif(new.raw_user_meta_data ->> 'first_name', ''),
    nullif(new.raw_user_meta_data ->> 'last_name', ''),
    case when new.raw_user_meta_data ->> 'locale' in ('es', 'en')
      then new.raw_user_meta_data ->> 'locale' else 'es' end
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function private.handle_new_user();

-- Role-escalation guard. Applies only to end users (auth.uid() set); service_role and
-- migrations bypass it. RLS already limits writes to owners/admins of the org.
create or replace function private.guard_membership_change()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_org uuid := coalesce(new.organization_id, old.organization_id);
begin
  if v_uid is null or (select auth.role()) = 'service_role' then
    return coalesce(new, old);
  end if;

  if tg_op = 'UPDATE' and new.organization_id <> old.organization_id then
    raise exception 'membership organization cannot change' using errcode = '42501';
  end if;
  if tg_op = 'UPDATE' and new.user_id <> old.user_id then
    raise exception 'membership user cannot change' using errcode = '42501';
  end if;

  -- Nobody changes their own role or status.
  if tg_op = 'UPDATE' and old.user_id = v_uid
     and (new.role <> old.role or new.status <> old.status) then
    raise exception 'cannot change your own role or status' using errcode = '42501';
  end if;
  if tg_op = 'INSERT' and new.user_id = v_uid then
    raise exception 'cannot add yourself to an organization' using errcode = '42501';
  end if;

  -- Only owners may grant the owner role or touch an owner's membership.
  if not private.has_role(v_org, array['owner']::public.member_role[]) then
    if (tg_op in ('INSERT', 'UPDATE') and new.role = 'owner')
       or (tg_op in ('UPDATE', 'DELETE') and old.role = 'owner') then
      raise exception 'only owners can manage owner memberships' using errcode = '42501';
    end if;
  end if;

  return coalesce(new, old);
end;
$$;

create trigger memberships_guard before insert or update or delete on public.memberships
  for each row execute function private.guard_membership_change();

-- Every organization must keep at least one active owner (skipped when the org itself
-- is being deleted).
create or replace function private.ensure_owner_remains()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if old.role = 'owner' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'owner' or new.status <> 'active') then
    -- Serialize owner removals per organization. Without this lock two owners demoting
    -- each other concurrently both see the other as still active and leave zero owners.
    -- The lock is taken before the check, so the check below (a new statement under
    -- READ COMMITTED) sees whatever the competing transaction committed.
    perform 1 from public.organizations o where o.id = old.organization_id for no key update;
  end if;
  if old.role = 'owner' and old.status = 'active'
     and (tg_op = 'DELETE' or new.role <> 'owner' or new.status <> 'active')
     and exists (select 1 from public.organizations o where o.id = old.organization_id)
     and not exists (
       select 1 from public.memberships m
       where m.organization_id = old.organization_id and m.id <> old.id
         and m.role = 'owner' and m.status = 'active'
     ) then
    raise exception 'organization must keep at least one active owner' using errcode = 'P0001';
  end if;
  return coalesce(new, old);
end;
$$;

create trigger memberships_keep_owner after update or delete on public.memberships
  for each row execute function private.ensure_owner_remains();

-- Invitations: only owners may invite owners.
create or replace function private.guard_invitation_role()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is not null and (select auth.role()) is distinct from 'service_role'
     and new.role = 'owner'
     and not private.has_role(new.organization_id, array['owner']::public.member_role[]) then
    raise exception 'only owners can invite owners' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger invitations_guard_role before insert or update on public.invitations
  for each row execute function private.guard_invitation_role();

-- audit_log is append-only for everyone, including service_role and table owner.
create or replace function private.audit_log_immutable()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;

create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function private.audit_log_immutable();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function private.audit_log_immutable();

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
-- No implicit exposure of future objects in public to the Data API roles.
alter default privileges for role postgres in schema public revoke all on tables from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on sequences from anon, authenticated;
alter default privileges for role postgres in schema public revoke all on functions from anon, authenticated, public;

revoke all on public.organizations, public.profiles, public.memberships, public.module_permissions,
  public.invitations, public.audit_log from anon, authenticated, public;

grant select, update on public.organizations to authenticated;
grant select, update (first_name, last_name, nickname, locale) on public.profiles to authenticated;
-- No INSERT: users join an org only by accepting an invitation (server-validated, service
-- role) or through the bootstrap script. An INSERT grant would let an admin attach any
-- existing user of another tenant to their org and then read that user's profile/email.
grant select, update, delete on public.memberships to authenticated;
grant select, insert, update, delete on public.module_permissions to authenticated;
-- Invitations are immutable once created except for revocation: without a column list an
-- admin could un-accept/un-revoke an invitation, extend its expiry or swap its token hash
-- (token reuse with no audit trail).
grant select, insert, delete on public.invitations to authenticated;
grant update (revoked_at) on public.invitations to authenticated;
grant select on public.audit_log to authenticated;
revoke all on sequence public.audit_log_id_seq from anon, authenticated, public;

grant all on public.organizations, public.profiles, public.memberships, public.module_permissions,
  public.invitations to service_role;
grant select, insert on public.audit_log to service_role;
revoke update, delete, truncate on public.audit_log from service_role;

-- private: usable by RLS policies, never reachable by anon, not in the exposed schemas.
grant usage on schema private to authenticated, service_role;
revoke all on all functions in schema private from public, anon, authenticated;
grant execute on function private.is_member(uuid) to authenticated, service_role;
grant execute on function private.has_role(uuid, public.member_role[]) to authenticated, service_role;
grant execute on function private.can_access(uuid, public.app_module, public.access_level) to authenticated, service_role;
grant execute on function private.membership_org(uuid) to authenticated, service_role;
grant execute on function private.shares_org(uuid) to authenticated, service_role;
grant execute on function private.write_audit(uuid, text, text, text, jsonb, inet, uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.organizations enable row level security;
alter table public.organizations force row level security;
alter table public.profiles enable row level security;
alter table public.profiles force row level security;
alter table public.memberships enable row level security;
alter table public.memberships force row level security;
alter table public.module_permissions enable row level security;
alter table public.module_permissions force row level security;
alter table public.invitations enable row level security;
alter table public.invitations force row level security;
alter table public.audit_log enable row level security;
alter table public.audit_log force row level security;

-- organizations: members read; owners/admins update. Creation/deletion via service role.
create policy organizations_select on public.organizations for select to authenticated
  using ((select private.is_member(id)));
create policy organizations_update on public.organizations for update to authenticated
  using ((select private.has_role(id, array['owner', 'admin']::public.member_role[])))
  with check ((select private.has_role(id, array['owner', 'admin']::public.member_role[])));

-- profiles: own row + co-members; only own row is editable.
create policy profiles_select on public.profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select private.shares_org(user_id)));
create policy profiles_update on public.profiles for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- memberships
create policy memberships_select on public.memberships for select to authenticated
  using ((select private.is_member(organization_id)));
create policy memberships_update on public.memberships for update to authenticated
  using ((select private.has_role(organization_id, array['owner', 'admin']::public.member_role[])))
  with check ((select private.has_role(organization_id, array['owner', 'admin']::public.member_role[])));
create policy memberships_delete on public.memberships for delete to authenticated
  using ((select private.has_role(organization_id, array['owner', 'admin']::public.member_role[])));

-- module_permissions
create policy module_permissions_select on public.module_permissions for select to authenticated
  using ((select private.is_member(private.membership_org(membership_id))));
create policy module_permissions_insert on public.module_permissions for insert to authenticated
  with check ((select private.has_role(private.membership_org(membership_id), array['owner', 'admin']::public.member_role[])));
create policy module_permissions_update on public.module_permissions for update to authenticated
  using ((select private.has_role(private.membership_org(membership_id), array['owner', 'admin']::public.member_role[])))
  with check ((select private.has_role(private.membership_org(membership_id), array['owner', 'admin']::public.member_role[])));
create policy module_permissions_delete on public.module_permissions for delete to authenticated
  using ((select private.has_role(private.membership_org(membership_id), array['owner', 'admin']::public.member_role[])));

-- invitations: owner/admin only (contains token hashes).
create policy invitations_select on public.invitations for select to authenticated
  using ((select private.has_role(organization_id, array['owner', 'admin']::public.member_role[])));
-- New invitations are pending, attributed to the caller and short-lived.
create policy invitations_insert on public.invitations for insert to authenticated
  with check (
    (select private.has_role(organization_id, array['owner', 'admin']::public.member_role[]))
    and invited_by = (select auth.uid())
    and accepted_at is null and revoked_at is null
    and expires_at > now() and expires_at <= now() + interval '30 days'
  );
-- Only revocation of a pending invitation; a revoked invitation cannot be revived.
create policy invitations_update on public.invitations for update to authenticated
  using (
    (select private.has_role(organization_id, array['owner', 'admin']::public.member_role[]))
    and accepted_at is null
  )
  with check (
    (select private.has_role(organization_id, array['owner', 'admin']::public.member_role[]))
    and revoked_at is not null
  );
create policy invitations_delete on public.invitations for delete to authenticated
  using ((select private.has_role(organization_id, array['owner', 'admin']::public.member_role[])));

-- audit_log: owners/admins read their org's rows. Writes go through private.write_audit.
create policy audit_log_select on public.audit_log for select to authenticated
  using (
    organization_id is not null
    and (select private.has_role(organization_id, array['owner', 'admin']::public.member_role[]))
  );

-- B12 N03: tenant-bound vacancies, stable stages and explicit vacancy scope.
-- N01 commits the recruiting app_module before this migration.

create type public.recruiting_job_status as enum ('draft', 'open', 'paused', 'closed', 'archived');
create type public.recruiting_stage_type as enum ('applied', 'screening', 'interview', 'offer', 'hired', 'rejected');
create type public.recruiting_job_team_role as enum ('recruiter', 'hiring_manager');

create table private.recruiting_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  enabled boolean not null default false
);
revoke all on private.recruiting_settings from public, anon, authenticated;
grant all on private.recruiting_settings to service_role;

create table public.recruiting_jobs (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 120),
  description text,
  status public.recruiting_job_status not null default 'draft',
  capacity integer not null default 1 check (capacity > 0),
  department_id uuid,
  location_id uuid,
  owner_user_id uuid,
  version integer not null default 1 check (version > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, department_id)
    references public.departments (organization_id, id),
  foreign key (organization_id, location_id)
    references public.locations (organization_id, id),
  foreign key (organization_id, owner_user_id)
    references public.memberships (organization_id, user_id) on delete set null (owner_user_id)
);
create index recruiting_jobs_feed_idx
  on public.recruiting_jobs (organization_id, updated_at desc, id desc);
create index recruiting_jobs_status_feed_idx
  on public.recruiting_jobs (organization_id, status, updated_at desc, id desc);
create index recruiting_jobs_department_idx on public.recruiting_jobs (organization_id, department_id);
create index recruiting_jobs_location_idx on public.recruiting_jobs (organization_id, location_id);
create index recruiting_jobs_owner_idx on public.recruiting_jobs (organization_id, owner_user_id);

create table public.recruiting_stages (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  name text not null check (length(trim(name)) between 1 and 120),
  type public.recruiting_stage_type not null,
  position integer not null check (position >= 0),
  foreign key (organization_id, job_id)
    references public.recruiting_jobs (organization_id, id) on delete cascade,
  unique (organization_id, job_id, id),
  constraint recruiting_stages_position_key
    unique (organization_id, job_id, position) deferrable initially immediate
);

create table public.recruiting_job_team (
  organization_id uuid not null,
  job_id uuid not null,
  user_id uuid not null,
  role public.recruiting_job_team_role not null,
  access public.access_level not null default 'view' check (access in ('view', 'edit')),
  created_at timestamptz not null default now(),
  primary key (organization_id, job_id, user_id),
  foreign key (organization_id, job_id)
    references public.recruiting_jobs (organization_id, id) on delete cascade,
  foreign key (organization_id, user_id)
    references public.memberships (organization_id, user_id) on delete cascade
);
create index recruiting_job_team_member_idx on public.recruiting_job_team (organization_id, user_id, job_id);

create trigger recruiting_jobs_set_updated_at before update on public.recruiting_jobs
  for each row execute function private.set_updated_at();

create function private.recruiting_is_enabled(p_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.recruiting_settings s
    where s.organization_id = p_org and s.enabled
  );
$$;

create function private.can_access_recruiting_job(p_org uuid, p_job uuid, p_level public.access_level)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_level in ('view', 'edit')
    and private.recruiting_is_enabled(p_org)
    and private.can_access(p_org, 'recruiting', p_level)
    and exists (
      select 1 from public.recruiting_job_team t
      where t.organization_id = p_org
        and t.job_id = p_job
        and t.user_id = (select auth.uid())
        and t.access >= p_level
    );
$$;

revoke all on function private.recruiting_is_enabled(uuid) from public, anon, authenticated;
grant execute on function private.recruiting_is_enabled(uuid) to service_role;
revoke all on function private.can_access_recruiting_job(uuid, uuid, public.access_level)
  from public, anon, authenticated;
grant execute on function private.can_access_recruiting_job(uuid, uuid, public.access_level)
  to authenticated, service_role;

alter table public.recruiting_jobs enable row level security;
alter table public.recruiting_jobs force row level security;
alter table public.recruiting_stages enable row level security;
alter table public.recruiting_stages force row level security;
alter table public.recruiting_job_team enable row level security;
alter table public.recruiting_job_team force row level security;

create policy recruiting_jobs_view on public.recruiting_jobs for select to authenticated
  using (private.can_access_recruiting_job(organization_id, id, 'view'));
create policy recruiting_stages_view on public.recruiting_stages for select to authenticated
  using (private.can_access_recruiting_job(organization_id, job_id, 'view'));
create policy recruiting_job_team_view on public.recruiting_job_team for select to authenticated
  using (private.can_access_recruiting_job(organization_id, job_id, 'view'));

revoke all on public.recruiting_jobs, public.recruiting_stages, public.recruiting_job_team
  from public, anon, authenticated;
grant select on public.recruiting_jobs, public.recruiting_stages, public.recruiting_job_team to authenticated;
grant all on public.recruiting_jobs, public.recruiting_stages, public.recruiting_job_team to service_role;

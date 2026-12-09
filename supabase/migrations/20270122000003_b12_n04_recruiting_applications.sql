-- B12 N04: candidates are shared within an organization, visibility is scoped by application.
create type public.recruiting_application_status as enum ('active', 'rejected', 'hired');
create type public.recruiting_application_history_type as enum (
  'application.created', 'application.stage_changed', 'hire.confirmed'
);

create table public.recruiting_candidates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  first_name text not null check (length(trim(first_name)) > 0),
  last_name text not null check (length(trim(last_name)) > 0),
  email text check (email is null or length(trim(email)) > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index recruiting_candidates_email_idx
  on public.recruiting_candidates (organization_id, email) where email is not null;

create table public.recruiting_applications (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  candidate_id uuid not null,
  stage_id uuid not null,
  status public.recruiting_application_status not null default 'active',
  version integer not null default 1 check (version > 0),
  source text check (source is null or length(trim(source)) > 0),
  employee_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, job_id, id),
  unique (organization_id, job_id, candidate_id),
  foreign key (organization_id, job_id)
    references public.recruiting_jobs (organization_id, id) on delete cascade,
  foreign key (organization_id, candidate_id)
    references public.recruiting_candidates (organization_id, id) on delete cascade,
  foreign key (organization_id, job_id, stage_id)
    references public.recruiting_stages (organization_id, job_id, id),
  foreign key (organization_id, employee_id)
    references public.employees (organization_id, id)
);
create index recruiting_applications_feed_idx
  on public.recruiting_applications (organization_id, job_id, updated_at desc, id desc);
create index recruiting_applications_stage_feed_idx
  on public.recruiting_applications (organization_id, job_id, stage_id, updated_at desc, id desc);
create index recruiting_applications_candidate_idx
  on public.recruiting_applications (organization_id, candidate_id, job_id);
create index recruiting_applications_employee_idx
  on public.recruiting_applications (organization_id, employee_id) where employee_id is not null;

create table public.recruiting_application_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  application_id uuid not null,
  application_version integer not null check (application_version > 0),
  type public.recruiting_application_history_type not null,
  from_stage_id uuid,
  to_stage_id uuid,
  reason text,
  employee_id uuid,
  occurred_at timestamptz not null default now(),
  unique (organization_id, job_id, application_id, application_version),
  foreign key (organization_id, job_id, application_id)
    references public.recruiting_applications (organization_id, job_id, id) on delete cascade,
  foreign key (organization_id, job_id, from_stage_id)
    references public.recruiting_stages (organization_id, job_id, id),
  foreign key (organization_id, job_id, to_stage_id)
    references public.recruiting_stages (organization_id, job_id, id),
  foreign key (organization_id, employee_id)
    references public.employees (organization_id, id),
  check (
    (type = 'application.created' and from_stage_id is null and to_stage_id is not null and employee_id is null)
    or (type = 'application.stage_changed' and from_stage_id is not null and to_stage_id is not null and employee_id is null)
    or (type = 'hire.confirmed' and employee_id is not null)
  )
);
create index recruiting_application_history_from_stage_idx
  on public.recruiting_application_history (organization_id, job_id, from_stage_id) where from_stage_id is not null;
create index recruiting_application_history_to_stage_idx
  on public.recruiting_application_history (organization_id, job_id, to_stage_id) where to_stage_id is not null;
create index recruiting_application_history_employee_idx
  on public.recruiting_application_history (organization_id, employee_id) where employee_id is not null;

create trigger recruiting_candidates_set_updated_at before update on public.recruiting_candidates
  for each row execute function private.set_updated_at();
create trigger recruiting_applications_set_updated_at before update on public.recruiting_applications
  for each row execute function private.set_updated_at();

alter table public.recruiting_candidates enable row level security;
alter table public.recruiting_candidates force row level security;
alter table public.recruiting_applications enable row level security;
alter table public.recruiting_applications force row level security;
alter table public.recruiting_application_history enable row level security;
alter table public.recruiting_application_history force row level security;

create policy recruiting_applications_view on public.recruiting_applications for select to authenticated
  using (private.can_access_recruiting_job(organization_id, job_id, 'view'));

-- The subquery runs under application RLS. No candidate-level access can widen its job scope.
create policy recruiting_candidates_view on public.recruiting_candidates for select to authenticated
  using (exists (
    select 1 from public.recruiting_applications a
    where a.organization_id = recruiting_candidates.organization_id
      and a.candidate_id = recruiting_candidates.id
  ));

create policy recruiting_application_history_view on public.recruiting_application_history
  for select to authenticated
  using (private.can_access_recruiting_job(organization_id, job_id, 'view'));

revoke all on public.recruiting_candidates, public.recruiting_applications, public.recruiting_application_history
  from public, anon, authenticated;
grant select on public.recruiting_candidates, public.recruiting_applications, public.recruiting_application_history
  to authenticated;
grant all on public.recruiting_candidates, public.recruiting_applications, public.recruiting_application_history
  to service_role;

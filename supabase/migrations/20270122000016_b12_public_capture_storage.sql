alter table private.recruiting_settings
  add column public_apply_enabled boolean not null default false;

-- Service-managed until the versioned editor owns publication of these definitions.
create table private.recruiting_public_forms (
  posting_id uuid primary key references public.recruiting_job_postings (id) on delete cascade,
  questions_version integer not null check (questions_version > 0),
  privacy_version integer not null check (privacy_version > 0),
  privacy_notice text not null check (length(trim(privacy_notice)) between 1 and 20000),
  questions jsonb not null default '[]' check (
    jsonb_typeof(questions) = 'array' and pg_column_size(questions) <= 16384
  )
);
revoke all on private.recruiting_public_forms from public, anon, authenticated;
grant select, insert, update, delete on private.recruiting_public_forms to service_role;

create table private.recruiting_public_captures (
  id uuid primary key default gen_random_uuid(),
  posting_id uuid not null references public.recruiting_job_postings (id) on delete cascade,
  organization_id uuid not null,
  job_id uuid not null,
  request_id uuid not null,
  fingerprint bytea not null check (octet_length(fingerprint) = 32),
  token_hash text not null unique check (token_hash ~ '^[a-f0-9]{64}$'),
  token_revision integer not null default 1 check (token_revision > 0),
  token_issued_at timestamptz not null default now(),
  first_name text,
  last_name text,
  email text,
  answers jsonb,
  questions_version integer not null,
  privacy_version integer not null,
  accepted_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '48 hours'),
  application_id uuid,
  confirmed_at timestamptz,
  receipt jsonb,
  unique (posting_id, request_id),
  foreign key (organization_id, job_id) references public.recruiting_jobs (organization_id, id) on delete cascade,
  foreign key (organization_id, job_id, application_id)
    references public.recruiting_applications (organization_id, job_id, id) on delete cascade,
  check ((confirmed_at is null) = (application_id is null)),
  check ((confirmed_at is null) = (receipt is null)),
  check ((confirmed_at is null) = (email is not null))
);
create index recruiting_public_captures_expiry_idx on private.recruiting_public_captures (expires_at, id);
create index recruiting_public_captures_app_idx on private.recruiting_public_captures (organization_id, job_id, application_id);
revoke all on private.recruiting_public_captures from public, anon, authenticated;

create table private.recruiting_public_application_intake (
  organization_id uuid not null,
  job_id uuid not null,
  application_id uuid not null,
  posting_id uuid not null,
  questions_version integer not null,
  privacy_version integer not null,
  answers jsonb not null,
  accepted_at timestamptz not null,
  primary key (organization_id, job_id, application_id),
  foreign key (organization_id, job_id, application_id)
    references public.recruiting_applications (organization_id, job_id, id) on delete cascade
);
revoke all on private.recruiting_public_application_intake from public, anon, authenticated;

create function private.recruiting_posting_accepts_public_apply(p_posting uuid)
returns boolean
language sql volatile set search_path = ''
as $$
  select exists (
    select 1 from public.recruiting_job_postings p
    join private.recruiting_settings s on s.organization_id = p.organization_id
    join public.recruiting_jobs j on (j.organization_id, j.id) = (p.organization_id, p.job_id)
    where p.id = p_posting and s.enabled and s.public_careers_enabled and s.public_apply_enabled
      and p.published and p.published_at <= clock_timestamp()
      and (p.closes_at is null or p.closes_at > clock_timestamp()) and j.status = 'open'
  );
$$;

-- Shared by capture, confirmation and rotation. Job mutations use this same row first.
create function private.lock_recruiting_public_apply_job(p_org uuid, p_job uuid)
returns void
language plpgsql volatile set search_path = ''
as $$
begin
  perform 1 from public.recruiting_jobs j
    where (j.organization_id, j.id) = (p_org, p_job) for update;
end;
$$;

revoke all on function private.recruiting_posting_accepts_public_apply(uuid),
  private.lock_recruiting_public_apply_job(uuid, uuid) from public, anon, authenticated, service_role;

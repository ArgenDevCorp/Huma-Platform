alter table private.recruiting_settings
  add column public_careers_enabled boolean not null default false;

create table public.recruiting_job_postings (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  slug text not null check (length(slug) <= 120 and slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  title text not null check (length(trim(title)) between 1 and 120),
  description text not null check (length(trim(description)) between 1 and 20000),
  published boolean not null default false,
  published_at timestamptz,
  closes_at timestamptz,
  version integer not null default 1 check (version > 0),
  unique (organization_id, job_id),
  unique (organization_id, slug),
  foreign key (organization_id, job_id) references public.recruiting_jobs (organization_id, id) on delete cascade
);

alter table public.recruiting_job_postings enable row level security;
alter table public.recruiting_job_postings force row level security;
revoke all on public.recruiting_job_postings from public, anon, authenticated;
grant select on public.recruiting_job_postings to authenticated, service_role;
create policy recruiting_postings_read_job on public.recruiting_job_postings for select
to authenticated using (private.can_access_recruiting_job(organization_id, job_id, 'view'));

create function public.recruiting_save_job_posting(
  p_org uuid, p_job uuid, p_expected_version integer, p_slug text, p_title text,
  p_description text, p_published boolean, p_closes_at timestamptz default null
) returns public.recruiting_job_postings
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.recruiting_job_status;
  v_posting public.recruiting_job_postings;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  if not private.can_access_recruiting_job(p_org, p_job, 'edit') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select j.status into v_status from public.recruiting_jobs j
    where (j.organization_id, j.id) = (p_org, p_job) for update;
  if not found or not private.can_access_recruiting_job(p_org, p_job, 'edit') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_published is null or p_slug is null or p_title is null or p_description is null or
     (p_published and (v_status <> 'open' or p_closes_at <= now())) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select p.* into v_posting from public.recruiting_job_postings p
    where (p.organization_id, p.job_id) = (p_org, p_job);
  if coalesce(v_posting.version, 0) is distinct from p_expected_version then
    raise exception 'conflict' using errcode = '40001';
  end if;
  insert into public.recruiting_job_postings as current_posting
    (organization_id, job_id, slug, title, description, published, published_at, closes_at)
  values (p_org, p_job, p_slug, trim(p_title), trim(p_description), p_published,
    case when p_published then now() end, p_closes_at)
  on conflict (organization_id, job_id) do update set
    slug = excluded.slug, title = excluded.title, description = excluded.description,
    published = excluded.published, closes_at = excluded.closes_at,
    published_at = case when excluded.published then coalesce(current_posting.published_at, now()) end,
    version = current_posting.version + 1
  returning * into v_posting;
  perform private.write_audit(p_org, 'recruiting.posting.saved', 'recruiting_job', p_job::text,
    jsonb_build_object('published', v_posting.published, 'version', v_posting.version));
  return v_posting;
end;
$$;
revoke all on function public.recruiting_save_job_posting(uuid, uuid, integer, text, text, text, boolean, timestamptz) from public, anon;
grant execute on function public.recruiting_save_job_posting(uuid, uuid, integer, text, text, text, boolean, timestamptz) to authenticated;

create function public.recruiting_public_postings(p_org_slug text, p_job_slug text default null)
returns table (org_name text, job_slug text, title text, description text, published_at timestamptz, closes_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select o.name, p.slug, p.title, case when p_job_slug is not null then p.description end,
         p.published_at, p.closes_at
  from public.organizations o
  join private.recruiting_settings s on s.organization_id = o.id
  join public.recruiting_job_postings p on p.organization_id = o.id
  join public.recruiting_jobs j on (j.organization_id, j.id) = (p.organization_id, p.job_id)
  where o.slug = p_org_slug and s.enabled and s.public_careers_enabled
    and (p_job_slug is null or p.slug = p_job_slug)
    and p.published and p.published_at <= now() and (p.closes_at is null or p.closes_at > now())
    and j.status = 'open'
  order by p.published_at desc, p.slug
  limit 100;
$$;
revoke all on function public.recruiting_public_postings(text, text) from public, anon, authenticated;
grant execute on function public.recruiting_public_postings(text, text) to service_role;

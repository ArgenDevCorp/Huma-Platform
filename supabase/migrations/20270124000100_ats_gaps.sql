-- ATS gaps found while documenting the module (docs/modules/ats.md):
-- 1. Posting expiry: recruiting_save_job_posting already took p_closes_at; the app now sends it.
--    The audit records it, and the public listing returns the org time zone to show the date.
-- 2. Vacancy location (sede): create/update take an optional location of the same company.
--    Recruiters may not read public.locations (people module), so a recruiting-scoped list.
-- 3. Interview invitation mails: owners/admins turn them on from Configuración → Selección.
--    The organizer address is the platform sender (no-reply@<sending domain>), which differs per
--    environment, so the app passes it and no migration can enable it by default.

-- ---------------------------------------------------------------------------------------------
-- 2. Location
-- ---------------------------------------------------------------------------------------------
-- Archived locations are not offered for new assignments; the one a vacancy already has stays
-- valid (p_current), like holidays do.
create function private.recruiting_check_location(p_org uuid, p_location uuid, p_current uuid default null)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_location is not null and not exists (
    select 1 from public.locations l where (l.organization_id, l.id) = (p_org, p_location)
      and (l.archived_at is null or l.id is not distinct from p_current)
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.recruiting_check_location(uuid, uuid, uuid) from public, anon, authenticated;

create function public.recruiting_locations(p_org uuid)
returns table (id uuid, city text, country text, archived boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  return query
    select l.id, l.city, l.country, l.archived_at is not null from public.locations l
    where l.organization_id = p_org
    order by lower(l.country), lower(l.city);
end;
$$;
revoke all on function public.recruiting_locations(uuid) from public, anon;
grant execute on function public.recruiting_locations(uuid) to authenticated;

drop function public.recruiting_create_job(uuid, text, integer, text, text);
create function public.recruiting_create_job(
  p_org uuid, p_title text, p_capacity integer, p_applied_stage_name text, p_description text default null,
  p_location uuid default null
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_job public.recruiting_jobs;
begin
  if v_actor is null or not coalesce(private.recruiting_is_enabled(p_org), false)
    or not coalesce(private.can_access(p_org, 'recruiting', 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_title is null or length(trim(p_title)) not between 1 and 120
    or p_capacity is null or p_capacity <= 0
    or p_applied_stage_name is null or length(trim(p_applied_stage_name)) not between 1 and 120 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform private.recruiting_check_location(p_org, p_location);

  insert into public.recruiting_jobs (organization_id, title, description, capacity, owner_user_id, location_id)
  values (p_org, trim(p_title), p_description, p_capacity, v_actor, p_location)
  returning * into v_job;
  insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
  values (p_org, v_job.id, v_actor, 'recruiter', 'edit');
  insert into public.recruiting_stages (organization_id, job_id, name, type, position)
  values (p_org, v_job.id, trim(p_applied_stage_name), 'applied', 0);
  perform private.write_audit(p_org, 'recruiting.job.created', 'recruiting_job', v_job.id::text,
    jsonb_build_object('locationId', p_location));
  return v_job;
end;
$$;

drop function public.recruiting_update_job(uuid, uuid, integer, text, text, integer);
create function public.recruiting_update_job(
  p_org uuid, p_job uuid, p_expected_version integer, p_title text, p_description text,
  p_capacity integer, p_location uuid default null
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  v_job := private.lock_recruiting_job_for_edit(p_org, p_job, p_expected_version);
  if p_title is null or length(trim(p_title)) not between 1 and 120
    or p_capacity is null or p_capacity <= 0
    or (p_capacity <> v_job.capacity and v_job.status <> 'draft')
    or v_job.status in ('closed', 'archived') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform private.recruiting_check_location(p_org, p_location, v_job.location_id);
  update public.recruiting_jobs
     set title = trim(p_title), description = p_description, capacity = p_capacity,
         location_id = p_location, version = version + 1
   where organization_id = p_org and id = p_job
   returning * into v_job;
  perform private.write_audit(p_org, 'recruiting.job.updated', 'recruiting_job', p_job::text,
    jsonb_build_object('locationId', p_location));
  return v_job;
end;
$$;

revoke all on function
  public.recruiting_create_job(uuid, text, integer, text, text, uuid),
  public.recruiting_update_job(uuid, uuid, integer, text, text, integer, uuid)
from public, anon;
grant execute on function
  public.recruiting_create_job(uuid, text, integer, text, text, uuid),
  public.recruiting_update_job(uuid, uuid, integer, text, text, integer, uuid)
to authenticated;

-- Public listing: the vacancy's location and the org time zone (dates shown in it).
drop function public.recruiting_public_postings(text, text);
create function public.recruiting_public_postings(p_org_slug text, p_job_slug text default null)
returns table (org_name text, job_slug text, title text, description text, published_at timestamptz,
  closes_at timestamptz, location text, org_timezone text)
language sql stable security definer set search_path = ''
as $$
  select o.name, p.slug, p.title, case when p_job_slug is not null then p.description end,
         p.published_at, p.closes_at,
         nullif(concat_ws(', ', nullif(l.city, ''), l.country), ''), o.timezone
  from public.organizations o
  join private.recruiting_settings s on s.organization_id = o.id
  join public.recruiting_job_postings p on p.organization_id = o.id
  join public.recruiting_jobs j on (j.organization_id, j.id) = (p.organization_id, p.job_id)
  left join public.locations l on (l.organization_id, l.id) = (j.organization_id, j.location_id)
  where o.slug = p_org_slug and s.enabled and s.public_careers_enabled
    and (p_job_slug is null or p.slug = p_job_slug)
    and p.published and p.published_at <= now() and (p.closes_at is null or p.closes_at > now())
    and j.status = 'open'
  order by p.published_at desc, p.slug
  limit 100;
$$;
revoke all on function public.recruiting_public_postings(text, text) from public, anon, authenticated;
grant execute on function public.recruiting_public_postings(text, text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- 1. Expiry: same command (round 3), the audit also records the closing date.
-- ---------------------------------------------------------------------------------------------
create or replace function public.recruiting_save_job_posting(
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
  begin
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
  exception when unique_violation then
    raise exception 'slug_taken' using errcode = '23505';
  end;
  perform private.write_audit(p_org, 'recruiting.posting.saved', 'recruiting_job', p_job::text,
    jsonb_build_object('published', v_posting.published, 'version', v_posting.version,
      'closesAt', v_posting.closes_at));
  return v_posting;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- 3. Interview invitation mails
-- ---------------------------------------------------------------------------------------------
create or replace function public.recruiting_settings_view(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  return (
    select jsonb_build_object(
      'enabled', coalesce(s.enabled, false),
      'publicCareersEnabled', coalesce(s.public_careers_enabled, false),
      'publicApplyEnabled', coalesce(s.public_apply_enabled, false),
      'rejectionMailEnabled', coalesce(s.rejection_mail_enabled, false),
      'retentionDays', s.retention_days,
      'defaultRetentionDays', private.recruiting_default_retention_days(),
      'orgSlug', o.slug,
      'hasData', exists (select 1 from public.recruiting_candidates c where c.organization_id = p_org)
        or exists (select 1 from private.recruiting_public_captures pc where pc.organization_id = p_org),
      'interviewMailOrganizer', m.organizer_email,
      'emailSandbox', o.email_sandbox)
    from public.organizations o
    left join private.recruiting_settings s on s.organization_id = o.id
    left join private.recruiting_interview_mail_settings m on m.organization_id = o.id
    where o.id = p_org
  );
end;
$$;

-- p_organizer is the platform sender chosen by the server (never by the form); the worker
-- refuses to send from any other address with the real transport.
create function public.recruiting_save_interview_mail(p_org uuid, p_enabled boolean, p_organizer text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_enabled boolean;
  v_previous text;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  if p_enabled is null or (p_enabled and (p_organizer is null or length(p_organizer) > 254
    or p_organizer !~ '^no-reply@[a-z0-9.-]+\.[a-z0-9]+$')) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select s.enabled into v_enabled from private.recruiting_settings s
    where s.organization_id = p_org for update;
  if not coalesce(v_enabled, false) then
    raise exception 'not_enabled' using errcode = 'P0001';
  end if;
  select m.organizer_email into v_previous from private.recruiting_interview_mail_settings m
    where m.organization_id = p_org;
  if p_enabled then
    insert into private.recruiting_interview_mail_settings (organization_id, organizer_email)
    values (p_org, p_organizer)
    on conflict (organization_id) do update set organizer_email = excluded.organizer_email;
  else
    delete from private.recruiting_interview_mail_settings m where m.organization_id = p_org;
  end if;
  perform private.write_audit(p_org, 'recruiting.settings.interview_mail', 'organization', p_org::text,
    jsonb_build_object('enabled', p_enabled, 'wasEnabled', v_previous is not null,
      'organizer', case when p_enabled then p_organizer end));
  return public.recruiting_settings_view(p_org);
end;
$$;
revoke all on function public.recruiting_save_interview_mail(uuid, boolean, text) from public, anon;
grant execute on function public.recruiting_save_interview_mail(uuid, boolean, text) to authenticated;

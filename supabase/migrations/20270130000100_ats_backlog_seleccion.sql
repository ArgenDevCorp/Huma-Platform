-- Selección backlog (functional review): ATS-04, ATS-08, ATS-09, ATS-13 and the public-apply pause
-- on the careers page.
--
-- ATS-04  A draft vacancy can be discarded: draft -> closed, only while it has no applications
--         (drafts cannot receive any: adding one and the public form need an open vacancy).
-- ATS-08  A published posting of a paused vacancy keeps its content editable: the vacancy must be
--         open only to go from unpublished to published.
-- ATS-09  New stages go before the first final stage (Contratada / Descartada), a job has at most
--         one hired and one rejected stage, and a stage nobody ever passed through can be deleted.
-- ATS-13  Company default privacy notice, prefilled into new application forms.
-- Pause   While the abuse protection pauses public applications, the careers page hides the form
--         and says applications are paused (recruiting_public_apply_definition answers
--         {"paused": true}). recruiting_posting_accepts_public_apply itself is unchanged on
--         purpose: it also guards the confirmation of applications already sent and the
--         rendering of verification mails already queued, which the pause must not turn into
--         "job closed" or drop. New captures were already refused during a pause (the
--         verification mail is refused and the capture rolls back: "probá más tarde").

-- ---------------------------------------------------------------------------------------------
-- ATS-04: draft -> closed ("Descartar borrador").
-- ---------------------------------------------------------------------------------------------
create or replace function public.recruiting_set_job_status(
  p_org uuid, p_job uuid, p_expected_version integer, p_status public.recruiting_job_status
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_previous_status public.recruiting_job_status;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  v_job := private.lock_recruiting_job_for_edit(p_org, p_job, p_expected_version);
  v_previous_status := v_job.status;
  if not coalesce(
    (v_job.status = 'draft' and p_status in ('open', 'closed'))
    or (v_job.status = 'open' and p_status in ('paused', 'closed'))
    or (v_job.status = 'paused' and p_status in ('open', 'closed')),
    false
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  -- Discarding is for a vacancy that never took applications; anything else is closed from open
  -- or paused, which keeps its applications reachable as "Sin resolver".
  if v_job.status = 'draft' and p_status = 'closed' and exists (
    select 1 from public.recruiting_applications a
    where (a.organization_id, a.job_id) = (p_org, p_job)
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  update public.recruiting_jobs
     set status = p_status, version = version + 1
   where organization_id = p_org and id = p_job
   returning * into v_job;
  perform private.write_audit(
    p_org, 'recruiting.job.status_changed', 'recruiting_job', p_job::text,
    jsonb_build_object('from', v_previous_status, 'to', p_status)
  );
  return v_job;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- ATS-09: stage placement, one final stage of each kind, and deletion of unused stages.
-- ---------------------------------------------------------------------------------------------
-- A new regular stage goes right before the first final stage (hired or rejected), so "Avanzar"
-- never skips it and the final stages stay last. A hired or rejected stage can only be added
-- while the job has none of that kind (vacancies created before the suggested circuit); a second
-- one would never be used (hire and reject take the first of its kind). Existing stages keep
-- their ID and type.
create or replace function public.recruiting_save_stage(
  p_org uuid, p_job uuid, p_expected_version integer, p_stage uuid, p_name text,
  p_type public.recruiting_stage_type
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_position integer;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  v_job := private.lock_recruiting_job_for_edit(p_org, p_job, p_expected_version);
  if v_job.status in ('closed', 'archived')
    or p_name is null or length(trim(p_name)) not between 1 and 120 or p_type is null
    or (p_stage is null and p_type = 'applied') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_stage is null then
    if p_type in ('hired', 'rejected') then
      if exists (select 1 from public.recruiting_stages s
                 where (s.organization_id, s.job_id) = (p_org, p_job) and s.type = p_type) then
        raise exception 'invalid' using errcode = '22023';
      end if;
      select coalesce(max(s.position) + 1, 0) into v_position from public.recruiting_stages s
        where (s.organization_id, s.job_id) = (p_org, p_job);
    else
      select min(s.position) into v_position from public.recruiting_stages s
        where (s.organization_id, s.job_id) = (p_org, p_job) and s.type in ('hired', 'rejected');
      if v_position is null then
        select coalesce(max(s.position) + 1, 0) into v_position from public.recruiting_stages s
          where (s.organization_id, s.job_id) = (p_org, p_job);
      else
        -- One statement: the position key is deferrable, so it is checked at its end.
        update public.recruiting_stages s set position = s.position + 1
         where (s.organization_id, s.job_id) = (p_org, p_job) and s.position >= v_position;
      end if;
    end if;
    insert into public.recruiting_stages (organization_id, job_id, name, type, position)
    values (p_org, p_job, trim(p_name), p_type, v_position);
  else
    update public.recruiting_stages set name = trim(p_name)
     where organization_id = p_org and job_id = p_job and id = p_stage and type = p_type;
    if not found then
      raise exception 'invalid' using errcode = '22023';
    end if;
  end if;
  return private.finish_recruiting_job_edit(p_org, p_job, 'recruiting.job.stage_saved');
end;
$$;

-- Deletes a stage that no application is in and no history row mentions. The foreign keys from
-- applications and history cascade (20270123000100, for the organization deletion), so this
-- check is what keeps a deletion from taking applications with it: the stage row is locked
-- first, so a concurrent move into it waits and then fails its foreign key. "Recibida" and the
-- only hired or rejected stage of the job are needed by the flows and cannot be deleted.
create function public.recruiting_delete_stage(
  p_org uuid, p_job uuid, p_expected_version integer, p_stage uuid
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_stage public.recruiting_stages;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  v_job := private.lock_recruiting_job_for_edit(p_org, p_job, p_expected_version);
  if v_job.status in ('closed', 'archived') or p_stage is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select * into v_stage from public.recruiting_stages s
    where (s.organization_id, s.job_id, s.id) = (p_org, p_job, p_stage)
    for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_stage.type = 'applied'
    or (v_stage.type in ('hired', 'rejected') and not exists (
      select 1 from public.recruiting_stages s
      where (s.organization_id, s.job_id) = (p_org, p_job) and s.type = v_stage.type
        and s.id <> v_stage.id)) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if exists (select 1 from public.recruiting_applications a
             where (a.organization_id, a.job_id, a.stage_id) = (p_org, p_job, p_stage))
    or exists (select 1 from public.recruiting_application_history h
               where (h.organization_id, h.job_id) = (p_org, p_job)
                 and (h.from_stage_id = p_stage or h.to_stage_id = p_stage)) then
    raise exception 'stage_in_use' using errcode = 'P0001';
  end if;
  delete from public.recruiting_stages s where (s.organization_id, s.job_id, s.id) = (p_org, p_job, p_stage);
  return private.finish_recruiting_job_edit(p_org, p_job, 'recruiting.job.stage_deleted',
    jsonb_build_object('stageId', p_stage, 'type', v_stage.type));
end;
$$;
revoke all on function public.recruiting_delete_stage(uuid, uuid, integer, uuid) from public, anon, authenticated;
grant execute on function public.recruiting_delete_stage(uuid, uuid, integer, uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- ATS-08: same command (careers_p1_data body); the existing posting is read before the checks,
-- and publishing needs an open vacancy only when the posting is not published yet. A published
-- posting of a paused vacancy can be saved (it stays off the portal while the vacancy is paused).
-- ---------------------------------------------------------------------------------------------
create or replace function public.recruiting_save_job_posting(
  p_org uuid, p_job uuid, p_expected_version integer, p_slug text, p_title text,
  p_description text, p_published boolean, p_closes_at timestamptz default null,
  p_work_mode text default null, p_employment_type text default null, p_seniority text default null,
  p_requirements text default null, p_benefits text default null,
  p_salary_min numeric default null, p_salary_max numeric default null,
  p_salary_currency text default null, p_salary_period text default null,
  p_salary_published boolean default false
) returns public.recruiting_job_postings
language plpgsql security definer set search_path = ''
as $$
declare
  v_status public.recruiting_job_status;
  v_posting public.recruiting_job_postings;
  v_was_published boolean;
  v_requirements text := nullif(trim(p_requirements), '');
  v_benefits text := nullif(trim(p_benefits), '');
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
  select p.* into v_posting from public.recruiting_job_postings p
    where (p.organization_id, p.job_id) = (p_org, p_job);
  v_was_published := coalesce(v_posting.published, false);
  if p_published is null or p_slug is null or p_title is null or p_description is null or
     (p_published and (p_closes_at <= now()
       or not (v_status = 'open' or (v_status = 'paused' and v_was_published)))) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  -- The table checks say the same; this answers 22023 instead of a constraint error.
  if coalesce(p_work_mode not in ('onsite', 'hybrid', 'remote'), false)
    or coalesce(p_employment_type not in ('full_time', 'part_time', 'contract', 'internship', 'temporary'), false)
    or coalesce(p_seniority not in ('trainee', 'junior', 'semi_senior', 'senior', 'lead', 'manager'), false)
    or coalesce(length(v_requirements) > 10000, false) or coalesce(length(v_benefits) > 10000, false)
    or (p_salary_min is null) <> (p_salary_currency is null) or (p_salary_min is null) <> (p_salary_period is null)
    or coalesce(p_salary_min <= 0, false) or coalesce(p_salary_min >= 1e12, false)
    or (p_salary_max is not null and (p_salary_min is null or p_salary_max < p_salary_min or p_salary_max >= 1e12))
    or coalesce(p_salary_currency !~ '^[A-Z]{3}$', false)
    or coalesce(p_salary_period not in ('hour', 'month', 'year'), false)
    or (coalesce(p_salary_published, false) and p_salary_min is null) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if coalesce(v_posting.version, 0) is distinct from p_expected_version then
    raise exception 'conflict' using errcode = '40001';
  end if;
  begin
    insert into public.recruiting_job_postings as current_posting
      (organization_id, job_id, slug, title, description, published, published_at, closes_at,
       work_mode, employment_type, seniority, requirements, benefits,
       salary_min, salary_max, salary_currency, salary_period, salary_published)
    values (p_org, p_job, p_slug, trim(p_title), trim(p_description), p_published,
      case when p_published then now() end, p_closes_at,
      p_work_mode, p_employment_type, p_seniority, v_requirements, v_benefits,
      p_salary_min, p_salary_max, p_salary_currency, p_salary_period, coalesce(p_salary_published, false))
    on conflict (organization_id, job_id) do update set
      slug = excluded.slug, title = excluded.title, description = excluded.description,
      published = excluded.published, closes_at = excluded.closes_at,
      published_at = case when excluded.published then coalesce(current_posting.published_at, now()) end,
      work_mode = excluded.work_mode, employment_type = excluded.employment_type,
      seniority = excluded.seniority, requirements = excluded.requirements, benefits = excluded.benefits,
      salary_min = excluded.salary_min, salary_max = excluded.salary_max,
      salary_currency = excluded.salary_currency, salary_period = excluded.salary_period,
      salary_published = excluded.salary_published,
      version = current_posting.version + 1
    returning * into v_posting;
  exception when unique_violation then
    raise exception 'slug_taken' using errcode = '23505';
  end;
  -- The audit records which facts are set, never the salary amounts.
  perform private.write_audit(p_org, 'recruiting.posting.saved', 'recruiting_job', p_job::text,
    jsonb_build_object('published', v_posting.published, 'version', v_posting.version,
      'closesAt', v_posting.closes_at, 'workMode', v_posting.work_mode,
      'employmentType', v_posting.employment_type, 'seniority', v_posting.seniority,
      'hasSalary', v_posting.salary_min is not null, 'salaryPublished', v_posting.salary_published));
  return v_posting;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- ATS-13: default privacy notice of the company. Written by the company (HUMA ships no text: the
-- model notice is legal content, B10). Read by whoever edits a vacancy's form (prefill of a new
-- form); saved by owners and admins with the pilot on. Each form keeps its own versioned copy.
-- ---------------------------------------------------------------------------------------------
alter table private.recruiting_settings
  add column default_privacy_notice text
    constraint recruiting_settings_default_privacy_notice_check
      check (length(trim(default_privacy_notice)) between 1 and 20000);

create function public.recruiting_default_privacy_notice(p_org uuid)
returns text
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  return (select s.default_privacy_notice from private.recruiting_settings s
          where s.organization_id = p_org and s.enabled);
end;
$$;
revoke all on function public.recruiting_default_privacy_notice(uuid) from public, anon;
grant execute on function public.recruiting_default_privacy_notice(uuid) to authenticated;

-- Blank clears it. The audit says whether there is a notice and how long it is, never its text.
create function public.recruiting_save_default_privacy_notice(p_org uuid, p_notice text)
returns text
language plpgsql security definer set search_path = ''
as $$
declare
  v_notice text := nullif(trim(coalesce(p_notice, '')), '');
  v_settings private.recruiting_settings;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  if length(v_notice) > 20000 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select * into v_settings from private.recruiting_settings s where s.organization_id = p_org for update;
  if not found or not v_settings.enabled then
    raise exception 'not_enabled' using errcode = 'P0001';
  end if;
  update private.recruiting_settings s set default_privacy_notice = v_notice
   where s.organization_id = p_org;
  perform private.write_audit(p_org, 'recruiting.settings.default_privacy_notice', 'organization',
    p_org::text, jsonb_build_object('set', v_notice is not null, 'length', coalesce(length(v_notice), 0)));
  return v_notice;
end;
$$;
revoke all on function public.recruiting_save_default_privacy_notice(uuid, text) from public, anon;
grant execute on function public.recruiting_save_default_privacy_notice(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Pause on the careers page: the definition says {"paused": true} (no form) while the abuse
-- protection pauses public applications. Nothing about thresholds or the end of the pause.
-- ---------------------------------------------------------------------------------------------
create function private.recruiting_public_apply_paused(p_org uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select coalesce((select s.public_apply_paused_until > clock_timestamp()
                   from private.recruiting_settings s where s.organization_id = p_org), false);
$$;
revoke all on function private.recruiting_public_apply_paused(uuid) from public, anon, authenticated, service_role;

create or replace function public.recruiting_public_apply_definition(p_org_slug text, p_job_slug text)
returns jsonb
language sql volatile security definer set search_path = ''
as $$
  select case when private.recruiting_public_apply_paused(p.organization_id)
    then '{"paused":true}'::jsonb
    else jsonb_build_object('questionsVersion', f.questions_version, 'privacyVersion', f.privacy_version,
      'privacyNotice', f.privacy_notice, 'questions', f.questions, 'contactFields', f.contact_fields)
    end
  from public.organizations o
  join public.recruiting_job_postings p on p.organization_id = o.id
  join private.recruiting_public_forms f on f.posting_id = p.id
  where (o.slug, p.slug) = (p_org_slug, p_job_slug) and private.recruiting_posting_accepts_public_apply(p.id);
$$;

-- ATS deferred items (docs/modules/ats.md "Pendientes"):
-- a. Careers portal without open postings: the app answers 200 with the empty state when the
--    portal is enabled, and 404 only for unknown or disabled companies.
-- b. Public-apply abuse: a per-organization rolling threshold of verification mails (or the
--    daily company cap) pauses new public applications for a while and alerts owners/admins.
-- c. Applications of closed/archived vacancies are not "active" in the summaries.
-- e. Days in the current stage: recruiting_applications.stage_entered_at.
-- f. Area (department) and hiring owner editable on the vacancy.
-- g. The suggested pipeline is created with the vacancy, in one command.

-- ---------------------------------------------------------------------------------------------
-- a. Portal enabled: the company name when it is, null otherwise (no posting data; service role
--    only: the server rate limits the read). The name is the same one the postings show.
-- ---------------------------------------------------------------------------------------------
create function public.recruiting_public_portal_enabled(p_org_slug text)
returns text
language sql stable security definer set search_path = ''
as $$
  select o.name from public.organizations o
  join private.recruiting_settings s on s.organization_id = o.id
  where o.slug = p_org_slug and s.enabled and s.public_careers_enabled;
$$;
revoke all on function public.recruiting_public_portal_enabled(text) from public, anon, authenticated;
grant execute on function public.recruiting_public_portal_enabled(text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- b. Public-apply abuse pause
-- ---------------------------------------------------------------------------------------------
alter table private.recruiting_settings
  add column public_apply_paused_until timestamptz,
  -- Mails before a manual resume do not count toward the rolling threshold again.
  add column public_apply_resumed_at timestamptz,
  -- Last trip: when and why ('rolling' or 'daily_cap'), for the settings banner and so the daily
  -- cap trips (and alerts) at most once per UTC day.
  add column public_apply_paused_at timestamptz,
  add column public_apply_pause_reason text
    constraint recruiting_settings_pause_reason_check check (public_apply_pause_reason in ('rolling', 'daily_cap'));

-- Rolling window and threshold per organization (above the per-posting daily cap of 100, so one
-- busy posting alone never pauses the company) and how long the pause lasts. Not exposed.
create function private.recruiting_apply_abuse_policy()
returns table (window_seconds integer, threshold integer, pause_seconds integer)
language sql immutable set search_path = ''
as $$ select 3600, 150, 6 * 3600 $$;
revoke all on function private.recruiting_apply_abuse_policy() from public, anon, authenticated, service_role;

-- Trips the pause once (a running pause is not extended), audits it and alerts owners/admins in
-- the app (module admin: members cannot hold it) and by mail. A mail that cannot be queued never
-- undoes the pause. The daily cap refuses until 00:00 UTC anyway, so its pause lasts exactly
-- that long: it never spills into the next day nor expires (and re-trips) the same day.
create function private.recruiting_pause_public_apply(p_org uuid, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_until timestamptz;
  v_member record;
begin
  update private.recruiting_settings s
     set public_apply_paused_until = case
           when p_reason = 'daily_cap'
             then date_trunc('day', now() at time zone 'utc') at time zone 'utc' + interval '1 day'
           else now() + make_interval(secs => (select pause_seconds from private.recruiting_apply_abuse_policy()))
         end,
         public_apply_paused_at = now(),
         public_apply_pause_reason = p_reason
   where s.organization_id = p_org
     and (s.public_apply_paused_until is null or s.public_apply_paused_until <= now())
  returning s.public_apply_paused_until into v_until;
  if v_until is null then return; end if;

  perform private.write_audit(p_org, 'recruiting.public_apply.paused', 'organization', p_org::text,
    jsonb_build_object('reason', p_reason, 'pausedUntil', v_until));
  insert into public.org_notifications (organization_id, kind, module, params)
  values (p_org, 'recruiting_apply_paused', 'admin', jsonb_build_object('pausedUntil', v_until));
  for v_member in
    select m.user_id, u.email from public.memberships m join auth.users u on u.id = m.user_id
    where m.organization_id = p_org and m.status = 'active' and m.role in ('owner', 'admin')
      and u.email is not null
  loop
    begin
      perform private.email_enqueue(p_org, 'recruiting_apply_paused', null, null, 'member',
        v_member.user_id, v_member.email, jsonb_build_object('pausedUntil', v_until, 'reason', p_reason),
        null, null, null,
        'recruiting.apply_paused:' || p_org || ':' || floor(extract(epoch from v_until))::bigint
          || ':' || v_member.user_id, false);
    exception when raise_exception then
      null;
    end;
  end loop;
end;
$$;
revoke all on function private.recruiting_pause_public_apply(uuid, text) from public, anon, authenticated, service_role;

-- Same caps as before (b12_apply_mail_cap). Before them: a running pause refuses the mail, and
-- the rolling threshold or the company cap ask the caller to trip the pause (hint). Raising rolls
-- back the capture, so the wrappers write the pause in their exception handler.
create or replace function private.queue_recruiting_public_capture_email(
  p_capture uuid, p_token_hash text, p_nonce text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_capture private.recruiting_public_captures;
  v_settings private.recruiting_settings;
  v_locale text;
  v_outbox_id uuid;
  v_day timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  v_caps record;
  v_policy record;
begin
  select * into v_capture from private.recruiting_public_captures c
    where c.id = p_capture and c.token_hash = p_token_hash and c.confirmed_at is null
      and c.expires_at > clock_timestamp();
  if not found then return; end if;

  -- Same per-organization lock as email_enqueue's quota check, so concurrent captures do not
  -- overshoot these caps. The main quota is not enforced for this kind.
  perform private.email_quota_lock(v_capture.organization_id);
  select * into v_settings from private.recruiting_settings s
    where s.organization_id = v_capture.organization_id;
  if v_settings.public_apply_paused_until > now() then
    raise exception 'email_quota_exceeded' using errcode = 'P0001';
  end if;
  select * into v_caps from private.recruiting_apply_mail_caps();
  select * into v_policy from private.recruiting_apply_abuse_policy();
  if (select count(*) from public.email_outbox o
      where o.organization_id = v_capture.organization_id
        and o.created_at >= greatest(now() - make_interval(secs => v_policy.window_seconds),
                                     coalesce(v_settings.public_apply_resumed_at, '-infinity'))
        and o.kind = 'recruiting_apply_verification'
        and o.status in ('queued', 'sending', 'sent', 'failed')) >= v_policy.threshold then
    raise exception 'email_quota_exceeded' using errcode = 'P0001',
      detail = v_capture.organization_id::text, hint = 'recruiting_apply_trip:rolling';
  end if;
  if (select count(*) from public.email_outbox o
      where o.organization_id = v_capture.organization_id and o.created_at >= v_day
        and o.kind = 'recruiting_apply_verification'
        and o.status in ('queued', 'sending', 'sent', 'failed')) >= v_caps.per_org then
    -- The cap pauses (and alerts) once per UTC day: not again after a manual resume (the owner
    -- already decided to reopen) nor after an earlier daily-cap pause that day.
    raise exception 'email_quota_exceeded' using errcode = 'P0001',
      detail = v_capture.organization_id::text,
      hint = case when v_settings.public_apply_resumed_at >= v_day
                    or (v_settings.public_apply_pause_reason = 'daily_cap'
                        and v_settings.public_apply_paused_at >= v_day)
                  then 'recruiting_apply_cap'
                  else 'recruiting_apply_trip:daily_cap' end;
  end if;
  if (select count(*) from private.recruiting_public_capture_mail m
      join private.recruiting_public_captures c on c.id = m.capture_id
      join public.email_outbox o on o.id = m.outbox_id
      where c.posting_id = v_capture.posting_id and o.created_at >= v_day
        and o.status in ('queued', 'sending', 'sent', 'failed')) >= v_caps.per_posting
     or (select count(*) from public.email_outbox o
         where o.organization_id = v_capture.organization_id and o.created_at >= v_day
           and o.kind = 'recruiting_apply_verification'
           and o.to_address = v_capture.email::extensions.citext
           and o.status in ('queued', 'sending', 'sent', 'failed')) >= v_caps.per_address then
    raise exception 'email_quota_exceeded' using errcode = 'P0001';
  end if;

  select case when o.default_locale like 'en%' then 'en' else 'es' end into v_locale
    from public.organizations o where o.id = v_capture.organization_id;
  v_outbox_id := private.email_enqueue(
    v_capture.organization_id, 'recruiting_apply_verification', null, null,
    'invitee', null, v_capture.email, '{}'::jsonb, null, null, null,
    'recruiting.apply:' || v_capture.id || ':' || v_capture.token_revision, false
  );
  insert into private.recruiting_public_capture_mail (capture_id, token_revision, outbox_id, nonce, locale)
    values (v_capture.id, v_capture.token_revision, v_outbox_id, p_nonce, v_locale)
    on conflict (capture_id, token_revision) do nothing;
end;
$$;
revoke all on function private.queue_recruiting_public_capture_email(uuid, text, text)
  from public, anon, authenticated, service_role;

-- Runs in the wrappers' exception handlers (after the rollback of the attempt), so it persists.
create function private.recruiting_apply_quota_refused(p_hint text, p_detail text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_hint like 'recruiting_apply_trip:%' and p_detail ~ '^[0-9a-f-]{36}$' then
    perform private.recruiting_pause_public_apply(p_detail::uuid, substr(p_hint, 23));
  end if;
  -- Same answer for every refusal: the caller cannot tell a pause from a cap.
  return '{"status":"rate_limited","retryAfter":60}'::jsonb;
end;
$$;
revoke all on function private.recruiting_apply_quota_refused(text, text) from public, anon, authenticated, service_role;

create or replace function public.recruiting_capture_public_application_with_mail(
  p_org_slug text, p_job_slug text, p_request_id uuid, p_token_hash text,
  p_first_name text, p_last_name text, p_email text, p_questions_version integer,
  p_privacy_version integer, p_privacy_accepted boolean, p_answers jsonb, p_nonce text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_result jsonb;
  v_hint text;
  v_detail text;
begin
  if p_nonce is null or p_nonce !~ '^[A-Za-z0-9_-]{22}$' then return '{"status":"invalid"}'; end if;
  v_result := public.recruiting_capture_public_application(
    p_org_slug, p_job_slug, p_request_id, p_token_hash, p_first_name, p_last_name, p_email,
    p_questions_version, p_privacy_version, p_privacy_accepted, p_answers
  );
  if v_result ->> 'status' <> 'check_email' then return v_result; end if;
  if v_result -> 'issueConfirmation' = 'true'::jsonb then
    perform private.queue_recruiting_public_capture_email((v_result ->> 'captureId')::uuid, p_token_hash, p_nonce);
  end if;
  return '{"status":"check_email"}';
exception when raise_exception then
  if sqlerrm <> 'email_quota_exceeded' then raise; end if;
  get stacked diagnostics v_hint = pg_exception_hint, v_detail = pg_exception_detail;
  return private.recruiting_apply_quota_refused(v_hint, v_detail);
end;
$$;

create or replace function public.recruiting_rotate_public_application_token_with_mail(
  p_token_hash text, p_new_token_hash text, p_nonce text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_result jsonb;
  v_hint text;
  v_detail text;
begin
  if p_nonce is null or p_nonce !~ '^[A-Za-z0-9_-]{22}$' then return '{"status":"link_unavailable"}'; end if;
  v_result := public.recruiting_rotate_public_application_token(p_token_hash, p_new_token_hash);
  if v_result ->> 'status' <> 'check_email' then return v_result; end if;
  perform private.queue_recruiting_public_capture_email((v_result ->> 'captureId')::uuid, p_new_token_hash, p_nonce);
  return '{"status":"check_email"}';
exception when raise_exception then
  if sqlerrm <> 'email_quota_exceeded' then raise; end if;
  get stacked diagnostics v_hint = pg_exception_hint, v_detail = pg_exception_detail;
  return private.recruiting_apply_quota_refused(v_hint, v_detail);
end;
$$;

-- Owners/admins see the pause in Ajustes → Selección (with its reason, and the company time zone
-- for its end) and can resume it.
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
      'publicApplyPausedUntil', case when s.public_apply_paused_until > now() then s.public_apply_paused_until end,
      'publicApplyPauseReason', case when s.public_apply_paused_until > now() then s.public_apply_pause_reason end,
      'timezone', o.timezone,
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

create function public.recruiting_resume_public_apply(p_org uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_until timestamptz;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  select s.public_apply_paused_until into v_until from private.recruiting_settings s
    where s.organization_id = p_org for update;
  if v_until is not null and v_until > now() then
    update private.recruiting_settings s
       set public_apply_paused_until = null, public_apply_resumed_at = now()
     where s.organization_id = p_org;
    perform private.write_audit(p_org, 'recruiting.public_apply.resumed', 'organization', p_org::text,
      jsonb_build_object('pausedUntil', v_until));
  end if;
  return public.recruiting_settings_view(p_org);
end;
$$;
revoke all on function public.recruiting_resume_public_apply(uuid) from public, anon;
grant execute on function public.recruiting_resume_public_apply(uuid) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- c. Summaries: applications still open on a closed/archived vacancy are not active nor new;
--    they are counted apart as "unresolved" (retention is unchanged).
-- ---------------------------------------------------------------------------------------------
drop function public.recruiting_job_summaries(uuid, uuid[]);
create function public.recruiting_job_summaries(p_org uuid, p_jobs uuid[])
returns table (
  job_id uuid,
  filled integer,
  active integer,
  new_applications integer,
  unresolved integer,
  owner_name text,
  my_access public.access_level,
  on_team boolean
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_admin boolean;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if p_jobs is null or cardinality(p_jobs) > 100 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  v_admin := coalesce(private.has_role(p_org, array['owner', 'admin']::public.member_role[]), false);
  return query
    select j.id,
      (select count(*)::integer from public.recruiting_applications a
        where (a.organization_id, a.job_id) = (p_org, j.id) and a.status = 'hired'),
      case when j.status in ('closed', 'archived') then 0 else
        (select count(*)::integer from public.recruiting_applications a
          where (a.organization_id, a.job_id) = (p_org, j.id) and a.status = 'active') end,
      case when j.status in ('closed', 'archived') then 0 else
        (select count(*)::integer from public.recruiting_applications a
          join public.recruiting_stages s
            on (s.organization_id, s.job_id, s.id) = (a.organization_id, a.job_id, a.stage_id)
          where (a.organization_id, a.job_id) = (p_org, j.id) and a.status = 'active' and s.type = 'applied') end,
      case when j.status in ('closed', 'archived') then
        (select count(*)::integer from public.recruiting_applications a
          where (a.organization_id, a.job_id) = (p_org, j.id) and a.status = 'active') else 0 end,
      (select coalesce(nullif(trim(concat_ws(' ', pr.first_name, pr.last_name)), ''),
          case when v_admin or u.id = (select auth.uid()) then u.email::text end)
        from auth.users u left join public.profiles pr on pr.user_id = u.id
        where u.id = j.owner_user_id),
      case when private.can_access_recruiting_job(p_org, j.id, 'edit') then 'edit'::public.access_level
        else 'view'::public.access_level end,
      exists (select 1 from public.recruiting_job_team t
        where (t.organization_id, t.job_id, t.user_id) = (p_org, j.id, (select auth.uid())))
    from public.recruiting_jobs j
    where j.organization_id = p_org and j.id = any(p_jobs)
      and private.can_access_recruiting_job(p_org, j.id, 'view');
end;
$$;
revoke all on function public.recruiting_job_summaries(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.recruiting_job_summaries(uuid, uuid[]) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- e. Days in the current stage. Every command that moves an application updates stage_id, so
--    one trigger keeps the date; existing rows take their last move into the current stage.
-- ---------------------------------------------------------------------------------------------
alter table public.recruiting_applications add column stage_entered_at timestamptz;
-- The backfill must not look like activity: keep updated_at (last activity, retention clock).
alter table public.recruiting_applications disable trigger recruiting_applications_set_updated_at;
update public.recruiting_applications a
   set stage_entered_at = coalesce((
     select max(h.occurred_at) from public.recruiting_application_history h
     where (h.organization_id, h.job_id, h.application_id) = (a.organization_id, a.job_id, a.id)
       and h.to_stage_id = a.stage_id), a.created_at);
alter table public.recruiting_applications enable trigger recruiting_applications_set_updated_at;
alter table public.recruiting_applications
  alter column stage_entered_at set default now(),
  alter column stage_entered_at set not null;

create function private.recruiting_applications_stage_entered()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.stage_id is distinct from old.stage_id then
    new.stage_entered_at := now();
  else
    new.stage_entered_at := old.stage_entered_at;
  end if;
  return new;
end;
$$;
revoke all on function private.recruiting_applications_stage_entered() from public, anon, authenticated;
create trigger recruiting_applications_stage_entered
  before update on public.recruiting_applications
  for each row execute function private.recruiting_applications_stage_entered();

-- ---------------------------------------------------------------------------------------------
-- f. Area and hiring owner. g. Suggested pipeline with the vacancy.
-- ---------------------------------------------------------------------------------------------
-- Archived areas are not offered for new assignments; the one a vacancy already has stays valid.
create function private.recruiting_check_department(p_org uuid, p_department uuid, p_current uuid default null)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_department is not null and not exists (
    select 1 from public.departments d where (d.organization_id, d.id) = (p_org, p_department)
      and (d.archived_at is null or d.id is not distinct from p_current)
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.recruiting_check_department(uuid, uuid, uuid) from public, anon, authenticated;

-- Recruiters may lack the people module, so a recruiting-scoped list (like recruiting_locations).
create function public.recruiting_departments(p_org uuid)
returns table (id uuid, name text, archived boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  return query
    select d.id, d.name, d.archived_at is not null from public.departments d
    where d.organization_id = p_org
    order by lower(d.name);
end;
$$;
revoke all on function public.recruiting_departments(uuid) from public, anon;
grant execute on function public.recruiting_departments(uuid) to authenticated;

-- p_stages: the suggested stages after "applied", [{"name","type"}], names from the app's
-- language; at most 10, never "applied". All or nothing, one audit row.
drop function public.recruiting_create_job(uuid, text, integer, text, text, uuid);
create function public.recruiting_create_job(
  p_org uuid, p_title text, p_capacity integer, p_applied_stage_name text, p_description text default null,
  p_location uuid default null, p_department uuid default null, p_stages jsonb default null
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_job public.recruiting_jobs;
  v_stage jsonb;
  v_position integer := 0;
begin
  if v_actor is null or not coalesce(private.recruiting_is_enabled(p_org), false)
    or not coalesce(private.can_access(p_org, 'recruiting', 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_title is null or length(trim(p_title)) not between 1 and 120
    or p_capacity is null or p_capacity <= 0
    or p_applied_stage_name is null or length(trim(p_applied_stage_name)) not between 1 and 120
    or (p_stages is not null and (jsonb_typeof(p_stages) <> 'array' or jsonb_array_length(p_stages) > 10)) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_stages is not null and exists (
    select 1 from jsonb_array_elements(p_stages) e
    where jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'name') <> 'string'
      or length(trim(e ->> 'name')) not between 1 and 120
      or coalesce(e ->> 'type', '') not in ('screening', 'interview', 'offer', 'hired', 'rejected')
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform private.recruiting_check_location(p_org, p_location);
  perform private.recruiting_check_department(p_org, p_department);

  insert into public.recruiting_jobs (organization_id, title, description, capacity, owner_user_id,
    location_id, department_id)
  values (p_org, trim(p_title), p_description, p_capacity, v_actor, p_location, p_department)
  returning * into v_job;
  insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
  values (p_org, v_job.id, v_actor, 'recruiter', 'edit');
  insert into public.recruiting_stages (organization_id, job_id, name, type, position)
  values (p_org, v_job.id, trim(p_applied_stage_name), 'applied', 0);
  for v_stage in select e from jsonb_array_elements(coalesce(p_stages, '[]'::jsonb)) e loop
    v_position := v_position + 1;
    insert into public.recruiting_stages (organization_id, job_id, name, type, position)
    values (p_org, v_job.id, trim(v_stage ->> 'name'),
      (v_stage ->> 'type')::public.recruiting_stage_type, v_position);
  end loop;
  perform private.write_audit(p_org, 'recruiting.job.created', 'recruiting_job', v_job.id::text,
    jsonb_build_object('locationId', p_location, 'departmentId', p_department,
      'stages', v_position + 1));
  return v_job;
end;
$$;

-- p_department null clears the area; p_owner null keeps the current owner. A new owner must be
-- able to see the vacancy: an owner/admin of the company or a member of its team, active and
-- with Selección (the owner is a label and never grants access by itself).
drop function public.recruiting_update_job(uuid, uuid, integer, text, text, integer, uuid);
create function public.recruiting_update_job(
  p_org uuid, p_job uuid, p_expected_version integer, p_title text, p_description text,
  p_capacity integer, p_location uuid default null, p_department uuid default null,
  p_owner uuid default null
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_owner uuid;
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
  perform private.recruiting_check_department(p_org, p_department, v_job.department_id);
  v_owner := coalesce(p_owner, v_job.owner_user_id);
  if v_owner is distinct from v_job.owner_user_id and not (
    private.recruiting_member_eligible(p_org, v_owner)
    and (exists (select 1 from public.memberships m
                 where (m.organization_id, m.user_id) = (p_org, v_owner) and m.role in ('owner', 'admin'))
         or exists (select 1 from public.recruiting_job_team t
                    where (t.organization_id, t.job_id, t.user_id) = (p_org, p_job, v_owner)))
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  update public.recruiting_jobs
     set title = trim(p_title), description = p_description, capacity = p_capacity,
         location_id = p_location, department_id = p_department, owner_user_id = v_owner,
         version = version + 1
   where organization_id = p_org and id = p_job
   returning * into v_job;
  perform private.write_audit(p_org, 'recruiting.job.updated', 'recruiting_job', p_job::text,
    jsonb_build_object('locationId', p_location, 'departmentId', p_department, 'ownerUserId', v_owner));
  return v_job;
end;
$$;

revoke all on function
  public.recruiting_create_job(uuid, text, integer, text, text, uuid, uuid, jsonb),
  public.recruiting_update_job(uuid, uuid, integer, text, text, integer, uuid, uuid, uuid)
from public, anon;
grant execute on function
  public.recruiting_create_job(uuid, text, integer, text, text, uuid, uuid, jsonb),
  public.recruiting_update_job(uuid, uuid, integer, text, text, integer, uuid, uuid, uuid)
to authenticated;

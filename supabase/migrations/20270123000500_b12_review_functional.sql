-- B12 review, functional fixes and lows.

-- L1: adding an application by email no longer answers "conflict" when the address belongs to a
-- candidate of a vacancy outside the actor's scope.
create or replace function public.recruiting_add_application(
  p_org uuid,
  p_job uuid,
  p_request_id uuid,
  p_first_name text,
  p_last_name text,
  p_email text default null,
  p_source text default null
)
returns public.recruiting_applications
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_app public.recruiting_applications;
  v_first_name text := trim(p_first_name);
  v_last_name text := trim(p_last_name);
  v_email text := nullif(lower(trim(p_email)), '');
  v_source text := nullif(trim(p_source), '');
  v_matches uuid[];
  v_candidate uuid;
  v_stage uuid;
  v_stages uuid[];
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  -- Use the same first lock as vacancy commands and hiring. Recheck scope after waiting.
  select * into v_job
    from public.recruiting_jobs j
    where j.organization_id = p_org and j.id = p_job
    for update;
  if not found or not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_request_id is null then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select a.* into v_app
    from private.recruiting_application_add_requests r
    join public.recruiting_applications a
      on (a.organization_id, a.job_id, a.id) = (r.organization_id, r.job_id, r.application_id)
    where (r.organization_id, r.job_id, r.request_id) = (p_org, p_job, p_request_id);
  if found then
    return v_app;
  end if;

  if v_first_name is null or length(v_first_name) not between 1 and 120
    or v_last_name is null or length(v_last_name) not between 1 and 120
    or length(v_source) > 120
    or (v_email is not null and (
      length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@.]+$'
    )) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  if v_email is not null then
    -- Serialize same-tenant email resolution across vacancy locks. SQL callers never get
    -- the identity or count of matches from an inaccessible vacancy.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::text || ':' || v_email, 12712));

    -- Only candidates the actor can already see (through a vacancy in scope) are reused, the
    -- oldest first. A person known only to confidential vacancies gets a new candidate row,
    -- so the answer never reveals that they applied elsewhere (review L1).
    select array(
      select c.id from public.recruiting_candidates c
      where c.organization_id = p_org and c.email = v_email
        and exists (
          select 1 from public.recruiting_applications a
          where a.organization_id = p_org and a.candidate_id = c.id
            and private.can_access_recruiting_job(p_org, a.job_id, 'view')
        )
      order by c.created_at, c.id limit 1
    ) into v_matches;
    if cardinality(v_matches) = 1 then
      v_candidate := v_matches[1];

      select a.* into v_app from public.recruiting_applications a
      where (a.organization_id, a.job_id, a.candidate_id) = (p_org, p_job, v_candidate);
      if found then
        insert into private.recruiting_application_add_requests (organization_id, job_id, request_id, application_id)
        values (p_org, p_job, p_request_id, v_app.id);
        return v_app;
      end if;
    end if;
  end if;

  if v_job.status <> 'open' then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if v_job.capacity <= (
    select count(*) from public.recruiting_applications a
    where (a.organization_id, a.job_id) = (p_org, p_job) and a.status = 'hired'
  ) then
    raise exception 'capacity_reached' using errcode = 'P0001';
  end if;

  select array(
    select s.id from public.recruiting_stages s
    where (s.organization_id, s.job_id) = (p_org, p_job) and s.type = 'applied'
    order by s.id limit 2
  ) into v_stages;
  if cardinality(v_stages) <> 1 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  v_stage := v_stages[1];

  if v_candidate is null then
    insert into public.recruiting_candidates (organization_id, first_name, last_name, email)
    values (p_org, v_first_name, v_last_name, v_email)
    returning id into v_candidate;
  end if;

  insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id, source)
  values (p_org, p_job, v_candidate, v_stage, v_source)
  returning * into v_app;

  insert into public.recruiting_application_history (
    organization_id, job_id, application_id, application_version, type, to_stage_id
  ) values (p_org, p_job, v_app.id, v_app.version, 'application.created', v_stage);

  insert into private.recruiting_application_add_requests (organization_id, job_id, request_id, application_id)
  values (p_org, p_job, p_request_id, v_app.id);

  perform private.write_audit(p_org, 'recruiting.application.created', 'recruiting_application', v_app.id::text);
  return v_app;
end;
$$;


-- A vacancy that closes or is archived leaves the careers portal at once (review low).
create function private.recruiting_unpublish_closed_job()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.recruiting_job_postings p
     set published = false, published_at = null, version = p.version + 1
   where (p.organization_id, p.job_id) = (new.organization_id, new.id) and p.published;
  return new;
end;
$$;
revoke all on function private.recruiting_unpublish_closed_job() from public, anon, authenticated, service_role;
create trigger recruiting_jobs_unpublish_when_closed
  after update of status on public.recruiting_jobs
  for each row when (new.status in ('closed', 'archived') and old.status is distinct from new.status)
  execute function private.recruiting_unpublish_closed_job();
update public.recruiting_job_postings p
   set published = false, published_at = null, version = p.version + 1
  from public.recruiting_jobs j
 where (j.organization_id, j.id) = (p.organization_id, p.job_id)
   and j.status in ('closed', 'archived') and p.published;

-- After a hire, the person's upcoming interviews are cancelled (review low). The version bump
-- queues the cancellation mail through recruiting_queue_interview_email, as a manual cancel.
create function private.recruiting_cancel_interviews_after_hire()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  update public.recruiting_interviews i
     set cancelled_at = now(), version = i.version + 1
   where (i.organization_id, i.job_id, i.application_id) = (new.organization_id, new.job_id, new.id)
     and i.cancelled_at is null and i.starts_at > now();
  return new;
end;
$$;
revoke all on function private.recruiting_cancel_interviews_after_hire() from public, anon, authenticated, service_role;
create trigger recruiting_applications_cancel_interviews_on_hire
  after update of status on public.recruiting_applications
  for each row when (new.status = 'hired' and old.status is distinct from 'hired')
  execute function private.recruiting_cancel_interviews_after_hire();

-- Apply verification mail: the company sends it (From "<company> vía HUMA") and names the
-- vacancy, instead of "HUMA vía HUMA" with no context (review functional).
create or replace function public.email_recruiting_apply_verification_context(p_id uuid)
returns jsonb
language sql volatile security definer set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object('kind', 'recruiting_apply_verification',
      'org', jsonb_build_object('displayName', coalesce(g.display_name, g.name), 'logoPath', g.logo_path,
        'locale', g.default_locale, 'timezone', g.timezone),
      'recipient', jsonb_build_object('locale', m.locale),
      'params', jsonb_build_object('tokenHash', c.token_hash, 'jobTitle', p.title),
      'link', jsonb_build_object('purpose', 'recruiting_public_apply', 'nonce', m.nonce, 'expiresAt', c.expires_at))
    from private.recruiting_public_capture_mail m
    join private.recruiting_public_captures c on c.id = m.capture_id
    join public.email_outbox o on o.id = m.outbox_id and o.organization_id = c.organization_id
    join public.recruiting_job_postings p on p.id = c.posting_id
    join public.organizations g on g.id = c.organization_id
    where m.outbox_id = p_id and o.kind = 'recruiting_apply_verification'
      and c.token_revision = m.token_revision and c.confirmed_at is null and c.expires_at > clock_timestamp()
      and o.to_address::text = c.email and private.recruiting_posting_accepts_public_apply(c.posting_id)
  ), '{"kind":"recruiting_apply_verification","params":{"superseded":true}}'::jsonb);
$$;

-- Interview mail: the time is shown in the interview's time zone, with the company, the
-- vacancy and its location (review functional). Existing payload snapshots keep working (fields are optional).
create or replace function public.email_recruiting_interview_context(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object('kind', 'recruiting_interview',
      'org', jsonb_build_object('displayName', coalesce(g.display_name, g.name), 'logoPath', g.logo_path,
        'locale', g.default_locale, 'timezone', g.timezone),
      'params',
      jsonb_build_object('revision', jsonb_build_object(
        'id', i.id, 'startsAt', o.params -> 'startsAt', 'durationMinutes', o.params -> 'durationMinutes',
        'version', i.version, 'cancelledAt', o.params -> 'cancelledAt',
        'revisionAt', o.params -> 'revisionAt', 'locale', m.locale,
        'organizerEmail', m.organizer_email, 'recipientEmail', o.to_address,
        'timezone', i.timezone, 'companyName', coalesce(g.display_name, g.name), 'jobTitle', j.title,
        'location', nullif(concat_ws(', ', nullif(l.city, ''), l.country), '')),
        'prepared', p.payload
      ))
    from public.email_outbox o
    join public.recruiting_interviews i on i.id::text = o.params ->> 'interviewId'
      and i.organization_id = o.organization_id and i.version::text = o.params ->> 'version'
    join private.recruiting_interview_mail_identity m on m.interview_id = i.id
    join private.recruiting_interview_mail_settings s on s.organization_id = i.organization_id
      and s.organizer_email = m.organizer_email
    join public.recruiting_applications a on (a.organization_id, a.job_id, a.id) =
      (i.organization_id, i.job_id, i.application_id)
    join public.recruiting_candidates c on (c.organization_id, c.id) = (a.organization_id, a.candidate_id)
    join public.recruiting_jobs j on (j.organization_id, j.id) = (i.organization_id, i.job_id)
    join public.organizations g on g.id = i.organization_id
    left join public.locations l on (l.organization_id, l.id) = (j.organization_id, j.location_id)
    left join private.recruiting_interview_mail_payloads p on p.outbox_id = o.id
    where o.id = p_id and o.kind = 'recruiting_interview' and private.recruiting_is_enabled(i.organization_id)
      and o.to_address::text = m.recipient_email and private.email_normalize(c.email) = m.recipient_email
  ), '{"kind":"recruiting_interview","params":{"superseded":true}}'::jsonb);
$$;

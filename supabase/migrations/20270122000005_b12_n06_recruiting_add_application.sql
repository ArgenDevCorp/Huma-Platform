-- B12 N06: a manual add is atomic and retries use a client-supplied request ID scoped to the job.
create table private.recruiting_application_add_requests (
  organization_id uuid not null,
  job_id uuid not null,
  request_id uuid not null,
  application_id uuid not null,
  primary key (organization_id, job_id, request_id),
  foreign key (organization_id, job_id, application_id)
    references public.recruiting_applications (organization_id, job_id, id) on delete cascade
);
create index recruiting_application_add_requests_application_idx
  on private.recruiting_application_add_requests (organization_id, job_id, application_id);
revoke all on private.recruiting_application_add_requests from public, anon, authenticated;

create function public.recruiting_add_application(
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

    select array(
      select c.id from public.recruiting_candidates c
      where c.organization_id = p_org and c.email = v_email
      order by c.id limit 2
    ) into v_matches;
    if cardinality(v_matches) > 1 then
      raise exception 'conflict' using errcode = '40001';
    end if;
    if cardinality(v_matches) = 1 then
      v_candidate := v_matches[1];
      if not exists (
        select 1 from public.recruiting_applications a
        where a.organization_id = p_org and a.candidate_id = v_candidate
          and private.can_access_recruiting_job(p_org, a.job_id, 'view')
      ) then
        raise exception 'conflict' using errcode = '40001';
      end if;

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

revoke all on function public.recruiting_add_application(uuid, uuid, uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.recruiting_add_application(uuid, uuid, uuid, text, text, text, text)
  to authenticated;

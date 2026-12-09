-- B12 review L1 follow-up: the public confirmation accepts more than one candidate row with the
-- same address (it answered link_unavailable).

create or replace function public.recruiting_confirm_public_application(p_token_hash text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_capture private.recruiting_public_captures;
  v_posting public.recruiting_job_postings;
  v_job public.recruiting_jobs;
  v_matches uuid[];
  v_stages uuid[];
  v_candidate uuid;
  v_application uuid;
  v_confirmed timestamptz;
  v_receipt jsonb;
begin
  select * into v_capture from private.recruiting_public_captures c where c.token_hash = p_token_hash;
  if not found or v_capture.expires_at <= clock_timestamp() then return '{"status":"link_unavailable"}'; end if;
  perform private.lock_recruiting_public_apply_job(v_capture.organization_id, v_capture.job_id);
  select * into v_capture from private.recruiting_public_captures c where c.token_hash = p_token_hash for update;
  if not found or v_capture.expires_at <= clock_timestamp() then return '{"status":"link_unavailable"}'; end if;
  if v_capture.receipt is not null then return v_capture.receipt; end if;
  if not private.recruiting_posting_accepts_public_apply(v_capture.posting_id) then
    return '{"status":"job_closed"}';
  end if;

  -- Match the manual add command's advisory-key space and lock order.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(
    v_capture.organization_id::text || ':' || v_capture.email, 12712
  ));
  -- Since review L1 one address can have more than one candidate row (a recruiter without access
  -- to a confidential vacancy gets a new one). Prefer the row already applied to this vacancy,
  -- then the oldest, instead of refusing the confirmation.
  select array(
    select c.id from public.recruiting_candidates c
    where c.organization_id = v_capture.organization_id and c.email = v_capture.email
    order by exists (
        select 1 from public.recruiting_applications a
        where (a.organization_id, a.job_id, a.candidate_id) = (c.organization_id, v_capture.job_id, c.id)
      ) desc, c.created_at, c.id
    limit 1
  ) into v_matches;
  v_candidate := v_matches[1];

  if v_candidate is not null then
    select a.id into v_application from public.recruiting_applications a
      where (a.organization_id, a.job_id, a.candidate_id) =
        (v_capture.organization_id, v_capture.job_id, v_candidate);
  end if;
  if v_application is null then
    select * into v_job from public.recruiting_jobs j where j.id = v_capture.job_id;
    if v_job.capacity <= (
      select count(*) from public.recruiting_applications a
      where (a.organization_id, a.job_id) = (v_capture.organization_id, v_capture.job_id) and a.status = 'hired'
    ) then return '{"status":"job_closed"}'; end if;
    select array(
      select s.id from public.recruiting_stages s
      where (s.organization_id, s.job_id) = (v_capture.organization_id, v_capture.job_id) and s.type = 'applied'
      order by s.id limit 2
    ) into v_stages;
    if cardinality(v_stages) <> 1 then return '{"status":"job_closed"}'; end if;
    if v_candidate is null then
      insert into public.recruiting_candidates (organization_id, first_name, last_name, email)
      values (v_capture.organization_id, v_capture.first_name, v_capture.last_name, v_capture.email)
      returning id into v_candidate;
    end if;
    insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id, source)
    values (v_capture.organization_id, v_capture.job_id, v_candidate, v_stages[1], 'careers')
    returning id into v_application;
    insert into public.recruiting_application_history (
      organization_id, job_id, application_id, application_version, type, to_stage_id
    ) values (v_capture.organization_id, v_capture.job_id, v_application, 1, 'application.created', v_stages[1]);
    perform private.write_audit(v_capture.organization_id, 'recruiting.application.created',
      'recruiting_application', v_application::text);
  end if;

  -- Preserve the first verified public intake without replacing a prior candidate profile.
  insert into private.recruiting_public_application_intake (
    organization_id, job_id, application_id, posting_id, questions_version, privacy_version, answers, accepted_at
  ) values (v_capture.organization_id, v_capture.job_id, v_application, v_capture.posting_id,
    v_capture.questions_version, v_capture.privacy_version, v_capture.answers, v_capture.accepted_at)
  on conflict (organization_id, job_id, application_id) do nothing;
  select * into v_posting from public.recruiting_job_postings p where p.id = v_capture.posting_id;
  v_confirmed := clock_timestamp();
  v_receipt := jsonb_build_object('status', 'confirmed', 'confirmedAt', v_confirmed,
    'jobTitle', v_posting.title, 'organizationName',
    (select o.name from public.organizations o where o.id = v_capture.organization_id));
  update private.recruiting_public_captures c
    set application_id = v_application, confirmed_at = v_confirmed, receipt = v_receipt,
      first_name = null, last_name = null, email = null, answers = null
    where c.id = v_capture.id;
  return v_receipt;
end;
$$;

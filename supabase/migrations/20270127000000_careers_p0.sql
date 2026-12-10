-- Careers portal redesign, P0 (careers-redesign-proposal.md):
-- P0.4 company logo on the portal, the posting and the form (organizations.logo_path, B9).
-- P0.5 area (department name) on the cards; city and country apart for the JSON-LD (P0.3).
-- P0.7 origin of the application (?source=, closed list) kept from capture to confirmation.
-- P0.9 vacancy and company on /careers/confirm before confirming.

-- ---------------------------------------------------------------------------------------------
-- Public listing: same filters and limit as before, plus logo, area, city and country.
-- ---------------------------------------------------------------------------------------------
drop function public.recruiting_public_postings(text, text);
create function public.recruiting_public_postings(p_org_slug text, p_job_slug text default null)
returns table (org_name text, job_slug text, title text, description text, published_at timestamptz,
  closes_at timestamptz, location text, org_timezone text, org_logo_path text, department text,
  city text, country text)
language sql stable security definer set search_path = ''
as $$
  select o.name, p.slug, p.title, case when p_job_slug is not null then p.description end,
         p.published_at, p.closes_at,
         nullif(concat_ws(', ', nullif(l.city, ''), l.country), ''), o.timezone, o.logo_path,
         d.name, nullif(l.city, ''), l.country
  from public.organizations o
  join private.recruiting_settings s on s.organization_id = o.id
  join public.recruiting_job_postings p on p.organization_id = o.id
  join public.recruiting_jobs j on (j.organization_id, j.id) = (p.organization_id, p.job_id)
  left join public.locations l on (l.organization_id, l.id) = (j.organization_id, j.location_id)
  left join public.departments d on (d.organization_id, d.id) = (j.organization_id, j.department_id)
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
-- Enabled portal without postings: name and logo (null when unknown or disabled, the same answer
-- for both). Replaces recruiting_public_portal_enabled, which returned only the name.
-- ---------------------------------------------------------------------------------------------
drop function public.recruiting_public_portal_enabled(text);
create function public.recruiting_public_portal_profile(p_org_slug text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('name', o.name, 'logoPath', o.logo_path)
  from public.organizations o
  join private.recruiting_settings s on s.organization_id = o.id
  where o.slug = p_org_slug and s.enabled and s.public_careers_enabled;
$$;
revoke all on function public.recruiting_public_portal_profile(text) from public, anon, authenticated;
grant execute on function public.recruiting_public_portal_profile(text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- P0.7 Origin. A closed list; anything else is dropped by the server before it gets here and
-- rejected by the column. Not part of the request fingerprint: a retry keeps the first value.
-- ---------------------------------------------------------------------------------------------
alter table private.recruiting_public_captures
  add column source text check (source in ('linkedin', 'whatsapp', 'copy', 'email', 'referral', 'other'));

drop function public.recruiting_capture_public_application_with_mail(
  text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb, text);
create function public.recruiting_capture_public_application_with_mail(
  p_org_slug text, p_job_slug text, p_request_id uuid, p_token_hash text,
  p_first_name text, p_last_name text, p_email text, p_questions_version integer,
  p_privacy_version integer, p_privacy_accepted boolean, p_answers jsonb, p_nonce text,
  p_source text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_result jsonb;
  v_hint text;
  v_detail text;
  v_source text := case when p_source in ('linkedin', 'whatsapp', 'copy', 'email', 'referral', 'other')
    then p_source end;
begin
  if p_nonce is null or p_nonce !~ '^[A-Za-z0-9_-]{22}$' then return '{"status":"invalid"}'; end if;
  v_result := public.recruiting_capture_public_application(
    p_org_slug, p_job_slug, p_request_id, p_token_hash, p_first_name, p_last_name, p_email,
    p_questions_version, p_privacy_version, p_privacy_accepted, p_answers
  );
  if v_result ->> 'status' <> 'check_email' then return v_result; end if;
  if v_source is not null then
    update private.recruiting_public_captures c set source = v_source
      where c.id = (v_result ->> 'captureId')::uuid and c.source is null and c.confirmed_at is null;
  end if;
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
revoke all on function public.recruiting_capture_public_application_with_mail(
  text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb, text, text)
  from public, anon, authenticated;
grant execute on function public.recruiting_capture_public_application_with_mail(
  text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb, text, text)
  to service_role;

-- ---------------------------------------------------------------------------------------------
-- P0.9 The confirmation screen shows the vacancy and the company before the button. Only for a
-- live token: an unknown or expired one answers exactly as before. Only while the posting still
-- takes public applications (the same check as confirming): once it is unpublished, closed or the
-- portal is off, the row may carry a draft title, so a live link answers the bare "ready" it
-- answered before P0.9 and confirming says job_closed.
-- ---------------------------------------------------------------------------------------------
create or replace function public.recruiting_inspect_public_application(p_token_hash text)
returns jsonb
language sql volatile security definer set search_path = ''
as $$
  select coalesce((
    select coalesce(c.receipt, case when private.recruiting_posting_accepts_public_apply(c.posting_id)
      then jsonb_build_object('status', 'ready', 'jobTitle', p.title,
        'organizationName', o.name, 'orgSlug', o.slug, 'logoPath', o.logo_path)
      else '{"status":"ready"}'::jsonb end)
    from private.recruiting_public_captures c
    join public.recruiting_job_postings p on p.id = c.posting_id
    join public.organizations o on o.id = c.organization_id
    where c.token_hash = p_token_hash and c.expires_at > now()
  ), '{"status":"link_unavailable"}'::jsonb);
$$;

-- ---------------------------------------------------------------------------------------------
-- Confirmation (review round 3 body): the new application records 'careers' or
-- 'careers:<source>'; an application that already existed keeps its own source. The receipt
-- also carries the company slug and logo (link to the portal after confirming).
-- ---------------------------------------------------------------------------------------------
create or replace function public.recruiting_confirm_public_application(p_token_hash text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_capture private.recruiting_public_captures;
  v_posting public.recruiting_job_postings;
  v_job public.recruiting_jobs;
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
  select c.id, a.id into v_candidate, v_application
  from public.recruiting_candidates c
  join public.recruiting_applications a
    on (a.organization_id, a.job_id, a.candidate_id) = (c.organization_id, v_capture.job_id, c.id)
  where c.organization_id = v_capture.organization_id and c.email = v_capture.email
  order by c.created_at, c.id
  limit 1;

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
    insert into public.recruiting_candidates (organization_id, first_name, last_name, email)
    values (v_capture.organization_id, v_capture.first_name, v_capture.last_name, v_capture.email)
    returning id into v_candidate;
    insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id, source)
    values (v_capture.organization_id, v_capture.job_id, v_candidate, v_stages[1],
      'careers' || coalesce(':' || v_capture.source, ''))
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
  select jsonb_build_object('status', 'confirmed', 'confirmedAt', v_confirmed,
      'jobTitle', v_posting.title, 'organizationName', o.name, 'orgSlug', o.slug, 'logoPath', o.logo_path)
    into v_receipt
    from public.organizations o where o.id = v_capture.organization_id;
  update private.recruiting_public_captures c
    set application_id = v_application, confirmed_at = v_confirmed, receipt = v_receipt,
      first_name = null, last_name = null, email = null, answers = null
    where c.id = v_capture.id;
  return v_receipt;
end;
$$;

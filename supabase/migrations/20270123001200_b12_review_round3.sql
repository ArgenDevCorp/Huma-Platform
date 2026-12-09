-- B12 review, round 3 (two independent reviews of the pilot branch). One migration per round so
-- the earlier files stay as they were reviewed.

-- ---------------------------------------------------------------------------------------------
-- (medium) Member names in vacancy lists. A profile without a name fell back to the account
-- email, which only owners and admins see elsewhere (list_org_members). Everyone else gets a
-- neutral label; the caller always sees their own address.
-- ---------------------------------------------------------------------------------------------
create or replace function public.recruiting_job_people(p_org uuid, p_job uuid)
returns table (
  user_id uuid,
  display_name text,
  team_role public.recruiting_job_team_role,
  team_access public.access_level
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_editor boolean;
  v_admin boolean;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false)
    or not exists (select 1 from public.recruiting_jobs j where (j.organization_id, j.id) = (p_org, p_job)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_editor := coalesce(private.can_access_recruiting_job(p_org, p_job, 'edit'), false);
  v_admin := coalesce(private.has_role(p_org, array['owner', 'admin']::public.member_role[]), false);
  -- Editors also get the members who could join the team: the picker needs them, and a
  -- recruiter who can delegate the vacancy has to know who may be added.
  return query
    select m.user_id,
      coalesce(nullif(trim(concat_ws(' ', pr.first_name, pr.last_name)), ''),
        case when v_admin or m.user_id = (select auth.uid()) then u.email::text end,
        'Miembro ' || left(m.user_id::text, 8)),
      t.role, t.access
    from public.memberships m
    left join public.profiles pr on pr.user_id = m.user_id
    left join auth.users u on u.id = m.user_id
    left join public.recruiting_job_team t
      on (t.organization_id, t.job_id, t.user_id) = (p_org, p_job, m.user_id)
    where m.organization_id = p_org
      and (t.user_id is not null
        or (v_editor and m.status = 'active' and private.recruiting_member_eligible(p_org, m.user_id)))
    order by 2, 1;
end;
$$;

create or replace function public.recruiting_job_summaries(p_org uuid, p_jobs uuid[])
returns table (
  job_id uuid,
  filled integer,
  active integer,
  new_applications integer,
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
      (select count(*)::integer from public.recruiting_applications a
        where (a.organization_id, a.job_id) = (p_org, j.id) and a.status = 'active'),
      (select count(*)::integer from public.recruiting_applications a
        join public.recruiting_stages s
          on (s.organization_id, s.job_id, s.id) = (a.organization_id, a.job_id, a.stage_id)
        where (a.organization_id, a.job_id) = (p_org, j.id) and a.status = 'active' and s.type = 'applied'),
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

-- ---------------------------------------------------------------------------------------------
-- (low) A public confirmation reuses only a candidate row already applied to this vacancy.
-- Rows known only to other vacancies (possibly confidential, named by another recruiter) are
-- never attached: the verified capture creates its own row, as recruiting_add_application does
-- for rows the actor cannot see (L1).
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

-- ---------------------------------------------------------------------------------------------
-- (low) Posting slugs. A draft slug no longer blocks other vacancies: only published postings
-- (already public on the careers page) hold a slug, so saving a draft cannot reveal a hidden
-- vacancy's slug. Publishing with a slug in use answers a generic slug_taken.
-- ---------------------------------------------------------------------------------------------
alter table public.recruiting_job_postings drop constraint recruiting_job_postings_organization_id_slug_key;
create unique index recruiting_job_postings_published_slug_key
  on public.recruiting_job_postings (organization_id, slug) where published;
create index recruiting_job_postings_slug_idx on public.recruiting_job_postings (organization_id, slug);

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
    -- No constraint detail: it would echo the other posting's key.
    raise exception 'slug_taken' using errcode = '23505';
  end;
  perform private.write_audit(p_org, 'recruiting.posting.saved', 'recruiting_job', p_job::text,
    jsonb_build_object('published', v_posting.published, 'version', v_posting.version));
  return v_posting;
end;
$$;

-- The public capture looks the posting up by slug: with drafts sharing a slug, take the
-- published one.
create or replace function public.recruiting_capture_public_application(
  p_org_slug text, p_job_slug text, p_request_id uuid, p_token_hash text,
  p_first_name text, p_last_name text, p_email text,
  p_questions_version integer, p_privacy_version integer, p_privacy_accepted boolean, p_answers jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_posting public.recruiting_job_postings;
  v_form private.recruiting_public_forms;
  v_capture private.recruiting_public_captures;
  v_fingerprint bytea;
  v_first text := nullif(trim(p_first_name), '');
  v_last text := nullif(trim(p_last_name), '');
  v_email text := private.email_normalize(p_email);
  v_errors jsonb := '{}'::jsonb;
  v_question jsonb;
  v_key text;
  v_value jsonb;
begin
  select p.* into v_posting from public.recruiting_job_postings p
  join public.organizations o on o.id = p.organization_id
  where (o.slug, p.slug) = (p_org_slug, p_job_slug)
  order by p.published desc, p.id
  limit 1;
  if not found then return '{"status":"job_closed"}'; end if;
  perform private.lock_recruiting_public_apply_job(v_posting.organization_id, v_posting.job_id);
  if not private.recruiting_posting_accepts_public_apply(v_posting.id)
    or not exists (select 1 from public.recruiting_job_postings p where p.id = v_posting.id and p.slug = p_job_slug) then
    return '{"status":"job_closed"}';
  end if;
  select * into v_form from private.recruiting_public_forms f where f.posting_id = v_posting.id for share;
  if not found then return '{"status":"job_closed"}'; end if;

  if p_request_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_answers) is distinct from 'object' or pg_column_size(p_answers) > 16384 then
    return '{"status":"invalid"}';
  end if;
  if v_first is null or length(v_first) > 120 then v_errors := v_errors || '{"firstName":"invalid"}'; end if;
  if v_last is null or length(v_last) > 120 then v_errors := v_errors || '{"lastName":"invalid"}'; end if;
  if v_email is null then v_errors := v_errors || '{"email":"invalid"}'; end if;
  if p_privacy_accepted is distinct from true then v_errors := v_errors || '{"privacy":"required"}'; end if;
  if v_errors <> '{}'::jsonb then return jsonb_build_object('status', 'invalid', 'fields', v_errors); end if;

  v_fingerprint := extensions.digest(jsonb_build_array(v_first, v_last, v_email,
    p_questions_version, p_privacy_version, p_answers)::text, 'sha256');
  select * into v_capture from private.recruiting_public_captures c
    where (c.posting_id, c.request_id) = (v_posting.id, p_request_id) for update;
  if found then
    if v_capture.expires_at <= clock_timestamp() then return '{"status":"link_unavailable"}'; end if;
    if v_capture.fingerprint is distinct from v_fingerprint then
      return '{"status":"request_conflict"}';
    end if;
    return jsonb_build_object('status', 'check_email', 'captureId', v_capture.id,
      'tokenRevision', v_capture.token_revision,
      'issueConfirmation', v_capture.confirmed_at is null and v_capture.token_hash = p_token_hash);
  end if;

  if (v_form.questions_version, v_form.privacy_version) is distinct from
     (p_questions_version, p_privacy_version) then
    return jsonb_build_object('status', 'form_changed', 'questionsVersion', v_form.questions_version,
      'privacyVersion', v_form.privacy_version);
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_answers) k
    where not exists (select 1 from jsonb_array_elements(v_form.questions) q where q ->> 'id' = k)
  ) then return '{"status":"invalid"}'; end if;
  for v_question in select q from jsonb_array_elements(v_form.questions) q loop
    v_key := v_question ->> 'id';
    if v_key is null or length(v_key) not between 1 and 100 then return '{"status":"form_unavailable"}'; end if;
    v_value := p_answers -> v_key;
    if v_value is null or v_value = 'null'::jsonb then
      if v_question -> 'required' = 'true'::jsonb then
        v_errors := v_errors || jsonb_build_object('question:' || v_key, 'required');
      end if;
    elsif not coalesce(case v_question ->> 'type'
      when 'short_text' then jsonb_typeof(v_value) = 'string' and length(trim(v_value #>> '{}')) between 1 and 300
      when 'long_text' then jsonb_typeof(v_value) = 'string' and length(trim(v_value #>> '{}')) between 1 and 4000
      when 'single_choice' then jsonb_typeof(v_value) = 'string' and v_question -> 'options' @> jsonb_build_array(v_value)
      when 'yes_no' then jsonb_typeof(v_value) = 'boolean'
      else false end, false) then
      v_errors := v_errors || jsonb_build_object('question:' || v_key, 'invalid');
    end if;
  end loop;
  if v_errors <> '{}'::jsonb then return jsonb_build_object('status', 'invalid', 'fields', v_errors); end if;

  insert into private.recruiting_public_captures (posting_id, organization_id, job_id, request_id,
    fingerprint, token_hash, first_name, last_name, email, answers, questions_version, privacy_version)
  values (v_posting.id, v_posting.organization_id, v_posting.job_id, p_request_id, v_fingerprint,
    p_token_hash, v_first, v_last, v_email, p_answers, p_questions_version, p_privacy_version)
  returning * into v_capture;
  return jsonb_build_object('status', 'check_email', 'captureId', v_capture.id,
    'tokenRevision', v_capture.token_revision, 'issueConfirmation', true);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- (low) recruiting_rejection_reasons is read only through recruiting_rejection_reasons_for. Its
-- policy called private.recruiting_is_enabled, which authenticated cannot execute (direct reads
-- failed closed). Direct reads are removed instead of widening that helper.
-- ---------------------------------------------------------------------------------------------
drop policy recruiting_rejection_reasons_view on public.recruiting_rejection_reasons;
revoke select on public.recruiting_rejection_reasons from authenticated;

-- ---------------------------------------------------------------------------------------------
-- (high) Retention. An application still "active" on a closed or archived vacancy no longer
-- keeps the person forever: closing a vacancy does not touch its applications and a closed
-- vacancy cannot be reopened nor its applications rejected. Such an application counts from the
-- vacancy's last change (its closure), so the period starts when the process ends.
-- ---------------------------------------------------------------------------------------------
create function private.recruiting_application_keeps(
  p_status public.recruiting_application_status, p_job_status public.recruiting_job_status
)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_status = 'hired' or (p_status = 'active' and p_job_status not in ('closed', 'archived'));
$$;
revoke all on function private.recruiting_application_keeps(public.recruiting_application_status,
  public.recruiting_job_status) from public, anon, authenticated, service_role;

create function private.recruiting_candidate_kept(p_org uuid, p_candidate uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.recruiting_applications a
    join public.recruiting_jobs j on (j.organization_id, j.id) = (a.organization_id, a.job_id)
    where (a.organization_id, a.candidate_id) = (p_org, p_candidate)
      and private.recruiting_application_keeps(a.status, j.status)
  );
$$;
revoke all on function private.recruiting_candidate_kept(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function private.recruiting_retention_preview(
  p_org uuid,
  p_as_of timestamptz,
  p_limit integer default 100,
  p_after_expires_at timestamptz default null,
  p_after_candidate uuid default null
)
returns table (
  candidate_id uuid,
  expires_at timestamptz,
  application_ids uuid[],
  cv_file_ids uuid[]
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_retention_days integer;
begin
  if p_org is null or p_as_of is null or not isfinite(p_as_of)
    or p_limit is null or p_limit not between 1 and 200
    or (p_after_expires_at is null) <> (p_after_candidate is null)
    or (p_after_expires_at is not null and not isfinite(p_after_expires_at)) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select coalesce(s.retention_days, private.recruiting_default_retention_days()) into v_retention_days
  from private.recruiting_settings s where s.organization_id = p_org;
  if v_retention_days is null then return; end if;

  return query
    with candidates as (
      select c.id, a.ids,
        greatest(c.updated_at, a.latest_update) + make_interval(hours => v_retention_days * 24) as expiry
      from public.recruiting_candidates c
      cross join lateral (
        select array_agg(app.id order by app.id) as ids,
          max(greatest(app.updated_at, case when app.status = 'active' and j.status in ('closed', 'archived')
            then j.updated_at end)) as latest_update,
          bool_or(private.recruiting_application_keeps(app.status, j.status)) as keep
        from public.recruiting_applications app
        join public.recruiting_jobs j on (j.organization_id, j.id) = (app.organization_id, app.job_id)
        where (app.organization_id, app.candidate_id) = (p_org, c.id)
      ) a
      where c.organization_id = p_org and not coalesce(a.keep, false)
    ),
    batch as (
      select c.id, c.expiry, c.ids from candidates c
      where c.expiry <= p_as_of
        and (p_after_expires_at is null or (c.expiry, c.id) > (p_after_expires_at, p_after_candidate))
      order by c.expiry, c.id
      limit p_limit
    )
    select b.id, b.expiry, coalesce(b.ids, array[]::uuid[]), array(
      select f.file_id from private.recruiting_application_files f
      where f.organization_id = p_org and f.application_id = any(b.ids)
      order by f.file_id
    )
    from batch b
    order by b.expiry, b.id;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- (medium) Mail of a person whose data is deleted. Their recruiting mails still queued are
-- cancelled, and the address and params of every recruiting mail to them are erased (interview
-- payloads go with the address, see recruiting_interview_payload_address_purged).
-- Candidates match by recipient_id; p_email also matches apply-verification mails (they carry
-- no recipient_id). The purge passes no address: a live verification of a new application by
-- the same person must still go out.
-- ---------------------------------------------------------------------------------------------
create function private.recruiting_forget_mail(p_org uuid, p_candidates uuid[], p_email text)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.email_outbox o
     set status = case when o.status in ('queued', 'sending') then 'suppressed'::public.email_status
                       else o.status end,
         last_error_code = case when o.status in ('queued', 'sending') then 'subject_deleted'
                                else o.last_error_code end,
         locked_until = case when o.status in ('queued', 'sending') then null else o.locked_until end,
         to_address = null,
         address_purged_at = coalesce(o.address_purged_at, now()),
         params = '{}'::jsonb
   where o.organization_id = p_org
     and o.kind in ('recruiting_rejection', 'recruiting_interview', 'recruiting_apply_verification')
     and (o.recipient_id = any (coalesce(p_candidates, '{}'::uuid[]))
       or (p_email is not null and o.to_address = p_email::extensions.citext));
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function private.recruiting_forget_mail(uuid, uuid[], text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- (low) Purge: takes the per-address advisory locks of the commands that reuse a candidate,
-- locks the rows and checks again before deleting, so an application confirmed at the same time
-- is not deleted by the cascade; CV files are derived from the rows actually deleted (the audit
-- counted one file too many per candidate without a CV). (medium) Their mail is forgotten too.
-- ---------------------------------------------------------------------------------------------
create or replace function public.recruiting_purge_expired(p_limit integer default 100)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_org uuid;
  v_left integer := least(greatest(coalesce(p_limit, 100), 1), 200);
  v_ids uuid[];
  v_files uuid[];
  v_email text;
  v_count integer;
  v_total integer := 0;
begin
  for v_org in select s.organization_id from private.recruiting_settings s order by 1 loop
    exit when v_left <= 0;
    select coalesce(array_agg(p.candidate_id), '{}') into v_ids
      from private.recruiting_retention_preview(v_org, now(), v_left) p;
    continue when cardinality(v_ids) = 0;

    for v_email in
      select distinct private.email_normalize(c.email) from public.recruiting_candidates c
      where c.organization_id = v_org and c.id = any (v_ids) and private.email_normalize(c.email) is not null
      order by 1
    loop
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_org::text || ':' || v_email, 12712));
    end loop;
    perform 1 from public.recruiting_candidates c
      where c.organization_id = v_org and c.id = any (v_ids) order by c.id for update;
    perform 1 from public.recruiting_applications a
      where a.organization_id = v_org and a.candidate_id = any (v_ids) order by a.id for update;
    -- New snapshot: anything committed while waiting for the locks is seen here.
    select coalesce(array_agg(c.id), '{}') into v_ids from public.recruiting_candidates c
      where c.organization_id = v_org and c.id = any (v_ids)
        and not private.recruiting_candidate_kept(v_org, c.id);
    continue when cardinality(v_ids) = 0;

    select coalesce(array_agg(distinct f.file_id), '{}') into v_files
      from private.recruiting_application_files f
      join public.recruiting_applications a
        on (a.organization_id, a.job_id, a.id) = (f.organization_id, f.job_id, f.application_id)
      where a.organization_id = v_org and a.candidate_id = any (v_ids);
    insert into private.recruiting_object_trash (organization_id, object_path)
      select v_org, sf.object_path from public.stored_files sf
      where sf.organization_id = v_org and sf.id = any (v_files)
    on conflict (object_path) do nothing;
    perform private.recruiting_forget_mail(v_org, v_ids, null);
    delete from public.recruiting_candidates c where c.organization_id = v_org and c.id = any (v_ids);
    get diagnostics v_count = row_count;
    delete from public.stored_files sf where sf.organization_id = v_org and sf.id = any (v_files);
    perform private.write_audit(v_org, 'recruiting.retention.purge', 'organization', v_org::text,
      jsonb_build_object('candidates', v_count, 'files', cardinality(v_files)));
    v_total := v_total + v_count;
    v_left := v_left - v_count;
  end loop;
  return v_total;
end;
$$;

create or replace function public.recruiting_subject_delete(p_org uuid, p_email text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := private.email_normalize(p_email);
  v_ids uuid[];
  v_files uuid[];
  v_candidates integer;
  v_captures integer;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  if v_email is null or length(v_email) > 254 or position('@' in v_email) < 2 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::text || ':' || v_email, 12712));
  select coalesce(array_agg(c.id), '{}') into v_ids from public.recruiting_candidates c
  where c.organization_id = p_org and c.email = v_email;
  select coalesce(array_agg(f.file_id), '{}') into v_files
  from private.recruiting_application_files f
  join public.recruiting_applications a on (a.organization_id, a.job_id, a.id) = (f.organization_id, f.job_id, f.application_id)
  where a.organization_id = p_org and a.candidate_id = any (v_ids);

  insert into private.recruiting_object_trash (organization_id, object_path)
    select p_org, sf.object_path from public.stored_files sf where sf.organization_id = p_org and sf.id = any (v_files)
  on conflict (object_path) do nothing;
  perform private.recruiting_forget_mail(p_org, v_ids, v_email);
  delete from public.recruiting_candidates c where c.organization_id = p_org and c.id = any (v_ids);
  get diagnostics v_candidates = row_count;
  delete from public.stored_files sf where sf.organization_id = p_org and sf.id = any (v_files);
  delete from private.recruiting_public_captures pc where pc.organization_id = p_org and pc.email = v_email;
  get diagnostics v_captures = row_count;

  perform private.write_audit(p_org, 'recruiting.subject.delete', 'organization', p_org::text,
    jsonb_build_object('candidates', v_candidates, 'files', cardinality(v_files), 'captures', v_captures));
  return jsonb_build_object('candidates', v_candidates, 'files', cardinality(v_files), 'pendingApplications', v_captures);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- (low) Rejection mail. Queued by recruiting_transition_application, which knows the reason: a
-- person who withdrew or did not show up gets no "we chose other people" mail. The trigger is
-- gone (it did not know the reason). (medium) The worker checks at send time that the
-- application still exists and is still rejected in the same version; otherwise the mail is
-- suppressed as superseded.
-- ---------------------------------------------------------------------------------------------
drop trigger recruiting_applications_rejection_mail on public.recruiting_applications;
drop function private.queue_recruiting_rejection_email();

create function private.recruiting_queue_rejection_email(
  p_app public.recruiting_applications, p_reason_code text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_candidate public.recruiting_candidates;
  v_title text;
begin
  if p_reason_code in ('withdrew', 'no_show') then return; end if;
  if not exists (select 1 from private.recruiting_settings s
                 where s.organization_id = p_app.organization_id and s.enabled and s.rejection_mail_enabled) then
    return;
  end if;
  select c.* into v_candidate from public.recruiting_candidates c
  where (c.organization_id, c.id) = (p_app.organization_id, p_app.candidate_id);
  if v_candidate.email is null then return; end if;
  select j.title into v_title from public.recruiting_jobs j
  where (j.organization_id, j.id) = (p_app.organization_id, p_app.job_id);
  begin
    perform private.email_enqueue(
      p_app.organization_id, 'recruiting_rejection', null, null, 'invitee', v_candidate.id, v_candidate.email,
      jsonb_build_object('applicationId', p_app.id, 'version', p_app.version, 'jobTitle', v_title),
      null, null, null, 'recruiting.rejection:' || p_app.id || ':' || p_app.version, true);
  exception when raise_exception then
    if sqlerrm <> 'email_quota_exceeded' then raise; end if;
    perform private.write_audit(p_app.organization_id, 'recruiting.rejection.mail_quota',
      'recruiting_application', p_app.id::text);
  end;
end;
$$;
revoke all on function private.recruiting_queue_rejection_email(public.recruiting_applications, text)
  from public, anon, authenticated, service_role;

create or replace function public.recruiting_transition_application(
  p_org uuid,
  p_job uuid,
  p_application uuid,
  p_expected_version integer,
  p_action text,
  p_to_stage uuid default null,
  p_reason_code text default null,
  p_note text default null
)
returns public.recruiting_applications
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_app public.recruiting_applications;
  v_from public.recruiting_stages;
  v_to public.recruiting_stages;
  v_destination uuid := p_to_stage;
  v_note text := nullif(trim(p_note), '');
  v_code text := nullif(trim(p_reason_code), '');
  v_next_status public.recruiting_application_status;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select j.* into v_job from public.recruiting_jobs j
  where (j.organization_id, j.id) = (p_org, p_job)
  for update;
  if not found or not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select a.* into v_app from public.recruiting_applications a
  where (a.organization_id, a.job_id, a.id) = (p_org, p_job, p_application)
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_expected_version is null or p_expected_version <= 0 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_expected_version <> v_app.version then
    raise exception 'conflict' using errcode = '40001';
  end if;
  if p_action is null or p_action not in ('move', 'reject', 'reopen')
    or v_job.status not in ('open', 'paused') or v_app.status = 'hired'
    or length(v_note) > 500
    or (p_action = 'reopen' and v_note is null)
    or (p_action = 'reject' and (v_code is null or not exists (
      select 1 from public.recruiting_rejection_reasons_for(p_org) r where r.code = v_code and r.active)))
    or (p_action <> 'reject' and v_code is not null) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select s.* into v_from from public.recruiting_stages s
  where (s.organization_id, s.job_id, s.id) = (p_org, p_job, v_app.stage_id);

  if p_action = 'reopen' then
    if v_app.status <> 'rejected' or v_from.type <> 'rejected' then
      raise exception 'invalid' using errcode = '22023';
    end if;
    select h.from_stage_id into v_destination from public.recruiting_application_history h
    where (h.organization_id, h.job_id, h.application_id) = (p_org, p_job, p_application)
      and h.type = 'application.stage_changed' and h.to_stage_id = v_app.stage_id
      and h.application_version <= v_app.version
    order by h.application_version desc
    limit 1;
    if not found or (p_to_stage is not null and p_to_stage <> v_destination) then
      raise exception 'invalid' using errcode = '22023';
    end if;
  elsif v_app.status <> 'active' or v_from.type in ('hired', 'rejected') then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select s.* into v_to from public.recruiting_stages s
  where (s.organization_id, s.job_id, s.id) = (p_org, p_job, v_destination);
  if not found or v_to.id = v_from.id
    or (p_action = 'reject' and v_to.type <> 'rejected')
    or (p_action in ('move', 'reopen') and v_to.type in ('hired', 'rejected')) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_action = 'move' and exists (
    select 1 from public.recruiting_stages s
    where (s.organization_id, s.job_id) = (p_org, p_job)
      and s.type not in ('hired', 'rejected')
      and s.position > least(v_from.position, v_to.position)
      and s.position < greatest(v_from.position, v_to.position)
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  v_next_status := (case when p_action = 'reject' then 'rejected' else 'active' end)::public.recruiting_application_status;
  update public.recruiting_applications
  set stage_id = v_to.id, status = v_next_status, version = version + 1
  where (organization_id, job_id, id) = (p_org, p_job, p_application)
  returning * into v_app;

  insert into public.recruiting_application_history (
    organization_id, job_id, application_id, application_version, type, from_stage_id, to_stage_id,
    reason_code, note
  ) values (p_org, p_job, p_application, v_app.version, 'application.stage_changed', v_from.id, v_to.id,
    v_code, v_note);
  if p_action = 'reject' then
    perform private.recruiting_queue_rejection_email(v_app, v_code);
  end if;

  perform private.write_audit(
    p_org, 'recruiting.application.stage_changed', 'recruiting_application', p_application::text,
    jsonb_build_object('jobId', p_job, 'fromStageId', v_from.id, 'toStageId', v_to.id, 'version', v_app.version,
      'reasonCode', v_code)
  );
  return v_app;
end;
$$;

-- Rows queued before this migration carry no version: they only need the application to be
-- rejected still.
create function public.email_recruiting_rejection_context(p_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if exists (
    select 1 from public.email_outbox o
    join public.recruiting_applications a
      on a.organization_id = o.organization_id and a.id::text = o.params ->> 'applicationId'
    join public.recruiting_candidates c on (c.organization_id, c.id) = (a.organization_id, a.candidate_id)
    where o.id = p_id and o.kind = 'recruiting_rejection' and a.status = 'rejected'
      and (o.params ->> 'version' is null or o.params ->> 'version' = a.version::text)
      and o.to_address is not null
      and lower(o.to_address::text) = private.email_normalize(c.email)
  ) then
    return public.email_render_context(p_id);
  end if;
  return '{"kind":"recruiting_rejection","params":{"superseded":true}}'::jsonb;
end;
$$;
revoke all on function public.email_recruiting_rejection_context(uuid) from public, anon, authenticated;
grant execute on function public.email_recruiting_rejection_context(uuid) to service_role;

-- ---------------------------------------------------------------------------------------------
-- (low) With the pilot off the data is still kept until the purge, so owners and admins keep
-- the data requests screen: the view tells the app whether the company has Selección data.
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
        or exists (select 1 from private.recruiting_public_captures pc where pc.organization_id = p_org))
    from public.organizations o
    left join private.recruiting_settings s on s.organization_id = o.id
    where o.id = p_org
  );
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- (low) The access export gives each form answer with its question, and the privacy notice the
-- person accepted (Ley 25.326 art. 15: clear and intelligible). Answers whose form version is
-- gone (it goes with the posting) are exported as stored.
-- ---------------------------------------------------------------------------------------------
create function private.recruiting_intake_export(
  p_org uuid, p_job uuid, p_application uuid
)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'formAnswers', case when v.questions is null then i.answers else
      coalesce((
        select jsonb_agg(jsonb_build_object('question', q.value ->> 'label', 'answer', i.answers -> (q.value ->> 'id'))
          order by q.ordinality)
        from jsonb_array_elements(v.questions) with ordinality q(value, ordinality)
        where i.answers ? (q.value ->> 'id')
      ), '[]'::jsonb) || coalesce((
        select jsonb_agg(jsonb_build_object('question', k.key, 'answer', k.value) order by k.key)
        from jsonb_each(i.answers) k
        where not exists (select 1 from jsonb_array_elements(v.questions) q2 where q2.value ->> 'id' = k.key)
      ), '[]'::jsonb) end,
    'privacyNoticeAccepted', jsonb_build_object('version', i.privacy_version, 'at', i.accepted_at,
      'text', v.privacy_notice))
  from private.recruiting_public_application_intake i
  left join private.recruiting_public_form_versions v
    on (v.posting_id, v.questions_version, v.privacy_version) = (i.posting_id, i.questions_version, i.privacy_version)
  where (i.organization_id, i.job_id, i.application_id) = (p_org, p_job, p_application);
$$;
revoke all on function private.recruiting_intake_export(uuid, uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.recruiting_subject_export(p_org uuid, p_email text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_email text := private.email_normalize(p_email);
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  if v_email is null or length(v_email) > 254 or position('@' in v_email) < 2 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform private.write_audit(p_org, 'recruiting.subject.export', 'organization', p_org::text,
    jsonb_build_object('candidates', (select count(*) from public.recruiting_candidates c
      where c.organization_id = p_org and c.email = v_email)));
  return jsonb_build_object(
    'email', v_email,
    'generatedAt', now(),
    'candidates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'firstName', c.first_name, 'lastName', c.last_name, 'email', c.email,
        'createdAt', c.created_at, 'updatedAt', c.updated_at,
        'applications', coalesce((
          select jsonb_agg(jsonb_build_object(
            'vacancy', j.title, 'status', a.status, 'stage', s.name, 'source', a.source,
            'createdAt', a.created_at, 'updatedAt', a.updated_at,
            'formAnswers', x.intake -> 'formAnswers',
            'privacyNoticeAccepted', x.intake -> 'privacyNoticeAccepted',
            'history', coalesce((select jsonb_agg(jsonb_build_object('type', h.type, 'at', h.occurred_at,
                'reasonCode', h.reason_code, 'note', h.note) order by h.occurred_at, h.id)
              from public.recruiting_application_history h
              where (h.organization_id, h.job_id, h.application_id) = (a.organization_id, a.job_id, a.id)), '[]'),
            'notes', coalesce((select jsonb_agg(jsonb_build_object('at', n.created_at, 'text', n.body)
                order by n.created_at, n.id)
              from public.recruiting_application_notes n
              where (n.organization_id, n.job_id, n.application_id) = (a.organization_id, a.job_id, a.id)), '[]'),
            'interviews', coalesce((select jsonb_agg(jsonb_build_object('startsAt', iv.starts_at,
                'durationMinutes', iv.duration_minutes, 'timezone', iv.timezone, 'cancelledAt', iv.cancelled_at,
                'evaluation', (select jsonb_build_object('score', e.score, 'feedback', e.feedback)
                  from public.recruiting_interview_evaluations e where e.interview_id = iv.id))
                order by iv.starts_at, iv.id)
              from public.recruiting_interviews iv
              where (iv.organization_id, iv.job_id, iv.application_id) = (a.organization_id, a.job_id, a.id)), '[]'),
            'cvFiles', coalesce((select jsonb_agg(jsonb_build_object('name', sf.original_name,
                'uploadedAt', sf.created_at, 'current', f.replaced_at is null) order by f.linked_at)
              from private.recruiting_application_files f
              join public.stored_files sf on (sf.organization_id, sf.id) = (f.organization_id, f.file_id)
              where (f.organization_id, f.job_id, f.application_id) = (a.organization_id, a.job_id, a.id)), '[]')
          ) order by a.created_at, a.id)
          from public.recruiting_applications a
          join public.recruiting_jobs j on (j.organization_id, j.id) = (a.organization_id, a.job_id)
          join public.recruiting_stages s on (s.organization_id, s.job_id, s.id) = (a.organization_id, a.job_id, a.stage_id)
          cross join lateral (select private.recruiting_intake_export(a.organization_id, a.job_id, a.id) as intake) x
          where (a.organization_id, a.candidate_id) = (c.organization_id, c.id)), '[]')
      ) order by c.created_at, c.id)
      from public.recruiting_candidates c
      where c.organization_id = p_org and c.email = v_email), '[]'),
    'pendingPublicApplications', (select count(*) from private.recruiting_public_captures pc
      where pc.organization_id = p_org and pc.email = v_email and pc.confirmed_at is null)
  );
end;
$$;

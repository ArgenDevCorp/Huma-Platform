-- Careers portal redesign, P1 data model (careers-redesign-proposal.md):
-- P1.1 posting facts: work mode, employment type (schema.org vocabulary) and seniority.
-- P1.4 Requisitos and Beneficios as optional sections apart from the description.
-- P1.5 optional salary (range, currency, period) with "publish yes/no", not published by default.
-- P1.6 optional contact fields per form (phone with country prefix, LinkedIn and portfolio URL),
--      hidden / optional / required, versioned with the questions, exported and deleted with the
--      rest of the person's data.

-- ---------------------------------------------------------------------------------------------
-- P1.1, P1.4, P1.5 columns of the posting. Everything optional; salary all or nothing.
-- ---------------------------------------------------------------------------------------------
alter table public.recruiting_job_postings
  add column work_mode text check (work_mode in ('onsite', 'hybrid', 'remote')),
  add column employment_type text
    check (employment_type in ('full_time', 'part_time', 'contract', 'internship', 'temporary')),
  add column seniority text
    check (seniority in ('trainee', 'junior', 'semi_senior', 'senior', 'lead', 'manager')),
  add column requirements text check (length(trim(requirements)) between 1 and 10000),
  add column benefits text check (length(trim(benefits)) between 1 and 10000),
  add column salary_min numeric(14, 2) check (salary_min > 0),
  add column salary_max numeric(14, 2) check (salary_max > 0),
  add column salary_currency text check (salary_currency ~ '^[A-Z]{3}$'),
  add column salary_period text check (salary_period in ('hour', 'month', 'year')),
  add column salary_published boolean not null default false,
  add constraint recruiting_job_postings_salary_complete check (
    (salary_min is null) = (salary_currency is null) and (salary_min is null) = (salary_period is null)
    and (salary_max is null or (salary_min is not null and salary_max >= salary_min))
    and (not salary_published or salary_min is not null)
  );

-- The salary is readable only by who can edit the posting, never by the rest of the vacancy's
-- team (interviewers, viewers): the table grant becomes a column grant without salary_*, and the
-- editor reads the whole row through recruiting_job_posting_for_edit. A new column of this table
-- needs its own grant to be readable by the team.
revoke select on public.recruiting_job_postings from authenticated;
grant select (id, organization_id, job_id, slug, title, description, published, published_at,
  closes_at, version, work_mode, employment_type, seniority, requirements, benefits)
  on public.recruiting_job_postings to authenticated;

create function public.recruiting_job_posting_for_edit(p_org uuid, p_job uuid)
returns setof public.recruiting_job_postings
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  return query select p.* from public.recruiting_job_postings p
    where (p.organization_id, p.job_id) = (p_org, p_job)
      and private.can_access_recruiting_job(p_org, p_job, 'edit');
end;
$$;
revoke all on function public.recruiting_job_posting_for_edit(uuid, uuid) from public, anon;
grant execute on function public.recruiting_job_posting_for_edit(uuid, uuid) to authenticated;

-- Same command (ats_gaps body) with the new fields. The old signature is dropped so PostgREST
-- never sees two overloads.
drop function public.recruiting_save_job_posting(uuid, uuid, integer, text, text, text, boolean, timestamptz);
create function public.recruiting_save_job_posting(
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
  if p_published is null or p_slug is null or p_title is null or p_description is null or
     (p_published and (v_status <> 'open' or p_closes_at <= now())) then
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
  select p.* into v_posting from public.recruiting_job_postings p
    where (p.organization_id, p.job_id) = (p_org, p_job);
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
revoke all on function public.recruiting_save_job_posting(uuid, uuid, integer, text, text, text, boolean, timestamptz,
  text, text, text, text, text, numeric, numeric, text, text, boolean) from public, anon;
grant execute on function public.recruiting_save_job_posting(uuid, uuid, integer, text, text, text, boolean, timestamptz,
  text, text, text, text, text, numeric, numeric, text, text, boolean) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Public listing (P0 body) plus the facts. Requisitos and Beneficios only for one posting, like
-- the description. The salary only for one posting and only when the company publishes it.
-- ---------------------------------------------------------------------------------------------
drop function public.recruiting_public_postings(text, text);
create function public.recruiting_public_postings(p_org_slug text, p_job_slug text default null)
returns table (org_name text, job_slug text, title text, description text, published_at timestamptz,
  closes_at timestamptz, location text, org_timezone text, org_logo_path text, department text,
  city text, country text, work_mode text, employment_type text, seniority text,
  requirements text, benefits text, salary_min numeric, salary_max numeric, salary_currency text,
  salary_period text)
language sql stable security definer set search_path = ''
as $$
  select o.name, p.slug, p.title, case when p_job_slug is not null then p.description end,
         p.published_at, p.closes_at,
         nullif(concat_ws(', ', nullif(l.city, ''), l.country), ''), o.timezone, o.logo_path,
         d.name, nullif(l.city, ''), l.country, p.work_mode, p.employment_type, p.seniority,
         case when p_job_slug is not null then p.requirements end,
         case when p_job_slug is not null then p.benefits end,
         case when p_job_slug is not null and p.salary_published then p.salary_min end,
         case when p_job_slug is not null and p.salary_published then p.salary_max end,
         case when p_job_slug is not null and p.salary_published then p.salary_currency end,
         case when p_job_slug is not null and p.salary_published then p.salary_period end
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
-- API v1 (jobs:read): the facts of the vacancy's posting (null without a posting). The salary is
-- not exposed in v1.
-- ---------------------------------------------------------------------------------------------
create or replace function private.recruiting_api_job_json(p_job public.recruiting_jobs)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_job.id,
    'title', p_job.title,
    'description', p_job.description,
    'status', p_job.status,
    'capacity', p_job.capacity,
    'department', (select jsonb_build_object('id', d.id, 'name', d.name) from public.departments d
                   where (d.organization_id, d.id) = (p_job.organization_id, p_job.department_id)),
    'location', (select jsonb_build_object('id', l.id, 'city', nullif(l.city, ''), 'country', l.country)
                 from public.locations l
                 where (l.organization_id, l.id) = (p_job.organization_id, p_job.location_id)),
    'work_mode', p.work_mode,
    'employment_type', p.employment_type,
    'seniority', p.seniority,
    'version', p_job.version,
    'created_at', p_job.created_at,
    'updated_at', p_job.updated_at
  )
  from (select) as one
  left join public.recruiting_job_postings p
    on (p.organization_id, p.job_id) = (p_job.organization_id, p_job.id);
$$;
revoke all on function private.recruiting_api_job_json(public.recruiting_jobs) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- P1.6 Contact fields of the form: {"phone"|"linkedin"|"portfolio": "optional"|"required"}; a
-- missing key is hidden. They belong to the questions part, so changing them bumps
-- questions_version and is snapshotted with it (forms in flight answer form_changed).
-- ---------------------------------------------------------------------------------------------
create function private.recruiting_public_contact_fields_valid(p_fields jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p_fields) = 'object'
    and not exists (
      select 1 from jsonb_each(p_fields) f
      where f.key not in ('phone', 'linkedin', 'portfolio')
        or jsonb_typeof(f.value) <> 'string' or f.value #>> '{}' not in ('optional', 'required')
    );
$$;
revoke all on function private.recruiting_public_contact_fields_valid(jsonb) from public, anon, authenticated;

alter table private.recruiting_public_forms
  add column contact_fields jsonb not null default '{}'
    check (private.recruiting_public_contact_fields_valid(contact_fields));
alter table private.recruiting_public_form_versions
  add column contact_fields jsonb not null default '{}';

create or replace function private.recruiting_snapshot_public_form()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into private.recruiting_public_form_versions
    (posting_id, questions_version, privacy_version, questions, privacy_notice, contact_fields)
  values (new.posting_id, new.questions_version, new.privacy_version, new.questions, new.privacy_notice,
    new.contact_fields)
  on conflict (posting_id, questions_version, privacy_version) do nothing;
  return new;
end;
$$;

create or replace function public.recruiting_public_form(p_org uuid, p_job uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if not private.can_access_recruiting_job(p_org, p_job, 'view') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return (
    select jsonb_build_object('questionsVersion', f.questions_version, 'privacyVersion', f.privacy_version,
      'privacyNotice', f.privacy_notice, 'questions', f.questions, 'contactFields', f.contact_fields)
    from public.recruiting_job_postings p
    join private.recruiting_public_forms f on f.posting_id = p.id
    where (p.organization_id, p.job_id) = (p_org, p_job)
  );
end;
$$;

drop function public.recruiting_save_public_form(uuid, uuid, integer, integer, jsonb, text);
create function public.recruiting_save_public_form(
  p_org uuid, p_job uuid, p_expected_questions_version integer, p_expected_privacy_version integer,
  p_questions jsonb, p_privacy_notice text, p_contact_fields jsonb default '{}'
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_posting uuid;
  v_form private.recruiting_public_forms;
  v_notice text := trim(coalesce(p_privacy_notice, ''));
  v_contact jsonb := coalesce(p_contact_fields, '{}'::jsonb);
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  if not private.can_access_recruiting_job(p_org, p_job, 'edit') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.recruiting_public_questions_valid(coalesce(p_questions, 'null'::jsonb))
    or not private.recruiting_public_contact_fields_valid(v_contact)
    or length(v_notice) not between 1 and 20000 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select p.id into v_posting from public.recruiting_job_postings p
  where (p.organization_id, p.job_id) = (p_org, p_job) for update;
  if not found then raise exception 'posting_required' using errcode = 'P0001'; end if;

  select * into v_form from private.recruiting_public_forms f where f.posting_id = v_posting for update;
  if not found then
    if p_expected_questions_version is distinct from 0 or p_expected_privacy_version is distinct from 0 then
      raise exception 'conflict' using errcode = '40001';
    end if;
    insert into private.recruiting_public_forms
      (posting_id, questions_version, privacy_version, privacy_notice, questions, contact_fields)
    values (v_posting, 1, 1, v_notice, p_questions, v_contact)
    returning * into v_form;
  else
    if (v_form.questions_version, v_form.privacy_version)
      is distinct from (p_expected_questions_version, p_expected_privacy_version) then
      raise exception 'conflict' using errcode = '40001';
    end if;
    update private.recruiting_public_forms f
       set questions = p_questions,
           contact_fields = v_contact,
           questions_version = f.questions_version
             + (f.questions is distinct from p_questions or f.contact_fields is distinct from v_contact)::int,
           privacy_notice = v_notice,
           privacy_version = f.privacy_version + (f.privacy_notice is distinct from v_notice)::int
     where f.posting_id = v_posting
    returning * into v_form;
  end if;

  perform private.write_audit(p_org, 'recruiting.public_form.save', 'recruiting_job', p_job::text,
    jsonb_build_object('questionsVersion', v_form.questions_version, 'privacyVersion', v_form.privacy_version,
      'questions', jsonb_array_length(v_form.questions), 'contactFields', v_form.contact_fields));
  return jsonb_build_object('questionsVersion', v_form.questions_version, 'privacyVersion', v_form.privacy_version,
    'privacyNotice', v_form.privacy_notice, 'questions', v_form.questions, 'contactFields', v_form.contact_fields);
end;
$$;
revoke all on function public.recruiting_save_public_form(uuid, uuid, integer, integer, jsonb, text, jsonb)
  from public, anon;
grant execute on function public.recruiting_save_public_form(uuid, uuid, integer, integer, jsonb, text, jsonb)
  to authenticated;

create or replace function public.recruiting_public_apply_definition(p_org_slug text, p_job_slug text)
returns jsonb
language sql volatile security definer set search_path = ''
as $$
  select jsonb_build_object('questionsVersion', f.questions_version, 'privacyVersion', f.privacy_version,
    'privacyNotice', f.privacy_notice, 'questions', f.questions, 'contactFields', f.contact_fields)
  from public.organizations o
  join public.recruiting_job_postings p on p.organization_id = o.id
  join private.recruiting_public_forms f on f.posting_id = p.id
  where (o.slug, p.slug) = (p_org_slug, p_job_slug) and private.recruiting_posting_accepts_public_apply(p.id);
$$;

-- ---------------------------------------------------------------------------------------------
-- P1.6 Values. Held on the capture like the name and the e-mail (cleared on confirmation), then
-- kept with the first verified intake of the application. HUMA never opens, fetches or previews
-- them, and the team sees the URLs as plain text (not links).
-- ---------------------------------------------------------------------------------------------
alter table private.recruiting_public_captures
  add column contact jsonb check (contact is null or (jsonb_typeof(contact) = 'object' and pg_column_size(contact) <= 2048)),
  add constraint recruiting_public_captures_contact_cleared check (confirmed_at is null or contact is null);
alter table private.recruiting_public_application_intake
  add column contact jsonb check (contact is null or jsonb_typeof(contact) = 'object');

-- Phone: "+<prefix> <digits>" (E.164: at most 15 digits in all). URLs: https only, a host name,
-- no user info, and after the host only printable ASCII (no spaces, control or invisible format
-- characters such as U+202E or U+200B), at most 300 characters; LinkedIn on linkedin.com.
create function private.recruiting_contact_value_valid(p_field text, p_value text)
returns boolean
language sql immutable set search_path = ''
as $$
  select case p_field
    when 'phone' then p_value ~ '^\+[1-9][0-9]{0,2} [0-9]{6,14}$'
      and length(regexp_replace(p_value, '[^0-9]', '', 'g')) <= 15
    when 'linkedin' then length(p_value) <= 300
      and p_value ~* '^https://([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)*linkedin\.com(:443)?([/?#][!-~]*)?$'
    when 'portfolio' then length(p_value) <= 300
      and p_value ~* '^https://[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,63}(:[0-9]{1,5})?([/?#][!-~]*)?$'
    else false end;
$$;
revoke all on function private.recruiting_contact_value_valid(text, text) from public, anon, authenticated;

-- Round 3 body plus p_contact. Unknown or hidden contact keys are "invalid" (like unknown
-- answers); missing required or malformed values are field errors next to the others.
drop function public.recruiting_capture_public_application_with_mail(
  text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb, text, text);
drop function public.recruiting_capture_public_application(
  text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb);
create function public.recruiting_capture_public_application(
  p_org_slug text, p_job_slug text, p_request_id uuid, p_token_hash text,
  p_first_name text, p_last_name text, p_email text,
  p_questions_version integer, p_privacy_version integer, p_privacy_accepted boolean, p_answers jsonb,
  p_contact jsonb default null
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
  v_contact jsonb := '{}'::jsonb;
  v_field record;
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
    or jsonb_typeof(p_answers) is distinct from 'object' or pg_column_size(p_answers) > 16384
    or (p_contact is not null and (jsonb_typeof(p_contact) <> 'object' or pg_column_size(p_contact) > 2048)) then
    return '{"status":"invalid"}';
  end if;
  -- Only non-empty strings count; trimmed.
  if p_contact is not null then
    if exists (select 1 from jsonb_each(p_contact) c
               where jsonb_typeof(c.value) not in ('string', 'null')) then
      return '{"status":"invalid"}';
    end if;
    select coalesce(jsonb_object_agg(c.key, trim(c.value #>> '{}')), '{}'::jsonb) into v_contact
    from jsonb_each(p_contact) c where nullif(trim(c.value #>> '{}'), '') is not null;
  end if;
  if v_first is null or length(v_first) > 120 then v_errors := v_errors || '{"firstName":"invalid"}'; end if;
  if v_last is null or length(v_last) > 120 then v_errors := v_errors || '{"lastName":"invalid"}'; end if;
  if v_email is null then v_errors := v_errors || '{"email":"invalid"}'; end if;
  if p_privacy_accepted is distinct from true then v_errors := v_errors || '{"privacy":"required"}'; end if;
  if v_errors <> '{}'::jsonb then return jsonb_build_object('status', 'invalid', 'fields', v_errors); end if;

  -- Without contact values the fingerprint is the one before P1.6 (retries in flight still match).
  v_fingerprint := extensions.digest((jsonb_build_array(v_first, v_last, v_email,
    p_questions_version, p_privacy_version, p_answers)
    || case when v_contact = '{}'::jsonb then '[]'::jsonb else jsonb_build_array(v_contact) end)::text, 'sha256');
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
  ) or exists (
    select 1 from jsonb_object_keys(coalesce(p_contact, '{}'::jsonb)) k where not v_form.contact_fields ? k
  ) then return '{"status":"invalid"}'; end if;
  for v_field in select f.key, f.value #>> '{}' as mode from jsonb_each(v_form.contact_fields) f loop
    if not v_contact ? v_field.key then
      if v_field.mode = 'required' then v_errors := v_errors || jsonb_build_object(v_field.key, 'required'); end if;
    elsif not private.recruiting_contact_value_valid(v_field.key, v_contact ->> v_field.key) then
      v_errors := v_errors || jsonb_build_object(v_field.key, 'invalid');
    end if;
  end loop;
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
    fingerprint, token_hash, first_name, last_name, email, answers, questions_version, privacy_version, contact)
  values (v_posting.id, v_posting.organization_id, v_posting.job_id, p_request_id, v_fingerprint,
    p_token_hash, v_first, v_last, v_email, p_answers, p_questions_version, p_privacy_version,
    nullif(v_contact, '{}'::jsonb))
  returning * into v_capture;
  return jsonb_build_object('status', 'check_email', 'captureId', v_capture.id,
    'tokenRevision', v_capture.token_revision, 'issueConfirmation', true);
end;
$$;

create function public.recruiting_capture_public_application_with_mail(
  p_org_slug text, p_job_slug text, p_request_id uuid, p_token_hash text,
  p_first_name text, p_last_name text, p_email text, p_questions_version integer,
  p_privacy_version integer, p_privacy_accepted boolean, p_answers jsonb, p_nonce text,
  p_source text default null, p_contact jsonb default null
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
    p_questions_version, p_privacy_version, p_privacy_accepted, p_answers, p_contact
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
revoke all on function public.recruiting_capture_public_application(
  text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb, jsonb),
  public.recruiting_capture_public_application_with_mail(
  text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb, text, text, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruiting_capture_public_application(
  text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb, jsonb),
  public.recruiting_capture_public_application_with_mail(
  text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb, text, text, jsonb)
  to service_role;

-- Confirmation (P0 body): the contact values go to the intake and leave the capture.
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
    organization_id, job_id, application_id, posting_id, questions_version, privacy_version, answers, accepted_at,
    contact
  ) values (v_capture.organization_id, v_capture.job_id, v_application, v_capture.posting_id,
    v_capture.questions_version, v_capture.privacy_version, v_capture.answers, v_capture.accepted_at,
    v_capture.contact)
  on conflict (organization_id, job_id, application_id) do nothing;
  select * into v_posting from public.recruiting_job_postings p where p.id = v_capture.posting_id;
  v_confirmed := clock_timestamp();
  select jsonb_build_object('status', 'confirmed', 'confirmedAt', v_confirmed,
      'jobTitle', v_posting.title, 'organizationName', o.name, 'orgSlug', o.slug, 'logoPath', o.logo_path)
    into v_receipt
    from public.organizations o where o.id = v_capture.organization_id;
  update private.recruiting_public_captures c
    set application_id = v_application, confirmed_at = v_confirmed, receipt = v_receipt,
      first_name = null, last_name = null, email = null, answers = null, contact = null
    where c.id = v_capture.id;
  return v_receipt;
end;
$$;

-- The team sees the contact values with the answers.
create or replace function public.recruiting_application_intake(p_org uuid, p_job uuid, p_application uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if not private.can_access_recruiting_job(p_org, p_job, 'view') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return (
    select jsonb_build_object(
      'acceptedAt', i.accepted_at, 'questionsVersion', i.questions_version, 'privacyVersion', i.privacy_version,
      'contact', coalesce(i.contact, '{}'::jsonb),
      'answers', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', a.key, 'label', coalesce(q.value ->> 'label', a.key), 'type', q.value ->> 'type', 'value', a.value)
          order by coalesce(q.ordinality, 1000), a.key)
        from jsonb_each(i.answers) a
        left join lateral (
          select e.value, e.ordinality
          from jsonb_array_elements(v.questions) with ordinality e
          where e.value ->> 'id' = a.key
        ) q on true
      ), '[]'::jsonb))
    from private.recruiting_public_application_intake i
    left join private.recruiting_public_form_versions v
      on (v.posting_id, v.questions_version, v.privacy_version) = (i.posting_id, i.questions_version, i.privacy_version)
    where (i.organization_id, i.job_id, i.application_id) = (p_org, p_job, p_application)
  );
end;
$$;

-- Access export (round 3 body): the contact values travel with the form answers. Deletion needs
-- no change: the intake goes with the application (cascade from the candidate) and unconfirmed
-- captures are deleted by address.
create or replace function private.recruiting_intake_export(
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
    'contact', coalesce(i.contact, '{}'::jsonb),
    'privacyNoticeAccepted', jsonb_build_object('version', i.privacy_version, 'at', i.accepted_at,
      'text', v.privacy_notice))
  from private.recruiting_public_application_intake i
  left join private.recruiting_public_form_versions v
    on (v.posting_id, v.questions_version, v.privacy_version) = (i.posting_id, i.questions_version, i.privacy_version)
  where (i.organization_id, i.job_id, i.application_id) = (p_org, p_job, p_application);
$$;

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
            'contact', x.intake -> 'contact',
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

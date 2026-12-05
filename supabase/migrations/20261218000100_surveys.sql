-- B5: real surveys (docs/B5-DESIGN.md sections 1 to 3).
--
-- Anonymity model: survey_responses carry no employee, no invitation and no timestamp (only the
-- org-local day and the segment frozen at submission time). survey_invitations and
-- survey_responses have no select policy and no grants for authenticated/anon: the company only
-- sees aggregates from survey_participation / survey_results, which apply the minimum of 5
-- (primary and secondary suppression) on the server. survey_submit is never audited.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.survey_source as enum ('huma', 'custom');
create type public.survey_kind as enum ('one_off', 'lifecycle_onboarding', 'lifecycle_exit');
create type public.survey_status as enum ('open', 'closed', 'cancelled');
create type public.survey_tenure_band as enum ('lt_1y', 'y1_3', 'gt_3y');

-- ---------------------------------------------------------------------------
-- Pure validators (used by table checks and RPCs)
-- ---------------------------------------------------------------------------

-- Closed list of dimension keys (docs/B5-DESIGN.md 5.1). A new dimension = a new migration.
create or replace function private.survey_dimensions()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['engagement', 'leadership', 'recognition', 'communication', 'development', 'wellbeing',
    'workload', 'role_clarity', 'collaboration', 'compensation', 'work_conditions', 'culture', 'equity',
    'balance', 'flexibility', 'inclusion', 'integration', 'belonging', 'resources', 'goals', 'satisfaction',
    'overall', 'enps', 'preboarding', 'application', 'content', 'facilitator', 'materials', 'relevance',
    'impact', 'results', 'pace', 'organization', 'schedule', 'catering']::text[];
$$;

-- Array of 1..60 questions {id, type, text, dimension?, required?, tone?} with unique ids.
create or replace function private.survey_questions_valid(q jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  e jsonb;
  v_ids text[] := '{}'::text[];
  v_id text;
begin
  if q is null or jsonb_typeof(q) <> 'array' or jsonb_array_length(q) not between 1 and 60 then
    return false;
  end if;
  for e in select x from jsonb_array_elements(q) x loop
    if jsonb_typeof(e) <> 'object' then return false; end if;
    if exists (select 1 from jsonb_object_keys(e) k
               where k not in ('id', 'type', 'text', 'dimension', 'required', 'tone')) then
      return false;
    end if;
    if jsonb_typeof(e -> 'id') is distinct from 'string' or jsonb_typeof(e -> 'type') is distinct from 'string'
       or jsonb_typeof(e -> 'text') is distinct from 'string' then
      return false;
    end if;
    v_id := e ->> 'id';
    if v_id !~ '^[a-z0-9_-]{1,40}$' or v_id = any (v_ids) then return false; end if;
    v_ids := v_ids || v_id;
    if (e ->> 'type') not in ('scale', 'nps', 'text', 'yes_no') then return false; end if;
    if length(trim(e ->> 'text')) not between 1 and 300 or (e ->> 'text') ~ '[\r\n]' then return false; end if;
    if e ? 'dimension' and (jsonb_typeof(e -> 'dimension') <> 'string'
                            or not ((e ->> 'dimension') = any (private.survey_dimensions()))) then
      return false;
    end if;
    if e ? 'required' and jsonb_typeof(e -> 'required') <> 'boolean' then return false; end if;
    if e ? 'tone' and (jsonb_typeof(e -> 'tone') <> 'string' or (e ->> 'tone') not in ('positive', 'negative')) then
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- {"type":"all"} | {"type":"departments"|"locations","ids":[uuid x 1..50]} |
-- {"type":"recent_hires","days":1..365} | {"type":"lifecycle"} (lifecycle campaigns only).
create or replace function private.survey_audience_valid(a jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  v_type text;
  v_keys int;
begin
  if a is null or jsonb_typeof(a) <> 'object' or jsonb_typeof(a -> 'type') is distinct from 'string' then
    return false;
  end if;
  v_type := a ->> 'type';
  select count(*) into v_keys from jsonb_object_keys(a);
  if v_type in ('all', 'lifecycle') then
    return v_keys = 1;
  elsif v_type in ('departments', 'locations') then
    return v_keys = 2
      and jsonb_typeof(a -> 'ids') = 'array'
      and jsonb_array_length(a -> 'ids') between 1 and 50
      and not exists (select 1 from jsonb_array_elements(a -> 'ids') x
                      where jsonb_typeof(x) <> 'string'
                         or (x #>> '{}') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
      and (select count(distinct x #>> '{}') from jsonb_array_elements(a -> 'ids') x)
          = jsonb_array_length(a -> 'ids');
  elsif v_type = 'recent_hires' then
    return v_keys = 2
      and jsonb_typeof(a -> 'days') = 'number'
      and (a ->> 'days') ~ '^[0-9]{1,3}$'
      and (a ->> 'days')::int between 1 and 365;
  end if;
  return false;
end;
$$;

-- Answers object against the frozen question copy: keys are question ids, every required
-- question present, scale 1..5, nps 0..10 (integers), yes_no boolean, text 1..2000 (trimmed).
create or replace function private.survey_answers_valid(questions jsonb, answers jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  q jsonb;
  k text;
  v jsonb;
  v_type text;
begin
  if answers is null or jsonb_typeof(answers) <> 'object' or questions is null
     or jsonb_typeof(questions) <> 'array' then
    return false;
  end if;
  for k in select jsonb_object_keys(answers) loop
    if not exists (select 1 from jsonb_array_elements(questions) x where x ->> 'id' = k) then
      return false;
    end if;
  end loop;
  for q in select x from jsonb_array_elements(questions) x loop
    v := answers -> (q ->> 'id');
    if v is null or jsonb_typeof(v) = 'null' then
      if v is not null or coalesce((q ->> 'required')::boolean, false) then return false; end if;
      continue;
    end if;
    v_type := q ->> 'type';
    if v_type in ('scale', 'nps') then
      if jsonb_typeof(v) <> 'number' or (v #>> '{}') !~ '^[0-9]{1,2}$' then return false; end if;
      if v_type = 'scale' and (v #>> '{}')::int not between 1 and 5 then return false; end if;
      if v_type = 'nps' and (v #>> '{}')::int not between 0 and 10 then return false; end if;
    elsif v_type = 'yes_no' then
      if jsonb_typeof(v) <> 'boolean' then return false; end if;
    elsif v_type = 'text' then
      if jsonb_typeof(v) <> 'string' or length(trim(v #>> '{}')) not between 1 and 2000 then return false; end if;
    else
      return false;
    end if;
  end loop;
  return true;
end;
$$;

-- Tenure band from the hire date (never the exact tenure).
create or replace function private.survey_tenure_band(hire date, today date)
returns public.survey_tenure_band
language sql immutable set search_path = ''
as $$
  select case
    when hire > today - interval '1 year' then 'lt_1y'::public.survey_tenure_band
    when hire >= today - interval '3 years' then 'y1_3'::public.survey_tenure_band
    else 'gt_3y'::public.survey_tenure_band
  end;
$$;

-- Hidden keys for a list of groups [{key, n}] (docs/B5-DESIGN.md section 1, step 3).
-- Primary: every group with n < 5, plus `p_initial` (groups already hidden at an outer level,
-- e.g. the group-level hidden ones when suppressing one question). Secondary: while the hidden
-- set counts 1 to 4 (it could be deduced by subtracting the visible groups from the total), or
-- it is exactly one non-empty group, and a visible group remains, hide the smallest visible one
-- (tie: lowest key). A hidden set with 0 or 5+ in two or more groups is not deducible.
create or replace function private.survey_suppress(p_groups jsonb, p_initial text[] default '{}')
returns text[]
language plpgsql immutable set search_path = ''
as $$
declare
  v_groups jsonb := coalesce(p_groups, '[]'::jsonb);
  v_hidden text[];
  v_next text;
  v_sum integer;
begin
  select coalesce(array_agg(g ->> 'key'), '{}'::text[]) into v_hidden
  from jsonb_array_elements(v_groups) g
  where (g ->> 'n')::int < 5 or (g ->> 'key') = any (coalesce(p_initial, '{}'::text[]));
  loop
    exit when cardinality(v_hidden) = 0;
    select coalesce(sum((g ->> 'n')::int), 0) into v_sum
    from jsonb_array_elements(v_groups) g where (g ->> 'key') = any (v_hidden);
    exit when v_sum = 0;
    exit when cardinality(v_hidden) > 1 and v_sum >= 5;
    v_next := null;
    select g ->> 'key' into v_next
    from jsonb_array_elements(v_groups) g
    where not ((g ->> 'key') = any (v_hidden))
    order by (g ->> 'n')::int, g ->> 'key'
    limit 1;
    exit when v_next is null;
    v_hidden := v_hidden || v_next;
  end loop;
  return v_hidden;
end;
$$;

-- IP bucket for the public survey rate limits (same hashing as the preboarding one).
create or replace function private.sv_ip_bucket(p_action text, p_ip inet)
returns text
language sql immutable set search_path = ''
as $$
  select 'sv:' || p_action || ':ip:'
    || coalesce(encode(extensions.digest(
         case when family(p_ip) = 6 and not (p_ip <<= '::ffff:0.0.0.0/96'::inet)
              then host(network(set_masklen(p_ip, 64))) || '/64'
              else host(p_ip) end, 'sha256'), 'hex'), 'unknown');
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.survey_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  source public.survey_source not null,
  huma_key text check (huma_key ~ '^[a-z0-9_-]{1,40}$'),
  category_key text not null check (category_key in ('pulse', 'climate', 'training', 'events', 'lifecycle')),
  name text not null check (length(trim(name)) between 1 and 120 and name !~ '[\r\n]'),
  description text check (length(description) <= 500),
  questions jsonb not null check (private.survey_questions_valid(questions)),
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  -- one editable copy per HUMA template and organization
  unique (organization_id, huma_key),
  check ((source = 'huma') = (huma_key is not null))
);
create index survey_templates_org_idx on public.survey_templates (organization_id, archived_at, updated_at desc);
create index survey_templates_created_by_idx on public.survey_templates (created_by);

create table public.survey_campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  template_id uuid,
  kind public.survey_kind not null default 'one_off',
  name text not null check (length(trim(name)) between 1 and 120 and name !~ '[\r\n]'),
  category_key text not null check (category_key in ('pulse', 'climate', 'training', 'events', 'lifecycle')),
  audience jsonb not null check (private.survey_audience_valid(audience)),
  -- frozen copy at launch
  questions jsonb not null check (private.survey_questions_valid(questions)),
  status public.survey_status not null default 'open',
  opens_at timestamptz not null default now(),
  closes_at timestamptz,
  closed_at timestamptz,
  -- sorted descending at launch (first reminder = largest offset)
  reminder_offsets_days smallint[] not null default '{3}'
    check (cardinality(reminder_offsets_days) <= 3 and 1 <= all (reminder_offsets_days)
           and 30 >= all (reminder_offsets_days)),
  invited_count integer not null default 0 check (invited_count >= 0),
  excluded_no_email integer not null default 0 check (excluded_no_email >= 0),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, template_id) references public.survey_templates (organization_id, id)
    on delete set null (template_id),
  check ((kind = 'one_off') = (closes_at is not null)),
  check (closes_at is null or closes_at > opens_at + interval '1 hour'),
  check (closes_at is null or closes_at <= opens_at + interval '90 days'),
  check ((status = 'open') = (closed_at is null)),
  check ((kind = 'one_off') = ((audience ->> 'type') <> 'lifecycle')),
  check (kind = 'one_off' or cardinality(reminder_offsets_days) = 0)
);
create unique index survey_campaigns_one_lifecycle_idx on public.survey_campaigns (organization_id, kind)
  where kind <> 'one_off' and status = 'open';
create index survey_campaigns_org_idx on public.survey_campaigns (organization_id, created_at desc);
create index survey_campaigns_open_idx on public.survey_campaigns (status, closes_at) where status = 'open';
create index survey_campaigns_template_idx on public.survey_campaigns (organization_id, template_id);
create index survey_campaigns_created_by_idx on public.survey_campaigns (created_by);

-- No select policy and no grants for authenticated / anon: never readable by the company.
create table public.survey_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  campaign_id uuid not null,
  employee_id uuid not null,
  token_nonce text not null check (token_nonce ~ '^[A-Za-z0-9_-]{22}$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  responded boolean not null default false,
  reminders_sent smallint not null default 0 check (reminders_sent between 0 and 3),
  last_reminded_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (campaign_id, employee_id),
  foreign key (organization_id, campaign_id) references public.survey_campaigns (organization_id, id) on delete cascade,
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index survey_invitations_pending_idx on public.survey_invitations (campaign_id)
  where not responded and revoked_at is null;
create index survey_invitations_employee_idx on public.survey_invitations (organization_id, employee_id);
create index survey_invitations_org_campaign_idx on public.survey_invitations (organization_id, campaign_id);

-- Anonymous: no employee, no invitation, no timestamp. No select policy, no grants.
create table public.survey_responses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  campaign_id uuid not null,
  submitted_on date not null,
  -- frozen segment; no FK on purpose (deleting an area must not change old results)
  department_id uuid,
  location_id uuid,
  tenure_band public.survey_tenure_band not null,
  answers jsonb not null check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 32768),
  unique (organization_id, id),
  foreign key (organization_id, campaign_id) references public.survey_campaigns (organization_id, id) on delete cascade
);
create index survey_responses_campaign_idx on public.survey_responses (campaign_id, submitted_on);
create index survey_responses_org_campaign_idx on public.survey_responses (organization_id, campaign_id);

-- No row = both lifecycle surveys enabled.
create table public.survey_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  lifecycle_onboarding_enabled boolean not null default true,
  lifecycle_exit_enabled boolean not null default true,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index survey_settings_updated_by_idx on public.survey_settings (updated_by);

-- No row = defaults (70 / +20, today's DEFAULT_GOALS).
create table public.analytics_goals (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  favorability_target smallint not null default 70 check (favorability_target between 0 and 100),
  enps_target smallint not null default 20 check (enps_target between -100 and 100),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index analytics_goals_updated_by_idx on public.analytics_goals (updated_by);

create trigger survey_templates_updated_at before update on public.survey_templates
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- B4 integration: survey links in the outbox
-- ---------------------------------------------------------------------------
alter table public.email_outbox drop constraint email_outbox_link_table_check;
alter table public.email_outbox add constraint email_outbox_link_table_check
  check (link_table in ('invitations', 'preboarding_links', 'survey_invitations'));
alter table public.email_outbox drop constraint email_outbox_link_purpose_check;
alter table public.email_outbox add constraint email_outbox_link_purpose_check
  check (link_purpose in ('invitation', 'preboarding', 'survey'));

-- ---------------------------------------------------------------------------
-- Private helpers that read tables
-- ---------------------------------------------------------------------------

-- Employees of `org` matching an audience filter (active, any mail state). Lifecycle audiences
-- match nobody here: their invitations come from survey_lifecycle_due.
create or replace function private.survey_audience_members(org uuid, p_audience jsonb)
returns table (employee_id uuid, has_email boolean)
language sql stable security definer set search_path = ''
as $$
  select e.id, e.work_email is not null
  from public.employees e
  where e.organization_id = org
    and e.stage in ('onboarding', 'active')
    and case p_audience ->> 'type'
      when 'all' then true
      when 'departments' then e.department_id::text in (select jsonb_array_elements_text(p_audience -> 'ids'))
      when 'locations' then e.location_id::text in (select jsonb_array_elements_text(p_audience -> 'ids'))
      when 'recent_hires' then e.hire_date >= private.org_today(org) - (p_audience ->> 'days')::int
      else false
    end;
$$;

-- Whether an employee can be invited to a one-off campaign with this audience: employee of
-- `org`, onboarding/active, with work mail, and inside the filter.
create or replace function private.survey_in_audience(org uuid, campaign_audience jsonb, p_employee_id uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.survey_audience_members(org, campaign_audience) m
    where m.employee_id = p_employee_id and m.has_email
  );
$$;

-- 'similar_audience' when another one-off campaign of the last 90 days (same category if given,
-- not cancelled) invited a set that differs from `p_eligible` in 1 to 4 people.
create or replace function private.survey_similar_warning(org uuid, p_eligible uuid[], p_category text)
returns text
language sql stable security definer set search_path = ''
as $$
  select case when exists (
    select 1 from public.survey_campaigns c
    where c.organization_id = org and c.kind = 'one_off' and c.status <> 'cancelled'
      and c.created_at > now() - interval '90 days'
      and (p_category is null or c.category_key = p_category)
      and (
        (select count(*) from public.survey_invitations i
         where i.organization_id = org and i.campaign_id = c.id and not (i.employee_id = any (p_eligible)))
        + (select count(*) from unnest(p_eligible) x (id)
           where not exists (select 1 from public.survey_invitations i
                             where i.organization_id = org and i.campaign_id = c.id and i.employee_id = x.id))
      ) between 1 and 4
  ) then 'similar_audience' end;
$$;

-- Closes an open campaign (already locked by the caller): status, closed_at, revokes the
-- pending invitations.
create or replace function private.survey_close_row(org uuid, p_campaign uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.survey_campaigns c set status = 'closed', closed_at = now()
  where c.organization_id = org and c.id = p_campaign and c.status = 'open';
  update public.survey_invitations i set revoked_at = now()
  where i.organization_id = org and i.campaign_id = p_campaign and not i.responded and i.revoked_at is null;
end;
$$;

-- Lifecycle eligibility (shared by survey_lifecycle_due and survey_issue_lifecycle_invites).
-- onboarding: hire_date + 30 is today (org time) or up to 7 days ago, and not before the campaign
-- opened; stage onboarding/active; with work mail; not invited yet.
-- exit: an offboarding_started event created after the campaign opened; stage offboarding; with
-- work mail; not invited yet.
create or replace function private.survey_lifecycle_eligible(c public.survey_campaigns, p_employee_id uuid)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_today date := private.org_today(c.organization_id);
  v_tz text;
begin
  if c.status <> 'open' or c.kind = 'one_off' then
    return false;
  end if;
  if exists (select 1 from public.survey_invitations i where i.campaign_id = c.id and i.employee_id = p_employee_id) then
    return false;
  end if;
  select o.timezone into v_tz from public.organizations o where o.id = c.organization_id;
  if c.kind = 'lifecycle_onboarding' then
    return exists (
      select 1 from public.employees e
      where e.organization_id = c.organization_id and e.id = p_employee_id
        and e.stage in ('onboarding', 'active') and e.work_email is not null
        and e.hire_date + 30 between v_today - 7 and v_today
        and e.hire_date + 30 >= (c.opens_at at time zone v_tz)::date
    );
  end if;
  return exists (
    select 1 from public.employees e
    where e.organization_id = c.organization_id and e.id = p_employee_id
      and e.stage = 'offboarding' and e.work_email is not null
      and exists (select 1 from public.employment_lifecycle_events ev
                  where ev.organization_id = e.organization_id and ev.employee_id = e.id
                    and ev.event_type = 'offboarding_started' and ev.created_at >= c.opens_at)
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------------
create or replace function public.upsert_survey_template(p_org uuid, p_id uuid, p_payload jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text := p_payload ->> 'name';
  v_description text := nullif(p_payload ->> 'description', '');
  v_category text := p_payload ->> 'categoryKey';
  v_questions jsonb := p_payload -> 'questions';
  v_huma text := p_payload ->> 'humaKey';
  v_id uuid;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_payload) k
                where k not in ('name', 'description', 'categoryKey', 'questions', 'humaKey'))
     or v_name is null or length(trim(v_name)) not between 1 and 120 or v_name ~ '[\r\n]'
     or (v_description is not null and length(v_description) > 500)
     or v_category is null or v_category not in ('pulse', 'climate', 'training', 'events', 'lifecycle')
     or not private.survey_questions_valid(v_questions)
     or (v_huma is not null and v_huma !~ '^[a-z0-9_-]{1,40}$') then
    raise exception 'invalid template' using errcode = '22023';
  end if;

  if p_id is null then
    if v_huma is not null then
      select t.id into v_id from public.survey_templates t
      where t.organization_id = p_org and t.huma_key = v_huma;
      if v_id is not null then
        return v_id;
      end if;
    end if;
    insert into public.survey_templates (organization_id, source, huma_key, category_key, name, description,
      questions, created_by)
    values (p_org, case when v_huma is null then 'custom' else 'huma' end::public.survey_source, v_huma, v_category,
      trim(v_name), v_description, v_questions, (select auth.uid()))
    on conflict (organization_id, huma_key) do nothing
    returning id into v_id;
    if v_id is null then
      select t.id into v_id from public.survey_templates t where t.organization_id = p_org and t.huma_key = v_huma;
      return v_id;
    end if;
    perform private.write_audit(p_org, 'survey_template.created', 'survey_template', v_id::text,
      jsonb_build_object('source', case when v_huma is null then 'custom' else 'huma' end), p_ip);
    return v_id;
  end if;

  select t.id into v_id from public.survey_templates t where t.organization_id = p_org and t.id = p_id for update;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.survey_templates t
  set name = trim(v_name), description = v_description, category_key = v_category, questions = v_questions
  where t.organization_id = p_org and t.id = p_id;
  perform private.write_audit(p_org, 'survey_template.updated', 'survey_template', p_id::text, '{}'::jsonb, p_ip);
  return p_id;
end;
$$;

create or replace function public.archive_survey_template(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');
  perform 1 from public.survey_templates t where t.organization_id = p_org and t.id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.survey_templates t set archived_at = coalesce(t.archived_at, now())
  where t.organization_id = p_org and t.id = p_id;
  perform private.write_audit(p_org, 'survey_template.archived', 'survey_template', p_id::text, '{}'::jsonb, p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Launch / close / cancel
-- ---------------------------------------------------------------------------

-- Eligible ids are returned for the Worker (it derives one token per person); the UI only
-- receives the counts.
create or replace function public.survey_launch_preview(p_org uuid, p_audience jsonb)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_eligible uuid[];
  v_excluded integer;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');
  if not private.survey_audience_valid(p_audience) or p_audience ->> 'type' = 'lifecycle' then
    raise exception 'invalid audience' using errcode = '22023';
  end if;
  select coalesce(array_agg(m.employee_id order by m.employee_id) filter (where m.has_email), '{}'),
         count(*) filter (where not m.has_email)
    into v_eligible, v_excluded
  from private.survey_audience_members(p_org, p_audience) m;
  return jsonb_build_object('eligible', to_jsonb(v_eligible), 'excludedNoEmail', v_excluded,
    'warning', private.survey_similar_warning(p_org, v_eligible, null));
end;
$$;

-- [addition to the contract, security review] The token hashes must come from the Worker (it is
-- the only holder of the link secret): a member calling launch_survey directly with their own
-- access token could otherwise pick the tokens, answer for everyone else and read one person's
-- answers by subtraction, or poll survey_resolve to learn who responded. The Worker stages the
-- exact invite set with the service role first; launch_survey only accepts a staged set of the
-- same organization (consumed once, 15 minutes). Not readable or writable by authenticated/anon.
create table private.survey_staged_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  invites_digest text not null check (invites_digest ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index survey_staged_invites_org_idx on private.survey_staged_invites (organization_id, invites_digest);
alter table private.survey_staged_invites enable row level security;
alter table private.survey_staged_invites force row level security;
revoke all on private.survey_staged_invites from public, anon, authenticated, service_role;

create or replace function public.survey_stage_invites(p_organization_id uuid, p_invites jsonb)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_organization_id is null or p_invites is null or jsonb_typeof(p_invites) <> 'array'
     or jsonb_array_length(p_invites) > 1000 then
    raise exception 'invalid invites' using errcode = '22023';
  end if;
  delete from private.survey_staged_invites s where s.created_at < now() - interval '15 minutes';
  insert into private.survey_staged_invites (organization_id, invites_digest)
  values (p_organization_id, encode(extensions.digest(p_invites::text, 'sha256'), 'hex'));
end;
$$;

create or replace function public.launch_survey(p_org uuid, p_payload jsonb, p_invites jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text := p_payload ->> 'name';
  v_category text := p_payload ->> 'categoryKey';
  v_questions jsonb := p_payload -> 'questions';
  v_audience jsonb := p_payload -> 'audience';
  v_template uuid;
  v_opens timestamptz;
  v_closes timestamptz;
  v_offsets smallint[];
  v_eligible uuid[];
  v_invited uuid[];
  v_excluded integer;
  v_campaign uuid;
  v_warning text;
  v_count integer;
  r record;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');

  begin
    if p_payload is null or jsonb_typeof(p_payload) <> 'object'
       or exists (select 1 from jsonb_object_keys(p_payload) k
                  where k not in ('templateId', 'name', 'categoryKey', 'questions', 'audience', 'opensAt',
                                  'closesAt', 'reminderOffsetsDays')) then
      raise exception 'bad payload';
    end if;
    v_template := nullif(p_payload ->> 'templateId', '')::uuid;
    v_opens := coalesce(nullif(p_payload ->> 'opensAt', '')::timestamptz, now());
    v_closes := (p_payload ->> 'closesAt')::timestamptz;
    if p_payload -> 'reminderOffsetsDays' is null or jsonb_typeof(p_payload -> 'reminderOffsetsDays') = 'null' then
      v_offsets := '{3}';
    elsif jsonb_typeof(p_payload -> 'reminderOffsetsDays') <> 'array'
          or exists (select 1 from jsonb_array_elements(p_payload -> 'reminderOffsetsDays') x
                     where jsonb_typeof(x) <> 'number' or (x #>> '{}') !~ '^[0-9]{1,2}$') then
      raise exception 'bad offsets';
    else
      select coalesce(array_agg(distinct (x #>> '{}')::smallint order by (x #>> '{}')::smallint desc), '{}')
        into v_offsets
      from jsonb_array_elements(p_payload -> 'reminderOffsetsDays') x;
    end if;
  exception when others then
    raise exception 'invalid survey' using errcode = '22023';
  end;

  if v_name is null or length(trim(v_name)) not between 1 and 120 or v_name ~ '[\r\n]'
     or v_category is null or v_category not in ('pulse', 'climate', 'training', 'events')
     or not private.survey_questions_valid(v_questions)
     or not private.survey_audience_valid(v_audience) or v_audience ->> 'type' = 'lifecycle'
     or v_closes is null or v_opens < now() - interval '5 minutes'
     or v_closes <= v_opens + interval '1 hour' or v_closes > v_opens + interval '90 days'
     or cardinality(v_offsets) > 3 or not (1 <= all (v_offsets)) or not (30 >= all (v_offsets)) then
    raise exception 'invalid survey' using errcode = '22023';
  end if;
  if v_template is not null
     and not exists (select 1 from public.survey_templates t where t.organization_id = p_org and t.id = v_template) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  -- Invites: [{employeeId, tokenNonce, tokenHash}], derived in the Worker (B4 decision 3).
  if p_invites is null or jsonb_typeof(p_invites) <> 'array' or jsonb_array_length(p_invites) > 1000
     or exists (select 1 from jsonb_array_elements(p_invites) x
                where jsonb_typeof(x) <> 'object'
                   or (select count(*) from jsonb_object_keys(x)) <> 3
                   or jsonb_typeof(x -> 'employeeId') is distinct from 'string'
                   or (x ->> 'employeeId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   or jsonb_typeof(x -> 'tokenNonce') is distinct from 'string'
                   or (x ->> 'tokenNonce') !~ '^[A-Za-z0-9_-]{22}$'
                   or jsonb_typeof(x -> 'tokenHash') is distinct from 'string'
                   or (x ->> 'tokenHash') !~ '^[0-9a-f]{64}$')
     or (select count(distinct x ->> 'employeeId') from jsonb_array_elements(p_invites) x) <> jsonb_array_length(p_invites)
     or (select count(distinct x ->> 'tokenHash') from jsonb_array_elements(p_invites) x) <> jsonb_array_length(p_invites) then
    raise exception 'invalid invites' using errcode = '22023';
  end if;

  select coalesce(array_agg((x ->> 'employeeId')::uuid order by (x ->> 'employeeId')::uuid), '{}')
    into v_invited from jsonb_array_elements(p_invites) x;
  -- Every invitee must belong to this organization, be active, have a work mail and be inside
  -- the audience.
  -- the audience (same rule as private.survey_in_audience, computed once for the whole set).
  select coalesce(array_agg(m.employee_id order by m.employee_id) filter (where m.has_email), '{}'),
         count(*) filter (where not m.has_email)
    into v_eligible, v_excluded
  from private.survey_audience_members(p_org, v_audience) m;
  if exists (select 1 from unnest(v_invited) x (id) where not (x.id = any (v_eligible))) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if cardinality(v_eligible) < 5 then
    raise exception 'audience_too_small' using errcode = 'P0001';
  end if;
  if cardinality(v_eligible) > 1000 then
    raise exception 'audience_too_large' using errcode = 'P0001';
  end if;
  if v_eligible <> v_invited then
    raise exception 'audience_changed' using errcode = 'P0001';
  end if;
  -- Only an invite set staged by the Worker (service role) for this organization.
  delete from private.survey_staged_invites s
  where s.id = (select x.id from private.survey_staged_invites x
                where x.organization_id = p_org
                  and x.invites_digest = encode(extensions.digest(p_invites::text, 'sha256'), 'hex')
                  and x.created_at >= now() - interval '15 minutes'
                order by x.created_at limit 1 for update skip locked);
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  v_warning := private.survey_similar_warning(p_org, v_eligible, v_category);
  v_count := cardinality(v_invited);

  insert into public.survey_campaigns (organization_id, template_id, kind, name, category_key, audience, questions,
    status, opens_at, closes_at, reminder_offsets_days, invited_count, excluded_no_email, created_by)
  values (p_org, v_template, 'one_off', trim(v_name), v_category, v_audience, v_questions, 'open', v_opens, v_closes,
    v_offsets, v_count, v_excluded, (select auth.uid()))
  returning id into v_campaign;

  for r in
    insert into public.survey_invitations (organization_id, campaign_id, employee_id, token_nonce, token_hash, expires_at)
    select p_org, v_campaign, (x ->> 'employeeId')::uuid, x ->> 'tokenNonce', x ->> 'tokenHash', v_closes
    from jsonb_array_elements(p_invites) x
    returning id, employee_id
  loop
    perform private.email_enqueue(p_org, 'survey_invitation', 'survey_invitation', null, 'employee', r.employee_id,
      (select e.work_email::text from public.employees e where e.organization_id = p_org and e.id = r.employee_id),
      jsonb_build_object('campaignId', v_campaign), 'survey_invitations', r.id, 'survey',
      'survey:' || r.id || ':invite', false);
  end loop;
  -- A campaign that opens later is mailed when it opens.
  if v_opens > now() then
    update public.email_outbox o set next_attempt_at = v_opens
    where o.organization_id = p_org and o.link_table = 'survey_invitations' and o.status = 'queued'
      and o.link_id in (select i.id from public.survey_invitations i where i.campaign_id = v_campaign);
  end if;

  perform private.write_audit(p_org, 'survey.launched', 'survey_campaign', v_campaign::text,
    jsonb_build_object('invited', v_count), p_ip);
  return jsonb_build_object('campaignId', v_campaign, 'invited', v_count, 'excludedNoEmail', v_excluded,
    'warning', v_warning);
end;
$$;

create or replace function public.close_survey(p_org uuid, p_campaign uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_status public.survey_status;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');
  select c.status into v_status from public.survey_campaigns c
  where c.organization_id = p_org and c.id = p_campaign for update;
  if v_status is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_status <> 'open' then
    raise exception 'campaign_not_open' using errcode = 'P0001';
  end if;
  perform private.survey_close_row(p_org, p_campaign);
  perform private.write_audit(p_org, 'survey.closed', 'survey_campaign', p_campaign::text, '{}'::jsonb, p_ip);
end;
$$;

create or replace function public.cancel_survey(p_org uuid, p_campaign uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_status public.survey_status;
  v_deleted integer;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');
  select c.status into v_status from public.survey_campaigns c
  where c.organization_id = p_org and c.id = p_campaign for update;
  if v_status is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_status <> 'open' then
    raise exception 'campaign_not_open' using errcode = 'P0001';
  end if;
  -- A cancelled campaign never shows results: its responses and invitations are deleted.
  -- Invitations first: a submit in flight holds its invitation lock, so it finishes before the
  -- responses are deleted (or finds the invitation gone).
  delete from public.survey_invitations i where i.organization_id = p_org and i.campaign_id = p_campaign;
  delete from public.survey_responses s where s.organization_id = p_org and s.campaign_id = p_campaign;
  get diagnostics v_deleted = row_count;
  update public.survey_campaigns c set status = 'cancelled', closed_at = now()
  where c.organization_id = p_org and c.id = p_campaign;
  perform private.write_audit(p_org, 'survey.cancelled', 'survey_campaign', p_campaign::text,
    jsonb_build_object('deletedResponses', v_deleted), p_ip);
end;
$$;

create or replace function public.list_survey_campaigns(p_org uuid)
returns table (id uuid, name text, kind public.survey_kind, category_key text, status public.survey_status,
  opens_at timestamptz, closes_at timestamptz, closed_at timestamptz, invited_count integer,
  excluded_no_email integer, created_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'view');
  return query
  select c.id, c.name, c.kind, c.category_key, c.status, c.opens_at, c.closes_at, c.closed_at, c.invited_count,
         c.excluded_no_email, c.created_at
  from public.survey_campaigns c
  where c.organization_id = p_org and c.status <> 'cancelled'
  order by c.created_at desc, c.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Aggregates (minimum of 5 on the server)
-- ---------------------------------------------------------------------------

-- {"invited", "responded", "rate", "cut", "hiddenGroups", "groups": [{key, invited, responded}]}.
-- responded < 5 -> null (total and per group). Groups by the CURRENT attribute of the invitee
-- (there is no segment without a response), suppressed on `invited`. Lifecycle: totals only.
create or replace function public.survey_participation(p_org uuid, p_campaign uuid, p_cut text default 'none')
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  c public.survey_campaigns;
  v_cut text := coalesce(p_cut, 'none');
  v_invited integer;
  v_responded integer;
  v_groups jsonb;
  v_hidden text[];
  v_rhidden text[];
  v_out jsonb := '[]'::jsonb;
  g jsonb;
  v_today date;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'view');
  if v_cut not in ('none', 'department', 'location', 'tenure') then
    raise exception 'invalid cut' using errcode = '22023';
  end if;
  select * into c from public.survey_campaigns x where x.organization_id = p_org and x.id = p_campaign;
  if c.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if c.kind <> 'one_off' then
    v_cut := 'none';
  end if;
  select count(*), count(*) filter (where i.responded) into v_invited, v_responded
  from public.survey_invitations i where i.organization_id = p_org and i.campaign_id = p_campaign;
  v_invited := greatest(v_invited, c.invited_count);

  if v_cut <> 'none' then
    v_today := private.org_today(p_org);
    select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n, 'responded', rsp) order by k), '[]'::jsonb)
      into v_groups
    from (
      select case v_cut
               when 'department' then coalesce(e.department_id::text, 'none')
               when 'location' then coalesce(e.location_id::text, 'none')
               else private.survey_tenure_band(e.hire_date, v_today)::text
             end as k,
             count(*)::int as n, count(*) filter (where i.responded)::int as rsp
      from public.survey_invitations i
      join public.employees e on e.organization_id = i.organization_id and e.id = i.employee_id
      where i.organization_id = p_org and i.campaign_id = p_campaign
      group by 1
    ) s;
    v_hidden := private.survey_suppress(v_groups);
    -- `responded` per visible group: same rule over the responded counts, with the hidden groups
    -- already hidden, so no group's count can be recovered by subtraction.
    v_rhidden := private.survey_suppress(
      (select coalesce(jsonb_agg(jsonb_build_object('key', x ->> 'key', 'n', (x ->> 'responded')::int)), '[]'::jsonb)
       from jsonb_array_elements(v_groups) x), v_hidden);
    for g in select x from jsonb_array_elements(v_groups) x loop
      if not ((g ->> 'key') = any (v_hidden)) then
        v_out := v_out || jsonb_build_array(jsonb_build_object('key', g ->> 'key', 'invited', (g ->> 'n')::int,
          'responded', case when v_responded < 5 or (g ->> 'key') = any (v_rhidden) then null
                            else (g ->> 'responded')::int end));
      end if;
    end loop;
    for g in select x from jsonb_array_elements(v_groups) x where (x ->> 'key') = any (v_hidden) loop
      v_out := v_out || jsonb_build_array(jsonb_build_object('key', null, 'suppressed', true));
    end loop;
  end if;

  return jsonb_build_object(
    'minGroup', 5,
    'invited', v_invited,
    'responded', case when v_responded < 5 then null else v_responded end,
    'rate', case when v_responded < 5 or v_invited = 0 then null else round(v_responded::numeric / v_invited, 3) end,
    'cut', v_cut,
    'hiddenGroups', coalesce(cardinality(v_hidden), 0),
    'groups', v_out);
end;
$$;

-- Distribution of one question over a set of answers: full key set with zeros.
create or replace function private.survey_dist(p_type text, p_values jsonb[])
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_object_agg(k, (select count(*) from unnest(p_values) v where v #>> '{}' = k))
  from unnest(case p_type
    when 'scale' then array['1', '2', '3', '4', '5']
    when 'nps' then array['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '10']
    else array['true', 'false'] end) k;
$$;

-- Results of a closed campaign (or a closed calendar quarter of a lifecycle campaign), with
-- primary and secondary suppression (docs/B5-DESIGN.md sections 1 and 4.3).
create or replace function public.survey_results(p_org uuid, p_campaign uuid, p_cut text default 'none',
  p_period text default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c public.survey_campaigns;
  v_cut text := coalesce(p_cut, 'none');
  v_q jsonb;
  v_from date;
  v_to date;
  v_n integer;
  v_groups jsonb := '[]'::jsonb;
  v_hidden text[] := '{}'::text[];
  v_keys text[];
  v_ans jsonb[];
  q jsonb;
  v_qid text;
  v_type text;
  v_qn integer;
  v_qgroups jsonb;
  v_qhidden text[];
  v_gout jsonb;
  g jsonb;
  v_questions jsonb := '[]'::jsonb;
  v_values jsonb[];
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'view');
  if v_cut not in ('none', 'department', 'location', 'tenure') then
    raise exception 'invalid cut' using errcode = '22023';
  end if;
  select * into c from public.survey_campaigns x where x.organization_id = p_org and x.id = p_campaign;
  if c.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if c.kind = 'one_off' then
    if c.status <> 'closed' then
      return jsonb_build_object('status', 'not_closed');
    end if;
  else
    -- Lifecycle: one closed calendar quarter at a time ('YYYY-Qn'), never the running one.
    if p_period is null or p_period !~ '^[0-9]{4}-Q[1-4]$' then
      return jsonb_build_object('status', 'not_closed');
    end if;
    v_from := make_date(left(p_period, 4)::int, (right(p_period, 1)::int - 1) * 3 + 1, 1);
    v_to := (v_from + interval '3 months')::date;
    if v_to > private.org_today(p_org) or c.status = 'cancelled' then
      return jsonb_build_object('status', 'not_closed');
    end if;
  end if;

  select coalesce(array_agg(x.k order by x.id), '{}'::text[]), coalesce(array_agg(x.answers order by x.id), '{}'::jsonb[])
    into v_keys, v_ans
  from (
  select s.id, case v_cut
           when 'department' then coalesce(s.department_id::text, 'none')
           when 'location' then coalesce(s.location_id::text, 'none')
           when 'tenure' then s.tenure_band::text
           else 'all'
         end as k,
         s.answers
  from public.survey_responses s
  where s.organization_id = p_org and s.campaign_id = p_campaign
    and (v_from is null or (s.submitted_on >= v_from and s.submitted_on < v_to))
  ) x;

  v_n := cardinality(v_keys);
  if v_n < 5 then
    return jsonb_build_object('status', 'insufficient', 'minGroup', 5);
  end if;

  if v_cut <> 'none' then
    select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n) order by k), '[]'::jsonb) into v_groups
    from (select r.k, count(*)::int as n from unnest(v_keys, v_ans) r (k, answers) group by r.k) s;
    v_hidden := private.survey_suppress(v_groups);
  end if;

  for q in select x from jsonb_array_elements(c.questions) x loop
    v_qid := q ->> 'id';
    v_type := q ->> 'type';
    select count(*) into v_qn from unnest(v_keys, v_ans) r (k, answers) where r.answers ? v_qid;

    if v_type = 'text' then
      -- Comments: only with 5 answers or more (total, never per group), no attributes, random order.
      if v_qn < 5 then
        v_questions := v_questions || jsonb_build_array(jsonb_build_object('id', v_qid, 'type', v_type,
          'suppressed', true));
      else
        v_questions := v_questions || jsonb_build_array(jsonb_build_object('id', v_qid, 'type', v_type,
          'suppressed', false,
          'comments', (select coalesce(jsonb_agg(t.c), '[]'::jsonb) from (
            select left(r.answers ->> v_qid, 1000) as c from unnest(v_keys, v_ans) r (k, answers)
            where r.answers ? v_qid order by gen_random_uuid() limit 200) t)));
      end if;
      continue;
    end if;

    if v_qn < 5 then
      v_questions := v_questions || jsonb_build_array(jsonb_build_object('id', v_qid, 'type', v_type,
        'suppressed', true));
      continue;
    end if;

    select array_agg(r.answers -> v_qid) into v_values from unnest(v_keys, v_ans) r (k, answers) where r.answers ? v_qid;
    v_gout := null;
    if v_cut <> 'none' then
      -- Per question, over every group (answer count), with the group-level hidden ones already
      -- hidden: the answers of the hidden set (total minus visible) are never 1 to 4.
      select coalesce(jsonb_agg(jsonb_build_object('key', x ->> 'key', 'n',
               (select count(*)::int from unnest(v_keys, v_ans) r (k, answers) where r.k = x ->> 'key' and r.answers ? v_qid))
               order by x ->> 'key'), '[]'::jsonb)
        into v_qgroups
      from jsonb_array_elements(v_groups) x;
      v_qhidden := private.survey_suppress(v_qgroups, v_hidden);
      v_gout := '[]'::jsonb;
      for g in select x from jsonb_array_elements(v_qgroups) x loop
        if (g ->> 'key') = any (v_qhidden) then
          continue;
        else
          v_gout := v_gout || jsonb_build_array(jsonb_build_object('key', g ->> 'key', 'n', (g ->> 'n')::int,
            'dist', private.survey_dist(v_type,
              (select array_agg(r.answers -> v_qid) from unnest(v_keys, v_ans) r (k, answers) where r.k = g ->> 'key' and r.answers ? v_qid))));
        end if;
      end loop;
      -- Hidden groups go last, without id or size.
      for h in 1 .. coalesce(cardinality(v_qhidden), 0) loop
        v_gout := v_gout || jsonb_build_array(jsonb_build_object('key', null, 'suppressed', true));
      end loop;
    end if;

    v_q := jsonb_strip_nulls(jsonb_build_object('id', v_qid, 'type', v_type, 'dimension', q -> 'dimension',
        'tone', q -> 'tone'))
      || jsonb_build_object('total', jsonb_build_object('n', v_qn, 'dist', private.survey_dist(v_type, v_values)));
    if v_gout is not null then
      v_q := v_q || jsonb_build_object('groups', v_gout);
    end if;
    v_questions := v_questions || jsonb_build_array(v_q);
  end loop;

  return jsonb_build_object('status', 'ok', 'minGroup', 5, 'n', v_n, 'cut', v_cut,
    'hiddenGroups', coalesce(cardinality(v_hidden), 0), 'questions', v_questions)
    || case when c.kind = 'one_off' then '{}'::jsonb else jsonb_build_object('period', p_period) end;
end;
$$;

-- ---------------------------------------------------------------------------
-- Settings and goals
-- ---------------------------------------------------------------------------
create or replace function public.save_survey_settings(p_org uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_onb boolean;
  v_exit boolean;
  v_campaign uuid;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' or p_patch = '{}'::jsonb
     or exists (select 1 from jsonb_object_keys(p_patch) k
                where k not in ('lifecycleOnboardingEnabled', 'lifecycleExitEnabled'))
     or exists (select 1 from jsonb_each(p_patch) e where jsonb_typeof(e.value) <> 'boolean') then
    raise exception 'invalid settings' using errcode = '22023';
  end if;
  insert into public.survey_settings (organization_id) values (p_org) on conflict (organization_id) do nothing;
  select s.lifecycle_onboarding_enabled, s.lifecycle_exit_enabled into v_onb, v_exit
  from public.survey_settings s where s.organization_id = p_org for update;
  v_onb := coalesce((p_patch ->> 'lifecycleOnboardingEnabled')::boolean, v_onb);
  v_exit := coalesce((p_patch ->> 'lifecycleExitEnabled')::boolean, v_exit);
  update public.survey_settings s
  set lifecycle_onboarding_enabled = v_onb, lifecycle_exit_enabled = v_exit,
      updated_by = (select auth.uid()), updated_at = now()
  where s.organization_id = p_org;
  -- Disabling closes the running lifecycle campaign of that kind.
  for v_campaign in
    select c.id from public.survey_campaigns c
    where c.organization_id = p_org and c.status = 'open'
      and ((c.kind = 'lifecycle_onboarding' and not v_onb) or (c.kind = 'lifecycle_exit' and not v_exit))
    for update
  loop
    perform private.survey_close_row(p_org, v_campaign);
    perform private.write_audit(p_org, 'survey.closed', 'survey_campaign', v_campaign::text,
      jsonb_build_object('reason', 'lifecycle_disabled'), p_ip);
  end loop;
  perform private.write_audit(p_org, 'survey_settings.updated', 'organization', p_org::text,
    jsonb_build_object('lifecycleOnboardingEnabled', v_onb, 'lifecycleExitEnabled', v_exit), p_ip);
end;
$$;

create or replace function public.set_analytics_goals(p_org uuid, p_favorability integer, p_enps integer,
  p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['analytics']::public.app_module[], 'edit');
  if p_favorability is null or p_favorability not between 0 and 100
     or p_enps is null or p_enps not between -100 and 100 then
    raise exception 'invalid goals' using errcode = '22023';
  end if;
  insert into public.analytics_goals (organization_id, favorability_target, enps_target, updated_by, updated_at)
  values (p_org, p_favorability, p_enps, (select auth.uid()), now())
  on conflict (organization_id) do update
    set favorability_target = excluded.favorability_target, enps_target = excluded.enps_target,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  perform private.write_audit(p_org, 'analytics_goals.updated', 'organization', p_org::text,
    jsonb_build_object('favorability', p_favorability, 'enps', p_enps), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- B4 render context: same body as 20261211000000_email.sql plus the survey link branch and the
-- campaign name / closing date in params (docs/B5-DESIGN.md 2.2).
-- ---------------------------------------------------------------------------
create or replace function public.email_render_context(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.email_outbox;
  v_org jsonb;
  v_locale text := 'es';
  v_recipient jsonb := '{}'::jsonb;
  v_vars jsonb := '{}'::jsonb;
  v_template jsonb;
  v_link jsonb;
  v_org_name text;
  v_lead jsonb;
  v_survey jsonb;
begin
  select * into o from public.email_outbox x where x.id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if o.organization_id is not null then
    select jsonb_build_object('id', g.id, 'displayName', coalesce(g.display_name, g.name), 'logoPath', g.logo_path,
             'replyTo', g.reply_to_email, 'timezone', g.timezone, 'locale', g.default_locale),
           coalesce(g.display_name, g.name), g.default_locale
      into v_org, v_org_name, v_locale
    from public.organizations g where g.id = o.organization_id;
  end if;

  if o.recipient_type = 'employee' and o.recipient_id is not null then
    select jsonb_build_object('firstName', e.first_name, 'locale', v_locale),
           jsonb_build_object('nombre', e.first_name, 'apellido', e.last_name, 'puesto', e.position,
             'area', d.name, 'ubicacion', nullif(concat_ws(', ', nullif(l.city, ''), l.country), ''),
             'fecha_ingreso', to_char(e.hire_date, 'YYYY-MM-DD'))
      into v_recipient, v_vars
    from public.employees e
    left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
    left join public.locations l on l.organization_id = e.organization_id and l.id = e.location_id
    where e.organization_id = o.organization_id and e.id = o.recipient_id;
  elsif o.recipient_type = 'member' and o.recipient_id is not null then
    select jsonb_build_object('firstName', p.first_name, 'locale', coalesce(p.locale, v_locale)),
           jsonb_build_object('nombre', p.first_name, 'apellido', p.last_name)
      into v_recipient, v_vars
    from public.profiles p where p.user_id = o.recipient_id;
  else
    v_recipient := jsonb_build_object('firstName', null, 'locale', v_locale);
  end if;
  v_recipient := coalesce(v_recipient, jsonb_build_object('firstName', null, 'locale', v_locale));
  v_vars := coalesce(v_vars, '{}'::jsonb) || jsonb_build_object('empresa', v_org_name);

  -- System mails: the names they print, read here (params hold ids only).
  if o.kind = 'document_reminder' and private.is_uuid(o.params ->> 'documentId') then
    v_vars := v_vars || coalesce((select jsonb_build_object('documento', d.name) from public.documents d
      where d.organization_id = o.organization_id and d.id = (o.params ->> 'documentId')::uuid), '{}'::jsonb);
  elsif o.kind = 'preboarding_submitted' and private.is_uuid(o.params ->> 'employeeId') then
    v_vars := v_vars || coalesce((select jsonb_build_object('nombre_ingresante', e.first_name,
        'apellido_ingresante', e.last_name) from public.employees e
      where e.organization_id = o.organization_id and e.id = (o.params ->> 'employeeId')::uuid), '{}'::jsonb);
  elsif o.kind = 'lead_notification' and private.is_uuid(o.params ->> 'leadId') then
    select jsonb_build_object('form', l.form, 'first_name', l.first_name, 'last_name', l.last_name,
             'email', l.email, 'company', l.company, 'country', l.country, 'phone', l.phone, 'plan', l.plan,
             'employees', l.employees, 'message', l.message, 'extra', l.extra, 'created_at', l.created_at)
      into v_lead
    from public.public_leads l where l.id = (o.params ->> 'leadId')::uuid;
  end if;

  if o.template_id is not null and o.kind in ('template', 'automation') then
    select jsonb_build_object('id', t.id, 'subject', t.subject, 'body', t.body)
      into v_template
    from public.email_templates t where t.organization_id = o.organization_id and t.id = o.template_id;
  end if;

  if o.link_table = 'invitations' then
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', i.token_nonce, 'expiresAt', i.expires_at)
      into v_link
    from public.invitations i
    where i.id = o.link_id and i.organization_id = o.organization_id and i.token_nonce is not null
      and i.revoked_at is null and i.accepted_at is null and i.expires_at > now();
  elsif o.link_table = 'preboarding_links' then
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', pl.token_nonce, 'expiresAt', pl.expires_at)
      into v_link
    from public.preboarding_links pl
    where pl.id = o.link_id and pl.organization_id = o.organization_id and pl.token_nonce is not null
      and pl.revoked_at is null and pl.completed_at is null and pl.expires_at > now();
  elsif o.link_table = 'survey_invitations' then
    -- B5: usable only while the invitation is pending and the campaign is open.
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', si.token_nonce, 'expiresAt', si.expires_at)
      into v_link
    from public.survey_invitations si
    join public.survey_campaigns c on c.organization_id = si.organization_id and c.id = si.campaign_id
    where si.id = o.link_id and si.organization_id = o.organization_id
      and si.revoked_at is null and not si.responded and si.expires_at > now() and c.status = 'open';
  end if;

  -- B5: survey mails print the campaign name and closing date, read from the campaign.
  if o.kind in ('survey_invitation', 'survey_reminder') and private.is_uuid(o.params ->> 'campaignId') then
    select jsonb_build_object('campaignName', c.name, 'closesAt', c.closes_at)
      into v_survey
    from public.survey_campaigns c
    where c.organization_id = o.organization_id and c.id = (o.params ->> 'campaignId')::uuid;
    o.params := o.params || coalesce(v_survey, '{}'::jsonb);
  end if;

  return jsonb_build_object(
    'id', o.id, 'kind', o.kind, 'templateKey', o.template_key, 'params', o.params,
    'toAddress', o.to_address, 'idempotencyKey', o.idempotency_key, 'status', o.status,
    'attempts', o.attempts, 'org', v_org, 'recipient', v_recipient, 'variables', v_vars,
    'template', v_template, 'hasLink', o.link_table is not null, 'link', v_link, 'lead', v_lead);
end;
$$;

-- ---------------------------------------------------------------------------
-- Public survey link (service_role only; the server hashes the token first)
-- ---------------------------------------------------------------------------

-- 'open' | 'responded' | 'closed' | 'not_open' | 'invalid' for a (possibly missing) invitation.
-- Missing, revoked, expired and cancelled are all 'invalid' (same message, like preboarding);
-- revoked because the campaign closed reads as 'closed'.
create or replace function private.sv_status(i public.survey_invitations, c public.survey_campaigns)
returns text
language sql stable set search_path = ''
as $$
  select case
    when i.id is null or c.id is null or c.status = 'cancelled' then 'invalid'
    when i.responded then 'responded'
    when c.status = 'closed' or (c.closes_at is not null and c.closes_at <= now()) then 'closed'
    when i.revoked_at is not null or i.expires_at <= now() then 'invalid'
    when now() < c.opens_at then 'not_open'
    else 'open'
  end;
$$;

create or replace function public.survey_resolve(p_token_hash text, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  i public.survey_invitations;
  c public.survey_campaigns;
  v_status text;
  v_org jsonb;
begin
  if not private.rate_limit_hit(private.sv_ip_bucket('resolve', p_ip), 60, 600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into i from public.survey_invitations x where x.token_hash = p_token_hash;
  end if;
  -- Random hashes do not create rate-limit rows; only a real invitation gets a token bucket.
  if i.id is not null then
    if not private.rate_limit_hit('sv:resolve:tok:' || i.token_hash, 60, 3600) then
      return jsonb_build_object('status', 'rate_limited');
    end if;
    select * into c from public.survey_campaigns x where x.organization_id = i.organization_id and x.id = i.campaign_id;
  end if;
  v_status := private.sv_status(i, c);
  if v_status = 'not_open' then
    return jsonb_build_object('status', v_status, 'opensAt', c.opens_at);
  elsif v_status <> 'open' then
    return jsonb_build_object('status', v_status);
  end if;
  -- Never the person's name, mail or area.
  select jsonb_build_object('displayName', coalesce(o.display_name, o.name), 'logoPath', o.logo_path,
           'locale', o.default_locale)
    into v_org
  from public.organizations o where o.id = i.organization_id;
  return jsonb_build_object('status', 'open', 'org', v_org,
    'campaign', jsonb_build_object('name', c.name, 'closesAt', c.closes_at),
    'questions', c.questions);
end;
$$;

-- Validates the token and the answers, inserts the anonymous response with the segment read
-- from the employee at this moment and marks the invitation as responded, in one transaction.
-- Not audited (nothing that could link the person and the response).
create or replace function public.survey_submit(p_token_hash text, p_answers jsonb, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  i public.survey_invitations;
  c public.survey_campaigns;
  e public.employees;
  v_status text;
  v_answers jsonb;
begin
  if not private.rate_limit_hit(private.sv_ip_bucket('submit', p_ip), 20, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into i from public.survey_invitations x where x.token_hash = p_token_hash for update;
  end if;
  if i.id is not null then
    if not private.rate_limit_hit('sv:submit:tok:' || i.token_hash, 5, 3600) then
      return jsonb_build_object('status', 'rate_limited');
    end if;
    select * into c from public.survey_campaigns x where x.organization_id = i.organization_id and x.id = i.campaign_id;
  end if;
  v_status := private.sv_status(i, c);
  if v_status <> 'open' then
    return jsonb_build_object('status', v_status);
  end if;
  if not private.survey_answers_valid(c.questions, p_answers) then
    return jsonb_build_object('status', 'invalid_answers');
  end if;
  -- Text answers are stored trimmed.
  select coalesce(jsonb_object_agg(a.key,
           case when jsonb_typeof(a.value) = 'string' then to_jsonb(trim(a.value #>> '{}')) else a.value end),
         '{}'::jsonb)
    into v_answers
  from jsonb_each(p_answers) a;
  if pg_column_size(v_answers) > 32768 then
    return jsonb_build_object('status', 'invalid_answers');
  end if;
  select * into e from public.employees x where x.organization_id = i.organization_id and x.id = i.employee_id;
  if e.id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  insert into public.survey_responses (organization_id, campaign_id, submitted_on, department_id, location_id,
    tenure_band, answers)
  values (i.organization_id, i.campaign_id, private.org_today(i.organization_id), e.department_id, e.location_id,
    private.survey_tenure_band(e.hire_date, private.org_today(i.organization_id)), v_answers);
  update public.survey_invitations x set responded = true where x.id = i.id;
  return jsonb_build_object('status', 'ok');
end;
$$;

-- ---------------------------------------------------------------------------
-- Cron (service_role only)
-- ---------------------------------------------------------------------------

-- Queues one reminder per pending invitation whose next offset is due. The link is derived again
-- from token_nonce when the mail is rendered (no secret needed here).
create or replace function public.survey_due_reminders(p_now timestamptz default now(), p_limit integer default 200)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r record;
  v_n integer := 0;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  for r in
    select i.id, i.organization_id, i.employee_id, i.campaign_id, i.reminders_sent
    from public.survey_invitations i
    join public.survey_campaigns c on c.organization_id = i.organization_id and c.id = i.campaign_id
    where c.status = 'open' and c.kind = 'one_off' and c.opens_at <= p_now and c.closes_at > p_now
      and not i.responded and i.revoked_at is null and i.expires_at > p_now
      and i.reminders_sent < cardinality(c.reminder_offsets_days)
      and c.closes_at - make_interval(days => c.reminder_offsets_days[i.reminders_sent + 1]) <= p_now
    order by i.id
    limit p_limit
    for update of i skip locked
  loop
    perform private.email_enqueue(r.organization_id, 'survey_reminder', 'survey_reminder', null, 'employee',
      r.employee_id,
      (select e.work_email::text from public.employees e where e.organization_id = r.organization_id and e.id = r.employee_id),
      jsonb_build_object('campaignId', r.campaign_id), 'survey_invitations', r.id, 'survey',
      'survey:' || r.id || ':reminder:' || (r.reminders_sent + 1), false);
    update public.survey_invitations i set reminders_sent = i.reminders_sent + 1, last_reminded_at = p_now
    where i.id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

create or replace function public.survey_close_expired(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r record;
  v_n integer := 0;
begin
  for r in
    select c.organization_id, c.id from public.survey_campaigns c
    where c.status = 'open' and c.closes_at is not null and c.closes_at <= coalesce(p_now, now())
    order by c.closes_at
    for update skip locked
  loop
    perform private.survey_close_row(r.organization_id, r.id);
    perform private.write_audit(r.organization_id, 'survey.closed', 'survey_campaign', r.id::text,
      jsonb_build_object('reason', 'expired'), null, null);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- Opens (when missing and enabled for the organization) the continuous campaign of each
-- lifecycle kind from the organization's copy of the HUMA template ('lifecycle-onboarding' /
-- 'lifecycle-exit'), and returns who to invite. Organizations without that copy are skipped.
create or replace function public.survey_lifecycle_due(p_now timestamptz default now(), p_limit integer default 100)
returns table (organization_id uuid, campaign_id uuid, employee_id uuid)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  t record;
  v_id uuid;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  for t in
    select tp.organization_id as org, tp.id as template_id, tp.name, tp.questions,
           case tp.huma_key when 'lifecycle-onboarding' then 'lifecycle_onboarding' else 'lifecycle_exit' end::public.survey_kind as kind
    from public.survey_templates tp
    left join public.survey_settings s on s.organization_id = tp.organization_id
    where tp.huma_key in ('lifecycle-onboarding', 'lifecycle-exit') and tp.archived_at is null
      and case tp.huma_key when 'lifecycle-onboarding' then coalesce(s.lifecycle_onboarding_enabled, true)
                           else coalesce(s.lifecycle_exit_enabled, true) end
      and not exists (select 1 from public.survey_campaigns c
                      where c.organization_id = tp.organization_id and c.status = 'open'
                        and c.kind = case tp.huma_key when 'lifecycle-onboarding' then 'lifecycle_onboarding'
                                                      else 'lifecycle_exit' end::public.survey_kind)
  loop
    v_id := null;
    insert into public.survey_campaigns (organization_id, template_id, kind, name, category_key, audience, questions,
      status, opens_at, closes_at, reminder_offsets_days)
    values (t.org, t.template_id, t.kind, t.name, 'lifecycle', '{"type": "lifecycle"}'::jsonb, t.questions, 'open',
      coalesce(p_now, now()), null, '{}')
    on conflict (organization_id, kind) where kind <> 'one_off' and status = 'open' do nothing
    returning id into v_id;
    if v_id is not null then
      perform private.write_audit(t.org, 'survey.lifecycle_opened', 'survey_campaign', v_id::text,
        jsonb_build_object('kind', t.kind), null, null);
    end if;
  end loop;

  return query
  select c.organization_id, c.id, e.id
  from public.survey_campaigns c
  join public.employees e on e.organization_id = c.organization_id
  left join public.survey_settings s on s.organization_id = c.organization_id
  where c.status = 'open' and c.kind <> 'one_off'
    and case c.kind when 'lifecycle_onboarding' then coalesce(s.lifecycle_onboarding_enabled, true)
                    else coalesce(s.lifecycle_exit_enabled, true) end
    and e.work_email is not null
    and ((c.kind = 'lifecycle_onboarding' and e.stage in ('onboarding', 'active'))
         or (c.kind = 'lifecycle_exit' and e.stage = 'offboarding'))
    and private.survey_lifecycle_eligible(c, e.id)
  order by c.organization_id, c.id, e.id
  limit p_limit;
end;
$$;

-- [{campaignId, employeeId, tokenNonce, tokenHash}]: re-validates each item with the same rules
-- as survey_lifecycle_due (ineligible items are skipped), inserts the invitation (21 days),
-- counts it and queues the mail.
create or replace function public.survey_issue_lifecycle_invites(p_items jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  x jsonb;
  c public.survey_campaigns;
  v_emp uuid;
  v_inv uuid;
  v_n integer := 0;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 1000
     or exists (select 1 from jsonb_array_elements(p_items) y
                where jsonb_typeof(y) <> 'object'
                   or (y ->> 'campaignId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   or (y ->> 'employeeId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
                   or coalesce(y ->> 'tokenNonce', '') !~ '^[A-Za-z0-9_-]{22}$'
                   or coalesce(y ->> 'tokenHash', '') !~ '^[0-9a-f]{64}$') then
    raise exception 'invalid items' using errcode = '22023';
  end if;
  for x in select y from jsonb_array_elements(p_items) y loop
    select * into c from public.survey_campaigns sc where sc.id = (x ->> 'campaignId')::uuid for update;
    v_emp := (x ->> 'employeeId')::uuid;
    continue when c.id is null or not private.survey_lifecycle_eligible(c, v_emp);
    v_inv := null;
    insert into public.survey_invitations (organization_id, campaign_id, employee_id, token_nonce, token_hash, expires_at)
    values (c.organization_id, c.id, v_emp, x ->> 'tokenNonce', x ->> 'tokenHash', now() + interval '21 days')
    on conflict (campaign_id, employee_id) do nothing
    returning id into v_inv;
    continue when v_inv is null;
    update public.survey_campaigns sc set invited_count = sc.invited_count + 1 where sc.id = c.id;
    perform private.email_enqueue(c.organization_id, 'survey_invitation', 'survey_invitation', null, 'employee', v_emp,
      (select e.work_email::text from public.employees e where e.organization_id = c.organization_id and e.id = v_emp),
      jsonb_build_object('campaignId', c.id), 'survey_invitations', v_inv, 'survey',
      'survey:' || v_inv || ':invite', false);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- [addition to the contract] The cron runs as service_role and cannot call
-- upsert_survey_template (it needs a member with surveys:edit), so this is how the organization
-- copies of the two lifecycle templates get created. p_templates: [{humaKey ('lifecycle-onboarding'
-- | 'lifecycle-exit'), locale ('es' | 'en'), name, description?, questions}] from the code catalog
-- (src/lib/surveys/catalog.ts). Creates the copy, in the organization's default_locale, for every
-- organization that has that lifecycle survey enabled and no copy yet (an archived copy counts:
-- archiving is how a company keeps its own version out). Returns how many copies it created.
-- T2 calls it in runSurveyTick right before survey_lifecycle_due.
create or replace function public.survey_ensure_lifecycle_templates(p_templates jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  t jsonb;
  v_n integer := 0;
  v_rows integer;
begin
  if p_templates is null or jsonb_typeof(p_templates) <> 'array' or jsonb_array_length(p_templates) > 4
     or exists (select 1 from jsonb_array_elements(p_templates) x
                where jsonb_typeof(x) <> 'object'
                   or coalesce(x ->> 'humaKey', '') not in ('lifecycle-onboarding', 'lifecycle-exit')
                   or coalesce(x ->> 'locale', '') not in ('es', 'en')
                   or coalesce(length(trim(x ->> 'name')), 0) not between 1 and 120 or (x ->> 'name') ~ '[\r\n]'
                   or length(x ->> 'description') > 500
                   or not private.survey_questions_valid(x -> 'questions')) then
    raise exception 'invalid templates' using errcode = '22023';
  end if;
  for t in select x from jsonb_array_elements(p_templates) x loop
    insert into public.survey_templates (organization_id, source, huma_key, category_key, name, description, questions)
    select o.id, 'huma', t ->> 'humaKey', 'lifecycle', trim(t ->> 'name'), nullif(t ->> 'description', ''), t -> 'questions'
    from public.organizations o
    left join public.survey_settings s on s.organization_id = o.id
    where o.default_locale = t ->> 'locale'
      and case t ->> 'humaKey' when 'lifecycle-onboarding' then coalesce(s.lifecycle_onboarding_enabled, true)
                               else coalesce(s.lifecycle_exit_enabled, true) end
      and not exists (select 1 from public.survey_templates x
                      where x.organization_id = o.id and x.huma_key = t ->> 'humaKey')
    on conflict (organization_id, huma_key) do nothing;
    get diagnostics v_rows = row_count;
    v_n := v_n + v_rows;
  end loop;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Demo seed (T6, service_role only)
-- ---------------------------------------------------------------------------
-- Inserts synthetic responses into a closed campaign of the DEMO organization. The demo marker
-- is the one admin:seed-demo uses (scripts/seed-guard.ts): employees whose external_ref is a demo
-- roster id ('E-' + 4 digits); at least 100 of them are required. Rows: [{submittedOn,
-- departmentId?, locationId?, tenureBand, answers}], validated against the campaign's questions.
-- [deviation] public (PostgREST only exposes public) with p_organization_id, like
-- delete_organization; never executable by authenticated.
create or replace function public.survey_seed_responses(p_organization_id uuid, p_campaign uuid, p_rows jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c public.survey_campaigns;
  x jsonb;
  v_n integer := 0;
begin
  if (select count(*) from public.employees e
      where e.organization_id = p_organization_id and e.external_ref ~ '^E-[0-9]{4}$') < 100 then
    raise exception 'not a demo organization' using errcode = '42501';
  end if;
  select * into c from public.survey_campaigns sc where sc.organization_id = p_organization_id and sc.id = p_campaign;
  if c.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 2000 then
    raise exception 'invalid rows' using errcode = '22023';
  end if;
  for x in select y from jsonb_array_elements(p_rows) y loop
    if jsonb_typeof(x) <> 'object' or not private.survey_answers_valid(c.questions, x -> 'answers')
       or (x ->> 'tenureBand') is null or (x ->> 'tenureBand') not in ('lt_1y', 'y1_3', 'gt_3y')
       or coalesce(x ->> 'submittedOn', '') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'
       or (x ? 'departmentId' and jsonb_typeof(x -> 'departmentId') <> 'null' and not private.is_uuid(x ->> 'departmentId'))
       or (x ? 'locationId' and jsonb_typeof(x -> 'locationId') <> 'null' and not private.is_uuid(x ->> 'locationId')) then
      raise exception 'invalid row' using errcode = '22023';
    end if;
    insert into public.survey_responses (organization_id, campaign_id, submitted_on, department_id, location_id,
      tenure_band, answers)
    values (p_organization_id, p_campaign, (x ->> 'submittedOn')::date, (x ->> 'departmentId')::uuid,
      (x ->> 'locationId')::uuid, (x ->> 'tenureBand')::public.survey_tenure_band, x -> 'answers');
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on public.survey_templates, public.survey_campaigns, public.survey_invitations, public.survey_responses,
  public.survey_settings, public.analytics_goals
  from public, anon, authenticated, service_role;
grant select on public.survey_templates, public.survey_campaigns, public.survey_settings, public.analytics_goals
  to authenticated;
-- service_role (export by organization, B10) reads the anonymous responses but never the
-- invitations (tokens and the person-campaign link stay in the database).
grant select on public.survey_templates, public.survey_campaigns, public.survey_responses, public.survey_settings,
  public.analytics_goals to service_role;

revoke all on function
  private.survey_dimensions(),
  private.survey_questions_valid(jsonb),
  private.survey_audience_valid(jsonb),
  private.survey_answers_valid(jsonb, jsonb),
  private.survey_tenure_band(date, date),
  private.survey_suppress(jsonb, text[]),
  private.sv_ip_bucket(text, inet),
  private.survey_audience_members(uuid, jsonb),
  private.survey_in_audience(uuid, jsonb, uuid),
  private.survey_similar_warning(uuid, uuid[], text),
  private.survey_close_row(uuid, uuid),
  private.survey_lifecycle_eligible(public.survey_campaigns, uuid),
  private.survey_dist(text, jsonb[]),
  private.sv_status(public.survey_invitations, public.survey_campaigns)
  from public, anon, authenticated, service_role;
-- Table checks call the validators as the writing role.
grant execute on function
  private.survey_dimensions(),
  private.survey_questions_valid(jsonb),
  private.survey_audience_valid(jsonb)
  to authenticated, service_role;

revoke all on function
  public.upsert_survey_template(uuid, uuid, jsonb, inet),
  public.archive_survey_template(uuid, uuid, inet),
  public.survey_launch_preview(uuid, jsonb),
  public.launch_survey(uuid, jsonb, jsonb, inet),
  public.close_survey(uuid, uuid, inet),
  public.cancel_survey(uuid, uuid, inet),
  public.list_survey_campaigns(uuid),
  public.survey_participation(uuid, uuid, text),
  public.survey_results(uuid, uuid, text, text),
  public.save_survey_settings(uuid, jsonb, inet),
  public.set_analytics_goals(uuid, integer, integer, inet)
  from public, anon, service_role;
grant execute on function
  public.upsert_survey_template(uuid, uuid, jsonb, inet),
  public.archive_survey_template(uuid, uuid, inet),
  public.survey_launch_preview(uuid, jsonb),
  public.launch_survey(uuid, jsonb, jsonb, inet),
  public.close_survey(uuid, uuid, inet),
  public.cancel_survey(uuid, uuid, inet),
  public.list_survey_campaigns(uuid),
  public.survey_participation(uuid, uuid, text),
  public.survey_results(uuid, uuid, text, text),
  public.save_survey_settings(uuid, jsonb, inet),
  public.set_analytics_goals(uuid, integer, integer, inet)
  to authenticated;

revoke all on function
  public.survey_resolve(text, inet),
  public.survey_submit(text, jsonb, inet),
  public.survey_due_reminders(timestamptz, integer),
  public.survey_close_expired(timestamptz),
  public.survey_lifecycle_due(timestamptz, integer),
  public.survey_issue_lifecycle_invites(jsonb),
  public.survey_ensure_lifecycle_templates(jsonb),
  public.survey_seed_responses(uuid, uuid, jsonb),
  public.survey_stage_invites(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function
  public.survey_resolve(text, inet),
  public.survey_submit(text, jsonb, inet),
  public.survey_due_reminders(timestamptz, integer),
  public.survey_close_expired(timestamptz),
  public.survey_lifecycle_due(timestamptz, integer),
  public.survey_issue_lifecycle_invites(jsonb),
  public.survey_ensure_lifecycle_templates(jsonb),
  public.survey_seed_responses(uuid, uuid, jsonb),
  public.survey_stage_invites(uuid, jsonb)
  to service_role;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.survey_templates enable row level security;
alter table public.survey_templates force row level security;
alter table public.survey_campaigns enable row level security;
alter table public.survey_campaigns force row level security;
alter table public.survey_invitations enable row level security;
alter table public.survey_invitations force row level security;
alter table public.survey_responses enable row level security;
alter table public.survey_responses force row level security;
alter table public.survey_settings enable row level security;
alter table public.survey_settings force row level security;
alter table public.analytics_goals enable row level security;
alter table public.analytics_goals force row level security;

-- survey_invitations, survey_responses: no policy for authenticated (aggregates by RPC only).
create policy survey_templates_select on public.survey_templates for select to authenticated
  using ((select private.can_access(organization_id, 'surveys', 'view')));
create policy survey_campaigns_select on public.survey_campaigns for select to authenticated
  using ((select private.can_access(organization_id, 'surveys', 'view')));
create policy survey_settings_select on public.survey_settings for select to authenticated
  using ((select private.can_access(organization_id, 'surveys', 'view')));
create policy analytics_goals_select on public.analytics_goals for select to authenticated
  using ((select private.can_access(organization_id, 'analytics', 'view')));

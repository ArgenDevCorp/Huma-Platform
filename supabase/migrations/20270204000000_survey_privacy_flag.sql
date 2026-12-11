-- Surveys: single minimum group size and identified surveys, both behind a platform flag that is
-- OFF everywhere (docs/plan/PENDIENTES-USUARIO.md, lawyer item).
--
-- privacy.tsx still promises anonymous results in groups of 5. Until the legal texts change:
-- * private.platform_flags.survey_privacy_v2 stays false. No grant, no RPC and no UI writes it:
--   only an operator with direct database access (the same rule as private.platform_admins).
-- * private.survey_min_group() is the single source of the minimum: 5 with the flag off, the
--   proposed 3 with it on. Each campaign freezes the minimum it was launched with
--   (survey_campaigns.min_group, existing rows = 5) so turning the flag on never re-slices
--   responses given under the "groups of 5" promise. A new lifecycle campaign (survey_lifecycle_due)
--   also takes private.survey_min_group() when it opens (trigger survey_campaigns_lifecycle_min);
--   the ones already open keep 5.
-- * Identified campaigns (identity_mode = 'identified' with the chosen respondent fields) are
--   rejected by launch_survey while the flag is off, and survey_identified_responses refuses to
--   answer while it is off, whatever campaigns exist.
-- Groups under the minimum keep the primary and secondary suppression of B5: they are not shown
-- separately and their answers only count in the company total.
--
-- Redefines (last bodies: 20261218000100_surveys.sql): private.survey_suppress (new p_min
-- argument), survey_launch_preview, launch_survey, survey_participation, survey_results,
-- survey_resolve, survey_submit, survey_due_reminders.

-- ---------------------------------------------------------------------------
-- Platform flags
-- ---------------------------------------------------------------------------
create table private.platform_flags (
  key text primary key check (key ~ '^[a-z0-9_]{1,60}$'),
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);
revoke all on private.platform_flags from public, anon, authenticated, service_role;
insert into private.platform_flags (key, enabled) values ('survey_privacy_v2', false);

create function private.platform_flag(p_key text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select f.enabled from private.platform_flags f where f.key = p_key), false);
$$;

-- 5 today; 3 (the proposed value) once the legal texts allow it.
create function private.survey_min_group()
returns integer
language sql stable security definer set search_path = ''
as $$
  select case when private.platform_flag('survey_privacy_v2') then 3 else 5 end;
$$;

-- ---------------------------------------------------------------------------
-- Campaigns and responses
-- ---------------------------------------------------------------------------
alter table public.survey_campaigns
  add column min_group smallint not null default 5 check (min_group between 3 and 10),
  add column identity_mode text not null default 'anonymous' check (identity_mode in ('anonymous', 'identified')),
  add column identity_fields text[] not null default '{}'
    check (identity_fields <@ array['name', 'position', 'team']::text[]),
  add constraint survey_campaigns_identity_fields check ((identity_mode = 'identified') = (cardinality(identity_fields) > 0)),
  add constraint survey_campaigns_identity_one_off check (identity_mode = 'anonymous' or kind = 'one_off');

-- The privacy terms of a campaign are fixed at launch.
create function private.survey_campaign_terms_frozen()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.min_group is distinct from old.min_group or new.identity_mode is distinct from old.identity_mode
     or new.identity_fields is distinct from old.identity_fields then
    raise exception 'survey privacy terms cannot change' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger survey_campaigns_terms_frozen before update on public.survey_campaigns
  for each row execute function private.survey_campaign_terms_frozen();

-- Lifecycle campaigns are opened by survey_lifecycle_due without a min_group: they take the
-- single minimum in force when they open (5 with the flag off), like a one-off launch.
create function private.survey_campaign_lifecycle_min()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if new.kind in ('lifecycle_onboarding', 'lifecycle_exit') then
    new.min_group := private.survey_min_group();
  end if;
  return new;
end;
$$;
create trigger survey_campaigns_lifecycle_min before insert on public.survey_campaigns
  for each row execute function private.survey_campaign_lifecycle_min();

-- Respondent data of an identified campaign: only the fields chosen at launch.
alter table public.survey_responses
  add column respondent jsonb
    check (respondent is null or (jsonb_typeof(respondent) = 'object'
      and (respondent - array['name', 'position', 'team']::text[]) = '{}'::jsonb
      and pg_column_size(respondent) <= 2048));

-- ---------------------------------------------------------------------------
-- Suppression with a minimum
-- ---------------------------------------------------------------------------
-- Same rule as B5 with p_min instead of 5: primary hides every group with n < p_min (plus
-- p_initial); secondary keeps hiding the smallest visible group while the hidden set counts 1 to
-- p_min - 1 (it could be deduced by subtraction) or is exactly one non-empty group.
drop function private.survey_suppress(jsonb, text[]);
create function private.survey_suppress(p_groups jsonb, p_initial text[] default '{}', p_min integer default 5)
returns text[]
language plpgsql immutable set search_path = ''
as $$
declare
  v_groups jsonb := coalesce(p_groups, '[]'::jsonb);
  v_min integer := greatest(coalesce(p_min, 5), 3);
  v_hidden text[];
  v_next text;
  v_sum integer;
begin
  select coalesce(array_agg(g ->> 'key'), '{}'::text[]) into v_hidden
  from jsonb_array_elements(v_groups) g
  where (g ->> 'n')::int < v_min or (g ->> 'key') = any (coalesce(p_initial, '{}'::text[]));
  loop
    exit when cardinality(v_hidden) = 0;
    select coalesce(sum((g ->> 'n')::int), 0) into v_sum
    from jsonb_array_elements(v_groups) g where (g ->> 'key') = any (v_hidden);
    exit when v_sum = 0;
    exit when cardinality(v_hidden) > 1 and v_sum >= v_min;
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

-- Outbox params of the survey mails: the minimum and, for identified campaigns, the shared
-- fields, so the mail never promises anonymity for an identified survey.
create function private.survey_mail_params(p_org uuid, p_campaign uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('campaignId', p_campaign, 'minGroup', c.min_group)
    || case when c.identity_mode = 'identified'
         then jsonb_build_object('identityFields', to_jsonb(c.identity_fields)) else '{}'::jsonb end
  from public.survey_campaigns c
  where c.organization_id = p_org and c.id = p_campaign;
$$;

revoke all on function private.platform_flag(text), private.survey_min_group(),
  private.survey_campaign_terms_frozen(), private.survey_campaign_lifecycle_min(), private.survey_suppress(jsonb, text[], integer),
  private.survey_mail_params(uuid, uuid)
  from public, anon, authenticated, service_role;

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
    'warning', private.survey_similar_warning(p_org, v_eligible, null), 'minGroup', private.survey_min_group());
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
  v_min integer := private.survey_min_group();
  v_identity text;
  v_fields text[];
  v_mail jsonb;
  r record;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');

  begin
    if p_payload is null or jsonb_typeof(p_payload) <> 'object'
       or exists (select 1 from jsonb_object_keys(p_payload) k
                  where k not in ('templateId', 'name', 'categoryKey', 'questions', 'audience', 'opensAt',
                                  'closesAt', 'reminderOffsetsDays', 'identityMode', 'identityFields')) then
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
    -- Identity (anonymous unless the platform flag allows identified surveys).
    v_identity := coalesce(nullif(p_payload ->> 'identityMode', ''), 'anonymous');
    if v_identity not in ('anonymous', 'identified') then
      raise exception 'bad identity';
    end if;
    if p_payload -> 'identityFields' is null or jsonb_typeof(p_payload -> 'identityFields') = 'null' then
      v_fields := '{}';
    elsif jsonb_typeof(p_payload -> 'identityFields') <> 'array'
          or exists (select 1 from jsonb_array_elements(p_payload -> 'identityFields') x
                     where jsonb_typeof(x) <> 'string' or (x #>> '{}') not in ('name', 'position', 'team')) then
      raise exception 'bad identity fields';
    else
      select coalesce(array_agg(distinct x #>> '{}' order by x #>> '{}'), '{}') into v_fields
      from jsonb_array_elements(p_payload -> 'identityFields') x;
    end if;
    if (v_identity = 'identified') <> (cardinality(v_fields) > 0) then
      raise exception 'bad identity fields';
    end if;
  exception when others then
    raise exception 'invalid survey' using errcode = '22023';
  end;
  -- Identified surveys stay off until the legal texts are updated (platform flag, no UI).
  if v_identity = 'identified' and not private.platform_flag('survey_privacy_v2') then
    raise exception 'identified_unavailable' using errcode = 'P0001';
  end if;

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
  if cardinality(v_eligible) < v_min then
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
    status, opens_at, closes_at, reminder_offsets_days, invited_count, excluded_no_email, created_by, min_group,
    identity_mode, identity_fields)
  values (p_org, v_template, 'one_off', trim(v_name), v_category, v_audience, v_questions, 'open', v_opens, v_closes,
    v_offsets, v_count, v_excluded, (select auth.uid()), v_min, v_identity, v_fields)
  returning id into v_campaign;
  v_mail := private.survey_mail_params(p_org, v_campaign);

  for r in
    insert into public.survey_invitations (organization_id, campaign_id, employee_id, token_nonce, token_hash, expires_at)
    select p_org, v_campaign, (x ->> 'employeeId')::uuid, x ->> 'tokenNonce', x ->> 'tokenHash', v_closes
    from jsonb_array_elements(p_invites) x
    returning id, employee_id
  loop
    perform private.email_enqueue(p_org, 'survey_invitation', 'survey_invitation', null, 'employee', r.employee_id,
      (select e.work_email::text from public.employees e where e.organization_id = p_org and e.id = r.employee_id),
      v_mail, 'survey_invitations', r.id, 'survey',
      'survey:' || r.id || ':invite', false);
  end loop;
  -- A campaign that opens later is mailed when it opens.
  if v_opens > now() then
    update public.email_outbox o set next_attempt_at = v_opens
    where o.organization_id = p_org and o.link_table = 'survey_invitations' and o.status = 'queued'
      and o.link_id in (select i.id from public.survey_invitations i where i.campaign_id = v_campaign);
  end if;

  perform private.write_audit(p_org, 'survey.launched', 'survey_campaign', v_campaign::text,
    jsonb_build_object('invited', v_count)
      || case when v_min <> 5 then jsonb_build_object('minGroup', v_min) else '{}'::jsonb end
      || case when v_identity = 'identified'
           then jsonb_build_object('identityMode', v_identity, 'identityFields', to_jsonb(v_fields)) else '{}'::jsonb end,
    p_ip);
  return jsonb_build_object('campaignId', v_campaign, 'invited', v_count, 'excludedNoEmail', v_excluded,
    'warning', v_warning);
end;
$$;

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
  v_min integer;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'view');
  if v_cut not in ('none', 'department', 'location', 'tenure') then
    raise exception 'invalid cut' using errcode = '22023';
  end if;
  select * into c from public.survey_campaigns x where x.organization_id = p_org and x.id = p_campaign;
  if c.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_min := c.min_group;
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
    v_hidden := private.survey_suppress(v_groups, '{}', v_min);
    -- `responded` per visible group: same rule over the responded counts, with the hidden groups
    -- already hidden, so no group's count can be recovered by subtraction.
    v_rhidden := private.survey_suppress(
      (select coalesce(jsonb_agg(jsonb_build_object('key', x ->> 'key', 'n', (x ->> 'responded')::int)), '[]'::jsonb)
       from jsonb_array_elements(v_groups) x), v_hidden, v_min);
    for g in select x from jsonb_array_elements(v_groups) x loop
      if not ((g ->> 'key') = any (v_hidden)) then
        v_out := v_out || jsonb_build_array(jsonb_build_object('key', g ->> 'key', 'invited', (g ->> 'n')::int,
          'responded', case when v_responded < v_min or (g ->> 'key') = any (v_rhidden) then null
                            else (g ->> 'responded')::int end));
      end if;
    end loop;
    for g in select x from jsonb_array_elements(v_groups) x where (x ->> 'key') = any (v_hidden) loop
      v_out := v_out || jsonb_build_array(jsonb_build_object('key', null, 'suppressed', true));
    end loop;
  end if;

  return jsonb_build_object(
    'minGroup', v_min,
    'invited', v_invited,
    'responded', case when v_responded < v_min then null else v_responded end,
    'rate', case when v_responded < v_min or v_invited = 0 then null else round(v_responded::numeric / v_invited, 3) end,
    'cut', v_cut,
    'hiddenGroups', coalesce(cardinality(v_hidden), 0),
    'groups', v_out);
end;
$$;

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
  v_min integer;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'view');
  if v_cut not in ('none', 'department', 'location', 'tenure') then
    raise exception 'invalid cut' using errcode = '22023';
  end if;
  select * into c from public.survey_campaigns x where x.organization_id = p_org and x.id = p_campaign;
  if c.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  v_min := c.min_group;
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
  if v_n < v_min then
    return jsonb_build_object('status', 'insufficient', 'minGroup', v_min);
  end if;

  if v_cut <> 'none' then
    select coalesce(jsonb_agg(jsonb_build_object('key', k, 'n', n) order by k), '[]'::jsonb) into v_groups
    from (select r.k, count(*)::int as n from unnest(v_keys, v_ans) r (k, answers) group by r.k) s;
    v_hidden := private.survey_suppress(v_groups, '{}', v_min);
  end if;

  for q in select x from jsonb_array_elements(c.questions) x loop
    v_qid := q ->> 'id';
    v_type := q ->> 'type';
    select count(*) into v_qn from unnest(v_keys, v_ans) r (k, answers) where r.answers ? v_qid;

    if v_type = 'text' then
      -- Comments: only with the campaign minimum of answers or more (total, never per group), no attributes, random order.
      if v_qn < v_min then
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

    if v_qn < v_min then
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
      v_qhidden := private.survey_suppress(v_qgroups, v_hidden, v_min);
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

  return jsonb_build_object('status', 'ok', 'minGroup', v_min, 'n', v_n, 'cut', v_cut,
    'hiddenGroups', coalesce(cardinality(v_hidden), 0), 'questions', v_questions)
    || case when c.kind = 'one_off' then '{}'::jsonb else jsonb_build_object('period', p_period) end;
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
    'campaign', jsonb_build_object('name', c.name, 'closesAt', c.closes_at, 'minGroup', c.min_group,
      'identityMode', c.identity_mode, 'identityFields', to_jsonb(c.identity_fields)),
    'questions', c.questions);
end;
$$;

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
  v_respondent jsonb;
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
  -- Identified campaigns (platform flag, disclosed before answering): only the fields chosen at
  -- launch, frozen at submission. Anonymous campaigns store nothing about the person.
  if c.identity_mode = 'identified' then
    select jsonb_strip_nulls(jsonb_build_object(
             'name', case when 'name' = any (c.identity_fields) then e.full_name end,
             'position', case when 'position' = any (c.identity_fields) then e.position end,
             'team', case when 'team' = any (c.identity_fields) then d.name end))
      into v_respondent
    from public.departments d where d.organization_id = e.organization_id and d.id = e.department_id;
    v_respondent := coalesce(v_respondent, '{}'::jsonb);
  end if;
  insert into public.survey_responses (organization_id, campaign_id, submitted_on, department_id, location_id,
    tenure_band, answers, respondent)
  values (i.organization_id, i.campaign_id, private.org_today(i.organization_id), e.department_id, e.location_id,
    private.survey_tenure_band(e.hire_date, private.org_today(i.organization_id)), v_answers, v_respondent);
  update public.survey_invitations x set responded = true where x.id = i.id;
  return jsonb_build_object('status', 'ok');
end;
$$;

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
      private.survey_mail_params(r.organization_id, r.campaign_id), 'survey_invitations', r.id, 'survey',
      'survey:' || r.id || ':reminder:' || (r.reminders_sent + 1), false);
    update public.survey_invitations i set reminders_sent = i.reminders_sent + 1, last_reminded_at = p_now
    where i.id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------------
-- New reads
-- ---------------------------------------------------------------------------
-- What the survey screens may offer: identified surveys only with the flag, and the minimum a
-- new campaign would be launched with.
create function public.survey_features(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'view');
  return jsonb_build_object('identifiedAvailable', private.platform_flag('survey_privacy_v2'),
    'minGroup', private.survey_min_group());
end;
$$;

-- Individual responses of a closed identified campaign, with the respondent fields chosen at
-- launch. Surveys edit only, audited, and refused while the platform flag is off.
create function public.survey_identified_responses(p_org uuid, p_campaign uuid, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  c public.survey_campaigns;
  v_rows jsonb;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');
  if not private.platform_flag('survey_privacy_v2') then
    raise exception 'identified_unavailable' using errcode = 'P0001';
  end if;
  select * into c from public.survey_campaigns x where x.organization_id = p_org and x.id = p_campaign;
  if c.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if c.identity_mode <> 'identified' then
    return jsonb_build_object('status', 'anonymous');
  end if;
  if c.status <> 'closed' then
    return jsonb_build_object('status', 'not_closed');
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('respondent', coalesce(s.respondent, '{}'::jsonb), 'answers', s.answers)
           order by s.respondent ->> 'name', s.id), '[]'::jsonb)
    into v_rows
  from public.survey_responses s
  where s.organization_id = p_org and s.campaign_id = p_campaign;
  perform private.write_audit(p_org, 'survey.identified_responses_viewed', 'survey_campaign', p_campaign::text,
    jsonb_build_object('responses', jsonb_array_length(v_rows)), p_ip);
  return jsonb_build_object('status', 'ok', 'fields', to_jsonb(c.identity_fields), 'responses', v_rows);
end;
$$;

revoke all on function public.survey_features(uuid), public.survey_identified_responses(uuid, uuid, inet)
  from public, anon, service_role;
grant execute on function public.survey_features(uuid), public.survey_identified_responses(uuid, uuid, inet)
  to authenticated;

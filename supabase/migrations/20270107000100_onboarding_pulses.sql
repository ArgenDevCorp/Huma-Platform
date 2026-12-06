-- B20 part A: identified onboarding pulses (days 7, 30 and 90) to the new hire, the buddy and,
-- optionally, the leader. Contract: docs/plan/B20-pulsos-onboarding-buddy.md (decisions 1 to 7)
-- and docs/B20-DESIGN.md (deviations).
--
-- Pulses are NOT anonymous and never touch the B5 tables (survey_responses keeps its anonymity
-- contract). Invitations and responses have no select policy and no grant to `authenticated`:
-- individual answers are read only through onboarding_pulse_responses_for (onboarding:edit,
-- audited). Public RPCs (resolve / submit) and the cron RPCs run with the secret key only.
--
-- Mails go through the outbox like every other mail, so the org mail sandbox (#64) and the demo
-- address guard apply to them unchanged. Pulse invitations are enqueued without quota (like the
-- B5 lifecycle survey): one company over its daily cap must not roll back the whole batch.

create type public.onboarding_pulse_audience as enum ('new_hire', 'buddy', 'manager');
create type public.onboarding_pulse_stage as enum ('first_week', 'first_month', 'third_month');

-- ---------------------------------------------------------------------------
-- Pure helpers (needed by the table checks)
-- ---------------------------------------------------------------------------
-- Day after hire -> catalog stage: <= 14 first_week, 15..60 first_month, > 60 third_month.
create or replace function private.pulse_stage_for(p_offset smallint)
returns public.onboarding_pulse_stage
language sql immutable set search_path = ''
as $$
  select case when p_offset is null then null
              when p_offset <= 14 then 'first_week'::public.onboarding_pulse_stage
              when p_offset <= 60 then 'first_month'::public.onboarding_pulse_stage
              else 'third_month'::public.onboarding_pulse_stage end;
$$;

-- Offsets of one audience: p_min..180, strictly increasing (so no repeats), <= the window and at
-- most one per stage (so at most 3). An empty array turns the audience off.
create or replace function private.pulse_offsets_valid(p_offsets smallint[], p_window smallint, p_min smallint)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  v_prev smallint := 0;
  v_stages public.onboarding_pulse_stage[] := '{}';
  v smallint;
begin
  if p_offsets is null or p_window is null or p_min is null then
    return false;
  end if;
  if cardinality(p_offsets) > 3 or array_ndims(p_offsets) > 1 then
    return false;
  end if;
  foreach v in array p_offsets loop
    if v is null or v < p_min or v > 180 or v > p_window or v <= v_prev then
      return false;
    end if;
    if private.pulse_stage_for(v) = any (v_stages) then
      return false;
    end if;
    v_stages := v_stages || private.pulse_stage_for(v);
    v_prev := v;
  end loop;
  return true;
end;
$$;

-- Core (required) question ids of each audience and stage (decision 4).
create or replace function private.pulse_core_ids(p_audience public.onboarding_pulse_audience,
  p_stage public.onboarding_pulse_stage, p_has_buddy boolean)
returns text[]
language sql immutable set search_path = ''
as $$
  select case
    when p_audience = 'new_hire' and p_stage = 'first_week' then
      case when coalesce(p_has_buddy, false)
           then array['nh_setup', 'nh_welcome', 'nh_clarity', 'nh_buddy_contact', 'nh_help']
           else array['nh_setup', 'nh_welcome', 'nh_clarity', 'nh_help'] end
    when p_audience = 'new_hire' and p_stage = 'first_month' then
      array['nh_resources', 'nh_expectations', 'nh_leader_support', 'nh_belonging', 'nh_intent_stay', 'nh_help']
    when p_audience = 'new_hire' and p_stage = 'third_month' then
      array['nh_autonomy', 'nh_expectations', 'nh_leader_support', 'nh_intent_stay', 'nh_onboarding_overall', 'nh_help']
    when p_audience = 'buddy' and p_stage = 'first_week' then
      array['bd_contact', 'bd_adaptation', 'bd_concern']
    when p_audience = 'buddy' then
      array['bd_contact', 'bd_adaptation', 'bd_autonomy', 'bd_concern']
    when p_audience = 'manager' then
      array['mg_autonomy', 'mg_on_track', 'mg_concern']
  end;
$$;

-- Frozen copy check: B5 validator + every core id present and required + only core ids and the
-- audience's optional comment + at most 7 + no nps + no dimension.
create or replace function private.pulse_questions_ok(p_audience public.onboarding_pulse_audience,
  p_stage public.onboarding_pulse_stage, p_has_buddy boolean, p_questions jsonb)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  v_core text[] := private.pulse_core_ids(p_audience, p_stage, p_has_buddy);
  v_comment text := case p_audience when 'new_hire' then 'nh_comment' when 'buddy' then 'bd_comment'
                                    else 'mg_comment' end;
begin
  if v_core is null or not private.survey_questions_valid(p_questions) then
    return false;
  end if;
  if jsonb_array_length(p_questions) > 7 then
    return false;
  end if;
  if exists (select 1 from jsonb_array_elements(p_questions) q
             where q ? 'dimension' or q ->> 'type' = 'nps'
                or not ((q ->> 'id') = any (v_core || v_comment))
                or ((q ->> 'id') = v_comment and q ->> 'type' <> 'text')
                or ((q ->> 'id') = any (v_core) and q ->> 'type' = 'text')) then
    return false;
  end if;
  if exists (select 1 from unnest(v_core) c
             where not exists (select 1 from jsonb_array_elements(p_questions) q
                               where q ->> 'id' = c and coalesce(q ->> 'required', '') = 'true')) then
    return false;
  end if;
  return true;
end;
$$;

-- Reasons of one response (decision 10). Pure: a scale of 2 or less is "low". Never fails on odd
-- input (wrong types are ignored).
create or replace function private.pulse_attention(p_audience public.onboarding_pulse_audience, p_answers jsonb)
returns text[]
language plpgsql immutable set search_path = ''
as $$
declare
  v_out text[] := '{}';
begin
  if p_answers is null or jsonb_typeof(p_answers) <> 'object' then
    return v_out;
  end if;
  if p_audience = 'new_hire' then
    if p_answers -> 'nh_help' = 'true'::jsonb then v_out := array_append(v_out, 'help_requested'); end if;
    if private.pulse_low(p_answers -> 'nh_setup') or private.pulse_low(p_answers -> 'nh_resources') then
      v_out := array_append(v_out, 'low_resources'); end if;
    if private.pulse_low(p_answers -> 'nh_welcome') or private.pulse_low(p_answers -> 'nh_belonging') then
      v_out := array_append(v_out, 'low_belonging'); end if;
    if private.pulse_low(p_answers -> 'nh_clarity') then v_out := array_append(v_out, 'low_clarity'); end if;
    if private.pulse_low(p_answers -> 'nh_expectations') then v_out := array_append(v_out, 'expectations_gap'); end if;
    if private.pulse_low(p_answers -> 'nh_leader_support') then v_out := array_append(v_out, 'low_leader_support'); end if;
    if private.pulse_low(p_answers -> 'nh_intent_stay') then v_out := array_append(v_out, 'low_intent_to_stay'); end if;
    if private.pulse_low(p_answers -> 'nh_autonomy') then v_out := array_append(v_out, 'low_autonomy'); end if;
    if p_answers -> 'nh_buddy_contact' = 'false'::jsonb then v_out := array_append(v_out, 'no_buddy_contact'); end if;
    if private.pulse_low(p_answers -> 'nh_onboarding_overall') then v_out := array_append(v_out, 'low_overall'); end if;
  elsif p_audience = 'buddy' then
    if p_answers -> 'bd_contact' = 'false'::jsonb then v_out := array_append(v_out, 'buddy_no_contact'); end if;
    if private.pulse_low(p_answers -> 'bd_adaptation') then v_out := array_append(v_out, 'buddy_low_adaptation'); end if;
    if p_answers -> 'bd_concern' = 'true'::jsonb then v_out := array_append(v_out, 'buddy_concern'); end if;
    if private.pulse_low(p_answers -> 'bd_autonomy') then v_out := array_append(v_out, 'buddy_low_autonomy'); end if;
  elsif p_audience = 'manager' then
    if p_answers -> 'mg_concern' = 'true'::jsonb then v_out := array_append(v_out, 'manager_concern'); end if;
    if private.pulse_low(p_answers -> 'mg_autonomy') then v_out := array_append(v_out, 'manager_low_autonomy'); end if;
    if private.pulse_low(p_answers -> 'mg_on_track') then v_out := array_append(v_out, 'manager_off_track'); end if;
  end if;
  return v_out;
end;
$$;

-- Used by pulse_attention (plpgsql resolves it at run time, so the order here does not matter).
create or replace function private.pulse_low(v jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_typeof(v) = 'number' and (v #>> '{}') ~ '^[0-9]{1,2}$' and (v #>> '{}')::int <= 2, false);
$$;

-- Same as private.sv_ip_bucket with its own prefix (B5 buckets and pulse buckets never mix).
create or replace function private.op_ip_bucket(p_action text, p_ip inet)
returns text
language sql immutable set search_path = ''
as $$
  select 'op:' || p_action || ':ip:'
    || coalesce(encode(extensions.digest(
         case when family(p_ip) = 6 and not (p_ip <<= '::ffff:0.0.0.0/96'::inet)
              then host(network(set_masklen(p_ip, 64))) || '/64'
              else host(p_ip) end, 'sha256'), 'hex'), 'unknown');
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
-- No row = pulses off.
create table public.onboarding_pulse_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  enabled boolean not null default false,
  enabled_at timestamptz,
  new_hire_offsets smallint[] not null default '{7,30,90}',
  buddy_offsets smallint[] not null default '{7,30}',
  manager_offsets smallint[] not null default '{}',
  send_hour_local smallint not null default 10 check (send_hour_local between 0 and 23),
  reminder_after_days smallint not null default 3 check (reminder_after_days between 0 and 7),
  window_days smallint not null default 90 check (window_days between 30 and 180),
  overdue_escalation_days smallint not null default 3 check (overdue_escalation_days between 0 and 30),
  digest_enabled boolean not null default false,
  digest_hour_local smallint not null default 9 check (digest_hour_local between 0 and 23),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  constraint onboarding_pulse_settings_offsets check (
    private.pulse_offsets_valid(new_hire_offsets, window_days, 1::smallint)
    and private.pulse_offsets_valid(buddy_offsets, window_days, 1::smallint)
    and private.pulse_offsets_valid(manager_offsets, window_days, 15::smallint))
);
create index onboarding_pulse_settings_updated_by_idx on public.onboarding_pulse_settings (updated_by);

-- Has tokens: no select policy and no grant to authenticated.
create table public.onboarding_pulse_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- the new hire (subject)
  employee_id uuid not null,
  -- who answers: the new hire, the buddy or the leader
  respondent_employee_id uuid not null,
  audience public.onboarding_pulse_audience not null,
  stage public.onboarding_pulse_stage not null,
  offset_days smallint not null check (offset_days between 1 and 180),
  due_on date not null,
  questions jsonb not null check (private.survey_questions_valid(questions)),
  catalog_version text not null check (catalog_version ~ '^[0-9]{4}-[0-9]{2}$'),
  -- Nullable on purpose: only the demo seed leaves them null (those never open the page).
  token_nonce text check (token_nonce ~ '^[A-Za-z0-9_-]{22}$'),
  token_hash text unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  reminded_at timestamptz,
  responded_at timestamptz,
  revoked_at timestamptz,
  unique (organization_id, id),
  constraint onboarding_pulse_invitations_one_per_stage unique (organization_id, employee_id, audience, stage),
  check ((token_nonce is null) = (token_hash is null)),
  check ((audience = 'new_hire') = (respondent_employee_id = employee_id)),
  check (stage = private.pulse_stage_for(offset_days)),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, respondent_employee_id) references public.employees (organization_id, id) on delete cascade
);
create index onboarding_pulse_invitations_org_employee_idx on public.onboarding_pulse_invitations (organization_id, employee_id);
create index onboarding_pulse_invitations_respondent_idx on public.onboarding_pulse_invitations (organization_id, respondent_employee_id);
create index onboarding_pulse_invitations_pending_idx on public.onboarding_pulse_invitations (expires_at)
  where responded_at is null and revoked_at is null;
create index onboarding_pulse_invitations_created_idx on public.onboarding_pulse_invitations (created_at);

-- Identified answers: no select policy and no grant to authenticated.
create table public.onboarding_pulse_responses (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  invitation_id uuid not null unique,
  employee_id uuid not null,
  respondent_employee_id uuid not null,
  audience public.onboarding_pulse_audience not null,
  stage public.onboarding_pulse_stage not null,
  offset_days smallint not null check (offset_days between 1 and 180),
  submitted_at timestamptz not null default now(),
  answers jsonb not null check (jsonb_typeof(answers) = 'object' and pg_column_size(answers) <= 16384),
  attention_reasons text[] not null default '{}',
  processed_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, invitation_id) references public.onboarding_pulse_invitations (organization_id, id) on delete cascade,
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, respondent_employee_id) references public.employees (organization_id, id) on delete cascade
);
create index onboarding_pulse_responses_org_employee_idx on public.onboarding_pulse_responses (organization_id, employee_id, submitted_at desc);
create index onboarding_pulse_responses_respondent_idx on public.onboarding_pulse_responses (organization_id, respondent_employee_id);
create index onboarding_pulse_responses_unprocessed_idx on public.onboarding_pulse_responses (processed_at)
  where processed_at is null;

create trigger onboarding_pulse_settings_same_org before update on public.onboarding_pulse_settings
  for each row execute function private.buddy_same_org();
create trigger onboarding_pulse_invitations_same_org before update on public.onboarding_pulse_invitations
  for each row execute function private.buddy_same_org();
create trigger onboarding_pulse_responses_same_org before update on public.onboarding_pulse_responses
  for each row execute function private.buddy_same_org();

-- Outbox: the pulse link travels like the other derived links (full list as of B14 part A).
alter table public.email_outbox drop constraint email_outbox_link_table_check;
alter table public.email_outbox add constraint email_outbox_link_table_check
  check (link_table in ('invitations', 'preboarding_links', 'survey_invitations', 'signature_links',
    'onboarding_buddy_links', 'portal_invitations', 'onboarding_pulse_invitations'));
alter table public.email_outbox drop constraint email_outbox_link_purpose_check;
alter table public.email_outbox add constraint email_outbox_link_purpose_check
  check (link_purpose in ('invitation', 'preboarding', 'survey', 'signature', 'buddy_kit', 'portal_invite', 'pulse'));

-- ---------------------------------------------------------------------------
-- Eligibility helpers
-- ---------------------------------------------------------------------------
-- The hire has a live buddy that counts (not their own leader, decision 3, and not someone who
-- already left: an exit does not close the onboarding_buddies row).
create or replace function private.pulse_has_buddy(p_org uuid, p_employee uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.onboarding_buddies b
    join public.employees e on e.organization_id = b.organization_id and e.id = b.employee_id
    join public.employees be on be.organization_id = b.organization_id and be.id = b.buddy_employee_id
    where b.organization_id = p_org and b.employee_id = p_employee and b.ended_at is null
      and b.buddy_employee_id is distinct from e.manager_id and be.stage <> 'exited');
$$;

-- Who answers a pulse due on p_due: the hire; the live buddy assigned at least 3 days before
-- (local date), different from the leader and not exited; or the leader if not exited. Null if
-- none.
create or replace function private.pulse_respondent(p_org uuid, p_employee uuid,
  p_audience public.onboarding_pulse_audience, p_due date)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_tz text;
  v_id uuid;
begin
  select * into v_emp from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found then
    return null;
  end if;
  if p_audience = 'new_hire' then
    return v_emp.id;
  elsif p_audience = 'buddy' then
    select o.timezone into v_tz from public.organizations o where o.id = p_org;
    select b.buddy_employee_id into v_id from public.onboarding_buddies b
    join public.employees be on be.organization_id = b.organization_id and be.id = b.buddy_employee_id
    where b.organization_id = p_org and b.employee_id = p_employee and b.ended_at is null
      and (b.assigned_at at time zone v_tz)::date <= p_due - 3
      and b.buddy_employee_id is distinct from v_emp.manager_id and be.stage <> 'exited';
    return v_id;
  elsif p_audience = 'manager' then
    select m.id into v_id from public.employees m
    where m.organization_id = p_org and m.id = v_emp.manager_id and m.stage <> 'exited';
    return v_id;
  end if;
  return null;
end;
$$;

-- Working day for the respondent (decision 2): Monday to Friday and not a day off from B17
-- (agreement rest day, holiday or company day off).
create or replace function private.pulse_business_day(p_org uuid, p_respondent uuid, p_day date)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select extract(isodow from p_day) < 6
    and not exists (select 1 from private.employee_days_off(p_org, p_respondent, p_day, p_day));
$$;

-- Every rule of decisions 2 and 3 except the send hour (the due RPC checks it; issue re-checks
-- with the same p_now). p_today is the org-local date of the tick.
create or replace function private.pulse_eligible(p_org uuid, p_employee uuid,
  p_audience public.onboarding_pulse_audience, p_offset smallint, p_respondent uuid, p_today date)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  s public.onboarding_pulse_settings;
  v_emp public.employees;
  v_due date;
  v_tz text;
begin
  select * into s from public.onboarding_pulse_settings x where x.organization_id = p_org;
  if not found or not s.enabled or s.enabled_at is null or p_offset is null or p_respondent is null then
    return false;
  end if;
  if not (p_offset = any (case p_audience when 'new_hire' then s.new_hire_offsets
                                          when 'buddy' then s.buddy_offsets
                                          else s.manager_offsets end)) then
    return false;
  end if;
  select * into v_emp from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found or v_emp.stage not in ('upcoming_hire', 'onboarding', 'active') then
    return false;
  end if;
  select o.timezone into v_tz from public.organizations o where o.id = p_org;
  v_due := v_emp.hire_date + p_offset;
  if v_due < (s.enabled_at at time zone v_tz)::date or p_today < v_due or p_today > v_due + 4 then
    return false;
  end if;
  if p_respondent is distinct from private.pulse_respondent(p_org, p_employee, p_audience, v_due) then
    return false;
  end if;
  if p_audience <> 'new_hire' and p_respondent = p_employee then
    return false;
  end if;
  if not exists (select 1 from public.employees r
                 where r.organization_id = p_org and r.id = p_respondent and r.work_email is not null) then
    return false;
  end if;
  if exists (select 1 from public.onboarding_pulse_invitations i
             where i.organization_id = p_org and i.employee_id = p_employee and i.audience = p_audience
               and i.stage = private.pulse_stage_for(p_offset)) then
    return false;
  end if;
  return private.pulse_business_day(p_org, p_respondent, p_today);
end;
$$;

-- ---------------------------------------------------------------------------
-- With session
-- ---------------------------------------------------------------------------
-- Keys: enabled, newHireOffsets, buddyOffsets, managerOffsets, sendHourLocal, reminderAfterDays,
-- windowDays, overdueEscalationDays, digestEnabled, digestHourLocal. Unknown keys -> 22023.
-- Turning on sets enabled_at = now() (no retroactive pulses); turning off revokes pending links.
create or replace function public.save_onboarding_pulse_settings(p_org uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old public.onboarding_pulse_settings;
  v_new public.onboarding_pulse_settings;
  v_key text;
  v_val jsonb;
  v_revoked integer := 0;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'invalid patch' using errcode = '22023';
  end if;
  insert into public.onboarding_pulse_settings (organization_id) values (p_org) on conflict do nothing;
  select * into v_old from public.onboarding_pulse_settings s where s.organization_id = p_org for update;
  v_new := v_old;
  for v_key, v_val in select key, value from jsonb_each(p_patch) loop
    begin
      case v_key
        when 'enabled' then
          if jsonb_typeof(v_val) <> 'boolean' then raise exception 'bad'; end if;
          v_new.enabled := (v_val #>> '{}')::boolean;
        when 'newHireOffsets', 'buddyOffsets', 'managerOffsets' then
          if jsonb_typeof(v_val) <> 'array' or jsonb_array_length(v_val) > 3
             or exists (select 1 from jsonb_array_elements(v_val) x
                        where jsonb_typeof(x) <> 'number' or (x #>> '{}') !~ '^[0-9]{1,3}$') then
            raise exception 'bad';
          end if;
          if v_key = 'newHireOffsets' then
            v_new.new_hire_offsets := array(select (x #>> '{}')::smallint from jsonb_array_elements(v_val) x);
          elsif v_key = 'buddyOffsets' then
            v_new.buddy_offsets := array(select (x #>> '{}')::smallint from jsonb_array_elements(v_val) x);
          else
            v_new.manager_offsets := array(select (x #>> '{}')::smallint from jsonb_array_elements(v_val) x);
          end if;
        when 'sendHourLocal', 'reminderAfterDays', 'windowDays', 'overdueEscalationDays', 'digestHourLocal' then
          if jsonb_typeof(v_val) <> 'number' or (v_val #>> '{}') !~ '^[0-9]{1,3}$' then raise exception 'bad'; end if;
          case v_key
            when 'sendHourLocal' then v_new.send_hour_local := (v_val #>> '{}')::smallint;
            when 'reminderAfterDays' then v_new.reminder_after_days := (v_val #>> '{}')::smallint;
            when 'windowDays' then v_new.window_days := (v_val #>> '{}')::smallint;
            when 'overdueEscalationDays' then v_new.overdue_escalation_days := (v_val #>> '{}')::smallint;
            else v_new.digest_hour_local := (v_val #>> '{}')::smallint;
          end case;
        when 'digestEnabled' then
          if jsonb_typeof(v_val) <> 'boolean' then raise exception 'bad'; end if;
          v_new.digest_enabled := (v_val #>> '{}')::boolean;
        else
          raise exception 'bad';
      end case;
    exception when others then
      raise exception 'invalid setting' using errcode = '22023';
    end;
  end loop;

  if v_new.enabled and not v_old.enabled then
    v_new.enabled_at := now();
  end if;
  begin
    update public.onboarding_pulse_settings s set
      enabled = v_new.enabled, enabled_at = v_new.enabled_at,
      new_hire_offsets = v_new.new_hire_offsets, buddy_offsets = v_new.buddy_offsets,
      manager_offsets = v_new.manager_offsets, send_hour_local = v_new.send_hour_local,
      reminder_after_days = v_new.reminder_after_days, window_days = v_new.window_days,
      overdue_escalation_days = v_new.overdue_escalation_days, digest_enabled = v_new.digest_enabled,
      digest_hour_local = v_new.digest_hour_local, updated_by = (select auth.uid()), updated_at = now()
    where s.organization_id = p_org;
  exception when check_violation then
    raise exception 'invalid setting' using errcode = '22023';
  end;
  if v_old.enabled and not v_new.enabled then
    update public.onboarding_pulse_invitations i set revoked_at = now()
    where i.organization_id = p_org and i.responded_at is null and i.revoked_at is null;
    get diagnostics v_revoked = row_count;
  end if;
  perform private.write_audit(p_org, 'onboarding_pulse.settings_saved', 'onboarding_pulse_settings', p_org::text,
    jsonb_build_object('patch', p_patch, 'revoked', v_revoked), p_ip);
end;
$$;

-- Status of each pulse (never answers). Without p_employee: every hire of the window
-- (hire_date between today - window_days and today + 14, not exited). With p_employee: that hire,
-- plus every invitation of the person even outside the window (B19 timeline); scheduled and
-- skipped entries only inside the window.
create or replace function public.onboarding_pulse_status(p_org uuid, p_employee uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  s public.onboarding_pulse_settings;
  v_today date;
  v_out jsonb := '[]'::jsonb;
  e record;
  v_pulses jsonb;
  v_aud public.onboarding_pulse_audience;
  v_off smallint;
  v_due date;
  v_resp uuid;
  v_status text;
  v_in_window boolean;
  v_enabled_on date;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'view');
  select * into s from public.onboarding_pulse_settings x where x.organization_id = p_org;
  if not found then
    s.window_days := 90; s.new_hire_offsets := '{7,30,90}'; s.buddy_offsets := '{7,30}'; s.manager_offsets := '{}';
    s.enabled := false;
  end if;
  v_today := private.org_today(p_org);
  -- Projected entries (scheduled / skipped) only while pulses are on, and never for a due date
  -- the cron will not send: before the local date of enabled_at (no retroactive pulses) or past
  -- the 4-day catch-up window.
  if s.enabled and s.enabled_at is not null then
    select (s.enabled_at at time zone o.timezone)::date into v_enabled_on from public.organizations o where o.id = p_org;
  end if;
  for e in
    select x.id, x.hire_date, x.stage,
      (x.hire_date between v_today - s.window_days and v_today + 14 and x.stage <> 'exited') as in_window
    from public.employees x
    where x.organization_id = p_org
      and (case when p_employee is null
                then x.hire_date between v_today - s.window_days and v_today + 14 and x.stage <> 'exited'
                else x.id = p_employee end)
    order by x.hire_date, x.id
  loop
    v_pulses := '[]'::jsonb;
    v_in_window := e.in_window;
    -- Real invitations first (any time).
    select coalesce(jsonb_agg(jsonb_build_object('invitationId', i.id, 'audience', i.audience,
             'offsetDays', i.offset_days, 'stage', i.stage, 'dueOn', i.due_on,
             'status', case when i.responded_at is not null then 'responded'
                            when i.revoked_at is not null then 'revoked'
                            when i.expires_at <= now() then 'expired' else 'sent' end,
             'sentAt', i.created_at, 'respondedAt', i.responded_at) order by i.due_on, i.audience), '[]'::jsonb)
      into v_pulses
    from public.onboarding_pulse_invitations i
    where i.organization_id = p_org and i.employee_id = e.id;
    if v_in_window and v_enabled_on is not null then
      foreach v_aud in array array['new_hire', 'buddy', 'manager']::public.onboarding_pulse_audience[] loop
        foreach v_off in array (case v_aud when 'new_hire' then s.new_hire_offsets
                                           when 'buddy' then s.buddy_offsets else s.manager_offsets end) loop
          continue when exists (select 1 from public.onboarding_pulse_invitations i
                                where i.organization_id = p_org and i.employee_id = e.id and i.audience = v_aud
                                  and i.stage = private.pulse_stage_for(v_off));
          continue when e.hire_date + v_off > e.hire_date + s.window_days;
          v_due := e.hire_date + v_off;
          continue when v_due < v_enabled_on;
          v_resp := private.pulse_respondent(p_org, e.id, v_aud, v_due);
          if v_resp is null then
            v_status := case v_aud when 'buddy' then 'skipped_no_buddy' when 'manager' then 'skipped_no_manager'
                                   else 'skipped_no_email' end;
          elsif not exists (select 1 from public.employees r where r.organization_id = p_org and r.id = v_resp
                              and r.work_email is not null) then
            v_status := 'skipped_no_email';
          else
            v_status := 'scheduled';
          end if;
          -- A buddy that is still missing when the date has passed is a skip; before, it may come.
          if v_status = 'skipped_no_buddy' and v_due > v_today then
            v_status := 'scheduled';
          end if;
          -- Past the catch-up window without an invitation: it will never be sent.
          continue when v_status = 'scheduled' and v_today > v_due + 4;
          v_pulses := v_pulses || jsonb_build_object('invitationId', null, 'audience', v_aud, 'offsetDays', v_off,
            'stage', private.pulse_stage_for(v_off), 'dueOn', v_due, 'status', v_status,
            'sentAt', null, 'respondedAt', null);
        end loop;
      end loop;
    end if;
    v_out := v_out || jsonb_build_object('employeeId', e.id, 'pulses', v_pulses);
  end loop;
  return v_out;
end;
$$;

-- Individual answers (onboarding:edit), audited in the same transaction. Never answers in the
-- audit details.
create or replace function public.onboarding_pulse_responses_for(p_org uuid, p_employee uuid, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_out jsonb;
  v_count integer;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  if p_employee is null then
    raise exception 'invalid employee' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('responseId', r.id, 'audience', r.audience, 'stage', r.stage,
           'offsetDays', r.offset_days, 'submittedAt', r.submitted_at, 'respondentName', re.full_name,
           'questions', i.questions, 'answers', r.answers, 'attentionReasons', to_jsonb(r.attention_reasons))
           order by r.submitted_at, r.id), '[]'::jsonb), count(*)::int
    into v_out, v_count
  from public.onboarding_pulse_responses r
  join public.onboarding_pulse_invitations i on i.organization_id = r.organization_id and i.id = r.invitation_id
  join public.employees re on re.organization_id = r.organization_id and re.id = r.respondent_employee_id
  where r.organization_id = p_org and r.employee_id = p_employee;
  perform private.write_audit(p_org, 'onboarding_pulse.responses_viewed', 'employee', p_employee::text,
    jsonb_build_object('employeeId', p_employee, 'count', v_count), p_ip);
  return v_out;
end;
$$;

create or replace function public.revoke_onboarding_pulse(p_org uuid, p_invitation uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.onboarding_pulse_invitations;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  if p_invitation is null then
    raise exception 'invalid invitation' using errcode = '22023';
  end if;
  select * into v from public.onboarding_pulse_invitations i
  where i.organization_id = p_org and i.id = p_invitation for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.responded_at is not null or v.revoked_at is not null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.onboarding_pulse_invitations i set revoked_at = now() where i.id = v.id;
  perform private.write_audit(p_org, 'onboarding_pulse.revoked', 'onboarding_pulse_invitation', v.id::text,
    jsonb_build_object('employeeId', v.employee_id, 'audience', v.audience, 'stage', v.stage), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Public (service_role only, after the server hashes the token)
-- ---------------------------------------------------------------------------
create or replace function private.pulse_live(i public.onboarding_pulse_invitations)
returns text
language sql stable set search_path = ''
as $$
  select case when i.id is null or i.token_hash is null then 'invalid'
              when i.revoked_at is not null or i.expires_at <= now() then 'invalid'
              when i.responded_at is not null then 'responded'
              else 'open' end;
$$;

-- First name only: control characters dropped, spaces collapsed, at most 60 characters.
create or replace function private.pulse_clean_name(p text)
returns text
language sql immutable set search_path = ''
as $$
  select nullif(left(trim(regexp_replace(regexp_replace(coalesce(p, ''), '[[:cntrl:]]', ' ', 'g'), '\s+', ' ', 'g')), 60), '');
$$;

create or replace function public.onboarding_pulse_resolve(p_token_hash text, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  i public.onboarding_pulse_invitations;
  v_status text;
  v_org jsonb;
begin
  if not private.rate_limit_hit(private.op_ip_bucket('resolve', p_ip), 60, 600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into i from public.onboarding_pulse_invitations x where x.token_hash = p_token_hash;
  end if;
  if i.id is not null then
    if not private.rate_limit_hit('op:resolve:tok:' || i.token_hash, 60, 3600) then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;
  v_status := private.pulse_live(i);
  if v_status <> 'open' then
    return jsonb_build_object('status', v_status);
  end if;
  select jsonb_build_object('displayName', coalesce(o.display_name, o.name), 'logoPath', o.logo_path,
           'locale', o.default_locale)
    into v_org
  from public.organizations o where o.id = i.organization_id;
  -- Company, first names, stage and the questions: never mail, last name or area.
  return jsonb_build_object('status', 'open', 'org', v_org,
    'respondentFirstName', (select private.pulse_clean_name(e.first_name) from public.employees e
                            where e.organization_id = i.organization_id and e.id = i.respondent_employee_id),
    'subjectFirstName', case when i.audience = 'new_hire' then null
                             else (select private.pulse_clean_name(e.first_name) from public.employees e
                                   where e.organization_id = i.organization_id and e.id = i.employee_id) end,
    'audience', i.audience, 'stage', i.stage, 'questions', i.questions, 'expiresAt', i.expires_at);
end;
$$;

create or replace function public.onboarding_pulse_submit(p_token_hash text, p_answers jsonb, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  i public.onboarding_pulse_invitations;
  v_status text;
  v_answers jsonb;
begin
  if not private.rate_limit_hit(private.op_ip_bucket('submit', p_ip), 20, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into i from public.onboarding_pulse_invitations x where x.token_hash = p_token_hash for update;
  end if;
  if i.id is not null then
    if not private.rate_limit_hit('op:submit:tok:' || i.token_hash, 5, 3600) then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;
  v_status := private.pulse_live(i);
  if v_status <> 'open' then
    return jsonb_build_object('status', v_status);
  end if;
  if not private.survey_answers_valid(i.questions, p_answers) then
    return jsonb_build_object('status', 'invalid_answers');
  end if;
  select coalesce(jsonb_object_agg(a.key,
           case when jsonb_typeof(a.value) = 'string' then to_jsonb(trim(a.value #>> '{}')) else a.value end),
         '{}'::jsonb)
    into v_answers
  from jsonb_each(p_answers) a
  where jsonb_typeof(a.value) <> 'null';
  if pg_column_size(v_answers) > 16384 then
    return jsonb_build_object('status', 'invalid_answers');
  end if;
  insert into public.onboarding_pulse_responses (organization_id, invitation_id, employee_id, respondent_employee_id,
    audience, stage, offset_days, answers, attention_reasons)
  values (i.organization_id, i.id, i.employee_id, i.respondent_employee_id, i.audience, i.stage, i.offset_days,
    v_answers, private.pulse_attention(i.audience, v_answers));
  update public.onboarding_pulse_invitations x set responded_at = now() where x.id = i.id;
  perform private.write_audit(i.organization_id, 'onboarding_pulse.submitted', 'onboarding_pulse_invitation', i.id::text,
    jsonb_build_object('invitationId', i.id, 'audience', i.audience, 'stage', i.stage), p_ip);
  return jsonb_build_object('status', 'ok');
end;
$$;

-- ---------------------------------------------------------------------------
-- Cron (service_role only)
-- ---------------------------------------------------------------------------
-- What to send now: enabled orgs at their send_hour_local, working day for the respondent,
-- due_on <= today <= due_on + 4, due_on >= local date of enabled_at, no previous invitation for
-- (hire, audience, stage), respondent resolved and with a work mail.
create or replace function public.onboarding_pulse_due(p_now timestamptz default now(), p_limit integer default 200)
returns table (organization_id uuid, employee_id uuid, audience public.onboarding_pulse_audience,
  offset_days smallint, stage public.onboarding_pulse_stage, due_on date, respondent_employee_id uuid,
  locale text, subject_first_name text, has_buddy boolean)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_now timestamptz := coalesce(p_now, now());
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  return query
  with orgs as (
    select s.*, o.timezone as tz, o.default_locale as loc, (v_now at time zone o.timezone)::date as today
    from public.onboarding_pulse_settings s
    join public.organizations o on o.id = s.organization_id
    where s.enabled and s.enabled_at is not null
      and extract(hour from (v_now at time zone o.timezone))::int = s.send_hour_local
  ),
  slots as (
    select g.organization_id as org, g.today, g.loc, e.id as emp, e.first_name, e.hire_date,
      a.aud, a.off
    from orgs g
    join public.employees e on e.organization_id = g.organization_id
      and e.stage in ('upcoming_hire', 'onboarding', 'active')
      and e.hire_date between g.today - 184 and g.today - 1
    cross join lateral (
      select 'new_hire'::public.onboarding_pulse_audience as aud, x as off from unnest(g.new_hire_offsets) x
      union all select 'buddy', x from unnest(g.buddy_offsets) x
      union all select 'manager', x from unnest(g.manager_offsets) x) a
    where e.hire_date + a.off between g.today - 4 and g.today
  ),
  resolved as (
    select sl.*, private.pulse_respondent(sl.org, sl.emp, sl.aud, sl.hire_date + sl.off) as resp
    from slots sl
  )
  select r.org, r.emp, r.aud, r.off, private.pulse_stage_for(r.off), r.hire_date + r.off, r.resp,
    r.loc, case when r.aud = 'new_hire' then null else private.pulse_clean_name(r.first_name) end,
    private.pulse_has_buddy(r.org, r.emp)
  from resolved r
  where r.resp is not null and private.pulse_eligible(r.org, r.emp, r.aud, r.off, r.resp, r.today)
  order by r.org, r.emp, r.aud
  limit p_limit;
end;
$$;

-- [{organizationId, employeeId, audience, offsetDays, respondentEmployeeId, questions,
--   catalogVersion, tokenNonce, tokenHash}] (at most 500). Same p_now as onboarding_pulse_due.
-- Re-validates everything (never trusts the Worker's respondent), skips the rest, inserts with
-- created_at = p_now and expires_at = p_now + 14 days, and queues one mail per invitation.
create or replace function public.onboarding_pulse_issue(p_items jsonb, p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  x jsonb;
  v_now timestamptz := coalesce(p_now, now());
  v_org uuid;
  v_emp uuid;
  v_resp uuid;
  v_aud public.onboarding_pulse_audience;
  v_off smallint;
  v_hire date;
  v_today date;
  v_inv uuid;
  v_n integer := 0;
  v_uuid text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 500 then
    raise exception 'invalid items' using errcode = '22023';
  end if;
  for x in select y from jsonb_array_elements(p_items) y loop
    continue when jsonb_typeof(x) <> 'object'
      or coalesce(x ->> 'organizationId', '') !~ v_uuid or coalesce(x ->> 'employeeId', '') !~ v_uuid
      or coalesce(x ->> 'respondentEmployeeId', '') !~ v_uuid
      or coalesce(x ->> 'audience', '') not in ('new_hire', 'buddy', 'manager')
      or coalesce(x ->> 'offsetDays', '') !~ '^[0-9]{1,3}$'
      or coalesce(x ->> 'catalogVersion', '') !~ '^[0-9]{4}-[0-9]{2}$'
      or coalesce(x ->> 'tokenNonce', '') !~ '^[A-Za-z0-9_-]{22}$'
      or coalesce(x ->> 'tokenHash', '') !~ '^[0-9a-f]{64}$'
      or jsonb_typeof(x -> 'questions') is distinct from 'array';
    v_org := (x ->> 'organizationId')::uuid;
    v_emp := (x ->> 'employeeId')::uuid;
    v_resp := (x ->> 'respondentEmployeeId')::uuid;
    v_aud := (x ->> 'audience')::public.onboarding_pulse_audience;
    v_off := (x ->> 'offsetDays')::smallint;
    continue when v_off not between 1 and 180;
    select (v_now at time zone o.timezone)::date into v_today from public.organizations o where o.id = v_org;
    continue when v_today is null;
    continue when not private.pulse_eligible(v_org, v_emp, v_aud, v_off, v_resp, v_today);
    continue when not private.pulse_questions_ok(v_aud, private.pulse_stage_for(v_off),
      private.pulse_has_buddy(v_org, v_emp), x -> 'questions');
    select e.hire_date into v_hire from public.employees e where e.organization_id = v_org and e.id = v_emp;
    v_inv := null;
    insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience,
      stage, offset_days, due_on, questions, catalog_version, token_nonce, token_hash, expires_at, created_at)
    values (v_org, v_emp, v_resp, v_aud, private.pulse_stage_for(v_off), v_off, v_hire + v_off, x -> 'questions',
      x ->> 'catalogVersion', x ->> 'tokenNonce', x ->> 'tokenHash', v_now + interval '14 days', v_now)
    on conflict do nothing
    returning id into v_inv;
    continue when v_inv is null;
    perform private.email_enqueue(v_org, 'onboarding_pulse', 'onboarding_pulse', null, 'employee', v_resp,
      (select e.work_email::text from public.employees e where e.organization_id = v_org and e.id = v_resp),
      jsonb_build_object('invitationId', v_inv), 'onboarding_pulse_invitations', v_inv, 'pulse',
      'pulse:' || v_inv || ':invite', false);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- One reminder per pending invitation, reminder_after_days (> 0) after it was issued, at the
-- send hour and on a working day for the respondent. Same link, no quota.
create or replace function public.onboarding_pulse_due_reminders(p_now timestamptz default now(), p_limit integer default 200)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r record;
  v_now timestamptz := coalesce(p_now, now());
  v_n integer := 0;
begin
  if p_limit is null or p_limit not between 1 and 1000 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  -- Self-sufficient: a replaced buddy, a changed leader or someone who left never gets a reminder,
  -- even if the Worker skipped the expire step of the tick. Respondents without a work mail are
  -- skipped (no failed outbox rows).
  perform public.onboarding_pulse_expire(v_now);
  for r in
    select i.id, i.organization_id, i.respondent_employee_id, (v_now at time zone o.timezone)::date as today,
      re.work_email::text as work_email
    from public.onboarding_pulse_invitations i
    join public.onboarding_pulse_settings s on s.organization_id = i.organization_id
    join public.organizations o on o.id = i.organization_id
    join public.employees re on re.organization_id = i.organization_id and re.id = i.respondent_employee_id
      and re.work_email is not null
    where s.enabled and s.reminder_after_days > 0
      and i.responded_at is null and i.revoked_at is null and i.reminded_at is null
      and i.token_hash is not null and i.expires_at > v_now
      and i.created_at <= v_now - make_interval(days => s.reminder_after_days)
      and extract(hour from (v_now at time zone o.timezone))::int = s.send_hour_local
    order by i.created_at, i.id
    limit p_limit
    for update of i skip locked
  loop
    continue when not private.pulse_business_day(r.organization_id, r.respondent_employee_id, r.today);
    perform private.email_enqueue(r.organization_id, 'onboarding_pulse_reminder', 'onboarding_pulse_reminder', null,
      'employee', r.respondent_employee_id, r.work_email,
      jsonb_build_object('invitationId', r.id), 'onboarding_pulse_invitations', r.id, 'pulse',
      'pulse:' || r.id || ':reminder', false);
    update public.onboarding_pulse_invitations i set reminded_at = v_now where i.id = r.id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- Revokes pending links whose hire left (offboarding/exited), whose buddy or leader left
-- (exited), whose buddy is no longer the live one (or is the leader now) or whose leader is no
-- longer the manager.
create or replace function public.onboarding_pulse_expire(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  update public.onboarding_pulse_invitations i set revoked_at = coalesce(p_now, now())
  from public.employees e
  where e.organization_id = i.organization_id and e.id = i.employee_id
    and i.responded_at is null and i.revoked_at is null and i.expires_at > coalesce(p_now, now())
    and (e.stage in ('offboarding', 'exited')
         or (i.audience <> 'new_hire' and exists (select 1 from public.employees r
               where r.organization_id = i.organization_id and r.id = i.respondent_employee_id
                 and r.stage = 'exited'))
         or (i.audience = 'buddy' and (i.respondent_employee_id is not distinct from e.manager_id
              or not exists (select 1 from public.onboarding_buddies b
                             where b.organization_id = i.organization_id and b.employee_id = i.employee_id
                               and b.ended_at is null and b.buddy_employee_id = i.respondent_employee_id)))
         or (i.audience = 'manager' and i.respondent_employee_id is distinct from e.manager_id));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Retention (24 months by default): invitations and, by cascade, their responses.
create or replace function public.onboarding_pulse_purge(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from public.onboarding_pulse_invitations i where i.created_at < coalesce(p_now, now()) - interval '24 months';
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- Extra render data of an onboarding_pulse / onboarding_pulse_reminder outbox row. The link only
-- while it can be used (not responded, not revoked, not expired, with a token).
create or replace function public.onboarding_pulse_mail_context(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.email_outbox;
  i public.onboarding_pulse_invitations;
begin
  select * into o from public.email_outbox x where x.id = p_id;
  if o.id is null or o.kind not in ('onboarding_pulse', 'onboarding_pulse_reminder')
     or o.link_table is distinct from 'onboarding_pulse_invitations' then
    return null;
  end if;
  select * into i from public.onboarding_pulse_invitations x
  where x.organization_id = o.organization_id and x.id = o.link_id;
  if i.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'link', case when i.token_nonce is null or i.responded_at is not null or i.revoked_at is not null
                      or i.expires_at <= now() then null
                 else jsonb_build_object('purpose', 'pulse', 'nonce', i.token_nonce, 'expiresAt', i.expires_at) end,
    'params', jsonb_build_object('audience', i.audience, 'stage', i.stage, 'expiresAt', i.expires_at,
      'subjectFirstName', case when i.audience = 'new_hire' then null
                               else (select private.pulse_clean_name(e.first_name) from public.employees e
                                     where e.organization_id = i.organization_id and e.id = i.employee_id) end));
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.onboarding_pulse_settings, public.onboarding_pulse_invitations,
  public.onboarding_pulse_responses from public, anon, authenticated, service_role;
grant select on public.onboarding_pulse_settings to authenticated, service_role;
grant select on public.onboarding_pulse_invitations, public.onboarding_pulse_responses to service_role;

alter table public.onboarding_pulse_settings enable row level security;
alter table public.onboarding_pulse_settings force row level security;
alter table public.onboarding_pulse_invitations enable row level security;
alter table public.onboarding_pulse_invitations force row level security;
alter table public.onboarding_pulse_responses enable row level security;
alter table public.onboarding_pulse_responses force row level security;

create policy onboarding_pulse_settings_select on public.onboarding_pulse_settings for select to authenticated
  using ((select private.can_access(organization_id, 'onboarding', 'view')));

revoke all on function
  private.pulse_stage_for(smallint),
  private.pulse_offsets_valid(smallint[], smallint, smallint),
  private.pulse_core_ids(public.onboarding_pulse_audience, public.onboarding_pulse_stage, boolean),
  private.pulse_questions_ok(public.onboarding_pulse_audience, public.onboarding_pulse_stage, boolean, jsonb),
  private.pulse_attention(public.onboarding_pulse_audience, jsonb),
  private.pulse_low(jsonb),
  private.op_ip_bucket(text, inet),
  private.pulse_has_buddy(uuid, uuid),
  private.pulse_respondent(uuid, uuid, public.onboarding_pulse_audience, date),
  private.pulse_business_day(uuid, uuid, date),
  private.pulse_eligible(uuid, uuid, public.onboarding_pulse_audience, smallint, uuid, date),
  private.pulse_live(public.onboarding_pulse_invitations),
  private.pulse_clean_name(text)
  from public, anon, authenticated, service_role;

revoke all on function
  public.save_onboarding_pulse_settings(uuid, jsonb, inet),
  public.onboarding_pulse_status(uuid, uuid),
  public.onboarding_pulse_responses_for(uuid, uuid, inet),
  public.revoke_onboarding_pulse(uuid, uuid, inet)
  from public, anon, service_role;
grant execute on function
  public.save_onboarding_pulse_settings(uuid, jsonb, inet),
  public.onboarding_pulse_status(uuid, uuid),
  public.onboarding_pulse_responses_for(uuid, uuid, inet),
  public.revoke_onboarding_pulse(uuid, uuid, inet)
  to authenticated;

revoke all on function
  public.onboarding_pulse_resolve(text, inet),
  public.onboarding_pulse_submit(text, jsonb, inet),
  public.onboarding_pulse_due(timestamptz, integer),
  public.onboarding_pulse_issue(jsonb, timestamptz),
  public.onboarding_pulse_due_reminders(timestamptz, integer),
  public.onboarding_pulse_expire(timestamptz),
  public.onboarding_pulse_purge(timestamptz),
  public.onboarding_pulse_mail_context(uuid)
  from public, anon, authenticated;
grant execute on function
  public.onboarding_pulse_resolve(text, inet),
  public.onboarding_pulse_submit(text, jsonb, inet),
  public.onboarding_pulse_due(timestamptz, integer),
  public.onboarding_pulse_issue(jsonb, timestamptz),
  public.onboarding_pulse_due_reminders(timestamptz, integer),
  public.onboarding_pulse_expire(timestamptz),
  public.onboarding_pulse_purge(timestamptz),
  public.onboarding_pulse_mail_context(uuid)
  to service_role;

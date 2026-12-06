-- B20 parts B and C: server-stamped `doneOn`, materialized default checklists, the early
-- attention signal (visible rules, no score), automatic escalation, the HR daily digest, the
-- onboarding health panel and the leader alert hook (hito `onboarding_check_in`).
-- Contract: docs/plan/B20-pulsos-onboarding-buddy.md (decisions 8 and 10 to 20).
--
-- Signal rules (also in docs/DATA.md):
--   inputs (only inside the window hire_date .. hire_date + window_days, not exited):
--     - reasons of the LAST response of each audience (private.pulse_attention);
--     - pulses_unanswered: 2+ new-hire pulses expired without an answer;
--     - overdue_tasks: 3+ overdue steps or one overdue 7+ days (only upcoming_hire / onboarding);
--     - no_buddy: no live buddy (or the leader as buddy) after hire_date + 3, only if the company
--       assigned a buddy in the last 12 months;
--     - declining_scores: average of the core scales of the last new-hire pulse dropped 1+ point.
--   level: at_risk with low_intent_to_stay, or 3+ reasons with at least one from an answer;
--          watch with 1+ reasons (process-only reasons never go above watch); ok otherwise.
-- Nothing about the person is automatic: only notices so someone talks to them.

create type public.onboarding_risk_level as enum ('ok', 'watch', 'at_risk');
create type public.onboarding_escalation_reason as enum ('help_requested', 'at_risk', 'overdue_tasks', 'no_buddy');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.onboarding_risk_state (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  level public.onboarding_risk_level not null,
  reasons text[] not null default '{}',
  since date not null,
  evaluated_on date not null,
  updated_at timestamptz not null default now(),
  primary key (organization_id, employee_id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);

create table public.onboarding_risk_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  level public.onboarding_risk_level not null,
  reasons text[] not null default '{}',
  evaluated_on date not null,
  created_at timestamptz not null default now(),
  leader_alerted_at timestamptz,
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index onboarding_risk_events_org_employee_idx on public.onboarding_risk_events (organization_id, employee_id, created_at desc);
create index onboarding_risk_events_created_idx on public.onboarding_risk_events (created_at);

create table public.onboarding_escalations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  reason public.onboarding_escalation_reason not null,
  period_key text not null check (length(period_key) between 1 and 80),
  notification_id uuid references public.org_notifications (id) on delete set null,
  created_at timestamptz not null default now(),
  constraint onboarding_escalations_once unique (organization_id, employee_id, reason, period_key),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index onboarding_escalations_notification_idx on public.onboarding_escalations (notification_id);
create index onboarding_escalations_org_created_idx on public.onboarding_escalations (organization_id, created_at desc);

create table public.onboarding_digest_subscriptions (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id),
  foreign key (organization_id, user_id) references public.memberships (organization_id, user_id) on delete cascade
);
create index onboarding_digest_subscriptions_user_idx on public.onboarding_digest_subscriptions (user_id);

create trigger onboarding_risk_state_same_org before update on public.onboarding_risk_state
  for each row execute function private.buddy_same_org();
create trigger onboarding_risk_events_same_org before update on public.onboarding_risk_events
  for each row execute function private.buddy_same_org();
create trigger onboarding_escalations_same_org before update on public.onboarding_escalations
  for each row execute function private.buddy_same_org();

-- ---------------------------------------------------------------------------
-- Checklist helpers (decisions 15 and 16)
-- ---------------------------------------------------------------------------
-- Stamps `doneOn` on every step of p_new: false -> true gets p_today, true -> false drops it,
-- true -> true keeps the previous value (or none). Steps are matched by id across phases. The
-- client's own doneOn is always ignored. Malformed jsonb passes through untouched.
create or replace function private.checklist_stamp_done(p_old jsonb, p_new jsonb, p_today date)
returns jsonb
language plpgsql stable set search_path = ''
as $$
declare
  v_old jsonb;
  v_phases jsonb;
begin
  if p_new is null or jsonb_typeof(p_new) <> 'object' or jsonb_typeof(p_new -> 'phases') is distinct from 'array' then
    return p_new;
  end if;
  select coalesce(jsonb_object_agg(k, s), '{}'::jsonb) into v_old
  from (
    select distinct on (s ->> 'id') s ->> 'id' as k, s
    from jsonb_array_elements(case when jsonb_typeof(p_old) = 'object' and jsonb_typeof(p_old -> 'phases') = 'array'
                                   then p_old -> 'phases' else '[]'::jsonb end) ph
    cross join lateral jsonb_array_elements(case when jsonb_typeof(ph) = 'object' and jsonb_typeof(ph -> 'steps') = 'array'
                                                 then ph -> 'steps' else '[]'::jsonb end) s
    where jsonb_typeof(s) = 'object' and jsonb_typeof(s -> 'id') in ('number', 'string')
  ) x;

  select coalesce(jsonb_agg(
           case when jsonb_typeof(ph) = 'object' and jsonb_typeof(ph -> 'steps') = 'array' then
             jsonb_set(ph, '{steps}', (
               select coalesce(jsonb_agg(
                 case when jsonb_typeof(s) <> 'object' then s
                      when s -> 'done' = 'true'::jsonb then
                        (s - 'doneOn') || case
                          when v_old -> (s ->> 'id') -> 'done' = 'true'::jsonb then
                            case when jsonb_typeof(v_old -> (s ->> 'id') -> 'doneOn') = 'string'
                                 then jsonb_build_object('doneOn', v_old -> (s ->> 'id') -> 'doneOn')
                                 else '{}'::jsonb end
                          else jsonb_build_object('doneOn', to_char(p_today, 'YYYY-MM-DD')) end
                      else s - 'doneOn' end
                 order by so), '[]'::jsonb)
               from jsonb_array_elements(ph -> 'steps') with ordinality st(s, so)))
           else ph end
         order by po), '[]'::jsonb)
    into v_phases
  from jsonb_array_elements(p_new -> 'phases') with ordinality p(ph, po);
  return jsonb_set(p_new, '{phases}', v_phases);
end;
$$;

-- Steps of the onboarding checklist. Ids are read as bigint (custom steps use Date.now()); ids
-- that are not integers of up to 15 digits, invalid dates and non-object steps are skipped.
create or replace function private.checklist_steps(p_org uuid, p_employee uuid)
returns table (step_id bigint, title text, area text, due date, done boolean, done_on date, assignee text, hidden boolean)
language sql stable security definer set search_path = ''
as $$
  select (s ->> 'id')::bigint,
    left(coalesce(nullif(trim(s ->> 'title'), ''), '-'), 200),
    left(coalesce(nullif(trim(case when jsonb_typeof(s -> 'area') = 'string' then s ->> 'area' end), ''),
                  nullif(trim(case when jsonb_typeof(s -> 'owner') = 'string' then s ->> 'owner' end), '')), 100),
    private.buddy_safe_date(case when jsonb_typeof(s -> 'due') = 'string' then s ->> 'due' end),
    s -> 'done' = 'true'::jsonb,
    private.buddy_safe_date(case when jsonb_typeof(s -> 'doneOn') = 'string' then s ->> 'doneOn' end),
    case when jsonb_typeof(s -> 'assignee') = 'string' then s ->> 'assignee' end,
    coalesce(jsonb_typeof(ph) = 'object' and jsonb_typeof(c.state -> 'hiddenPhaseIds') = 'array'
             and c.state -> 'hiddenPhaseIds' @> jsonb_build_array(ph -> 'id'), false)
    or coalesce(jsonb_typeof(c.state -> 'hiddenStepIds') = 'array'
                and c.state -> 'hiddenStepIds' @> jsonb_build_array(s -> 'id'), false)
  from public.employee_checklists c
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(c.state -> 'phases') = 'array' then c.state -> 'phases' else '[]'::jsonb end) ph
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(ph) = 'object' and jsonb_typeof(ph -> 'steps') = 'array' then ph -> 'steps' else '[]'::jsonb end) s
  where c.organization_id = p_org and c.employee_id = p_employee and c.kind = 'onboarding'
    and jsonb_typeof(s) = 'object' and jsonb_typeof(s -> 'id') = 'number'
    and (s ->> 'id') ~ '^[0-9]{1,15}$';
$$;

-- Permission of a member without auth.uid() (cron): active membership and owner/admin, or the
-- module permission at the level (pattern of preboarding_submit). No MFA here: it is a mail.
create or replace function private.member_can(p_org uuid, p_user uuid, p_module public.app_module,
  p_level public.access_level)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    where m.organization_id = p_org and m.user_id = p_user and m.status = 'active'
      and (m.role in ('owner', 'admin') or exists (
        select 1 from public.module_permissions p
        where p.membership_id = m.id and p.module = p_module and p.access >= p_level)));
$$;

-- Days to complete the onboarding: latest doneOn when every visible step is done, else the
-- effective date of onboarding_completed. Null if neither.
create or replace function private.onboarding_days_to_complete(p_org uuid, p_employee uuid, p_hire date)
returns integer
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select max(s.done_on) - p_hire from private.checklist_steps(p_org, p_employee) s
     where not s.hidden
     having count(*) > 0 and bool_and(s.done) and bool_and(s.done_on is not null)),
    (select min(ev.effective_date) - p_hire from public.employment_lifecycle_events ev
     where ev.organization_id = p_org and ev.employee_id = p_employee and ev.event_type = 'onboarding_completed'));
$$;

-- ---------------------------------------------------------------------------
-- Signal (decision 11)
-- ---------------------------------------------------------------------------
create or replace function private.onboarding_risk(p_org uuid, p_employee uuid, p_today date)
returns table (level public.onboarding_risk_level, reasons text[])
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_window integer;
  v_tz text;
  v_reasons text[] := '{}';
  v_last numeric;
  v_prev numeric;
  v_process text[] := array['overdue_tasks', 'no_buddy', 'pulses_unanswered'];
begin
  select * into v_emp from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found or v_emp.stage = 'exited' then
    return;
  end if;
  select coalesce((select s.window_days from public.onboarding_pulse_settings s where s.organization_id = p_org), 90)
    into v_window;
  select o.timezone into v_tz from public.organizations o where o.id = p_org;
  if p_today < v_emp.hire_date or p_today > v_emp.hire_date + v_window then
    return;
  end if;

  -- last response of each audience inside the window
  select coalesce(array_agg(distinct x), '{}') into v_reasons
  from (
    select distinct on (r.audience) r.attention_reasons
    from public.onboarding_pulse_responses r
    where r.organization_id = p_org and r.employee_id = p_employee
      and (r.submitted_at at time zone v_tz)::date <= v_emp.hire_date + v_window
    order by r.audience, r.submitted_at desc, r.id desc
  ) last, unnest(last.attention_reasons) x;

  if (select count(*) from public.onboarding_pulse_invitations i
      where i.organization_id = p_org and i.employee_id = p_employee and i.audience = 'new_hire'
        and i.responded_at is null and i.revoked_at is null
        and (i.expires_at at time zone v_tz)::date < p_today) >= 2 then
    v_reasons := array_append(v_reasons, 'pulses_unanswered');
  end if;

  if v_emp.stage in ('upcoming_hire', 'onboarding') and exists (
       select 1 from (
         select count(*) as n, min(s.due) as oldest
         from private.checklist_steps(p_org, p_employee) s
         where not s.done and not s.hidden and s.due < p_today) t
       where t.n >= 3 or t.oldest <= p_today - 7) then
    v_reasons := array_append(v_reasons, 'overdue_tasks');
  end if;

  if p_today > v_emp.hire_date + 3
     and exists (select 1 from public.onboarding_buddies b
                 where b.organization_id = p_org and b.assigned_at >= p_today - interval '12 months')
     and not private.pulse_has_buddy(p_org, p_employee) then
    v_reasons := array_append(v_reasons, 'no_buddy');
  end if;

  -- declining_scores: average of the core scales of the last two new-hire responses
  select avg(v.val) filter (where v.rn = 1), avg(v.val) filter (where v.rn = 2) into v_last, v_prev
  from (
    select r.rn, (a.value #>> '{}')::numeric as val
    from (
      select x.*, row_number() over (order by x.submitted_at desc, x.id desc) rn
      from public.onboarding_pulse_responses x
      where x.organization_id = p_org and x.employee_id = p_employee and x.audience = 'new_hire'
    ) r
    join public.onboarding_pulse_invitations i on i.organization_id = r.organization_id and i.id = r.invitation_id
    cross join lateral jsonb_each(r.answers) a
    where r.rn <= 2 and jsonb_typeof(a.value) = 'number' and (a.value #>> '{}') ~ '^[0-9]{1,2}$'
      and a.key = any (private.pulse_core_ids('new_hire', r.stage, true))
      and exists (select 1 from jsonb_array_elements(i.questions) q where q ->> 'id' = a.key and q ->> 'type' = 'scale')
  ) v;
  if v_last is not null and v_prev is not null and v_prev - v_last >= 1 then
    v_reasons := array_append(v_reasons, 'declining_scores');
  end if;

  select coalesce(array_agg(distinct x order by x), '{}') into v_reasons from unnest(v_reasons) x;
  level := case
    when 'low_intent_to_stay' = any (v_reasons) then 'at_risk'
    when cardinality(v_reasons) >= 3 and exists (select 1 from unnest(v_reasons) x where not x = any (v_process)) then 'at_risk'
    when cardinality(v_reasons) >= 1 then 'watch'
    else 'ok' end::public.onboarding_risk_level;
  reasons := v_reasons;
  return next;
end;
$$;

comment on function private.onboarding_risk(uuid, uuid, date) is
  'B20 decision 11: level and reasons of the early attention signal. Reasons: last response of each audience (pulse_attention), pulses_unanswered (2+ expired new-hire pulses), overdue_tasks (3+ overdue steps or one 7+ days, only while onboarding), no_buddy (only if the company used buddies in the last 12 months), declining_scores (-1 point). at_risk: low_intent_to_stay, or 3+ reasons with one from an answer. watch: 1+ reasons. No score, no model.';

-- ---------------------------------------------------------------------------
-- Redefinitions
-- ---------------------------------------------------------------------------
-- Same body as 20261222100000_leader_alerts.sql plus `onboarding_check_in` (sent by
-- onboarding_health_process, never by date) and an `else` so a future value cannot raise
-- CASE_NOT_FOUND and stop the cron of every company.
create or replace function private.leader_milestone_on(
  p_milestone public.leader_milestone,
  p_hire date,
  p_birth date,
  p_contract public.contract_type,
  p_probation_end date,
  p_probation_months smallint,
  p_from date,
  p_to date
)
returns date
language plpgsql stable set search_path = ''
as $$
declare
  v date;
begin
  case p_milestone
    when 'first_month' then
      v := (p_hire + interval '1 month')::date;
    when 'three_months' then
      v := (p_hire + interval '3 months')::date;
    when 'probation_end' then
      if p_contract is not null and p_contract <> 'employee' then
        return null;
      end if;
      v := coalesce(p_probation_end,
        case when p_hire is not null and coalesce(p_probation_months, 0) > 0
             then (p_hire + make_interval(months => p_probation_months::int))::date end);
    when 'birthday' then
      if p_birth is null then
        return null;
      end if;
      select d::date into v from generate_series(p_from, p_to, interval '1 day') d
      where private.email_same_day(p_birth, d::date)
      order by d limit 1;
    when 'work_anniversary' then
      if p_hire is null then
        return null;
      end if;
      select d::date into v from generate_series(p_from, p_to, interval '1 day') d
      where private.email_same_day(p_hire, d::date) and d::date >= (p_hire + interval '1 year')::date
      order by d limit 1;
    when 'onboarding_check_in' then
      return null;
    else
      return null;
  end case;
  if v is null or v < p_from or v > p_to then
    return null;
  end if;
  return v;
end;
$$;

-- Same body as 20261222000100_buddy.sql plus the server-stamped doneOn (decision 16).
create or replace function public.save_employee_checklist(
  p_org uuid,
  p_employee uuid,
  p_kind public.checklist_kind,
  p_state jsonb,
  p_expected_version integer
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_version integer;
  v_old jsonb;
begin
  if p_kind is null then
    raise exception 'kind is required' using errcode = '22023';
  end if;
  perform private.require_access(p_org, array[p_kind::text::public.app_module], 'edit');
  -- B13 decision 7: a step can be assigned to the onboarding buddy (`assignee: "buddy"`).
  if not private.checklist_assignees_valid(p_state) then
    raise exception 'invalid assignee' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employees e where e.id = p_employee and e.organization_id = p_org) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select c.version, c.state into v_version, v_old from public.employee_checklists c
  where c.employee_id = p_employee and c.kind = p_kind
  for update;
  if not found then
    insert into public.employee_checklists as c (organization_id, employee_id, kind, state, version, updated_by)
    values (p_org, p_employee, p_kind, private.checklist_stamp_done(null, p_state, private.org_today(p_org)), 1,
      (select auth.uid()))
    on conflict (employee_id, kind) do nothing
    returning c.version into v_version;
    if v_version is null then
      -- A concurrent save created the row first.
      raise exception 'stale_version' using errcode = 'P0001';
    end if;
    return v_version;
  end if;

  if v_version is distinct from p_expected_version then
    raise exception 'stale_version' using errcode = 'P0001';
  end if;
  update public.employee_checklists as c
  set state = private.checklist_stamp_done(v_old, p_state, private.org_today(p_org)), version = c.version + 1,
    updated_by = (select auth.uid())
  where c.employee_id = p_employee and c.kind = p_kind
  returning c.version into v_version;
  return v_version;
end;
$$;

-- ---------------------------------------------------------------------------
-- With session
-- ---------------------------------------------------------------------------
-- Health panel (decisions 14 to 20). Signal, reasons, declared autonomy and flaggedBefore are
-- null without onboarding:edit. Never answers or comments.
create or replace function public.onboarding_health(p_org uuid, p_department uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_edit boolean;
  v_today date;
  v_window integer;
  v_status jsonb;
  v_out jsonb;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'view');
  v_edit := private.can_access(p_org, 'onboarding', 'edit');
  v_today := private.org_today(p_org);
  select coalesce((select s.window_days from public.onboarding_pulse_settings s where s.organization_id = p_org), 90)
    into v_window;
  v_status := public.onboarding_pulse_status(p_org, null);

  with pop as (
    select e.id, e.full_name, e.first_name, e.hire_date, e.stage, e.department_id, e.work_email, d.name as dept_name
    from public.employees e
    left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
    where e.organization_id = p_org and e.stage <> 'exited'
      and e.hire_date between v_today - v_window and v_today + 14
      and (p_department is null or e.department_id = p_department)
  ),
  steps as (
    select p.id as emp, s.*
    from pop p cross join lateral private.checklist_steps(p_org, p.id) s
  ),
  overdue as (
    select s.* from steps s join pop p on p.id = s.emp
    where p.stage in ('upcoming_hire', 'onboarding') and not s.done and not s.hidden and s.due < v_today
  ),
  first_buddy as (
    select b.employee_id, min((b.assigned_at at time zone o.timezone)::date) as first_on
    from public.onboarding_buddies b join public.organizations o on o.id = b.organization_id
    where b.organization_id = p_org group by b.employee_id
  ),
  live_buddy as (
    select b.employee_id, b.buddy_employee_id, be.full_name as buddy_name
    from public.onboarding_buddies b
    join public.employees be on be.organization_id = b.organization_id and be.id = b.buddy_employee_id
    where b.organization_id = p_org and b.ended_at is null
  ),
  ttc as (
    select p.id, p.department_id, p.dept_name, to_char(p.hire_date, 'YYYY-MM') as cohort,
      private.onboarding_days_to_complete(p_org, p.id, p.hire_date) as days
    from pop p
  ),
  resp as (
    select r.employee_id, r.audience, r.stage, r.answers from public.onboarding_pulse_responses r
    where r.organization_id = p_org and r.employee_id in (select id from pop)
  ),
  autonomy as (
    select p.id,
      case
        when exists (select 1 from resp r where r.employee_id = p.id and r.stage = 'first_month'
                       and ((r.answers ->> 'bd_autonomy') ~ '^[45]$' or (r.answers ->> 'mg_autonomy') ~ '^[45]$')) then 'by30'
        when exists (select 1 from resp r where r.employee_id = p.id and r.stage = 'third_month'
                       and ((r.answers ->> 'nh_autonomy') ~ '^[45]$' or (r.answers ->> 'mg_autonomy') ~ '^[45]$'
                            or (r.answers ->> 'bd_autonomy') ~ '^[45]$')) then 'by90'
        when v_today - p.hire_date >= 90 and exists (select 1 from resp r where r.employee_id = p.id
                       and (r.answers ? 'nh_autonomy' or r.answers ? 'mg_autonomy' or r.answers ? 'bd_autonomy')) then 'notBy90'
        else 'noData' end as bucket
    from pop p where p.hire_date <= v_today
  ),
  inv as (
    select i.audience, i.responded_at from public.onboarding_pulse_invitations i
    where i.organization_id = p_org and i.employee_id in (select id from pop) and i.revoked_at is null
  ),
  areas as (
    select case when o.assignee = 'buddy' then '__buddy__'
                else lower(regexp_replace(coalesce(o.area, ''), '\s+', ' ', 'g')) end as k,
      min(case when o.assignee = 'buddy' then null else o.area end) as label,
      count(*)::int as n, count(distinct o.emp)::int as hires
    from overdue o group by 1
  ),
  areas_ranked as (
    select a.*, row_number() over (order by a.n desc, a.k) as rk from areas a
  ),
  buddy_ind as (
    select lb.buddy_employee_id, p.id as hire,
      (coalesce(fb.first_on <= p.hire_date, false))::int as on_time,
      (select case when count(*) = 0 then null else (bool_and(s.done and s.done_on is not null and s.done_on <= s.due))::int end
       from steps s where s.emp = p.id and s.assignee = 'buddy' and not s.hidden) as steps_ok,
      (select case when count(*) = 0 then null else (count(*) filter (where i.responded_at is not null) = count(*))::int end
       from public.onboarding_pulse_invitations i
       where i.organization_id = p_org and i.employee_id = p.id and i.audience = 'buddy' and i.revoked_at is null) as pulses_ok,
      -- Comes from answers: only with onboarding:edit (decision 5). Without it the percentage uses
      -- the process indicators only, so a buddy with one hire cannot reveal an answer.
      case when v_edit then
        (exists (select 1 from resp r where r.employee_id = p.id
                   and (r.answers -> 'bd_contact' = 'true'::jsonb or r.answers -> 'nh_buddy_contact' = 'true'::jsonb)))::int
      end as contact
    from live_buddy lb join pop p on p.id = lb.employee_id
    left join first_buddy fb on fb.employee_id = p.id
  ),
  exits as (
    select e.id, e.exit_date from public.employees e
    where e.organization_id = p_org and e.stage = 'exited'
      and e.hire_date between v_today - v_window and v_today
      and e.exit_date <= e.hire_date + v_window
      and (p_department is null or e.department_id = p_department)
  )
  select jsonb_build_object(
    'window', jsonb_build_object('from', v_today - v_window, 'to', v_today + 14, 'days', v_window),
    'kpis', jsonb_build_object(
      'hires', (select count(*) from pop),
      'hiresWithOverdue', (select count(distinct emp) from overdue),
      'overdueTasks', (select count(*) from overdue),
      'noWorkEmail', (select count(*) from pop where work_email is null),
      'responseRate', jsonb_build_object(
        'new_hire', (select round(100.0 * count(*) filter (where responded_at is not null) / nullif(count(*), 0)) from inv where audience = 'new_hire'),
        'buddy', (select round(100.0 * count(*) filter (where responded_at is not null) / nullif(count(*), 0)) from inv where audience = 'buddy'),
        'manager', (select round(100.0 * count(*) filter (where responded_at is not null) / nullif(count(*), 0)) from inv where audience = 'manager')),
      'buddyOnTimePct', (select round(100.0 * count(*) filter (where fb.first_on <= p.hire_date) / nullif(count(*), 0))
                         from pop p left join first_buddy fb on fb.employee_id = p.id where p.hire_date <= v_today),
      'medianDaysToComplete', (select percentile_cont(0.5) within group (order by days) from ttc where days is not null),
      'attention', case when v_edit then jsonb_build_object(
          'watch', (select count(*) from public.onboarding_risk_state rs join pop p on p.id = rs.employee_id
                    where rs.organization_id = p_org and rs.level = 'watch'),
          'atRisk', (select count(*) from public.onboarding_risk_state rs join pop p on p.id = rs.employee_id
                     where rs.organization_id = p_org and rs.level = 'at_risk')) end,
      'earlyExits', jsonb_build_object(
        'count', (select count(*) from exits),
        'flaggedBefore', case when v_edit then (select count(*) from exits x where exists (
            select 1 from public.onboarding_risk_events ev
            where ev.organization_id = p_org and ev.employee_id = x.id and ev.level in ('watch', 'at_risk')
              and ev.evaluated_on <= x.exit_date)) end)),
    'overdueByArea', coalesce((
      select jsonb_agg(x.o order by x.ord) from (
        select jsonb_build_object('area', ar.label, 'buddy', ar.k = '__buddy__', 'count', ar.n, 'hires', ar.hires) as o, ar.rk as ord
        from areas_ranked ar where ar.rk <= 10
        union all
        select jsonb_build_object('area', null, 'buddy', false, 'count', sum(ar.n), 'hires', sum(ar.hires)), 11
        from areas_ranked ar where ar.rk > 10 having count(*) > 0) x), '[]'::jsonb),
    'overdueByDepartment', coalesce((
      select jsonb_agg(jsonb_build_object('departmentId', t.department_id, 'name', t.dept_name, 'count', t.n, 'hires', t.hires)
             order by t.n desc, t.dept_name)
      from (select p.department_id, p.dept_name, count(*)::int as n, count(distinct o.emp)::int as hires
            from overdue o join pop p on p.id = o.emp group by 1, 2) t), '[]'::jsonb),
    'timeToComplete', jsonb_build_object(
      'byDepartment', coalesce((
        select jsonb_agg(jsonb_build_object('departmentId', t.department_id, 'name', t.dept_name, 'n', t.n, 'median', t.med)
               order by t.dept_name)
        from (select department_id, dept_name, count(*)::int as n, percentile_cont(0.5) within group (order by days) as med
              from ttc where days is not null group by 1, 2) t), '[]'::jsonb),
      'byCohort', coalesce((
        select jsonb_agg(jsonb_build_object('month', t.cohort, 'n', t.n, 'median', t.med) order by t.cohort)
        from (select cohort, count(*)::int as n, percentile_cont(0.5) within group (order by days) as med
              from ttc where days is not null group by 1) t), '[]'::jsonb)),
    'autonomy', case when v_edit then jsonb_build_object(
        'by30', (select count(*) from autonomy where bucket = 'by30'),
        'by90', (select count(*) from autonomy where bucket = 'by90'),
        'notBy90', (select count(*) from autonomy where bucket = 'notBy90'),
        'noData', (select count(*) from autonomy where bucket = 'noData')) end,
    'buddies', coalesce((
      select jsonb_agg(jsonb_build_object('buddyEmployeeId', t.buddy_employee_id, 'name', t.name, 'load', t.load,
               'compliancePct', t.pct) order by t.name)
      from (
        select bi.buddy_employee_id, be.full_name as name, count(*)::int as load,
          round(avg(100.0 * (bi.on_time + coalesce(bi.steps_ok, 0) + coalesce(bi.pulses_ok, 0) + coalesce(bi.contact, 0))
                / (1 + (bi.contact is not null)::int + (bi.steps_ok is not null)::int + (bi.pulses_ok is not null)::int))) as pct
        from buddy_ind bi
        join public.employees be on be.organization_id = p_org and be.id = bi.buddy_employee_id
        group by 1, 2) t), '[]'::jsonb),
    'people', coalesce((
      select jsonb_agg(jsonb_build_object(
          'employeeId', p.id, 'name', p.full_name, 'departmentName', p.dept_name, 'hireDate', p.hire_date,
          'stage', p.stage, 'day', v_today - p.hire_date,
          'overdueCount', (select count(*) from overdue o where o.emp = p.id),
          'buddyName', lb.buddy_name,
          'buddyOnTime', case when fb.first_on is null then (case when p.hire_date <= v_today then false end)
                              else fb.first_on <= p.hire_date end,
          'pulses', coalesce((select jsonb_agg(jsonb_build_object('audience', x -> 'audience', 'offsetDays', x -> 'offsetDays',
                                'status', x -> 'status', 'invitationId', x -> 'invitationId'))
                              from jsonb_array_elements(v_status) s, jsonb_array_elements(s -> 'pulses') x
                              where s ->> 'employeeId' = p.id::text), '[]'::jsonb),
          'risk', case when v_edit then (select jsonb_build_object('level', rs.level, 'reasons', to_jsonb(rs.reasons), 'since', rs.since)
                                         from public.onboarding_risk_state rs
                                         where rs.organization_id = p_org and rs.employee_id = p.id) end)
        order by p.hire_date desc, p.full_name)
      from pop p
      left join live_buddy lb on lb.employee_id = p.id
      left join first_buddy fb on fb.employee_id = p.id), '[]'::jsonb),
    'canSeeSignal', v_edit)
  into v_out;
  return v_out;
end;
$$;

create or replace function public.onboarding_digest_status(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'view');
  return jsonb_build_object(
    'subscribed', exists (select 1 from public.onboarding_digest_subscriptions s
                          where s.organization_id = p_org and s.user_id = (select auth.uid())),
    'recipients', (select count(*)::int from public.onboarding_digest_subscriptions s
                   where s.organization_id = p_org and private.member_can(p_org, s.user_id, 'onboarding', 'edit')));
end;
$$;

-- Subscribing needs onboarding:edit; unsubscribing only an active membership (someone who lost
-- the permission can still leave).
create or replace function public.set_onboarding_digest_subscription(p_org uuid, p_enabled boolean, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if coalesce(p_enabled, true) then
    perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  elsif p_org is null or not private.has_role(p_org, array['owner', 'admin', 'leader', 'member']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'invalid value' using errcode = '22023';
  end if;
  if p_enabled then
    insert into public.onboarding_digest_subscriptions (organization_id, user_id)
    values (p_org, (select auth.uid())) on conflict do nothing;
  else
    delete from public.onboarding_digest_subscriptions s where s.organization_id = p_org and s.user_id = (select auth.uid());
  end if;
  perform private.write_audit(p_org, 'onboarding_digest.subscription_set', 'membership', (select auth.uid())::text,
    jsonb_build_object('enabled', p_enabled), p_ip);
end;
$$;

-- Response rate by audience and stage in a period (invitation creation date, org-local). Null
-- with fewer than 5 invitations (too small to show).
create or replace function public.onboarding_pulse_participation(p_org uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_tz text;
  v_total integer;
begin
  perform private.require_access(p_org, array['onboarding', 'analytics']::public.app_module[], 'view');
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 3660 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  select o.timezone into v_tz from public.organizations o where o.id = p_org;
  select count(*) into v_total from public.onboarding_pulse_invitations i
  where i.organization_id = p_org and i.revoked_at is null
    and (i.created_at at time zone v_tz)::date between p_from and p_to;
  if v_total < 5 then
    return null;
  end if;
  return jsonb_build_object(
    'invited', v_total,
    'responded', (select count(*) from public.onboarding_pulse_invitations i
                  where i.organization_id = p_org and i.revoked_at is null and i.responded_at is not null
                    and (i.created_at at time zone v_tz)::date between p_from and p_to),
    'groups', (select jsonb_agg(jsonb_build_object('audience', t.audience, 'stage', t.stage, 'invited', t.n,
                 'responded', t.r, 'rate', round(100.0 * t.r / t.n)) order by t.audience, t.stage)
               from (select i.audience, i.stage, count(*)::int as n,
                       (count(*) filter (where i.responded_at is not null))::int as r
                     from public.onboarding_pulse_invitations i
                     where i.organization_id = p_org and i.revoked_at is null
                       and (i.created_at at time zone v_tz)::date between p_from and p_to
                     group by i.audience, i.stage) t));
end;
$$;

-- ---------------------------------------------------------------------------
-- Cron (service_role only)
-- ---------------------------------------------------------------------------
-- Hires of the window in upcoming_hire / onboarding without a checklist row (the same people
-- /dashboard/onboarding lists). Every company, pulses on or off (decision 17).
create or replace function public.onboarding_materialize_due(p_now timestamptz default now(), p_limit integer default 50)
returns table (organization_id uuid, employee_id uuid, hire_date date)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  return query
  select e.organization_id, e.id, e.hire_date
  from public.employees e
  join public.organizations o on o.id = e.organization_id
  left join public.onboarding_pulse_settings s on s.organization_id = e.organization_id
  where e.stage in ('upcoming_hire', 'onboarding')
    and e.hire_date between (coalesce(p_now, now()) at time zone o.timezone)::date - coalesce(s.window_days, 90)
                        and (coalesce(p_now, now()) at time zone o.timezone)::date + 14
    and not exists (select 1 from public.employee_checklists c where c.employee_id = e.id and c.kind = 'onboarding')
  order by e.hire_date, e.id
  limit p_limit;
end;
$$;

-- [{organizationId, employeeId, state}] (at most 50): inserts version 1 only when there is no row.
create or replace function public.onboarding_materialize_checklists(p_items jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  x jsonb;
  v_org uuid;
  v_emp uuid;
  v_ok boolean;
  v_n integer := 0;
  v_uuid text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) > 50 then
    raise exception 'invalid items' using errcode = '22023';
  end if;
  for x in select y from jsonb_array_elements(p_items) y loop
    continue when jsonb_typeof(x) <> 'object' or coalesce(x ->> 'organizationId', '') !~ v_uuid
      or coalesce(x ->> 'employeeId', '') !~ v_uuid or jsonb_typeof(x -> 'state') is distinct from 'object'
      or jsonb_typeof(x -> 'state' -> 'phases') is distinct from 'array'
      or pg_column_size(x -> 'state') > 65536
      or not private.checklist_assignees_valid(x -> 'state');
    v_org := (x ->> 'organizationId')::uuid;
    v_emp := (x ->> 'employeeId')::uuid;
    continue when not exists (select 1 from public.employees e where e.organization_id = v_org and e.id = v_emp
                                and e.stage in ('upcoming_hire', 'onboarding'));
    v_ok := false;
    insert into public.employee_checklists as c (organization_id, employee_id, kind, state, version)
    values (v_org, v_emp, 'onboarding', x -> 'state', 1)
    on conflict (employee_id, kind) do nothing
    returning true into v_ok;
    continue when not coalesce(v_ok, false);
    perform private.write_audit(v_org, 'onboarding_checklist.materialized', 'employee', v_emp::text, '{}'::jsonb, null, null);
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

-- Escalation + in-app notice (once per reason and period). check_in notices carry no name and no
-- employee_id (decision 12). Returns true when the escalation is new.
create or replace function private.onboarding_escalate(p_org uuid, p_employee uuid,
  p_reason public.onboarding_escalation_reason, p_period text, p_at timestamptz default null)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_notif uuid;
  v_check_in boolean := p_reason in ('help_requested', 'at_risk');
begin
  insert into public.onboarding_escalations (organization_id, employee_id, reason, period_key, created_at)
  values (p_org, p_employee, p_reason, p_period, coalesce(p_at, now()))
  on conflict on constraint onboarding_escalations_once do nothing
  returning id into v_id;
  if v_id is null then
    return false;
  end if;
  insert into public.org_notifications (organization_id, kind, module, employee_id, params)
  values (p_org, 'onboarding_attention', 'onboarding',
    case when v_check_in then null else p_employee end,
    case when v_check_in then jsonb_build_object('reason', 'check_in')
         else jsonb_build_object('reason', p_reason::text, 'employeeName',
           (select left(e.full_name, 200) from public.employees e where e.organization_id = p_org and e.id = p_employee)) end)
  returning id into v_notif;
  update public.onboarding_escalations set notification_id = v_notif where id = v_id;
  return true;
end;
$$;

create or replace function public.onboarding_health_process(p_now timestamptz default now())
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  r record;
  m record;
  v_risk record;
  v_state public.onboarding_risk_state;
  v_changed boolean;
  v_helped integer := 0;
  v_evaluated integer := 0;
  v_escalated integer := 0;
  v_leader integer := 0;
  v_digests integer := 0;
  v_template uuid;
  v_log uuid;
  v_outbox uuid;
  v_response_reasons text[];
begin
  -- (1) unprocessed responses: help requests (every company: only pulses create responses)
  for r in
    select x.id, x.organization_id, x.employee_id, x.attention_reasons
    from public.onboarding_pulse_responses x
    where x.processed_at is null
    order by x.submitted_at
    limit 500
    for update skip locked
  loop
    if 'help_requested' = any (r.attention_reasons)
       and private.onboarding_escalate(r.organization_id, r.employee_id, 'help_requested', r.id::text, v_now) then
      v_escalated := v_escalated + 1;
      for m in
        select s.user_id, u.email::text as email
        from public.onboarding_digest_subscriptions s
        join auth.users u on u.id = s.user_id
        where s.organization_id = r.organization_id
          and private.member_can(r.organization_id, s.user_id, 'onboarding', 'edit')
      loop
        perform private.email_enqueue_auto(r.organization_id, 'onboarding_help_requested', 'onboarding_help_requested',
          null, 'member', m.user_id, m.email, jsonb_build_object('employeeId', r.employee_id, 'responseId', r.id),
          'onb_help:' || r.id || ':' || m.user_id);
      end loop;
      v_helped := v_helped + 1;
    end if;
    update public.onboarding_pulse_responses set processed_at = v_now where id = r.id;
  end loop;

  -- (2) signal, only for companies with pulses on (decision 12)
  for r in
    select e.organization_id, e.id as employee_id, (v_now at time zone o.timezone)::date as today
    from public.onboarding_pulse_settings s
    join public.organizations o on o.id = s.organization_id
    join public.employees e on e.organization_id = s.organization_id
    left join public.onboarding_risk_state rs on rs.organization_id = e.organization_id and rs.employee_id = e.id
    where s.enabled and e.stage <> 'exited'
      and e.hire_date between (v_now at time zone o.timezone)::date - s.window_days and (v_now at time zone o.timezone)::date
      and (rs.employee_id is null or rs.evaluated_on < (v_now at time zone o.timezone)::date
           or exists (select 1 from public.onboarding_pulse_responses x
                      where x.organization_id = e.organization_id and x.employee_id = e.id and x.submitted_at > rs.updated_at))
    order by e.organization_id, e.id
    limit 500
  loop
    select * into v_risk from private.onboarding_risk(r.organization_id, r.employee_id, r.today);
    continue when v_risk.level is null;
    v_evaluated := v_evaluated + 1;
    select * into v_state from public.onboarding_risk_state x
    where x.organization_id = r.organization_id and x.employee_id = r.employee_id for update;
    v_changed := v_state.employee_id is null
      or v_state.level is distinct from v_risk.level or v_state.reasons is distinct from v_risk.reasons;
    if v_state.employee_id is null then
      insert into public.onboarding_risk_state (organization_id, employee_id, level, reasons, since, evaluated_on, updated_at)
      values (r.organization_id, r.employee_id, v_risk.level, v_risk.reasons, r.today, r.today, v_now);
    else
      update public.onboarding_risk_state x set level = v_risk.level, reasons = v_risk.reasons,
        since = case when x.level is distinct from v_risk.level then r.today else x.since end,
        evaluated_on = r.today, updated_at = v_now
      where x.organization_id = r.organization_id and x.employee_id = r.employee_id;
    end if;
    if v_changed and not (v_state.employee_id is null and v_risk.level = 'ok') then
      -- Only a move INTO at_risk can alert the leader (decision 8): a reasons-only change while
      -- already at_risk is recorded as already handled.
      insert into public.onboarding_risk_events (organization_id, employee_id, level, reasons, evaluated_on, created_at,
        leader_alerted_at)
      values (r.organization_id, r.employee_id, v_risk.level, v_risk.reasons, r.today, v_now,
        case when v_risk.level = 'at_risk' and v_state.level is distinct from 'at_risk' then null else v_now end);
    end if;
    if v_risk.level = 'at_risk' and v_state.level is distinct from 'at_risk'
       and private.onboarding_escalate(r.organization_id, r.employee_id, 'at_risk', r.today::text, v_now) then
      v_escalated := v_escalated + 1;
    end if;
  end loop;

  -- (3) overdue tasks and missing buddy (process data, notices with the name)
  for r in
    select e.organization_id, e.id as employee_id, e.hire_date, s.overdue_escalation_days,
      (v_now at time zone o.timezone)::date as today
    from public.onboarding_pulse_settings s
    join public.organizations o on o.id = s.organization_id
    join public.employees e on e.organization_id = s.organization_id
    where s.enabled and e.stage in ('upcoming_hire', 'onboarding')
      and e.hire_date between (v_now at time zone o.timezone)::date - s.window_days and (v_now at time zone o.timezone)::date + 14
    order by e.organization_id, e.id
    limit 2000
  loop
    if r.overdue_escalation_days > 0 and exists (
         select 1 from private.checklist_steps(r.organization_id, r.employee_id) st
         where not st.done and not st.hidden and st.due <= r.today - r.overdue_escalation_days)
       and private.onboarding_escalate(r.organization_id, r.employee_id, 'overdue_tasks', to_char(r.today, 'IYYY-"W"IW'), v_now) then
      v_escalated := v_escalated + 1;
    end if;
    if r.hire_date - 3 <= r.today
       and exists (select 1 from public.onboarding_buddies b
                   where b.organization_id = r.organization_id and b.assigned_at >= v_now - interval '12 months')
       and not private.pulse_has_buddy(r.organization_id, r.employee_id)
       and private.onboarding_escalate(r.organization_id, r.employee_id, 'no_buddy', 'once', v_now) then
      v_escalated := v_escalated + 1;
    end if;
  end loop;

  -- (4) leader alerts "check-in to talk about" (decision 8)
  for r in
    select ev.id as event_id, ev.organization_id, ev.employee_id, ev.reasons, ev.evaluated_on, e.manager_id,
      mgr.work_email::text as manager_email, ls.template_id, (v_now at time zone o.timezone)::date as today
    from public.onboarding_risk_events ev
    join public.onboarding_pulse_settings s on s.organization_id = ev.organization_id and s.enabled
    join public.leader_alert_settings ls on ls.organization_id = ev.organization_id
      and ls.milestone = 'onboarding_check_in' and ls.enabled
    join public.organizations o on o.id = ev.organization_id
    join public.employees e on e.organization_id = ev.organization_id and e.id = ev.employee_id
    left join public.employees mgr on mgr.organization_id = e.organization_id and mgr.id = e.manager_id
    where ev.level = 'at_risk' and ev.leader_alerted_at is null and ev.created_at >= v_now - interval '7 days'
      and extract(hour from (v_now at time zone o.timezone))::int = ls.send_hour_local
    order by ev.created_at
    for update of ev skip locked
  loop
    v_response_reasons := array(select x from unnest(r.reasons) x
                                where x not in ('overdue_tasks', 'no_buddy', 'pulses_unanswered'));
    -- skipped for good: no leader, leader exited / without mail, the leader may be the issue, the
    -- leader already knows (only their own answers), or another alert in the last 30 days.
    if r.manager_id is null or r.manager_email is null
       or exists (select 1 from public.employees mm where mm.organization_id = r.organization_id
                    and mm.id = r.manager_id and mm.stage = 'exited')
       or 'low_leader_support' = any (r.reasons)
       or not exists (select 1 from unnest(v_response_reasons) x where x not like 'manager\_%')
       or exists (select 1 from public.leader_alert_log l
                  where l.organization_id = r.organization_id and l.employee_id = r.employee_id
                    and l.milestone = 'onboarding_check_in' and l.milestone_on > r.today - 30) then
      update public.onboarding_risk_events set leader_alerted_at = v_now where id = r.event_id;
      continue;
    end if;
    select t.id into v_template from public.email_templates t
    where t.organization_id = r.organization_id and t.id = r.template_id and t.archived_at is null;
    v_log := null;
    insert into public.leader_alert_log (organization_id, employee_id, manager_employee_id, milestone, milestone_on, sent_at)
    values (r.organization_id, r.employee_id, r.manager_id, 'onboarding_check_in', r.evaluated_on, v_now)
    on conflict on constraint leader_alert_log_once do nothing
    returning id into v_log;
    if v_log is not null then
      v_outbox := private.email_enqueue_auto(r.organization_id, 'automation', 'leader_onboarding_check_in', v_template,
        'employee', r.manager_id, r.manager_email,
        jsonb_build_object('leaderAlert', true, 'logId', v_log, 'milestone', 'onboarding_check_in',
          'employeeId', r.employee_id, 'milestoneOn', r.evaluated_on),
        'leader:onboarding_check_in:' || r.employee_id || ':' || r.evaluated_on);
      update public.leader_alert_log set outbox_id = v_outbox where id = v_log;
      v_leader := v_leader + 1;
    end if;
    update public.onboarding_risk_events set leader_alerted_at = v_now where id = r.event_id;
  end loop;

  -- (5) daily digest at digest_hour_local, if enabled and there is something to tell
  for r in
    select s.organization_id, (v_now at time zone o.timezone)::date as today
    from public.onboarding_pulse_settings s
    join public.organizations o on o.id = s.organization_id
    where s.enabled and s.digest_enabled
      and extract(hour from (v_now at time zone o.timezone))::int = s.digest_hour_local
      and exists (select 1 from public.onboarding_escalations x
                  where x.organization_id = s.organization_id and x.created_at > v_now - interval '24 hours')
  loop
    for m in
      select ds.user_id, u.email::text as email
      from public.onboarding_digest_subscriptions ds
      join auth.users u on u.id = ds.user_id
      where ds.organization_id = r.organization_id
        and private.member_can(r.organization_id, ds.user_id, 'onboarding', 'edit')
    loop
      if private.email_enqueue_auto(r.organization_id, 'onboarding_digest', 'onboarding_digest', null, 'member',
           m.user_id, m.email, jsonb_build_object('until', v_now),
           'onb_digest:' || m.user_id || ':' || r.today) is not null then
        v_digests := v_digests + 1;
      end if;
    end loop;
  end loop;

  return jsonb_build_object('helped', v_helped, 'evaluated', v_evaluated, 'escalated', v_escalated,
    'leaderAlerts', v_leader, 'digests', v_digests);
end;
$$;

-- Retention (24 months, like the responses): derived data of the answers.
create or replace function public.onboarding_health_purge(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_a integer;
  v_b integer;
  v_c integer;
  v_cut timestamptz := coalesce(p_now, now()) - interval '24 months';
begin
  delete from public.onboarding_risk_events x where x.created_at < v_cut;
  get diagnostics v_a = row_count;
  delete from public.onboarding_escalations x where x.created_at < v_cut;
  get diagnostics v_b = row_count;
  delete from public.onboarding_risk_state x where x.evaluated_on < v_cut::date;
  get diagnostics v_c = row_count;
  return v_a + v_b + v_c;
end;
$$;

-- Render data of the HR mails: help request (names only) and digest (counts and up to 10 names
-- with the escalation reason). Never signal reasons, answers or comments.
create or replace function public.onboarding_hr_mail_context(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.email_outbox;
  v_until timestamptz;
begin
  select * into o from public.email_outbox x where x.id = p_id;
  if o.id is null then
    return null;
  end if;
  if o.kind = 'onboarding_help_requested' then
    return (select jsonb_build_object('params', jsonb_build_object('employeeFirstName', e.first_name,
              'employeeLastName', e.last_name))
            from public.employees e
            where e.organization_id = o.organization_id
              and e.id::text = (o.params ->> 'employeeId'));
  elsif o.kind = 'onboarding_digest' then
    begin
      v_until := (o.params ->> 'until')::timestamptz;
    exception when others then
      v_until := o.created_at;
    end;
    v_until := coalesce(v_until, o.created_at);
    return (
      select jsonb_build_object('params', jsonb_build_object(
        'counts', jsonb_build_object(
          'checkIn', count(distinct x.employee_id) filter (where x.reason in ('help_requested', 'at_risk')),
          'overdue', count(distinct x.employee_id) filter (where x.reason = 'overdue_tasks'),
          'noBuddy', count(distinct x.employee_id) filter (where x.reason = 'no_buddy')),
        'items', coalesce((
          select jsonb_agg(jsonb_build_object('name', t.name, 'reason', t.reason) order by t.name, t.reason)
          from (
            select distinct e.full_name as name,
              case when y.reason in ('help_requested', 'at_risk') then 'check_in' else y.reason::text end as reason
            from public.onboarding_escalations y
            join public.employees e on e.organization_id = y.organization_id and e.id = y.employee_id
            where y.organization_id = o.organization_id and y.created_at > v_until - interval '24 hours'
              and y.created_at <= v_until
            order by 1, 2
            limit 10) t), '[]'::jsonb)))
      from public.onboarding_escalations x
      where x.organization_id = o.organization_id and x.created_at > v_until - interval '24 hours'
        and x.created_at <= v_until);
  end if;
  return null;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.onboarding_risk_state, public.onboarding_risk_events, public.onboarding_escalations,
  public.onboarding_digest_subscriptions from public, anon, authenticated, service_role;
grant select on public.onboarding_risk_state, public.onboarding_risk_events, public.onboarding_escalations,
  public.onboarding_digest_subscriptions to authenticated, service_role;

alter table public.onboarding_risk_state enable row level security;
alter table public.onboarding_risk_state force row level security;
alter table public.onboarding_risk_events enable row level security;
alter table public.onboarding_risk_events force row level security;
alter table public.onboarding_escalations enable row level security;
alter table public.onboarding_escalations force row level security;
alter table public.onboarding_digest_subscriptions enable row level security;
alter table public.onboarding_digest_subscriptions force row level security;

create policy onboarding_risk_state_select on public.onboarding_risk_state for select to authenticated
  using ((select private.can_access(organization_id, 'onboarding', 'edit')));
create policy onboarding_risk_events_select on public.onboarding_risk_events for select to authenticated
  using ((select private.can_access(organization_id, 'onboarding', 'edit')));
create policy onboarding_escalations_select on public.onboarding_escalations for select to authenticated
  using ((select private.can_access(organization_id, 'onboarding', 'edit')));
create policy onboarding_digest_subscriptions_select on public.onboarding_digest_subscriptions for select to authenticated
  using (user_id = (select auth.uid())
         or (select private.has_role(organization_id, array['owner', 'admin']::public.member_role[])));

revoke all on function
  private.checklist_stamp_done(jsonb, jsonb, date),
  private.checklist_steps(uuid, uuid),
  private.member_can(uuid, uuid, public.app_module, public.access_level),
  private.onboarding_days_to_complete(uuid, uuid, date),
  private.onboarding_risk(uuid, uuid, date),
  private.onboarding_escalate(uuid, uuid, public.onboarding_escalation_reason, text, timestamptz)
  from public, anon, authenticated, service_role;

revoke all on function
  public.onboarding_health(uuid, uuid),
  public.onboarding_digest_status(uuid),
  public.set_onboarding_digest_subscription(uuid, boolean, inet),
  public.onboarding_pulse_participation(uuid, date, date)
  from public, anon, service_role;
grant execute on function
  public.onboarding_health(uuid, uuid),
  public.onboarding_digest_status(uuid),
  public.set_onboarding_digest_subscription(uuid, boolean, inet),
  public.onboarding_pulse_participation(uuid, date, date)
  to authenticated;

revoke all on function
  public.onboarding_materialize_due(timestamptz, integer),
  public.onboarding_materialize_checklists(jsonb),
  public.onboarding_health_process(timestamptz),
  public.onboarding_health_purge(timestamptz),
  public.onboarding_hr_mail_context(uuid)
  from public, anon, authenticated;
grant execute on function
  public.onboarding_materialize_due(timestamptz, integer),
  public.onboarding_materialize_checklists(jsonb),
  public.onboarding_health_process(timestamptz),
  public.onboarding_health_purge(timestamptz),
  public.onboarding_hr_mail_context(uuid)
  to service_role;

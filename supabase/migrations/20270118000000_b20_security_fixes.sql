-- B20 security fixes.
--
-- 1. check_in notices (help request, move to at_risk) are readable only with onboarding:edit.
--    They carry no name, but with onboarding:view the notice time plus the respondedAt of
--    onboarding_pulse_status (and the B19 timeline) pointed at the one hire who answered in that
--    tick (decision 12). org_notifications gets a `min_access` level (default 'view', so every
--    other notice keeps its audience); the select policy and mark_org_notifications use it.
-- 2. Step 3 of onboarding_health_process (overdue tasks, missing buddy) took the same first 2000
--    hires every tick, so hires (and whole companies) sorted after them never escalated. It now
--    resumes after a persisted cursor and wraps around, so every hire is visited within
--    ceil(N / 2000) ticks.
-- 3. Retention: onboarding_health_purge also removes, with the same 24-month cut, the traces
--    derived from the answers that lived elsewhere: onboarding_attention notices, the
--    onboarding_check_in leader alert log and the outbox rows of the help-request mail, the
--    digest and the leader check-in mail (their params name the hire).
-- 4. A pulse link whose subject left, whose buddy is no longer the live one (or became the
--    leader), whose buddy or leader left, or whose leader is no longer the manager kept working
--    until the next cron expire step. resolve / submit now re-check the same predicate
--    (private.pulse_invitation_stale, also used by onboarding_pulse_expire).

-- ---------------------------------------------------------------------------
-- 1. Notice level
-- ---------------------------------------------------------------------------
alter table public.org_notifications
  add column min_access public.access_level not null default 'view'
    check (min_access in ('view', 'edit'));

update public.org_notifications set min_access = 'edit'
where kind = 'onboarding_attention' and params ->> 'reason' = 'check_in';

alter policy org_notifications_select on public.org_notifications
  using ((select private.can_access(organization_id, module, min_access)));

-- p_ids null = every notification of p_org visible to the caller. Own state rows only. No audit.
create or replace function public.mark_org_notifications(p_org uuid, p_ids uuid[], p_action text)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_count integer;
begin
  if v_uid is null or p_org is null or not private.is_member(p_org) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_action is null or p_action not in ('read', 'dismiss') then
    raise exception 'invalid action' using errcode = '22023';
  end if;

  insert into public.org_notification_states as s (notification_id, user_id, read_at, dismissed_at)
  select n.id, v_uid, now(), case when p_action = 'dismiss' then now() end
  from public.org_notifications n
  where n.organization_id = p_org
    and (p_ids is null or n.id = any (p_ids))
    and private.can_access(n.organization_id, n.module, n.min_access)
  on conflict (notification_id, user_id) do update set
    read_at = coalesce(s.read_at, excluded.read_at),
    dismissed_at = coalesce(s.dismissed_at, excluded.dismissed_at);
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

-- Escalation + in-app notice (once per reason and period). check_in notices carry no name and no
-- employee_id (decision 12) and need onboarding:edit. Returns true when the escalation is new.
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
  insert into public.org_notifications (organization_id, kind, module, min_access, employee_id, params)
  values (p_org, 'onboarding_attention', 'onboarding',
    case when v_check_in then 'edit'::public.access_level else 'view'::public.access_level end,
    case when v_check_in then null else p_employee end,
    case when v_check_in then jsonb_build_object('reason', 'check_in')
         else jsonb_build_object('reason', p_reason::text, 'employeeName',
           (select left(e.full_name, 200) from public.employees e where e.organization_id = p_org and e.id = p_employee)) end)
  returning id into v_notif;
  update public.onboarding_escalations set notification_id = v_notif where id = v_id;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Step 3 cursor
-- ---------------------------------------------------------------------------
-- Single row: last hire visited by step 3 (null = start from the beginning).
create table private.onboarding_health_cursor (
  id boolean primary key default true check (id),
  organization_id uuid,
  employee_id uuid,
  updated_at timestamptz not null default now(),
  check ((organization_id is null) = (employee_id is null))
);
insert into private.onboarding_health_cursor (id) values (true);
revoke all on private.onboarding_health_cursor from public, anon, authenticated, service_role;

-- Overdue tasks and missing buddy (process data, notices with the name), at most p_limit hires
-- per call, resuming after the cursor and wrapping around. Returns the new escalations.
create or replace function private.onboarding_health_process_scan(p_now timestamptz, p_limit integer)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  r record;
  v_cur_org uuid;
  v_cur_emp uuid;
  v_seen integer := 0;
  v_last_org uuid;
  v_last_emp uuid;
  v_escalated integer := 0;
begin
  if p_limit is null or p_limit not between 1 and 5000 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  select c.organization_id, c.employee_id into v_cur_org, v_cur_emp
  from private.onboarding_health_cursor c where c.id for update;
  for r in
    select q.* from (
      select e.organization_id, e.id as employee_id, e.hire_date, s.overdue_escalation_days,
        (v_now at time zone o.timezone)::date as today,
        case when v_cur_org is null or (e.organization_id, e.id) > (v_cur_org, v_cur_emp) then 0 else 1 end as lap
      from public.onboarding_pulse_settings s
      join public.organizations o on o.id = s.organization_id
      join public.employees e on e.organization_id = s.organization_id
      where s.enabled and e.stage in ('upcoming_hire', 'onboarding')
        and e.hire_date between (v_now at time zone o.timezone)::date - s.window_days and (v_now at time zone o.timezone)::date + 14
    ) q
    order by q.lap, q.organization_id, q.employee_id
    limit p_limit
  loop
    v_seen := v_seen + 1;
    v_last_org := r.organization_id;
    v_last_emp := r.employee_id;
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
  -- A short batch visited every eligible hire: start from the beginning next time.
  update private.onboarding_health_cursor c
  set organization_id = case when v_seen >= p_limit then v_last_org end,
      employee_id = case when v_seen >= p_limit then v_last_emp end,
      updated_at = now()
  where c.id;
  return v_escalated;
end;
$$;

-- Same as B20 except step 3, which now goes through private.onboarding_health_process_scan.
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

  -- (3) overdue tasks and missing buddy (process data, notices with the name), resuming after
  -- the cursor so no hire or company waits behind the first 2000.
  v_escalated := v_escalated + private.onboarding_health_process_scan(v_now, 2000);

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


-- ---------------------------------------------------------------------------
-- 3. Retention
-- ---------------------------------------------------------------------------
-- Retention (24 months, like the responses): derived data of the answers, wherever it lives.
create or replace function public.onboarding_health_purge(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_a integer;
  v_b integer;
  v_c integer;
  v_d integer;
  v_e integer;
  v_f integer;
  v_cut timestamptz := coalesce(p_now, now()) - interval '24 months';
  v_outbox uuid[];
begin
  delete from public.onboarding_risk_events x where x.created_at < v_cut;
  get diagnostics v_a = row_count;
  delete from public.onboarding_escalations x where x.created_at < v_cut;
  get diagnostics v_b = row_count;
  delete from public.onboarding_risk_state x where x.evaluated_on < v_cut::date;
  get diagnostics v_c = row_count;
  -- In-app notices of the escalations (check_in and the named process notices).
  delete from public.org_notifications n where n.kind = 'onboarding_attention' and n.created_at < v_cut;
  get diagnostics v_d = row_count;
  -- Leader check-in alerts ("this hire was at_risk on this date") and their mails.
  with gone as (
    delete from public.leader_alert_log l
    where l.milestone = 'onboarding_check_in' and l.sent_at < v_cut
    returning l.outbox_id
  )
  select count(*)::int, coalesce(array_agg(g.outbox_id) filter (where g.outbox_id is not null), '{}')
    into v_e, v_outbox
  from gone g;
  -- Help-request and digest mails, the leader check-in mails above and any left without a log
  -- row. Never a mail still waiting to be sent.
  delete from public.email_outbox x
  where x.created_at < v_cut and x.status not in ('queued', 'sending')
    and (x.id = any (v_outbox)
         or x.kind in ('onboarding_help_requested', 'onboarding_digest')
         or x.template_key = 'leader_onboarding_check_in');
  get diagnostics v_f = row_count;
  return v_a + v_b + v_c + v_d + v_e + v_f;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Pulse links of people who no longer qualify
-- ---------------------------------------------------------------------------
-- True when a pending invitation should not be answerable any more: the hire left
-- (offboarding/exited), the buddy or leader left (exited), the buddy is no longer the live one
-- (or is the leader now) or the leader is no longer the manager. Same rules as before in
-- onboarding_pulse_expire, which now uses this.
create or replace function private.pulse_invitation_stale(i public.onboarding_pulse_invitations)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select not exists (
    select 1 from public.employees e
    where e.organization_id = i.organization_id and e.id = i.employee_id
      and e.stage not in ('offboarding', 'exited')
      and not (i.audience <> 'new_hire' and exists (select 1 from public.employees r
                 where r.organization_id = i.organization_id and r.id = i.respondent_employee_id
                   and r.stage = 'exited'))
      and not (i.audience = 'buddy' and (i.respondent_employee_id is not distinct from e.manager_id
                 or not exists (select 1 from public.onboarding_buddies b
                                where b.organization_id = i.organization_id and b.employee_id = i.employee_id
                                  and b.ended_at is null and b.buddy_employee_id = i.respondent_employee_id)))
      and not (i.audience = 'manager' and i.respondent_employee_id is distinct from e.manager_id));
$$;

create or replace function private.pulse_live(i public.onboarding_pulse_invitations)
returns text
language sql stable set search_path = ''
as $$
  select case when i.id is null or i.token_hash is null then 'invalid'
              when i.revoked_at is not null or i.expires_at <= now() then 'invalid'
              when i.responded_at is not null then 'responded'
              when private.pulse_invitation_stale(i) then 'invalid'
              else 'open' end;
$$;

-- Revokes pending links that no longer qualify (private.pulse_invitation_stale).
create or replace function public.onboarding_pulse_expire(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  update public.onboarding_pulse_invitations i set revoked_at = coalesce(p_now, now())
  where i.responded_at is null and i.revoked_at is null and i.expires_at > coalesce(p_now, now())
    and private.pulse_invitation_stale(i);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function
  private.onboarding_health_process_scan(timestamptz, integer),
  private.pulse_invitation_stale(public.onboarding_pulse_invitations),
  private.pulse_live(public.onboarding_pulse_invitations),
  private.onboarding_escalate(uuid, uuid, public.onboarding_escalation_reason, text, timestamptz)
  from public, anon, authenticated, service_role;

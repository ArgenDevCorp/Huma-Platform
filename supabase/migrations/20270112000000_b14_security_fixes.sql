-- B14 security fixes (review of f671f45).
--
-- 1. Portal invitations: preview also returns the stored nonce (service_role only), so the server
--    re-derives the token with LINK_SIGNING_SECRET and rejects a hash chosen by an authenticated
--    caller of create_portal_invitations (records:edit). See isIssuedLinkHash in src/server/links/index.ts.
-- 2. Escalation and re-routing of a delegated assignment climb from the delegating leader
--    (on_behalf_of), never from the delegate, and never return to the delegate.
-- 3. Approval links (/r/) remember the address they were sent to and die if the approver's work
--    mail changes; the reminder only re-sends the live link to that same address. Locks in
--    absence_link_live follow the request -> assignment -> link order of the app and HR paths.
-- 4. The employee cannot cancel an approved absence whose dates in force (possibly moved by HR)
--    already started.
--
-- Ordering rule: later than every migration in develop; each function starts from its current
-- definition (20270101000100_employee_portal.sql and 20270101000300_absence_requests.sql).

-- ---------------------------------------------------------------------------
-- 1. Portal invitation preview
-- ---------------------------------------------------------------------------
create or replace function public.portal_invitation_preview(p_token_hash text, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.portal_invitations;
begin
  if not private.rate_limit_hit(private.pb_ip_bucket('portal_preview', p_ip), 60, 600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  v := private.portal_invitation_live(p_token_hash);
  if v.id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if not private.rate_limit_hit('portal:preview:tok:' || v.token_hash, 60, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  -- tokenNonce (service_role only, never sent to the browser): the server re-derives the token
  -- with LINK_SIGNING_SECRET and rejects a hash it did not issue.
  return jsonb_build_object('status', 'ok', 'email', v.email, 'tokenNonce', v.token_nonce,
    'orgName', (select coalesce(g.display_name, g.name) from public.organizations g where g.id = v.organization_id),
    'organizationId', v.organization_id,
    'firstName', (select e.first_name from public.employees e where e.organization_id = v.organization_id and e.id = v.employee_id),
    'lastName', (select e.last_name from public.employees e where e.organization_id = v.organization_id and e.id = v.employee_id));
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Routing from the delegating leader
-- ---------------------------------------------------------------------------
-- New optional p_exclude (the approver being replaced): drop the 4-argument version so calls
-- with four arguments resolve to this one.
drop function private.absence_route_approver(uuid, uuid, uuid, date);
create function private.absence_route_approver(p_org uuid, p_requester uuid, p_from uuid, p_today date,
  p_exclude uuid default null)
returns table (approver_employee_id uuid, on_behalf_of uuid, reason public.absence_assignment_reason)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_visited uuid[] := array[p_requester];
  v_cur uuid := p_from;
  v_mgr public.employees;
  v_mgr_id uuid;
  v_delegate uuid;
  v_reason public.absence_assignment_reason := 'manager';
  i integer;
begin
  if p_from is not null and p_from <> p_requester then
    v_visited := v_visited || p_from;
  end if;
  -- The approver being replaced (for example a delegate) is never chosen again.
  if p_exclude is not null and p_exclude <> all (v_visited) then
    v_visited := v_visited || p_exclude;
  end if;
  for i in 1..5 loop
    select e.manager_id into v_mgr_id from public.employees e where e.organization_id = p_org and e.id = v_cur;
    if v_mgr_id is null or v_mgr_id = any (v_visited) then
      exit;
    end if;
    v_visited := v_visited || v_mgr_id;
    select * into v_mgr from public.employees e where e.organization_id = p_org and e.id = v_mgr_id;
    if not found or v_mgr.stage = 'exited' then
      exit;
    end if;
    -- Delegation in force today (the delegate must be reachable and never the requester).
    select d.delegate_employee_id into v_delegate
    from public.absence_approval_delegations d
    where d.organization_id = p_org and d.delegator_employee_id = v_mgr.id and d.ended_at is null
      and p_today between d.starts_on and d.ends_on
      and d.delegate_employee_id <> all (v_visited)
      and private.absence_approver_reachable(p_org, d.delegate_employee_id)
    limit 1;
    if v_delegate is not null then
      approver_employee_id := v_delegate;
      on_behalf_of := v_mgr.id;
      reason := 'delegation';
      return next;
      return;
    end if;
    -- Away today (approved absence covering today) and no delegation: one level up.
    if exists (select 1 from public.absences a where a.organization_id = p_org and a.employee_id = v_mgr.id
               and a.cancelled_at is null and p_today between a.start_on and a.end_on) then
      v_reason := 'approver_absent';
      v_cur := v_mgr.id;
      continue;
    end if;
    if not private.absence_approver_reachable(p_org, v_mgr.id) then
      v_cur := v_mgr.id;
      continue;
    end if;
    approver_employee_id := v_mgr.id;
    on_behalf_of := null;
    reason := v_reason;
    return next;
    return;
  end loop;
  approver_employee_id := null;
  on_behalf_of := null;
  reason := 'no_approver';
  return next;
end;
$$;

revoke all on function private.absence_route_approver(uuid, uuid, uuid, date, uuid)
  from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- 3. Approval links bound to the address they were sent to
-- ---------------------------------------------------------------------------
alter table public.absence_action_links add column sent_to extensions.citext;

-- Existing links: the address of the mail that carried them. A link whose mail was never queued
-- (suppressed by quota) keeps null and is dead.
update public.absence_action_links l set sent_to = (
  select o.to_address from public.email_outbox o
  where o.link_table = 'absence_action_links' and o.link_id = l.id and o.to_address is not null
  order by o.created_at limit 1)
where l.sent_to is null;

-- Live link status: 'ok' or 'invalid' (unknown, expired, consumed, assignment closed, request not
-- pending, approver gone or without the work mail the link went to). With p_lock the rows are
-- locked in the same order as the app and HR paths (request, then assignment, then link), so
-- deciding by mail does not deadlock with them. The cron locks the assignment first; a clash with
-- it fails that cron row, which is retried on the next run.
create or replace function private.absence_link_live(p_hash text, p_lock boolean)
returns table (link_id uuid, organization_id uuid, assignment_id uuid, request_id uuid, approver uuid)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  l public.absence_action_links;
  a public.absence_request_assignments;
  r public.absence_requests;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  select * into l from public.absence_action_links x where x.token_hash = p_hash;
  if l.id is null or l.consumed_at is not null or l.expires_at <= now() then
    return;
  end if;
  if p_lock then
    select * into r from public.absence_requests x
    where x.organization_id = l.organization_id
      and x.id = (select y.request_id from public.absence_request_assignments y where y.id = l.assignment_id)
    for update;
    select * into a from public.absence_request_assignments x where x.id = l.assignment_id for update;
    -- Re-read under lock: another path may have consumed the link meanwhile.
    select * into l from public.absence_action_links x where x.id = l.id for update;
    if l.id is null or l.consumed_at is not null or l.expires_at <= now() then
      return;
    end if;
  else
    select * into a from public.absence_request_assignments x where x.id = l.assignment_id;
    select * into r from public.absence_requests x where x.organization_id = a.organization_id and x.id = a.request_id;
  end if;
  -- The approver must still be reachable (T10): not exited, not past an exit date and with the
  -- same work mail the link went to. If HR removes or changes that mail, the link dies with it.
  if a.id is null or r.id is null or a.ended_at is not null or r.status <> 'pending' or a.approver_employee_id is null
     or not private.absence_approver_reachable(a.organization_id, a.approver_employee_id)
     or l.sent_to is null
     or not exists (select 1 from public.employees e where e.organization_id = a.organization_id
                    and e.id = a.approver_employee_id and e.work_email is not null
                    and lower(e.work_email::text) = lower(l.sent_to::text)) then
    return;
  end if;
  link_id := l.id;
  organization_id := l.organization_id;
  assignment_id := a.id;
  request_id := r.id;
  approver := a.approver_employee_id;
  return next;
end;
$$;

create or replace function public.absence_assignment_notify(p_items jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  x jsonb;
  a public.absence_request_assignments;
  r public.absence_requests;
  ap public.employees;
  s public.absence_request_settings;
  v_link uuid;
  v_status text;
  v_out jsonb := '[]'::jsonb;
  v_params jsonb;
  v_account text;
begin
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) not between 1 and 50 then
    raise exception 'invalid items' using errcode = '22023';
  end if;
  for x in select y from jsonb_array_elements(p_items) y loop
    a := null;
    v_status := 'invalid';
    if jsonb_typeof(x) = 'object' and private.is_uuid(x ->> 'assignmentId')
       and coalesce(x ->> 'tokenHash', '') ~ '^[0-9a-f]{64}$'
       and coalesce(x ->> 'tokenNonce', '') ~ '^[A-Za-z0-9_-]{22}$' then
      -- Each item on its own (decision 19): a failing item never blocks the batch or the sweep.
      begin
        select * into a from public.absence_request_assignments y where y.id = (x ->> 'assignmentId')::uuid for update;
        if a.id is null then
          v_status := 'not_found';
        elsif a.notified_at is not null
              or exists (select 1 from public.absence_action_links l where l.assignment_id = a.id) then
          v_status := 'already_notified';
        else
          select * into r from public.absence_requests y where y.organization_id = a.organization_id and y.id = a.request_id;
          select * into ap from public.employees y
          where y.organization_id = a.organization_id and y.id = a.approver_employee_id;
          select * into s from public.absence_request_settings y where y.organization_id = a.organization_id;
          if a.ended_at is not null or r.status <> 'pending' or ap.id is null then
            v_status := 'stale';
          else
            v_params := jsonb_build_object('requestId', r.id, 'assignmentId', a.id);
            v_account := private.employee_account_email(a.organization_id, ap.id);
            if ap.work_email is not null and coalesce(s.email_actions, true) then
              insert into public.absence_action_links (organization_id, assignment_id, token_nonce, token_hash, expires_at,
                sent_to)
              values (a.organization_id, a.id, x ->> 'tokenNonce', x ->> 'tokenHash', now() + interval '7 days',
                ap.work_email)
              returning id into v_link;
              perform private.absence_enqueue_with_link(a.organization_id, 'absence_request_pending', ap.id,
                ap.work_email::text, v_params, v_link, 'absreq:assigned:' || a.id);
              v_status := 'notified';
            elsif coalesce(ap.work_email::text, v_account) is not null then
              perform private.email_enqueue_auto(a.organization_id, 'absence_request_pending', 'absence_request_pending',
                null, 'employee', ap.id, coalesce(ap.work_email::text, v_account), v_params, 'absreq:assigned:' || a.id);
              v_status := 'notified_without_link';
            else
              v_status := 'unreachable';
            end if;
            update public.absence_request_assignments y set notified_at = now() where y.id = a.id;
          end if;
        end if;
      exception when others then
        -- The link insert is rolled back; the assignment is marked notified so the sweep moves on
        -- (the "Por aprobar" counter of the portal is the fallback, decision 27).
        v_status := 'failed';
        update public.absence_request_assignments y set notified_at = now()
        where y.id = (x ->> 'assignmentId')::uuid and y.notified_at is null;
      end;
    end if;
    v_out := v_out || jsonb_build_object('assignmentId', x ->> 'assignmentId', 'status', v_status);
  end loop;
  return v_out;
end;
$$;

create or replace function public.run_absence_request_jobs(p_now timestamptz default now())
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  a record;
  v_today date;
  v_route record;
  v_next uuid;
  v_behalf uuid;
  v_due date;
  v_link public.absence_action_links;
  v_to text;
  v_escalated integer := 0;
  v_reminded integer := 0;
  v_rerouted integer := 0;
  v_cancelled integer := 0;
  v_failed integer := 0;
begin
  -- Only rows with something to do enter the window (T10): rows that are skipped (HR queue,
  -- company off, not yet due, already reminded) never fill the 500 and starve other companies.
  for a in
    select x.*, r.employee_id as requester, re.stage as requester_stage, o.timezone,
      s.enabled, s.escalation_days, s.email_actions
    from public.absence_request_assignments x
    join public.absence_requests r on r.organization_id = x.organization_id and r.id = x.request_id
    join public.employees re on re.organization_id = r.organization_id and re.id = r.employee_id
    join public.organizations o on o.id = x.organization_id
    join public.absence_request_settings s on s.organization_id = x.organization_id
    where x.ended_at is null and r.status = 'pending'
      and (re.stage = 'exited'
        or (x.approver_employee_id is not null
          and (not private.absence_approver_reachable(x.organization_id, x.approver_employee_id)
            or (s.enabled and s.escalation_days > 0
              -- Cheap pre-filter: the reminder is due n - 1 business days (at least n - 1 local
              -- calendar days) after the assignment day, so never before n - 2 days have passed
              -- (2 hours of margin for daylight saving changes).
              and x.assigned_at <= v_now - make_interval(days => greatest(s.escalation_days - 2, 0))
                                   + interval '2 hours'
              and ((v_now at time zone o.timezone)::date >= private.add_business_days(x.organization_id,
                     (x.assigned_at at time zone o.timezone)::date, s.escalation_days)
                or (s.escalation_days >= 2 and x.reminded_at is null and x.notified_at is not null
                  and (v_now at time zone o.timezone)::date >= private.add_business_days(x.organization_id,
                        (x.assigned_at at time zone o.timezone)::date, s.escalation_days - 1)))))))
    order by x.assigned_at
    limit 500
    for update of x skip locked
  loop
    -- Each row on its own: one failing row never stops the rest of the run.
    begin
      v_today := (v_now at time zone a.timezone)::date;
      -- Cleanup 1: the requester left the company.
      if a.requester_stage = 'exited' then
        update public.absence_requests r set status = 'cancelled', cancelled_at = v_now, decision_via = 'auto',
          version = r.version + 1
        where r.organization_id = a.organization_id and r.id = a.request_id;
        perform private.absence_close_assignment(a.organization_id, a.request_id);
        perform private.write_audit(a.organization_id, 'absence_request.cancelled', 'absence_request',
          a.request_id::text, jsonb_build_object('via', 'auto', 'reason', 'requester_exited'), null);
        v_cancelled := v_cancelled + 1;
        continue;
      end if;
      continue when a.approver_employee_id is null;
      -- Cleanup 2: the approver is no longer reachable (does not count for the cap of 2).
      if not private.absence_approver_reachable(a.organization_id, a.approver_employee_id) then
        -- A delegated assignment climbs from the delegating leader, never from the delegate.
        select * into v_route from private.absence_route_approver(a.organization_id, a.requester,
          coalesce(a.on_behalf_of_employee_id, a.approver_employee_id), v_today, a.approver_employee_id);
        perform private.absence_assign(a.organization_id, a.request_id, v_route.approver_employee_id,
          v_route.on_behalf_of, 'escalation', a.escalation_level);
        perform private.write_audit(a.organization_id, 'absence_request.escalated', 'absence_request',
          a.request_id::text, jsonb_build_object('reason', 'unreachable', 'approverEmployeeId',
            v_route.approver_employee_id, 'level', a.escalation_level), null);
        v_rerouted := v_rerouted + 1;
        continue;
      end if;
      continue when not a.enabled or a.escalation_days = 0;
      v_due := private.add_business_days(a.organization_id, (a.assigned_at at time zone a.timezone)::date,
        a.escalation_days);
      if v_today >= v_due then
        v_next := null;
        v_behalf := null;
        if a.escalation_level < 2 then
          select x.approver_employee_id, x.on_behalf_of into v_next, v_behalf
          from private.absence_route_approver(a.organization_id, a.requester,
            coalesce(a.on_behalf_of_employee_id, a.approver_employee_id), v_today, a.approver_employee_id) x;
        end if;
        perform private.absence_assign(a.organization_id, a.request_id, v_next, v_behalf, 'escalation',
          (a.escalation_level + 1)::smallint);
        perform private.write_audit(a.organization_id, 'absence_request.escalated', 'absence_request',
          a.request_id::text, jsonb_build_object('reason', 'timeout', 'level', a.escalation_level + 1,
            'approverEmployeeId', v_next), null);
        v_escalated := v_escalated + 1;
      elsif a.escalation_days >= 2 and a.reminded_at is null and a.notified_at is not null
            and v_today >= private.add_business_days(a.organization_id, (a.assigned_at at time zone a.timezone)::date,
                                                       a.escalation_days - 1) then
        update public.absence_request_assignments x set reminded_at = v_now where x.id = a.id;
        select * into v_link from public.absence_action_links l
        where l.assignment_id = a.id and l.consumed_at is null and l.expires_at > v_now;
        select e.work_email::text into v_to from public.employees e
        where e.organization_id = a.organization_id and e.id = a.approver_employee_id;
        -- The live link only goes again to the address it was sent to (T10).
        if v_link.id is not null and v_to is not null and v_link.sent_to is not null
           and lower(v_link.sent_to::text) = lower(v_to) then
          perform private.absence_enqueue_with_link(a.organization_id, 'absence_request_reminder',
            a.approver_employee_id, v_to, jsonb_build_object('requestId', a.request_id, 'assignmentId', a.id),
            v_link.id, 'absreq:reminder:' || a.id);
        else
          perform private.absence_notify_employee(a.organization_id, a.approver_employee_id, 'absence_request_reminder',
            jsonb_build_object('requestId', a.request_id, 'assignmentId', a.id), 'absreq:reminder:' || a.id);
        end if;
        v_reminded := v_reminded + 1;
      end if;
    exception when others then
      -- Rolled back to the start of this row; it is retried on the next run.
      v_failed := v_failed + 1;
    end;
  end loop;
  return jsonb_build_object('escalated', v_escalated, 'reminded', v_reminded, 'rerouted', v_rerouted,
    'cancelled', v_cancelled, 'failed', v_failed);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Employee cancellation checks the absence in force
-- ---------------------------------------------------------------------------
-- Decision 11: an approved request that has not started, if the company allows it.
create or replace function public.cancel_approved_absence_request(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  r public.absence_requests;
  v_abs uuid;
  v_live public.absences;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_id for update;
  if not found or r.employee_id <> v_emp then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.status <> 'approved' or r.start_on <= private.org_today(p_org)
     or not coalesce((select s.employee_cancel_approved from public.absence_request_settings s
                      where s.organization_id = p_org), true) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  -- The dates in force are the absence's (HR may have moved them with update_absence): if it
  -- already started, only HR cancels it (cancel_absence).
  select * into v_live from public.absences a
  where a.organization_id = p_org and a.request_id = r.id and a.cancelled_at is null
  for update;
  if v_live.id is not null and v_live.start_on <= private.org_today(p_org) then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.absences a
     set cancelled_at = now(), cancelled_by = (select auth.uid()), version = a.version + 1,
         updated_by = (select auth.uid())
   where a.organization_id = p_org and a.request_id = r.id and a.cancelled_at is null
  returning a.id into v_abs;
  update public.absence_requests x
     set status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()), version = x.version + 1
   where x.id = r.id
  returning * into r;
  if r.kind = 'request' then
    perform private.absence_notify_employee(p_org, r.decided_by_employee, 'absence_cancelled',
      jsonb_build_object('requestId', r.id), 'absreq:cancelled:' || r.id);
  end if;
  perform private.write_portal_audit(p_org, 'absence_request.cancelled', 'absence_request', r.id::text,
    private.absence_request_audit(r) || jsonb_build_object('absenceId', v_abs, 'by', 'employee'), p_ip);
end;
$$;

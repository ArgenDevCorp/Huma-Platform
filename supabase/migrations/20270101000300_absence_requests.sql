-- B14 part B: absence requests with approval (docs/plan/B14-autoservicio-ausencias.md, decisions
-- 7 to 33; contract in docs/B14-DESIGN.md).
--
-- The employee asks (portal account or linked member, private.current_employee), the approver
-- decides from the portal or from a one-use mail link (/r/$token), HR audits, reassigns or
-- overrides. Approving inserts the row in public.absences with request_id: every existing read
-- (calendar, Inicio, balances, analytics) keeps reading absences unchanged.
--
-- Ordering rule (docs/plan/README.md): this file redefines create_absence, update_absence,
-- cancel_absence and private.seed_absence_types (last body: 20261221100100_absences.sql),
-- public.portal_me and public.email_render_context (last body: 20270101000100_employee_portal.sql).
-- No later migration in develop touches them. It does NOT touch the email_outbox link checks
-- (B20 recreated them later: 20270110000000_b14_outbox_checks.sql adds the B14 values) nor
-- upsert_absence_type (B17 redefined it later: the combined version lives in
-- 20270104002000_b14_holidays_balance.sql, with the holiday-aware day count, business days
-- and vacation_balance_inputs). Calls to objects of later blocks (B18's
-- private.coverage_blocking_blackouts) are inside plpgsql bodies, resolved at run time.

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.absence_self_service as enum ('hr_only', 'request', 'notice');
create type public.absence_request_kind as enum ('request', 'notice');
create type public.absence_request_status as enum ('pending', 'approved', 'rejected', 'withdrawn', 'cancelled');
create type public.absence_assignment_reason as enum ('manager', 'delegation', 'approver_absent', 'escalation',
  'no_approver', 'hr_reassign', 'resubmitted');
create type public.absence_decision_via as enum ('app', 'email', 'hr_override', 'auto');

-- ---------------------------------------------------------------------------
-- Absence types: self-service mode, minimum notice, minimum days per request (decision 8)
-- ---------------------------------------------------------------------------
alter table public.absence_types
  add column self_service public.absence_self_service not null default 'hr_only',
  add column min_notice_days smallint not null default 0 check (min_notice_days between 0 and 365),
  add column min_request_days numeric(3, 1) not null default 0
    check (min_request_days between 0 and 60 and min_request_days * 2 = trunc(min_request_days * 2));

-- Seeded types (conditional: a sick/parental type that counts against the balance stays hr_only).
update public.absence_types t set self_service = 'request'
where t.key in ('vacation', 'study', 'moving', 'other');
update public.absence_types t set self_service = 'notice'
where t.key in ('sick', 'parental') and not t.counts_against_balance;

alter table public.absence_types
  add constraint absence_types_notice_no_min check (not (self_service = 'notice' and min_request_days > 0)),
  add constraint absence_types_notice_no_balance check (not (self_service = 'notice' and counts_against_balance));

create or replace function private.seed_absence_types(p_org uuid)
returns void
language sql volatile security definer set search_path = ''
as $$
  insert into public.absence_types (organization_id, key, name, color, paid, counts_against_balance,
    requires_proof, sort_order, self_service)
  values
    (p_org, 'vacation', 'Vacaciones', '#4f9d69', true, true, false, 10, 'request'),
    (p_org, 'sick', 'Enfermedad', '#e07a5f', true, false, true, 20, 'notice'),
    (p_org, 'study', 'Estudio', '#5b8def', true, false, true, 30, 'request'),
    (p_org, 'parental', 'Licencia parental', '#c77dff', true, false, true, 40, 'notice'),
    (p_org, 'moving', 'Mudanza', '#f2a541', true, false, false, 50, 'request'),
    (p_org, 'other', 'Otra', '#94a3b8', false, false, false, 60, 'request')
  on conflict (organization_id, key) do nothing;
$$;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
-- No row = self-service off (decision 29).
create table public.absence_request_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  enabled boolean not null default false,
  escalation_days smallint not null default 3 check (escalation_days between 0 and 30),
  email_actions boolean not null default true,
  allow_negative_balance boolean not null default false,
  vacation_warnings boolean not null default true,
  employee_cancel_approved boolean not null default true,
  portal_proofs boolean not null default false,
  hr_email extensions.citext check (hr_email is null or (hr_email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(hr_email) <= 254)),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index absence_request_settings_updated_by_idx on public.absence_request_settings (updated_by);

create table public.absence_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  type_id uuid not null,
  kind public.absence_request_kind not null,
  status public.absence_request_status not null default 'pending',
  start_on date not null,
  end_on date not null,
  half_day public.absence_half_day not null default 'none',
  notes text check (notes is null or length(notes) <= 500),
  proof_file_id uuid,
  version integer not null default 1,
  submitted_by uuid references auth.users (id) on delete set null,
  submitted_at timestamptz not null default now(),
  decided_at timestamptz,
  decided_by_user uuid references auth.users (id) on delete set null,
  decided_by_employee uuid,
  decision_via public.absence_decision_via,
  decision_comment text check (decision_comment is null or length(decision_comment) <= 500),
  decided_by_recent_account boolean not null default false,
  cancelled_at timestamptz,
  cancelled_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, type_id) references public.absence_types (organization_id, id),
  foreign key (organization_id, decided_by_employee) references public.employees (organization_id, id)
    on delete set null (decided_by_employee),
  foreign key (organization_id, employee_id, proof_file_id)
    references public.employee_files (organization_id, employee_id, id) on delete set null (proof_file_id),
  constraint absence_requests_range check (end_on >= start_on and end_on - start_on <= 366),
  constraint absence_requests_half_day_single check (half_day <> 'both' or end_on > start_on),
  constraint absence_requests_decided_set check (status not in ('approved', 'rejected') or decided_at is not null),
  constraint absence_requests_decided_unset check (status not in ('pending', 'withdrawn') or decided_at is null),
  constraint absence_requests_cancelled check ((status = 'cancelled') = (cancelled_at is not null)),
  constraint absence_requests_reject_comment check (status <> 'rejected' or length(trim(decision_comment)) >= 1),
  constraint absence_requests_no_pending_overlap exclude using gist (
    organization_id with =,
    employee_id with =,
    daterange(start_on, end_on, '[]') with &&
  ) where (status = 'pending')
);
create index absence_requests_org_status_idx on public.absence_requests (organization_id, status, submitted_at);
create index absence_requests_org_employee_idx on public.absence_requests (organization_id, employee_id, start_on);
create index absence_requests_type_idx on public.absence_requests (organization_id, type_id);
create index absence_requests_decided_employee_idx on public.absence_requests (organization_id, decided_by_employee);
create index absence_requests_proof_idx on public.absence_requests (organization_id, employee_id, proof_file_id);
create index absence_requests_submitted_by_idx on public.absence_requests (submitted_by);
create index absence_requests_decided_by_user_idx on public.absence_requests (decided_by_user);
create index absence_requests_cancelled_by_idx on public.absence_requests (cancelled_by);

alter table public.absences add column request_id uuid;
alter table public.absences add constraint absences_request_id_key unique (request_id);
alter table public.absences add constraint absences_request_fk
  foreign key (organization_id, request_id) references public.absence_requests (organization_id, id);
create index absences_org_request_idx on public.absences (organization_id, request_id);

create table public.absence_request_assignments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  request_id uuid not null,
  approver_employee_id uuid,
  on_behalf_of_employee_id uuid,
  reason public.absence_assignment_reason not null,
  escalation_level smallint not null default 0 check (escalation_level between 0 and 10),
  assigned_at timestamptz not null default now(),
  notified_at timestamptz,
  reminded_at timestamptz,
  ended_at timestamptz,
  unique (organization_id, id),
  foreign key (organization_id, request_id) references public.absence_requests (organization_id, id) on delete cascade,
  foreign key (organization_id, approver_employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, on_behalf_of_employee_id) references public.employees (organization_id, id)
    on delete set null (on_behalf_of_employee_id),
  check (approver_employee_id is null or approver_employee_id <> on_behalf_of_employee_id)
);
create unique index absence_request_assignments_open_key on public.absence_request_assignments (organization_id, request_id)
  where ended_at is null;
create index absence_request_assignments_unnotified_idx on public.absence_request_assignments (organization_id, notified_at)
  where notified_at is null and ended_at is null;
create index absence_request_assignments_approver_idx on public.absence_request_assignments (organization_id, approver_employee_id)
  where ended_at is null;
create index absence_request_assignments_request_idx on public.absence_request_assignments (organization_id, request_id);
create index absence_request_assignments_behalf_idx on public.absence_request_assignments (organization_id, on_behalf_of_employee_id);

-- One-use approval links (decision 18). No policy and no grant: only definer functions.
create table public.absence_action_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  assignment_id uuid not null unique,
  token_nonce text not null check (token_nonce ~ '^[A-Za-z0-9_-]{22}$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  consumed_at timestamptz,
  created_at timestamptz not null default now(),
  check (expires_at <= created_at + interval '8 days'),
  foreign key (organization_id, assignment_id) references public.absence_request_assignments (organization_id, id)
    on delete cascade
);

create table public.absence_approval_delegations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  delegator_employee_id uuid not null,
  delegate_employee_id uuid not null,
  starts_on date not null,
  ends_on date not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  ended_at timestamptz,
  ended_by uuid references auth.users (id) on delete set null,
  unique (organization_id, id),
  foreign key (organization_id, delegator_employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, delegate_employee_id) references public.employees (organization_id, id) on delete cascade,
  check (delegate_employee_id <> delegator_employee_id),
  check (ends_on >= starts_on and ends_on - starts_on <= 180),
  constraint absence_delegations_no_overlap exclude using gist (
    organization_id with =,
    delegator_employee_id with =,
    daterange(starts_on, ends_on, '[]') with &&
  ) where (ended_at is null)
);
create index absence_delegations_delegate_idx on public.absence_approval_delegations (organization_id, delegate_employee_id);
create index absence_delegations_created_by_idx on public.absence_approval_delegations (created_by);
create index absence_delegations_ended_by_idx on public.absence_approval_delegations (ended_by);

create trigger absence_request_settings_updated_at before update on public.absence_request_settings
  for each row execute function private.set_updated_at();
create trigger absence_requests_updated_at before update on public.absence_requests
  for each row execute function private.set_updated_at();
create trigger absence_requests_same_org before update on public.absence_requests
  for each row execute function private.absences_same_org();
create trigger absence_request_assignments_same_org before update on public.absence_request_assignments
  for each row execute function private.absences_same_org();
create trigger absence_action_links_same_org before update on public.absence_action_links
  for each row execute function private.absences_same_org();
create trigger absence_delegations_same_org before update on public.absence_approval_delegations
  for each row execute function private.absences_same_org();

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- Days of a range with the balance rule. Here calendar days, half day = 0.5;
-- 20270104002000_b14_holidays_balance.sql redefines the body (agreement unit, days off).
create or replace function private.absence_request_days(p_org uuid, p_employee uuid, p_start date, p_end date,
  p_half public.absence_half_day)
returns numeric
language plpgsql stable security definer set search_path = ''
as $$
begin
  return (p_end - p_start + 1)::numeric
    - case coalesce(p_half, 'none') when 'both' then 1 when 'none' then 0 else 0.5 end;
end;
$$;

-- Monday to Friday; 20270104002000_b14_holidays_balance.sql adds the company's days off.
create or replace function private.add_business_days(p_org uuid, p_from date, p_n integer)
returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  v date := p_from;
  v_left integer := greatest(coalesce(p_n, 0), 0);
begin
  while v_left > 0 loop
    v := v + 1;
    if extract(isodow from v) < 6 then
      v_left := v_left - 1;
    end if;
  end loop;
  return v;
end;
$$;

-- Mail of a live portal/member account linked to the employee (null without one).
create or replace function private.employee_account_email(p_org uuid, p_employee uuid)
returns text
language sql stable security definer set search_path = ''
as $$
  select u.email::text
  from public.employee_accounts a
  join auth.users u on u.id = a.user_id
  where a.organization_id = p_org and a.employee_id = p_employee and a.revoked_at is null
  order by a.created_at limit 1;
$$;

-- Reachable approver (decision 16): not exited (nor an expired offboarding) and with a work mail
-- or a live linked account. Either way they can be told by mail (decision 27).
create or replace function private.absence_approver_reachable(p_org uuid, p_employee uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select e.stage <> 'exited' and (e.exit_date is null or e.exit_date >= private.org_today(p_org))
      and (e.work_email is not null or exists (
        select 1 from public.employee_accounts a
        where a.organization_id = p_org and a.employee_id = e.id and a.revoked_at is null))
    from public.employees e where e.organization_id = p_org and e.id = p_employee), false);
$$;

-- Routing (decision 16). Starts at the manager of p_from (the requester for a new request, the
-- current approver for an escalation). At most 5 levels with a visited list: a cycle, the
-- requester or the cap go to the HR queue. Never returns the requester.
create or replace function private.absence_route_approver(p_org uuid, p_requester uuid, p_from uuid, p_today date)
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

create or replace function private.absence_request_audit(r public.absence_requests)
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('employeeId', r.employee_id, 'typeId', r.type_id, 'kind', r.kind, 'status', r.status,
    'startOn', r.start_on, 'endOn', r.end_on, 'halfDay', r.half_day, 'hasProof', r.proof_file_id is not null);
$$;

-- Ends the open assignment (and its link) and opens a new one (notified_at null). The HR queue
-- (approver null) is notified here: module notification plus, if configured, a mail without
-- link to the single HR address (decision 17).
create or replace function private.absence_assign(p_org uuid, p_request uuid, p_approver uuid, p_on_behalf uuid,
  p_reason public.absence_assignment_reason, p_level smallint)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_req public.absence_requests;
  v_hr text;
begin
  perform private.absence_close_assignment(p_org, p_request);
  insert into public.absence_request_assignments (organization_id, request_id, approver_employee_id,
    on_behalf_of_employee_id, reason, escalation_level)
  values (p_org, p_request, p_approver, case when p_approver is null then null else p_on_behalf end, p_reason,
    coalesce(p_level, 0))
  returning id into v_id;
  if p_approver is null then
    select * into v_req from public.absence_requests r where r.organization_id = p_org and r.id = p_request;
    insert into public.org_notifications (organization_id, kind, module, employee_id, params)
    values (p_org, 'absence_request_hr', 'absences', v_req.employee_id,
      jsonb_build_object('employeeName', (select e.full_name from public.employees e
                                          where e.organization_id = p_org and e.id = v_req.employee_id),
        'requestId', p_request, 'startOn', v_req.start_on, 'endOn', v_req.end_on));
    select s.hr_email::text into v_hr from public.absence_request_settings s where s.organization_id = p_org;
    if v_hr is not null then
      perform private.email_enqueue_auto(p_org, 'absence_request_pending', 'absence_request_pending', null, 'system',
        null, v_hr, jsonb_build_object('requestId', p_request, 'assignmentId', v_id, 'hrQueue', true),
        'absreq:assigned:' || v_id);
    end if;
    update public.absence_request_assignments x set notified_at = now() where x.id = v_id;
  end if;
  return v_id;
end;
$$;

create or replace function private.absence_close_assignment(p_org uuid, p_request uuid)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.absence_action_links l set consumed_at = now()
  where l.organization_id = p_org and l.consumed_at is null
    and l.assignment_id in (select a.id from public.absence_request_assignments a
                            where a.organization_id = p_org and a.request_id = p_request and a.ended_at is null);
  update public.absence_request_assignments a set ended_at = now()
  where a.organization_id = p_org and a.request_id = p_request and a.ended_at is null;
end;
$$;

-- Routes a pending request from the requester and assigns it.
create or replace function private.absence_route_and_assign(p_org uuid, p_request uuid, p_employee uuid)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_route record;
begin
  select * into v_route from private.absence_route_approver(p_org, p_employee, p_employee, private.org_today(p_org));
  return private.absence_assign(p_org, p_request, v_route.approver_employee_id, v_route.on_behalf_of,
    v_route.reason, 0::smallint);
end;
$$;

-- Mail to an employee who is not the requester: work mail, else the live account mail.
create or replace function private.absence_notify_employee(p_org uuid, p_employee uuid, p_kind public.email_kind,
  p_params jsonb, p_key text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_to text;
begin
  if p_employee is null then
    return;
  end if;
  select coalesce(e.work_email::text, private.employee_account_email(p_org, e.id)) into v_to
  from public.employees e where e.organization_id = p_org and e.id = p_employee and e.stage <> 'exited';
  if v_to is not null then
    perform private.email_enqueue_auto(p_org, p_kind, p_kind::text, null, 'employee', p_employee, v_to, p_params, p_key);
  end if;
end;
$$;

-- Absence writers (decision 17): module editors plus HR (records or payroll edit).
create or replace function private.absence_writer(p_org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.can_access(p_org, 'absences', 'edit') or private.can_access(p_org, 'records', 'edit')
    or private.can_access(p_org, 'payroll', 'edit');
$$;

-- Validates a portal payload {typeId, startOn, endOn, halfDay?, notes?} (never employeeId) and
-- every rule of decisions 8 and 14 for p_employee. Returns the normalized row (kind set).
create or replace function private.absence_request_validate(p_org uuid, p_employee uuid, p jsonb,
  p_exclude uuid default null)
returns public.absence_requests
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absence_requests;
  v_abs public.absences;
  v_type public.absence_types;
  v_emp public.employees;
  v_today date := private.org_today(p_org);
  v_blocked uuid[];
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'invalid request' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p) k where k not in ('typeId', 'startOn', 'endOn', 'halfDay', 'notes')) then
    raise exception 'unknown request key' using errcode = '22023';
  end if;
  v_abs := private.absence_from_json(p_org, p || jsonb_build_object('employeeId', p_employee));
  select * into v_type from public.absence_types t where t.organization_id = p_org and t.id = v_abs.type_id;
  if v_type.self_service = 'hr_only' or v_type.archived_at is not null then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  v_emp := private.lock_employee(p_org, p_employee);
  if v_emp.stage not in ('onboarding', 'active', 'offboarding') or v_abs.start_on < v_emp.hire_date
     or (v_emp.exit_date is not null and v_abs.end_on > v_emp.exit_date) then
    raise exception 'invalid employee dates' using errcode = '22023';
  end if;

  v.organization_id := p_org;
  v.employee_id := p_employee;
  v.type_id := v_type.id;
  v.kind := v_type.self_service::text::public.absence_request_kind;
  v.start_on := v_abs.start_on;
  v.end_on := v_abs.end_on;
  v.half_day := v_abs.half_day;
  v.notes := v_abs.notes;

  if v.kind = 'request' then
    if v.start_on > v_today + 366 then
      raise exception 'invalid range' using errcode = '22023';
    end if;
    if v.start_on < v_today + v_type.min_notice_days then
      raise exception 'notice_too_short' using errcode = 'P0001';
    end if;
    if v_type.min_request_days > 0
       and private.absence_request_days(p_org, p_employee, v.start_on, v.end_on, v.half_day) < v_type.min_request_days then
      raise exception 'below_min_days' using errcode = 'P0001';
    end if;
  else
    if v.start_on < v_today - 7 or v.start_on > v_today + 366 then
      raise exception 'invalid range' using errcode = '22023';
    end if;
  end if;

  if exists (select 1 from public.absence_requests r where r.organization_id = p_org and r.employee_id = p_employee
             and r.status = 'pending' and r.id is distinct from p_exclude
             and daterange(r.start_on, r.end_on, '[]') && daterange(v.start_on, v.end_on, '[]')) then
    raise exception 'request_overlap' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.absences a where a.organization_id = p_org and a.employee_id = p_employee
             and a.cancelled_at is null
             and daterange(a.start_on, a.end_on, '[]') && daterange(v.start_on, v.end_on, '[]')) then
    raise exception 'absence_overlap' using errcode = 'P0001';
  end if;

  -- B18 key dates that block self-service requests (requests only, never a sick notice).
  if v.kind = 'request' then
    v_blocked := private.coverage_blocking_blackouts(p_org, p_employee, v.type_id, v.start_on, v.end_on);
    if coalesce(cardinality(v_blocked), 0) > 0 then
      raise exception 'blackout_blocked' using errcode = 'P0001';
    end if;
  end if;
  return v;
end;
$$;

-- Decision 32: 30 sends per hour per employee and at most 20 pending at once.
create or replace function private.absence_request_limits(p_org uuid, p_employee uuid, p_new boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if not private.rate_limit_hit('absreq:send:' || p_employee, 30, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  if p_new and (select count(*) from public.absence_requests r where r.organization_id = p_org
                and r.employee_id = p_employee and r.status = 'pending') >= 20 then
    raise exception 'too_many_pending' using errcode = 'P0001';
  end if;
end;
$$;

-- Common to app and mail (decision 18): approve (inserts the absence) or reject; closes the
-- assignment and its link; mails the requester. Nobody approves their own request (decision 21).
create or replace function private.absence_decide(p_org uuid, p_request uuid, p_decision text, p_comment text,
  p_via public.absence_decision_via, p_user uuid, p_employee uuid, p_ip inet)
returns public.absence_requests
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.absence_requests;
  v_comment text := nullif(trim(p_comment), '');
  v_recent boolean := false;
  v_abs uuid;
  v_to text;
begin
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_request for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if p_decision not in ('approve', 'reject') or length(v_comment) > 500 then
    raise exception 'invalid decision' using errcode = '22023';
  end if;
  if p_decision = 'reject' and v_comment is null then
    raise exception 'comment required' using errcode = '22023';
  end if;
  if (p_employee is not null and p_employee = r.employee_id)
     or (p_user is not null and private.current_employee(p_org) = r.employee_id)
     or (p_user is not null and exists (
       select 1 from auth.users u join public.employees e on e.organization_id = p_org and e.id = r.employee_id
       where u.id = p_user and e.work_email is not null and lower(u.email) = lower(e.work_email::text))) then
    raise exception 'self_approval' using errcode = 'P0001';
  end if;
  if p_user is not null and p_via = 'app' then
    select u.created_at > now() - interval '7 days' into v_recent from auth.users u where u.id = p_user;
  end if;

  if p_decision = 'approve' then
    begin
      insert into public.absences (organization_id, employee_id, type_id, start_on, end_on, half_day, notes,
        proof_file_id, created_by, updated_by, request_id)
      values (p_org, r.employee_id, r.type_id, r.start_on, r.end_on, r.half_day, r.notes, r.proof_file_id,
        p_user, p_user, r.id)
      returning id into v_abs;
    exception when exclusion_violation then
      raise exception 'absence_overlap' using errcode = 'P0001';
    end;
  end if;
  update public.absence_requests x
     set status = case when p_decision = 'approve' then 'approved' else 'rejected' end::public.absence_request_status,
         decided_at = now(), decided_by_user = p_user, decided_by_employee = p_employee, decision_via = p_via,
         decision_comment = v_comment, decided_by_recent_account = coalesce(v_recent, false),
         version = x.version + 1
   where x.id = r.id
  returning * into r;
  perform private.absence_close_assignment(p_org, r.id);

  v_to := private.employee_mail(p_org, r.employee_id, false);
  if v_to is not null then
    perform private.email_enqueue_auto(p_org, 'absence_request_decided', 'absence_request_decided', null, 'employee',
      r.employee_id, v_to, jsonb_build_object('requestId', r.id, 'status', r.status),
      'absreq:decided:' || r.id || ':' || r.status);
  end if;
  perform private.write_portal_audit(p_org, 'absence_request.' || r.status, 'absence_request', r.id::text,
    private.absence_request_audit(r) || jsonb_build_object('via', p_via, 'absenceId', v_abs,
      'deciderEmployeeId', p_employee, 'recentAccount', coalesce(v_recent, false)), p_ip);
  return r;
end;
$$;

-- ---------------------------------------------------------------------------
-- Settings (absences:edit)
-- ---------------------------------------------------------------------------
create or replace function public.save_absence_request_settings(p_org uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absence_request_settings;
  v_hr text;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if p_patch is null or jsonb_typeof(p_patch) <> 'object' then
    raise exception 'invalid settings' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('enabled', 'escalationDays', 'emailActions',
             'allowNegativeBalance', 'vacationWarnings', 'employeeCancelApproved', 'portalProofs', 'hrEmail')) then
    raise exception 'unknown settings key' using errcode = '22023';
  end if;
  insert into public.absence_request_settings (organization_id) values (p_org) on conflict do nothing;
  select * into v from public.absence_request_settings s where s.organization_id = p_org for update;
  begin
    if p_patch ? 'enabled' then v.enabled := (p_patch ->> 'enabled')::boolean; end if;
    if p_patch ? 'escalationDays' then v.escalation_days := (p_patch ->> 'escalationDays')::smallint; end if;
    if p_patch ? 'emailActions' then v.email_actions := (p_patch ->> 'emailActions')::boolean; end if;
    if p_patch ? 'allowNegativeBalance' then v.allow_negative_balance := (p_patch ->> 'allowNegativeBalance')::boolean; end if;
    if p_patch ? 'vacationWarnings' then v.vacation_warnings := (p_patch ->> 'vacationWarnings')::boolean; end if;
    if p_patch ? 'employeeCancelApproved' then
      v.employee_cancel_approved := (p_patch ->> 'employeeCancelApproved')::boolean;
    end if;
    if p_patch ? 'portalProofs' then v.portal_proofs := (p_patch ->> 'portalProofs')::boolean; end if;
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid settings' using errcode = '22023';
  end;
  if p_patch ? 'hrEmail' then
    v_hr := private.email_normalize(p_patch ->> 'hrEmail');
    if v_hr is not null and (v_hr !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_hr) > 254) then
      raise exception 'invalid settings' using errcode = '22023';
    end if;
    v.hr_email := v_hr;
  end if;
  if v.enabled is null or v.escalation_days is null or v.escalation_days not between 0 and 30
     or v.email_actions is null or v.allow_negative_balance is null or v.vacation_warnings is null
     or v.employee_cancel_approved is null or v.portal_proofs is null then
    raise exception 'invalid settings' using errcode = '22023';
  end if;
  update public.absence_request_settings s
     set enabled = v.enabled, escalation_days = v.escalation_days, email_actions = v.email_actions,
         allow_negative_balance = v.allow_negative_balance, vacation_warnings = v.vacation_warnings,
         employee_cancel_approved = v.employee_cancel_approved, portal_proofs = v.portal_proofs,
         hr_email = v.hr_email, updated_by = (select auth.uid())
   where s.organization_id = p_org;
  perform private.write_audit(p_org, 'absence_request_settings.updated', 'organization', p_org::text,
    jsonb_build_object('enabled', v.enabled, 'escalationDays', v.escalation_days, 'emailActions', v.email_actions,
      'allowNegativeBalance', v.allow_negative_balance, 'vacationWarnings', v.vacation_warnings,
      'employeeCancelApproved', v.employee_cancel_approved, 'portalProofs', v.portal_proofs,
      'hasHrEmail', v.hr_email is not null), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Reads for the portal
-- ---------------------------------------------------------------------------
-- Who may read an employee's balance inputs (decision 12): absences:view, the employee, the
-- linked direct manager or the current approver of one of their pending requests.
create or replace function private.can_read_balance_of(p_org uuid, p_employee uuid)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid;
begin
  if p_org is null or p_employee is null then
    return false;
  end if;
  if private.can_access(p_org, 'absences', 'view') then
    return true;
  end if;
  v_me := private.current_employee(p_org);
  if v_me is null then
    return false;
  end if;
  return v_me = p_employee
    or exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee and e.manager_id = v_me)
    or exists (select 1 from public.absence_request_assignments a
               join public.absence_requests r on r.organization_id = a.organization_id and r.id = a.request_id
               where a.organization_id = p_org and a.approver_employee_id = v_me and a.ended_at is null
                 and r.employee_id = p_employee and r.status = 'pending');
end;
$$;

-- Base shape; 20270104002000_b14_holidays_balance.sql redefines private.balance_inputs_for with
-- what the B17 ledger needs (agreements, days off, adjustments with kind, ledger start).
create or replace function private.balance_inputs_for(p_org uuid, p_employee uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  return (
    select jsonb_build_object('hireDate', e.hire_date, 'exitDate', e.exit_date,
      'absences', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'startOn', a.start_on, 'endOn', a.end_on,
                   'halfDay', a.half_day, 'countsAgainstBalance', t.counts_against_balance) order by a.start_on)
                 from public.absences a
                 join public.absence_types t on t.organization_id = a.organization_id and t.id = a.type_id
                 where a.organization_id = p_org and a.employee_id = e.id and a.cancelled_at is null
                   and t.counts_against_balance), '[]'::jsonb),
      'pending', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'startOn', r.start_on, 'endOn', r.end_on,
                   'halfDay', r.half_day) order by r.start_on)
                 from public.absence_requests r
                 join public.absence_types t on t.organization_id = r.organization_id and t.id = r.type_id
                 where r.organization_id = p_org and r.employee_id = e.id and r.status = 'pending'
                   and t.counts_against_balance), '[]'::jsonb))
    from public.employees e where e.organization_id = p_org and e.id = p_employee);
end;
$$;

-- p_year is informative (the ledger needs every period since ledger_start_year).
create or replace function public.vacation_balance_inputs(p_org uuid, p_employee uuid, p_year integer)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not (private.can_access(p_org, 'absences', 'view') or private.current_employee(p_org) is not null)
     or not private.can_read_balance_of(p_org, p_employee) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return private.balance_inputs_for(p_org, p_employee);
end;
$$;

-- Requests of the year (start) plus every pending one, with the approver in charge.
create or replace function private.portal_request_rows(p_org uuid, p_employee uuid, p_year integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', r.id, 'typeId', r.type_id, 'kind', r.kind, 'status', r.status, 'startOn', r.start_on, 'endOn', r.end_on,
      'halfDay', r.half_day, 'notes', r.notes, 'hasProof', r.proof_file_id is not null, 'version', r.version,
      'submittedAt', r.submitted_at, 'decidedAt', r.decided_at, 'decisionComment', r.decision_comment,
      'decisionVia', r.decision_via, 'cancelledAt', r.cancelled_at,
      'hrQueue', a.id is not null and a.approver_employee_id is null,
      'approverName', ap.full_name)
    order by r.start_on desc, r.submitted_at desc), '[]'::jsonb)
  from public.absence_requests r
  left join public.absence_request_assignments a on a.organization_id = r.organization_id and a.request_id = r.id
    and a.ended_at is null
  left join public.employees ap on ap.organization_id = a.organization_id and ap.id = a.approver_employee_id
  where r.organization_id = p_org and r.employee_id = p_employee
    and (r.status = 'pending' or extract(year from r.start_on) = p_year);
$$;

create or replace function public.portal_absence_overview(p_org uuid, p_year integer)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  s public.absence_request_settings;
  v_today date := private.org_today(p_org);
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_year is null or p_year not between 2000 and 2100 then
    raise exception 'invalid year' using errcode = '22023';
  end if;
  select * into s from public.absence_request_settings x where x.organization_id = p_org;
  return jsonb_build_object(
    'today', v_today,
    'settings', jsonb_build_object('enabled', coalesce(s.enabled, false),
      'allowNegativeBalance', coalesce(s.allow_negative_balance, false),
      'vacationWarnings', coalesce(s.vacation_warnings, true),
      'employeeCancelApproved', coalesce(s.employee_cancel_approved, true),
      'portalProofs', coalesce(s.portal_proofs, false),
      'hrEmail', s.hr_email),
    'employee', (select jsonb_build_object('id', e.id, 'stage', e.stage, 'hireDate', e.hire_date,
                   'exitDate', e.exit_date, 'hasManager', e.manager_id is not null)
                 from public.employees e where e.organization_id = p_org and e.id = v_emp),
    'types', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'key', t.key, 'name', t.name, 'color', t.color,
                 'selfService', t.self_service, 'countsAgainstBalance', t.counts_against_balance,
                 'requiresProof', t.requires_proof, 'minNoticeDays', t.min_notice_days,
                 'minRequestDays', t.min_request_days) order by t.sort_order, t.name)
               from public.absence_types t
               where t.organization_id = p_org and t.archived_at is null and t.self_service <> 'hr_only'), '[]'::jsonb),
    'requests', private.portal_request_rows(p_org, v_emp, p_year),
    'upcoming', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'typeId', a.type_id,
                   'startOn', a.start_on, 'endOn', a.end_on, 'halfDay', a.half_day, 'requestId', a.request_id)
                   order by a.start_on)
                 from public.absences a
                 where a.organization_id = p_org and a.employee_id = v_emp and a.cancelled_at is null
                   and a.end_on >= v_today
                   and exists (select 1 from public.absence_types t where t.organization_id = p_org
                               and t.id = a.type_id)), '[]'::jsonb));
end;
$$;

-- portal_me (part A) plus the approval flags of the menu (decision 28).
create or replace function public.portal_me(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v jsonb;
  v_today date;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_today := private.org_today(p_org);
  select jsonb_build_object(
      'employeeId', e.id, 'firstName', e.first_name, 'lastName', e.last_name, 'position', e.position,
      'department', d.name, 'hireDate', e.hire_date, 'stage', e.stage,
      'managerName', nullif(trim(coalesce(m.first_name, '') || ' ' || coalesce(m.last_name, '')), ''),
      'hasReports', exists (select 1 from public.employees r where r.organization_id = e.organization_id
                              and r.manager_id = e.id and r.stage <> 'exited'),
      'pendingApprovals', (select count(*) from public.absence_request_assignments a
                           join public.absence_requests q on q.organization_id = a.organization_id and q.id = a.request_id
                           where a.organization_id = e.organization_id and a.approver_employee_id = e.id
                             and a.ended_at is null and q.status = 'pending'),
      'delegatedToMe', exists (select 1 from public.absence_approval_delegations dl
                               where dl.organization_id = e.organization_id and dl.delegate_employee_id = e.id
                                 and dl.ended_at is null and dl.ends_on >= v_today),
      'organization', jsonb_build_object('id', g.id, 'name', coalesce(g.display_name, g.name),
                        'timezone', g.timezone, 'locale', g.default_locale, 'logoPath', g.logo_path))
    into v
  from public.employees e
  join public.organizations g on g.id = e.organization_id
  left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
  left join public.employees m on m.organization_id = e.organization_id and m.id = e.manager_id
  where e.organization_id = p_org and e.id = v_emp;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Portal writes (current_employee; audited with write_portal_audit, decision 31)
-- ---------------------------------------------------------------------------
create or replace function public.submit_absence_request(p_org uuid, p_request jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v public.absence_requests;
  v_assign uuid;
  v_abs uuid;
  v_mgr uuid;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not coalesce((select s.enabled from public.absence_request_settings s where s.organization_id = p_org), false) then
    raise exception 'portal_disabled' using errcode = 'P0001';
  end if;
  perform private.absence_request_limits(p_org, v_emp, true);
  v := private.absence_request_validate(p_org, v_emp, p_request);

  if v.kind = 'request' then
    insert into public.absence_requests (organization_id, employee_id, type_id, kind, status, start_on, end_on,
      half_day, notes, submitted_by)
    values (p_org, v_emp, v.type_id, 'request', 'pending', v.start_on, v.end_on, v.half_day, v.notes, (select auth.uid()))
    returning * into v;
    v_assign := private.absence_route_and_assign(p_org, v.id, v_emp);
    perform private.write_portal_audit(p_org, 'absence_request.submitted', 'absence_request', v.id::text,
      private.absence_request_audit(v) || jsonb_build_object('assignmentId', v_assign), p_ip);
  else
    -- Notice (decision 8): approved at once, the absence exists, the manager is told without type.
    insert into public.absence_requests (organization_id, employee_id, type_id, kind, status, start_on, end_on,
      half_day, notes, submitted_by, decided_at, decision_via)
    values (p_org, v_emp, v.type_id, 'notice', 'approved', v.start_on, v.end_on, v.half_day, v.notes,
      (select auth.uid()), now(), 'auto')
    returning * into v;
    begin
      insert into public.absences (organization_id, employee_id, type_id, start_on, end_on, half_day, notes,
        created_by, updated_by, request_id)
      values (p_org, v_emp, v.type_id, v.start_on, v.end_on, v.half_day, v.notes, (select auth.uid()),
        (select auth.uid()), v.id)
      returning id into v_abs;
    exception when exclusion_violation then
      raise exception 'absence_overlap' using errcode = 'P0001';
    end;
    select e.manager_id into v_mgr from public.employees e where e.organization_id = p_org and e.id = v_emp;
    perform private.absence_notify_employee(p_org, v_mgr, 'absence_notice', jsonb_build_object('requestId', v.id),
      'absreq:notice:' || v.id);
    insert into public.org_notifications (organization_id, kind, module, employee_id, params)
    values (p_org, 'absence_notice', 'absences', v_emp,
      jsonb_build_object('employeeName', (select e.full_name from public.employees e
                                          where e.organization_id = p_org and e.id = v_emp),
        'requestId', v.id, 'typeId', v.type_id, 'startOn', v.start_on, 'endOn', v.end_on));
    perform private.write_portal_audit(p_org, 'absence_request.submitted', 'absence_request', v.id::text,
      private.absence_request_audit(v) || jsonb_build_object('absenceId', v_abs), p_ip);
  end if;
  return jsonb_build_object('requestId', v.id, 'assignmentId', v_assign, 'kind', v.kind, 'status', v.status);
end;
$$;

create or replace function public.update_absence_request(p_org uuid, p_id uuid, p_request jsonb, p_version integer,
  p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  r public.absence_requests;
  v public.absence_requests;
  a public.absence_request_assignments;
  v_assign uuid;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_id for update;
  if not found or r.employee_id <> v_emp then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if p_version is distinct from r.version then
    raise exception 'stale_version' using errcode = 'P0001';
  end if;
  perform private.absence_request_limits(p_org, v_emp, false);
  v := private.absence_request_validate(p_org, v_emp, p_request, r.id);
  if v.kind <> 'request' then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  begin
    update public.absence_requests x
       set type_id = v.type_id, start_on = v.start_on, end_on = v.end_on, half_day = v.half_day, notes = v.notes,
           version = x.version + 1
     where x.id = r.id
    returning * into v;
  exception when exclusion_violation then
    raise exception 'request_overlap' using errcode = 'P0001';
  end;
  -- Decision 10: the assignment in force ends (its link dies) and a new one goes to the same approver.
  select * into a from public.absence_request_assignments x
  where x.organization_id = p_org and x.request_id = r.id and x.ended_at is null;
  if a.id is null then
    v_assign := private.absence_route_and_assign(p_org, r.id, v_emp);
  else
    v_assign := private.absence_assign(p_org, r.id, a.approver_employee_id, a.on_behalf_of_employee_id, 'resubmitted',
      a.escalation_level);
  end if;
  perform private.write_portal_audit(p_org, 'absence_request.updated', 'absence_request', r.id::text,
    jsonb_build_object('before', private.absence_request_audit(r), 'after', private.absence_request_audit(v),
      'assignmentId', v_assign), p_ip);
  return jsonb_build_object('version', v.version, 'assignmentId', v_assign);
end;
$$;

create or replace function public.withdraw_absence_request(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  r public.absence_requests;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_id for update;
  if not found or r.employee_id <> v_emp then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.absence_requests x set status = 'withdrawn', version = x.version + 1 where x.id = r.id
  returning * into r;
  perform private.absence_close_assignment(p_org, r.id);
  perform private.write_portal_audit(p_org, 'absence_request.withdrawn', 'absence_request', r.id::text,
    private.absence_request_audit(r), p_ip);
end;
$$;

-- Decision 11: an approved request that has not started, if the company allows it.
create or replace function public.cancel_approved_absence_request(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  r public.absence_requests;
  v_abs uuid;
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

-- Proof from the portal (decision 25): behind portal_proofs (off by default).
create or replace function public.attach_absence_request_proof(p_org uuid, p_id uuid, p_file jsonb, p_name text,
  p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  r public.absence_requests;
  v_file_id uuid;
  v_ef uuid;
  v_name text := nullif(trim(p_name), '');
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not coalesce((select s.portal_proofs from public.absence_request_settings s where s.organization_id = p_org), false) then
    raise exception 'portal_disabled' using errcode = 'P0001';
  end if;
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_id for update;
  if not found or r.employee_id <> v_emp then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.status not in ('pending', 'approved') or r.proof_file_id is not null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if v_name is null or length(v_name) > 200 then
    raise exception 'invalid name' using errcode = '22023';
  end if;
  v_file_id := private.register_stored_file(p_org, 'employees', v_emp, p_file, 'app',
    array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);
  insert into public.employee_files (organization_id, employee_id, file_id, name, category, source, created_by)
  values (p_org, v_emp, v_file_id, v_name, 'leave', 'absence', (select auth.uid()))
  returning id into v_ef;
  update public.absence_requests x set proof_file_id = v_ef where x.id = r.id;
  update public.absences a set proof_file_id = v_ef, version = a.version + 1
  where a.organization_id = p_org and a.request_id = r.id and a.cancelled_at is null and a.proof_file_id is null;
  perform private.write_portal_audit(p_org, 'absence_request.proof_attached', 'absence_request', r.id::text,
    jsonb_build_object('employeeId', v_emp, 'employeeFileId', v_ef, 'fileId', v_file_id), p_ip);
  return v_ef;
end;
$$;

-- ---------------------------------------------------------------------------
-- Approver (portal) and HR
-- ---------------------------------------------------------------------------
create or replace function public.list_my_absence_approvals(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('requestId', r.id, 'assignmentId', a.id, 'employeeId', r.employee_id,
        'employeeName', e.full_name, 'position', e.position, 'kind', r.kind,
        'typeName', case when r.kind = 'request' then t.name end,
        'typeKey', case when r.kind = 'request' then t.key end,
        'startOn', r.start_on, 'endOn', r.end_on, 'halfDay', r.half_day, 'hasNotes', r.notes is not null,
        'version', r.version, 'reason', a.reason, 'onBehalfOfName', ob.full_name, 'assignedAt', a.assigned_at,
        'submittedAt', r.submitted_at)
      order by r.start_on, r.submitted_at)
    from public.absence_request_assignments a
    join public.absence_requests r on r.organization_id = a.organization_id and r.id = a.request_id
    join public.employees e on e.organization_id = r.organization_id and e.id = r.employee_id
    join public.absence_types t on t.organization_id = r.organization_id and t.id = r.type_id
    left join public.employees ob on ob.organization_id = a.organization_id and ob.id = a.on_behalf_of_employee_id
    where a.organization_id = p_org and a.approver_employee_id = v_emp and a.ended_at is null
      and r.status = 'pending'), '[]'::jsonb);
end;
$$;

-- Team around a request (decision 24): direct reports of the approver and peers of the requester
-- (same manager), absent or with pending requests in the range +-p_margin days. Names and dates.
create or replace function private.absence_team_around(p_org uuid, p_request public.absence_requests,
  p_approver uuid, p_margin integer, p_limit integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  with team as (
    select e.id, e.full_name from public.employees e
    where e.organization_id = p_org and e.id <> p_request.employee_id and e.stage <> 'exited'
      and ((p_approver is not null and e.manager_id = p_approver)
           or e.manager_id = (select x.manager_id from public.employees x
                              where x.organization_id = p_org and x.id = p_request.employee_id))
  ), rows as (
    select t.full_name as name, a.start_on, a.end_on, 'absent' as status
    from team t join public.absences a on a.organization_id = p_org and a.employee_id = t.id and a.cancelled_at is null
    where a.start_on <= p_request.end_on + p_margin and a.end_on >= p_request.start_on - p_margin
    union all
    select t.full_name, r.start_on, r.end_on, 'pending'
    from team t join public.absence_requests r on r.organization_id = p_org and r.employee_id = t.id and r.status = 'pending'
    where r.start_on <= p_request.end_on + p_margin and r.end_on >= p_request.start_on - p_margin
  )
  select coalesce(jsonb_agg(jsonb_build_object('name', x.name, 'startOn', x.start_on, 'endOn', x.end_on,
    'status', x.status) order by x.start_on, x.name), '[]'::jsonb)
  from (select * from rows order by start_on, name limit p_limit) x;
$$;

create or replace function public.absence_request_context(p_org uuid, p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r public.absence_requests;
  a public.absence_request_assignments;
  v_me uuid := private.current_employee(p_org);
  v_hr boolean := private.can_access(p_org, 'absences', 'view');
  v_typed boolean;
begin
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_id;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into a from public.absence_request_assignments x
  where x.organization_id = p_org and x.request_id = r.id and x.ended_at is null;
  if not v_hr and (v_me is null or a.id is null or a.approver_employee_id is distinct from v_me) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_typed := v_hr or r.kind = 'request';
  return jsonb_build_object(
    'request', (select jsonb_build_object('id', r.id, 'employeeId', r.employee_id, 'employeeName', e.full_name,
        'position', e.position, 'department', d.name, 'hireDate', e.hire_date, 'kind', r.kind, 'status', r.status,
        'typeId', case when v_typed then r.type_id end, 'typeName', case when v_typed then t.name end,
        'typeKey', case when v_typed then t.key end,
        'countsAgainstBalance', case when v_typed then t.counts_against_balance end,
        'minRequestDays', case when v_typed then t.min_request_days end,
        'startOn', r.start_on, 'endOn', r.end_on, 'halfDay', r.half_day, 'notes', r.notes,
        'hasProof', r.proof_file_id is not null, 'version', r.version, 'submittedAt', r.submitted_at,
        'decidedAt', r.decided_at, 'decisionVia', r.decision_via, 'decisionComment', r.decision_comment,
        'decidedByRecentAccount', r.decided_by_recent_account, 'decidedByName', de.full_name,
        'cancelledAt', r.cancelled_at)
      from public.employees e
      join public.absence_types t on t.organization_id = r.organization_id and t.id = r.type_id
      left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
      left join public.employees de on de.organization_id = r.organization_id and de.id = r.decided_by_employee
      where e.organization_id = r.organization_id and e.id = r.employee_id),
    'assignment', case when a.id is null then null else jsonb_build_object('id', a.id, 'reason', a.reason,
        'approverEmployeeId', a.approver_employee_id,
        'approverName', (select x.full_name from public.employees x where x.organization_id = p_org
                         and x.id = a.approver_employee_id),
        'onBehalfOfName', (select x.full_name from public.employees x where x.organization_id = p_org
                           and x.id = a.on_behalf_of_employee_id),
        'escalationLevel', a.escalation_level, 'assignedAt', a.assigned_at) end,
    'history', case when v_hr then coalesce((select jsonb_agg(jsonb_build_object('id', h.id, 'reason', h.reason,
          'approverName', ap.full_name, 'onBehalfOfName', ob.full_name, 'escalationLevel', h.escalation_level,
          'assignedAt', h.assigned_at, 'endedAt', h.ended_at, 'notifiedAt', h.notified_at) order by h.assigned_at)
        from public.absence_request_assignments h
        left join public.employees ap on ap.organization_id = h.organization_id and ap.id = h.approver_employee_id
        left join public.employees ob on ob.organization_id = h.organization_id and ob.id = h.on_behalf_of_employee_id
        where h.organization_id = p_org and h.request_id = r.id), '[]'::jsonb) end,
    'team', private.absence_team_around(p_org, r, coalesce(a.approver_employee_id, v_me), 7, 30),
    'canDecideAsApprover', v_me is not null and a.approver_employee_id = v_me,
    'canOverride', private.absence_writer(p_org),
    -- The approver may not read absence_request_settings (RLS: absences:view).
    'vacationWarnings', coalesce((select s.vacation_warnings from public.absence_request_settings s
                                  where s.organization_id = p_org), true));
end;
$$;

create or replace function public.decide_absence_request(p_org uuid, p_id uuid, p_decision text, p_comment text,
  p_version integer, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.absence_requests;
  a public.absence_request_assignments;
  v_me uuid := private.current_employee(p_org);
  v_via public.absence_decision_via;
begin
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_id for update;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into a from public.absence_request_assignments x
  where x.organization_id = p_org and x.request_id = r.id and x.ended_at is null;
  if v_me is not null and a.id is not null and a.approver_employee_id = v_me then
    v_via := 'app';
  elsif private.absence_writer(p_org) then
    v_via := 'hr_override';
  else
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_version is distinct from r.version then
    raise exception 'stale_version' using errcode = 'P0001';
  end if;
  r := private.absence_decide(p_org, r.id, p_decision, p_comment, v_via, (select auth.uid()),
    v_me, p_ip);
  return jsonb_build_object('status', r.status, 'version', r.version);
end;
$$;

create or replace function public.reassign_absence_request(p_org uuid, p_id uuid, p_approver uuid default null,
  p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.absence_requests;
  v_assign uuid;
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if p_approver is not null and (p_approver = r.employee_id
     or not exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_approver
                    and e.stage in ('onboarding', 'active', 'offboarding'))
     or not private.absence_approver_reachable(p_org, p_approver)) then
    raise exception 'invalid approver' using errcode = '22023';
  end if;
  v_assign := private.absence_assign(p_org, r.id, p_approver, null, 'hr_reassign', 0::smallint);
  perform private.write_audit(p_org, 'absence_request.reassigned', 'absence_request', r.id::text,
    jsonb_build_object('assignmentId', v_assign, 'approverEmployeeId', p_approver, 'via', 'hr_override'), p_ip);
  return v_assign;
end;
$$;

create or replace function public.hr_cancel_absence_request(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.absence_requests;
  v_abs uuid;
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  select * into r from public.absence_requests x where x.organization_id = p_org and x.id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.status not in ('pending', 'approved') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if r.status = 'approved' then
    update public.absences a
       set cancelled_at = now(), cancelled_by = (select auth.uid()), version = a.version + 1,
           updated_by = (select auth.uid())
     where a.organization_id = p_org and a.request_id = r.id and a.cancelled_at is null
    returning a.id into v_abs;
  end if;
  update public.absence_requests x
     set status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()),
         decision_via = case when x.status = 'pending' then 'hr_override' else x.decision_via end,
         version = x.version + 1
   where x.id = r.id
  returning * into r;
  perform private.absence_close_assignment(p_org, r.id);
  perform private.write_audit(p_org, 'absence_request.cancelled', 'absence_request', r.id::text,
    private.absence_request_audit(r) || jsonb_build_object('absenceId', v_abs, 'via', 'hr_override'), p_ip);
end;
$$;

-- HR list (absences:view): filters by status, type, department and approver; at most 500 rows.
create or replace function public.hr_absence_requests(p_org uuid, p_filters jsonb default '{}'::jsonb)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_status text := nullif(p_filters ->> 'status', '');
  v_type uuid;
  v_dept uuid;
  v_approver text := nullif(p_filters ->> 'approver', '');
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'view');
  if v_status is not null and v_status not in ('pending', 'approved', 'rejected', 'withdrawn', 'cancelled') then
    raise exception 'invalid filters' using errcode = '22023';
  end if;
  if private.is_uuid(p_filters ->> 'typeId') then v_type := (p_filters ->> 'typeId')::uuid; end if;
  if private.is_uuid(p_filters ->> 'departmentId') then v_dept := (p_filters ->> 'departmentId')::uuid; end if;
  if v_approver is not null and v_approver <> 'hr' and not private.is_uuid(v_approver) then
    raise exception 'invalid filters' using errcode = '22023';
  end if;
  return jsonb_build_object(
    'hrQueue', (select count(*) from public.absence_request_assignments a
                join public.absence_requests r on r.organization_id = a.organization_id and r.id = a.request_id
                where a.organization_id = p_org and a.ended_at is null and a.approver_employee_id is null
                  and r.status = 'pending'),
    'items', coalesce((select jsonb_agg(x.j order by x.submitted_at desc) from (
      select r.submitted_at, jsonb_build_object('id', r.id, 'employeeId', r.employee_id, 'employeeName', e.full_name,
        'departmentName', d.name, 'typeId', r.type_id, 'typeName', t.name, 'typeKey', t.key, 'kind', r.kind,
        'status', r.status, 'startOn', r.start_on, 'endOn', r.end_on, 'halfDay', r.half_day,
        'hasNotes', r.notes is not null, 'hasProof', r.proof_file_id is not null, 'version', r.version,
        'submittedAt', r.submitted_at, 'decidedAt', r.decided_at, 'decisionVia', r.decision_via,
        'decidedByRecentAccount', r.decided_by_recent_account,
        'hrQueue', a.id is not null and a.approver_employee_id is null,
        'approverEmployeeId', a.approver_employee_id, 'approverName', ap.full_name,
        'escalationLevel', a.escalation_level) as j
      from public.absence_requests r
      join public.employees e on e.organization_id = r.organization_id and e.id = r.employee_id
      join public.absence_types t on t.organization_id = r.organization_id and t.id = r.type_id
      left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
      left join public.absence_request_assignments a on a.organization_id = r.organization_id and a.request_id = r.id
        and a.ended_at is null
      left join public.employees ap on ap.organization_id = a.organization_id and ap.id = a.approver_employee_id
      where r.organization_id = p_org
        and (v_status is null or r.status::text = v_status)
        and (v_type is null or r.type_id = v_type)
        and (v_dept is null or e.department_id = v_dept)
        and (p_filters ->> 'employeeId' is null or r.employee_id::text = p_filters ->> 'employeeId')
        and (v_approver is null
             or (v_approver = 'hr' and a.id is not null and a.approver_employee_id is null)
             or (v_approver <> 'hr' and a.approver_employee_id::text = v_approver))
      order by r.submitted_at desc
      limit 500) x), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Delegations (decision 22)
-- ---------------------------------------------------------------------------
create or replace function public.set_absence_delegation(p_org uuid, p_delegator uuid, p_delegate uuid,
  p_starts_on date, p_ends_on date, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_employee(p_org);
  v_hr boolean := private.absence_writer(p_org);
  v_id uuid;
begin
  if p_delegator is null or not (v_hr or (v_me is not null and v_me = p_delegator)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not v_hr and not private.rate_limit_hit('absdel:set:' || p_delegator, 20, 86400) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  perform private.lock_employee(p_org, p_delegator);
  if p_delegate is null or p_delegate = p_delegator or p_starts_on is null or p_ends_on is null
     or p_ends_on < p_starts_on or p_ends_on - p_starts_on > 180 or p_ends_on < private.org_today(p_org)
     or not exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_delegate
                    and e.stage in ('onboarding', 'active', 'offboarding'))
     or not private.absence_approver_reachable(p_org, p_delegate) then
    raise exception 'invalid delegation' using errcode = '22023';
  end if;
  begin
    insert into public.absence_approval_delegations (organization_id, delegator_employee_id, delegate_employee_id,
      starts_on, ends_on, created_by)
    values (p_org, p_delegator, p_delegate, p_starts_on, p_ends_on, (select auth.uid()))
    returning id into v_id;
  exception when exclusion_violation then
    raise exception 'delegation_overlap' using errcode = 'P0001';
  end;
  perform private.write_portal_audit(p_org, 'absence_delegation.created', 'absence_delegation', v_id::text,
    jsonb_build_object('delegatorEmployeeId', p_delegator, 'delegateEmployeeId', p_delegate, 'startsOn', p_starts_on,
      'endsOn', p_ends_on, 'by', case when v_me = p_delegator then 'delegator' else 'hr' end), p_ip);
  return v_id;
end;
$$;

create or replace function public.end_absence_delegation(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  d public.absence_approval_delegations;
  v_me uuid := private.current_employee(p_org);
begin
  select * into d from public.absence_approval_delegations x where x.organization_id = p_org and x.id = p_id for update;
  if not found or not (private.absence_writer(p_org) or (v_me is not null and v_me = d.delegator_employee_id)) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if d.ended_at is not null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.absence_approval_delegations x set ended_at = now(), ended_by = (select auth.uid()) where x.id = d.id;
  perform private.write_portal_audit(p_org, 'absence_delegation.ended', 'absence_delegation', d.id::text,
    jsonb_build_object('delegatorEmployeeId', d.delegator_employee_id, 'delegateEmployeeId', d.delegate_employee_id), p_ip);
end;
$$;

-- Delegations of the caller (as delegator or delegate), in force or future.
create or replace function public.my_absence_delegations(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_me uuid := private.current_employee(p_org);
begin
  if v_me is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'delegatorEmployeeId', d.delegator_employee_id,
      'delegatorName', a.full_name, 'delegateEmployeeId', d.delegate_employee_id, 'delegateName', b.full_name,
      'startsOn', d.starts_on, 'endsOn', d.ends_on, 'mine', d.delegator_employee_id = v_me) order by d.starts_on)
    from public.absence_approval_delegations d
    join public.employees a on a.organization_id = d.organization_id and a.id = d.delegator_employee_id
    join public.employees b on b.organization_id = d.organization_id and b.id = d.delegate_employee_id
    where d.organization_id = p_org and d.ended_at is null and d.ends_on >= private.org_today(p_org)
      and (d.delegator_employee_id = v_me or d.delegate_employee_id = v_me)), '[]'::jsonb);
end;
$$;

-- Delegate search (only for someone with reports): active employees by name, >= 2 letters,
-- <= 20 rows, 60 searches per hour per user (decision 32).
create or replace function public.portal_delegate_candidates(p_org uuid, p_query text)
returns table (employee_id uuid, full_name text, "position" text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := private.current_employee(p_org);
  v_q text := nullif(trim(p_query), '');
begin
  if v_me is null or not exists (select 1 from public.employees e where e.organization_id = p_org
                                 and e.manager_id = v_me and e.stage <> 'exited') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_q is null or length(v_q) < 2 or length(v_q) > 60 then
    raise exception 'invalid query' using errcode = '22023';
  end if;
  if not private.rate_limit_hit('absdel:search:' || (select auth.uid()), 60, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  return query
  select e.id, e.full_name, e.position
  from public.employees e
  where e.organization_id = p_org and e.id <> v_me and e.stage in ('onboarding', 'active', 'offboarding')
    and e.full_name ilike '%' || replace(replace(replace(v_q, '\', '\\'), '%', '\%'), '_', '\_') || '%'
    and private.absence_approver_reachable(p_org, e.id)
  order by e.full_name
  limit 20;
end;
$$;

-- Direct reports of the linked manager: approved absences and pending requests, without type,
-- at most 62 days.
create or replace function public.my_team_absences(p_org uuid, p_from date, p_to date)
returns table (employee_id uuid, employee_name text, start_on date, end_on date, half_day public.absence_half_day,
  status text)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_me uuid := private.current_employee(p_org);
begin
  if v_me is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  return query
  select e.id, e.full_name, a.start_on, a.end_on, a.half_day, 'approved'::text
  from public.employees e
  join public.absences a on a.organization_id = e.organization_id and a.employee_id = e.id and a.cancelled_at is null
  where e.organization_id = p_org and e.manager_id = v_me and e.stage <> 'exited'
    and a.start_on <= p_to and a.end_on >= p_from
  union all
  select e.id, e.full_name, r.start_on, r.end_on, r.half_day, 'pending'::text
  from public.employees e
  join public.absence_requests r on r.organization_id = e.organization_id and r.employee_id = e.id and r.status = 'pending'
  where e.organization_id = p_org and e.manager_id = v_me and e.stage <> 'exited'
    and r.start_on <= p_to and r.end_on >= p_from
  order by 3, 2;
end;
$$;

-- ---------------------------------------------------------------------------
-- HR writes of B13, redefined (decisions 11 and 14). Same bodies plus the request checks.
-- ---------------------------------------------------------------------------
create or replace function public.create_absence(p_org uuid, p_absence jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absences;
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  v := private.absence_from_json(p_org, p_absence);
  perform private.lock_employee(p_org, v.employee_id);
  if exists (select 1 from public.absence_requests r where r.organization_id = p_org and r.employee_id = v.employee_id
             and r.status = 'pending'
             and daterange(r.start_on, r.end_on, '[]') && daterange(v.start_on, v.end_on, '[]')) then
    raise exception 'request_overlap' using errcode = 'P0001';
  end if;
  begin
    insert into public.absences (organization_id, employee_id, type_id, start_on, end_on, half_day, notes,
      created_by, updated_by)
    values (p_org, v.employee_id, v.type_id, v.start_on, v.end_on, v.half_day, v.notes,
      (select auth.uid()), (select auth.uid()))
    returning * into v;
  exception when exclusion_violation then
    raise exception 'absence_overlap' using errcode = 'P0001';
  end;
  perform private.write_audit(p_org, 'absence.created', 'absence', v.id::text, private.absence_audit(v), p_ip);
  return v.id;
end;
$$;

create or replace function public.update_absence(p_org uuid, p_id uuid, p_absence jsonb, p_version integer,
  p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absences;
  v_new public.absences;
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  select * into v from public.absences a
  where a.organization_id = p_org and a.id = p_id
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.cancelled_at is not null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if p_version is distinct from v.version then
    raise exception 'stale_version' using errcode = 'P0001';
  end if;
  v_new := private.absence_from_json(p_org, p_absence, v.type_id);
  if v_new.employee_id <> v.employee_id then
    raise exception 'employee cannot change' using errcode = '22023';
  end if;
  if exists (select 1 from public.absence_requests r where r.organization_id = p_org and r.employee_id = v.employee_id
             and r.status = 'pending'
             and daterange(r.start_on, r.end_on, '[]') && daterange(v_new.start_on, v_new.end_on, '[]')) then
    raise exception 'request_overlap' using errcode = 'P0001';
  end if;
  begin
    update public.absences a
       set type_id = v_new.type_id, start_on = v_new.start_on, end_on = v_new.end_on,
           half_day = v_new.half_day, notes = v_new.notes, version = a.version + 1,
           updated_by = (select auth.uid())
     where a.organization_id = p_org and a.id = p_id
    returning * into v_new;
  exception when exclusion_violation then
    raise exception 'absence_overlap' using errcode = 'P0001';
  end;
  perform private.write_audit(p_org, 'absence.updated', 'absence', p_id::text,
    jsonb_build_object('before', private.absence_audit(v), 'after', private.absence_audit(v_new)), p_ip);
  return v_new.version;
end;
$$;

-- Cancelling an absence that came from a request also closes the request (decision 11).
create or replace function public.cancel_absence(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absences;
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  update public.absences a
     set cancelled_at = now(), cancelled_by = (select auth.uid()), version = a.version + 1,
         updated_by = (select auth.uid())
   where a.organization_id = p_org and a.id = p_id and a.cancelled_at is null
  returning * into v;
  if not found then
    if exists (select 1 from public.absences a where a.organization_id = p_org and a.id = p_id) then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.request_id is not null then
    update public.absence_requests r
       set status = 'cancelled', cancelled_at = now(), cancelled_by = (select auth.uid()), version = r.version + 1
     where r.organization_id = p_org and r.id = v.request_id and r.status = 'approved';
  end if;
  perform private.write_audit(p_org, 'absence.cancelled', 'absence', p_id::text,
    private.absence_audit(v) || jsonb_build_object('requestId', v.request_id), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Links, mails and cron (service_role only, decision 19)
-- ---------------------------------------------------------------------------
-- Mail with an action link (decision 27): captured quota keeps the row suppressed / quota.
create or replace function private.absence_enqueue_with_link(p_org uuid, p_kind public.email_kind, p_employee uuid,
  p_to text, p_params jsonb, p_link uuid, p_key text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  begin
    perform private.email_enqueue(p_org, p_kind, p_kind::text, null, 'employee', p_employee, p_to, p_params,
      'absence_action_links', p_link, 'absence_action', p_key, true);
  exception when sqlstate 'P0001' then
    insert into public.email_outbox (organization_id, kind, template_key, recipient_type, recipient_id, to_address,
      params, status, last_error_code, idempotency_key)
    values (p_org, p_kind, p_kind::text, 'employee', p_employee, p_to, p_params, 'suppressed', 'quota', p_key)
    on conflict (idempotency_key) do nothing;
  end;
end;
$$;

-- p_items = [{assignmentId, tokenHash, tokenNonce}] (1 to 50), each item on its own.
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
              insert into public.absence_action_links (organization_id, assignment_id, token_nonce, token_hash, expires_at)
              values (a.organization_id, a.id, x ->> 'tokenNonce', x ->> 'tokenHash', now() + interval '7 days')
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

create or replace function public.absence_requests_pending_notifications(p_limit integer default 50)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select a.id
  from public.absence_request_assignments a
  join public.absence_requests r on r.organization_id = a.organization_id and r.id = a.request_id
  where a.notified_at is null and a.ended_at is null and a.approver_employee_id is not null and r.status = 'pending'
  order by a.assigned_at
  limit least(greatest(coalesce(p_limit, 50), 1), 50);
$$;

-- Escalations, reminders and cleanup (decision 23). Per company in its time zone.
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
        select * into v_route from private.absence_route_approver(a.organization_id, a.requester,
          a.approver_employee_id, v_today);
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
          from private.absence_route_approver(a.organization_id, a.requester, a.approver_employee_id, v_today) x;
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
        if v_link.id is not null and v_to is not null then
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

-- Live link status: 'ok' or 'invalid' (unknown, expired, consumed, assignment closed, request not
-- pending, approver gone or without the work mail the link went to).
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
  if p_lock then
    select * into l from public.absence_action_links x where x.token_hash = p_hash for update;
  else
    select * into l from public.absence_action_links x where x.token_hash = p_hash;
  end if;
  if l.id is null or l.consumed_at is not null or l.expires_at <= now() then
    return;
  end if;
  if p_lock then
    select * into a from public.absence_request_assignments x where x.id = l.assignment_id for update;
    select * into r from public.absence_requests x where x.organization_id = a.organization_id and x.id = a.request_id
    for update;
  else
    select * into a from public.absence_request_assignments x where x.id = l.assignment_id;
    select * into r from public.absence_requests x where x.organization_id = a.organization_id and x.id = a.request_id;
  end if;
  -- The approver must still be reachable (T10): not exited, not past an exit date and with the
  -- work mail the link went to. If HR removes that mail, the link dies with it.
  if a.id is null or a.ended_at is not null or r.status <> 'pending' or a.approver_employee_id is null
     or not private.absence_approver_reachable(a.organization_id, a.approver_employee_id)
     or not exists (select 1 from public.employees e where e.organization_id = a.organization_id
                    and e.id = a.approver_employee_id and e.work_email is not null) then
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

create or replace function private.ab_ip_bucket(p_action text, p_ip inet)
returns text
language sql immutable set search_path = ''
as $$
  select 'ab:' || p_action || ':ip:'
    || coalesce(encode(extensions.digest(
         case when family(p_ip) = 6 and not (p_ip <<= '::ffff:0.0.0.0/96'::inet)
              then host(network(set_masklen(p_ip, 64))) || '/64'
              else host(p_ip) end, 'sha256'), 'hex'), 'unknown');
$$;

-- Public page (decision 18): summary without notes, team only on the requested dates (<= 10,
-- no type), and the requester's balance inputs.
create or replace function public.absence_action_resolve(p_token_hash text, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v record;
  r public.absence_requests;
  v_org jsonb;
begin
  if not private.rate_limit_hit(private.ab_ip_bucket('resolve', p_ip), 60, 600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' and not private.rate_limit_hit('ab:resolve:tok:' || p_token_hash, 30, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  select * into v from private.absence_link_live(p_token_hash, false);
  if v.link_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  select * into r from public.absence_requests x where x.organization_id = v.organization_id and x.id = v.request_id;
  select jsonb_build_object('displayName', coalesce(o.display_name, o.name), 'logoPath', o.logo_path,
           'locale', o.default_locale, 'timezone', o.timezone)
    into v_org
  from public.organizations o where o.id = v.organization_id;
  return jsonb_build_object('status', 'ok', 'org', v_org,
    'today', private.org_today(v.organization_id),
    'request', (select jsonb_build_object('employeeId', e.id, 'employeeName', e.full_name, 'position', e.position,
        'kind', r.kind, 'typeName', case when r.kind = 'request' then t.name end,
        'typeKey', case when r.kind = 'request' then t.key end,
        'countsAgainstBalance', t.counts_against_balance and r.kind = 'request',
        'minRequestDays', case when r.kind = 'request' then t.min_request_days end,
        'startOn', r.start_on, 'endOn', r.end_on, 'halfDay', r.half_day, 'hasNotes', r.notes is not null,
        'hasProof', r.proof_file_id is not null)
      from public.employees e
      join public.absence_types t on t.organization_id = r.organization_id and t.id = r.type_id
      where e.organization_id = r.organization_id and e.id = r.employee_id),
    'onBehalfOfName', (select ob.full_name from public.absence_request_assignments a
                       join public.employees ob on ob.organization_id = a.organization_id
                         and ob.id = a.on_behalf_of_employee_id
                       where a.id = v.assignment_id),
    'team', private.absence_team_around(v.organization_id, r, v.approver, 0, 10),
    'vacationWarnings', coalesce((select s.vacation_warnings from public.absence_request_settings s
                                  where s.organization_id = v.organization_id), true),
    'expiresAt', (select l.expires_at from public.absence_action_links l where l.id = v.link_id));
end;
$$;

-- The requester's balance inputs for the public page (service_role only; same shape as
-- vacation_balance_inputs). Only through a live link.
create or replace function public.absence_action_balance_inputs(p_token_hash text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v record;
begin
  select * into v from private.absence_link_live(p_token_hash, false);
  if v.link_id is null then
    return null;
  end if;
  return private.balance_inputs_for(v.organization_id,
    (select r.employee_id from public.absence_requests r where r.organization_id = v.organization_id
     and r.id = v.request_id));
end;
$$;

create or replace function public.absence_action_decide(p_token_hash text, p_decision text, p_comment text,
  p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v record;
  r public.absence_requests;
begin
  if not private.rate_limit_hit(private.ab_ip_bucket('decide', p_ip), 20, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' and not private.rate_limit_hit('ab:decide:tok:' || p_token_hash, 10, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  select * into v from private.absence_link_live(p_token_hash, true);
  if v.link_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if p_decision not in ('approve', 'reject') then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  if length(nullif(trim(p_comment), '')) > 500 or (p_decision = 'reject' and nullif(trim(p_comment), '') is null) then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  begin
    r := private.absence_decide(v.organization_id, v.request_id, p_decision, p_comment, 'email', null, v.approver, p_ip);
  exception when sqlstate 'P0001' then
    -- absence_overlap / self_approval: the request stays pending, the link stays alive.
    return jsonb_build_object('status', 'conflict', 'code', sqlerrm);
  end;
  update public.absence_action_links l set consumed_at = now() where l.id = v.link_id;
  return jsonb_build_object('status', 'ok', 'decision', r.status);
end;
$$;

-- Worker variables for the five B14 kinds: never notes; the type only for a 'request'.
create or replace function public.absence_request_render_vars(p_outbox_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.email_outbox;
  r public.absence_requests;
  a public.absence_request_assignments;
begin
  select * into o from public.email_outbox x where x.id = p_outbox_id;
  if not found or not private.is_uuid(o.params ->> 'requestId') then
    return '{}'::jsonb;
  end if;
  select * into r from public.absence_requests x
  where x.organization_id = o.organization_id and x.id = (o.params ->> 'requestId')::uuid;
  if not found then
    return '{}'::jsonb;
  end if;
  if private.is_uuid(o.params ->> 'assignmentId') then
    select * into a from public.absence_request_assignments x
    where x.organization_id = o.organization_id and x.id = (o.params ->> 'assignmentId')::uuid;
  end if;
  return (select jsonb_build_object('requesterName', e.full_name, 'requesterFirstName', e.first_name,
      'kind', r.kind, 'typeName', case when r.kind = 'request' then t.name end,
      'typeKey', case when r.kind = 'request' then t.key end,
      'startOn', r.start_on, 'endOn', r.end_on, 'halfDay', r.half_day, 'status', r.status,
      'decisionComment', case when o.kind = 'absence_request_decided' then r.decision_comment end,
      'deciderName', case when o.kind = 'absence_request_decided' then de.full_name end,
      'hrQueue', a.id is not null and a.approver_employee_id is null,
      'onBehalfOfName', (select x.full_name from public.employees x where x.organization_id = o.organization_id
                         and x.id = a.on_behalf_of_employee_id))
    from public.employees e
    join public.absence_types t on t.organization_id = r.organization_id and t.id = r.type_id
    left join public.employees de on de.organization_id = r.organization_id and de.id = r.decided_by_employee
    where e.organization_id = r.organization_id and e.id = r.employee_id);
end;
$$;


-- ---------------------------------------------------------------------------
-- email_render_context: same body as 20270101000100_employee_portal.sql plus the approval link.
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
  v_sig jsonb;
  v_otp jsonb;
  sl public.signature_links;
  sr public.document_recipients;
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
  elsif o.link_table = 'signature_links' then
    -- B6: the link only while it can still be used for what the mail says.
    select * into sl from public.signature_links x where x.id = o.link_id and x.organization_id = o.organization_id;
    if sl.id is not null then
      select * into sr from public.document_recipients x where x.organization_id = sl.organization_id and x.id = sl.recipient_id;
    end if;
    if sl.id is not null and sr.id is not null and sl.revoked_at is null then
      if o.kind in ('signature_request', 'signature_reminder') and sr.status = 'pending' and sl.expires_at > now() then
        v_link := jsonb_build_object('purpose', o.link_purpose, 'nonce', sl.token_nonce, 'expiresAt', sl.expires_at);
      elsif o.kind = 'signature_otp' and sr.status = 'pending' and sl.expires_at > now()
            and sl.otp_nonce is not null and sl.otp_expires_at > now()
            and (o.params ->> 'n') = sl.otp_sent_count::text then
        -- Only the code that is still the live one; an older request is never mailed.
        v_link := jsonb_build_object('purpose', o.link_purpose, 'nonce', sl.token_nonce, 'expiresAt', sl.expires_at);
        v_otp := jsonb_build_object('nonce', sl.otp_nonce, 'expiresAt', sl.otp_expires_at);
      elsif o.kind = 'signature_receipt' and sr.status = 'signed' and sr.signed_at > now() - interval '30 days' then
        v_link := jsonb_build_object('purpose', o.link_purpose, 'nonce', sl.token_nonce, 'expiresAt',
          sr.signed_at + interval '30 days');
      end if;
      select jsonb_build_object('documentName', d.name, 'dueDate', d.due_date, 'expiresAt', sl.expires_at,
               'documentSha256', sl.document_sha256, 'signedAt', sr.signed_at, 'message', d.message)
        into v_sig
      from public.documents d where d.organization_id = sr.organization_id and d.id = sr.document_id;
      o.params := o.params || coalesce(v_sig, '{}'::jsonb);
    end if;
  elsif o.link_table = 'onboarding_buddy_links' then
    -- B13: the kit link only while the assignment is live and the link has not expired.
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', l.token_nonce, 'expiresAt', l.expires_at)
      into v_link
    from public.onboarding_buddy_links l
    join public.onboarding_buddies b on b.organization_id = l.organization_id and b.id = l.buddy_id
    join public.employees be on be.organization_id = b.organization_id and be.id = b.buddy_employee_id
    where l.id = o.link_id and l.organization_id = o.organization_id and b.ended_at is null and l.expires_at > now()
      and be.stage <> 'exited';
  elsif o.link_table = 'portal_invitations' then
    -- B14: the portal invitation only while it is pending, not expired and the record not exited.
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', pi.token_nonce, 'expiresAt', pi.expires_at)
      into v_link
    from public.portal_invitations pi
    join public.employees pe on pe.organization_id = pi.organization_id and pe.id = pi.employee_id
    where pi.id = o.link_id and pi.organization_id = o.organization_id and pi.accepted_at is null
      and pi.revoked_at is null and pi.expires_at > now() and pe.stage <> 'exited';
  elsif o.link_table = 'absence_action_links' then
    -- B14 part B: the approval link only while it can still decide (decision 18).
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', al.token_nonce, 'expiresAt', al.expires_at)
      into v_link
    from public.absence_action_links al
    join public.absence_request_assignments aa on aa.organization_id = al.organization_id and aa.id = al.assignment_id
    join public.absence_requests ar on ar.organization_id = aa.organization_id and ar.id = aa.request_id
    where al.id = o.link_id and al.organization_id = o.organization_id and al.consumed_at is null
      and al.expires_at > now() and aa.ended_at is null and ar.status = 'pending';
  end if;

  -- B13: buddy mails print the new hire, the leader, the buddy's pending steps and the kit.
  if o.kind in ('buddy_assigned', 'buddy_reminder') and private.is_uuid(o.params ->> 'buddyId') then
    o.params := o.params || coalesce(private.buddy_mail_context(o.organization_id, (o.params ->> 'buddyId')::uuid,
      o.kind = 'buddy_assigned'), '{}'::jsonb);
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
    'template', v_template, 'hasLink', o.link_table is not null, 'link', v_link, 'lead', v_lead,
    'otp', v_otp);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.absence_request_settings, public.absence_requests, public.absence_request_assignments,
  public.absence_action_links, public.absence_approval_delegations
  from public, anon, authenticated, service_role;
grant select on public.absence_request_settings, public.absence_requests, public.absence_request_assignments,
  public.absence_approval_delegations
  to authenticated, service_role;
-- absence_action_links: no grant at all (hashes and nonces); only definer functions read it.

alter table public.absence_request_settings enable row level security;
alter table public.absence_request_settings force row level security;
alter table public.absence_requests enable row level security;
alter table public.absence_requests force row level security;
alter table public.absence_request_assignments enable row level security;
alter table public.absence_request_assignments force row level security;
alter table public.absence_action_links enable row level security;
alter table public.absence_action_links force row level security;
alter table public.absence_approval_delegations enable row level security;
alter table public.absence_approval_delegations force row level security;

create policy absence_request_settings_select on public.absence_request_settings for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view')));
create policy absence_requests_select on public.absence_requests for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view')));
create policy absence_request_assignments_select on public.absence_request_assignments for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view')));
create policy absence_approval_delegations_select on public.absence_approval_delegations for select to authenticated
  using ((select private.can_access(organization_id, 'absences', 'view')));

revoke all on function
  private.absence_request_days(uuid, uuid, date, date, public.absence_half_day),
  private.add_business_days(uuid, date, integer),
  private.employee_account_email(uuid, uuid),
  private.absence_approver_reachable(uuid, uuid),
  private.absence_route_approver(uuid, uuid, uuid, date),
  private.absence_request_audit(public.absence_requests),
  private.absence_assign(uuid, uuid, uuid, uuid, public.absence_assignment_reason, smallint),
  private.absence_close_assignment(uuid, uuid),
  private.absence_route_and_assign(uuid, uuid, uuid),
  private.absence_notify_employee(uuid, uuid, public.email_kind, jsonb, text),
  private.absence_writer(uuid),
  private.absence_request_validate(uuid, uuid, jsonb, uuid),
  private.absence_request_limits(uuid, uuid, boolean),
  private.absence_decide(uuid, uuid, text, text, public.absence_decision_via, uuid, uuid, inet),
  private.can_read_balance_of(uuid, uuid),
  private.balance_inputs_for(uuid, uuid),
  private.portal_request_rows(uuid, uuid, integer),
  private.absence_team_around(uuid, public.absence_requests, uuid, integer, integer),
  private.absence_enqueue_with_link(uuid, public.email_kind, uuid, text, jsonb, uuid, text),
  private.absence_link_live(text, boolean),
  private.ab_ip_bucket(text, inet)
  from public, anon, authenticated, service_role;

revoke all on function
  public.save_absence_request_settings(uuid, jsonb, inet),
  public.vacation_balance_inputs(uuid, uuid, integer),
  public.portal_absence_overview(uuid, integer),
  public.submit_absence_request(uuid, jsonb, inet),
  public.update_absence_request(uuid, uuid, jsonb, integer, inet),
  public.withdraw_absence_request(uuid, uuid, inet),
  public.cancel_approved_absence_request(uuid, uuid, inet),
  public.attach_absence_request_proof(uuid, uuid, jsonb, text, inet),
  public.list_my_absence_approvals(uuid),
  public.absence_request_context(uuid, uuid),
  public.decide_absence_request(uuid, uuid, text, text, integer, inet),
  public.reassign_absence_request(uuid, uuid, uuid, inet),
  public.hr_cancel_absence_request(uuid, uuid, inet),
  public.hr_absence_requests(uuid, jsonb),
  public.set_absence_delegation(uuid, uuid, uuid, date, date, inet),
  public.end_absence_delegation(uuid, uuid, inet),
  public.my_absence_delegations(uuid),
  public.portal_delegate_candidates(uuid, text),
  public.my_team_absences(uuid, date, date)
  from public, anon, service_role;
grant execute on function
  public.save_absence_request_settings(uuid, jsonb, inet),
  public.vacation_balance_inputs(uuid, uuid, integer),
  public.portal_absence_overview(uuid, integer),
  public.submit_absence_request(uuid, jsonb, inet),
  public.update_absence_request(uuid, uuid, jsonb, integer, inet),
  public.withdraw_absence_request(uuid, uuid, inet),
  public.cancel_approved_absence_request(uuid, uuid, inet),
  public.attach_absence_request_proof(uuid, uuid, jsonb, text, inet),
  public.list_my_absence_approvals(uuid),
  public.absence_request_context(uuid, uuid),
  public.decide_absence_request(uuid, uuid, text, text, integer, inet),
  public.reassign_absence_request(uuid, uuid, uuid, inet),
  public.hr_cancel_absence_request(uuid, uuid, inet),
  public.hr_absence_requests(uuid, jsonb),
  public.set_absence_delegation(uuid, uuid, uuid, date, date, inet),
  public.end_absence_delegation(uuid, uuid, inet),
  public.my_absence_delegations(uuid),
  public.portal_delegate_candidates(uuid, text),
  public.my_team_absences(uuid, date, date)
  to authenticated;

revoke all on function
  public.absence_assignment_notify(jsonb, inet),
  public.absence_requests_pending_notifications(integer),
  public.run_absence_request_jobs(timestamptz),
  public.absence_action_resolve(text, inet),
  public.absence_action_balance_inputs(text),
  public.absence_action_decide(text, text, text, inet),
  public.absence_request_render_vars(uuid)
  from public, anon, authenticated;
grant execute on function
  public.absence_assignment_notify(jsonb, inet),
  public.absence_requests_pending_notifications(integer),
  public.run_absence_request_jobs(timestamptz),
  public.absence_action_resolve(text, inet),
  public.absence_action_balance_inputs(text),
  public.absence_action_decide(text, text, text, inet),
  public.absence_request_render_vars(uuid)
  to service_role;

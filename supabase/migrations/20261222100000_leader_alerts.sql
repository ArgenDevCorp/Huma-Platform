-- B13 part C: leader alerts (docs/plan/B13-personas.md, decisions 11 to 16).
--
-- Per-company milestones (first month, three months, work anniversary, birthday, end of the
-- probation period) mailed to the work address of the employee's manager (`manager_id`), with
-- a suggested feedback message. The cron calls `run_leader_alerts` every 15 minutes; it follows
-- the pattern of `email_run_automations` (organization timezone, local send hour) without
-- replacing it, and enqueues through the B4 outbox with kind `automation` and template key
-- `leader_<milestone>`, so no existing enum, function or view is redefined here.
--
-- Idempotency: `leader_alert_log` keeps one row per (employee, milestone, milestone date) and the
-- outbox key is `leader:<milestone>:<employee>:<milestone date>` (the milestone date, not the
-- send date, so changing `lead_days` never duplicates). A manager change after the send does
-- not resend. "Mark as done" (decision 16) is left out of v1: there is no user-employee link
-- and the leader is usually not a platform user; `done_at` / `done_by` stay for later.

create type public.leader_milestone as enum ('first_month', 'three_months', 'work_anniversary',
  'birthday', 'probation_end');

-- ---------------------------------------------------------------------------
-- Probation period (decision 14): a reminder aid, not a legal computation.
-- ---------------------------------------------------------------------------
alter table public.organizations
  add column probation_months smallint not null default 6
    constraint organizations_probation_months_range check (probation_months between 0 and 12);
alter table public.employees add column probation_end_on date;

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
-- No row = disabled (everything off by default).
create table public.leader_alert_settings (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  milestone public.leader_milestone not null,
  enabled boolean not null default false,
  lead_days smallint not null default 0 check (lead_days between 0 and 30),
  send_hour_local smallint not null default 9 check (send_hour_local between 0 and 23),
  -- null = the built-in suggested message (es/en by the organization language)
  template_id uuid,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (organization_id, milestone),
  foreign key (organization_id, template_id) references public.email_templates (organization_id, id)
    on delete set null (template_id)
);
create index leader_alert_settings_template_idx on public.leader_alert_settings (organization_id, template_id);
create index leader_alert_settings_updated_by_idx on public.leader_alert_settings (updated_by);

create table public.leader_alert_log (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  manager_employee_id uuid,
  milestone public.leader_milestone not null,
  milestone_on date not null,
  outbox_id uuid references public.email_outbox (id) on delete set null,
  sent_at timestamptz not null default now(),
  done_at timestamptz,
  done_by uuid references auth.users (id) on delete set null,
  constraint leader_alert_log_once unique (organization_id, employee_id, milestone, milestone_on),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, manager_employee_id) references public.employees (organization_id, id)
    on delete set null (manager_employee_id)
);
create index leader_alert_log_org_sent_idx on public.leader_alert_log (organization_id, sent_at desc);
create index leader_alert_log_manager_idx on public.leader_alert_log (organization_id, manager_employee_id);
create index leader_alert_log_outbox_idx on public.leader_alert_log (outbox_id);
create index leader_alert_log_done_by_idx on public.leader_alert_log (done_by);

create trigger leader_alert_settings_updated_at before update on public.leader_alert_settings
  for each row execute function private.set_updated_at();

-- Rows never move between organizations.
create or replace function private.leader_alerts_same_org()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.organization_id <> old.organization_id then
    raise exception 'organization cannot change' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger leader_alert_settings_same_org before update on public.leader_alert_settings
  for each row execute function private.leader_alerts_same_org();
create trigger leader_alert_log_same_org before update on public.leader_alert_log
  for each row execute function private.leader_alerts_same_org();

-- ---------------------------------------------------------------------------
-- Milestone date of one employee within [p_from, p_to], or null.
-- Birthdays and anniversaries use the same Feb-29 criterion as private.email_same_day.
-- ---------------------------------------------------------------------------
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
  end case;
  if v is null or v < p_from or v > p_to then
    return null;
  end if;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Settings (owner/admin, like the B4 automations)
-- ---------------------------------------------------------------------------
create or replace function public.save_leader_alert_setting(
  p_org uuid,
  p_milestone public.leader_milestone,
  p_patch jsonb,
  p_ip inet default null
)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_template uuid;
  v_n numeric;
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_milestone is null or p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or p_patch = '{}'::jsonb
     or exists (select 1 from jsonb_object_keys(p_patch) k
                where k not in ('enabled', 'leadDays', 'sendHourLocal', 'templateId')) then
    raise exception 'invalid patch' using errcode = '22023';
  end if;
  if p_patch ? 'enabled' and jsonb_typeof(p_patch -> 'enabled') <> 'boolean' then
    raise exception 'invalid patch' using errcode = '22023';
  end if;
  if p_patch ? 'leadDays' then
    if jsonb_typeof(p_patch -> 'leadDays') <> 'number' then
      raise exception 'invalid patch' using errcode = '22023';
    end if;
    v_n := (p_patch ->> 'leadDays')::numeric;
    if v_n <> trunc(v_n) or v_n not between 0 and 30 then
      raise exception 'invalid patch' using errcode = '22023';
    end if;
  end if;
  if p_patch ? 'sendHourLocal' then
    if jsonb_typeof(p_patch -> 'sendHourLocal') <> 'number' then
      raise exception 'invalid patch' using errcode = '22023';
    end if;
    v_n := (p_patch ->> 'sendHourLocal')::numeric;
    if v_n <> trunc(v_n) or v_n not between 0 and 23 then
      raise exception 'invalid patch' using errcode = '22023';
    end if;
  end if;
  if p_patch ? 'templateId' and jsonb_typeof(p_patch -> 'templateId') <> 'null' then
    if jsonb_typeof(p_patch -> 'templateId') <> 'string' or not private.is_uuid(p_patch ->> 'templateId') then
      raise exception 'invalid patch' using errcode = '22023';
    end if;
    v_template := (p_patch ->> 'templateId')::uuid;
    if not exists (select 1 from public.email_templates t
                   where t.organization_id = p_org and t.id = v_template and t.archived_at is null) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  end if;

  perform 1 from public.leader_alert_settings s
  where s.organization_id = p_org and s.milestone = p_milestone for update;
  if not found then
    insert into public.leader_alert_settings (organization_id, milestone, enabled, lead_days, send_hour_local,
      template_id, updated_by)
    values (p_org, p_milestone, coalesce((p_patch ->> 'enabled')::boolean, false),
      coalesce((p_patch ->> 'leadDays')::smallint, 0), coalesce((p_patch ->> 'sendHourLocal')::smallint, 9),
      v_template, (select auth.uid()));
  else
    update public.leader_alert_settings set
      enabled = case when p_patch ? 'enabled' then (p_patch ->> 'enabled')::boolean else enabled end,
      lead_days = case when p_patch ? 'leadDays' then (p_patch ->> 'leadDays')::smallint else lead_days end,
      send_hour_local = case when p_patch ? 'sendHourLocal' then (p_patch ->> 'sendHourLocal')::smallint
                             else send_hour_local end,
      template_id = case when p_patch ? 'templateId' then v_template else template_id end,
      updated_by = (select auth.uid())
    where organization_id = p_org and milestone = p_milestone;
  end if;
  perform private.write_audit(p_org, 'leader_alert.setting_saved', 'leader_alert_setting', p_milestone::text,
    p_patch, p_ip);
end;
$$;

create or replace function public.set_org_probation_months(p_org uuid, p_months integer, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old smallint;
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_months is null or p_months not between 0 and 12 then
    raise exception 'invalid probation months' using errcode = '22023';
  end if;
  select o.probation_months into v_old from public.organizations o where o.id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_old = p_months then
    return;
  end if;
  update public.organizations set probation_months = p_months where id = p_org;
  perform private.write_audit(p_org, 'organization.probation_months_updated', 'organization', p_org::text,
    jsonb_build_object('from', v_old, 'to', p_months), p_ip);
end;
$$;

-- Optional per-employee end of probation (overrides the company months). Same permission as
-- update_employee (records or payroll edit).
create or replace function public.set_employee_probation_end(
  p_org uuid,
  p_employee uuid,
  p_date date,
  p_ip inet default null
)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old date;
  v_hire date;
begin
  perform private.require_access(p_org, array['records', 'payroll']::public.app_module[], 'edit');
  select e.probation_end_on, e.hire_date into v_old, v_hire
  from public.employees e where e.organization_id = p_org and e.id = p_employee for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_date is not null and (p_date < date '2000-01-01' or p_date > date '2100-12-31'
                             or (v_hire is not null and p_date < v_hire)) then
    raise exception 'invalid probation end' using errcode = '22023';
  end if;
  if v_old is not distinct from p_date then
    return;
  end if;
  update public.employees set probation_end_on = p_date where organization_id = p_org and id = p_employee;
  perform private.write_audit(p_org, 'employee.probation_end_updated', 'employee', p_employee::text,
    jsonb_build_object('from', v_old, 'to', p_date), p_ip);
end;
$$;

-- Settings screen counters (owner/admin): active people whose manager is missing, exited or has
-- no work address, i.e. who would never produce an alert.
create or replace function public.leader_alert_summary(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'withoutLeaderMail', (
      select count(*) from public.employees e
      left join public.employees m on m.organization_id = e.organization_id and m.id = e.manager_id
      where e.organization_id = p_org and e.stage <> 'exited'
        and (m.id is null or m.stage = 'exited' or m.work_email is null)),
    'active', (select count(*) from public.employees e where e.organization_id = p_org and e.stage <> 'exited'));
end;
$$;

-- ---------------------------------------------------------------------------
-- Cron (service role). Returns how many mails were enqueued.
-- ---------------------------------------------------------------------------
create or replace function public.run_leader_alerts(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  s record;
  r record;
  v_now timestamptz := coalesce(p_now, now());
  v_today date;
  v_until date;
  v_template uuid;
  v_log uuid;
  v_outbox uuid;
  v_count integer := 0;
begin
  for s in
    select ls.*, g.timezone, g.probation_months
    from public.leader_alert_settings ls
    join public.organizations g on g.id = ls.organization_id
    where ls.enabled
      and extract(hour from v_now at time zone g.timezone) = ls.send_hour_local
  loop
    v_today := (v_now at time zone s.timezone)::date;
    v_until := v_today + s.lead_days;
    -- An archived template falls back to the built-in suggested message.
    select t.id into v_template from public.email_templates t
    where t.organization_id = s.organization_id and t.id = s.template_id and t.archived_at is null;

    for r in
      select x.id, x.manager_id, x.work_email, x.milestone_on
      from (
        select e.id, e.manager_id, m.work_email::text as work_email,
               private.leader_milestone_on(s.milestone, e.hire_date, e.birth_date, e.contract_type,
                 e.probation_end_on, s.probation_months, v_today, v_until) as milestone_on
        from public.employees e
        join public.employees m on m.organization_id = e.organization_id and m.id = e.manager_id
        where e.organization_id = s.organization_id and e.stage <> 'exited'
          and m.stage <> 'exited' and m.work_email is not null
      ) x
      where x.milestone_on is not null
      order by x.milestone_on, x.id
    loop
      insert into public.leader_alert_log (organization_id, employee_id, manager_employee_id, milestone, milestone_on, sent_at)
      values (s.organization_id, r.id, r.manager_id, s.milestone, r.milestone_on, v_now)
      on conflict on constraint leader_alert_log_once do nothing
      returning id into v_log;
      continue when v_log is null;

      v_outbox := private.email_enqueue_auto(s.organization_id, 'automation', 'leader_' || s.milestone::text,
        v_template, 'employee', r.manager_id, r.work_email,
        jsonb_build_object('leaderAlert', true, 'logId', v_log, 'milestone', s.milestone,
          'employeeId', r.id, 'milestoneOn', r.milestone_on),
        'leader:' || s.milestone::text || ':' || r.id || ':' || r.milestone_on);
      update public.leader_alert_log set outbox_id = v_outbox where id = v_log;
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end;
$$;

-- Variables of a leader alert for the mail worker (service role), merged into
-- email_render_context by src/server/email/queue.ts. Only names, the milestone and its date:
-- never the birth date, age or anything sensitive.
create or replace function public.leader_alert_render_vars(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v jsonb;
begin
  select jsonb_build_object(
           'milestone', l.milestone,
           'variables', jsonb_build_object(
             'colaborador', e.first_name,
             'apellido_colaborador', e.last_name,
             'puesto_colaborador', e.position,
             'hito_fecha', to_char(l.milestone_on, 'YYYY-MM-DD'),
             'anios', case when l.milestone = 'work_anniversary' and e.hire_date is not null
                           then (extract(year from l.milestone_on) - extract(year from e.hire_date))::int::text end))
    into v
  from public.email_outbox o
  join public.leader_alert_log l on l.organization_id = o.organization_id and l.outbox_id = o.id
  join public.employees e on e.organization_id = l.organization_id and e.id = l.employee_id
  where o.id = p_id and o.kind = 'automation' and o.template_key like 'leader\_%';
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.leader_alert_settings, public.leader_alert_log
  from public, anon, authenticated, service_role;
grant select on public.leader_alert_settings, public.leader_alert_log to authenticated, service_role;

revoke all on function
  private.leader_alerts_same_org(),
  private.leader_milestone_on(public.leader_milestone, date, date, public.contract_type, date, smallint, date, date)
  from public, anon, authenticated, service_role;

revoke all on function
  public.save_leader_alert_setting(uuid, public.leader_milestone, jsonb, inet),
  public.set_org_probation_months(uuid, integer, inet),
  public.set_employee_probation_end(uuid, uuid, date, inet),
  public.leader_alert_summary(uuid)
  from public, anon, service_role;
grant execute on function
  public.save_leader_alert_setting(uuid, public.leader_milestone, jsonb, inet),
  public.set_org_probation_months(uuid, integer, inet),
  public.set_employee_probation_end(uuid, uuid, date, inet),
  public.leader_alert_summary(uuid)
  to authenticated;

revoke all on function
  public.run_leader_alerts(timestamptz),
  public.leader_alert_render_vars(uuid)
  from public, anon, authenticated;
grant execute on function
  public.run_leader_alerts(timestamptz),
  public.leader_alert_render_vars(uuid)
  to service_role;

alter table public.leader_alert_settings enable row level security;
alter table public.leader_alert_settings force row level security;
alter table public.leader_alert_log enable row level security;
alter table public.leader_alert_log force row level security;

create policy leader_alert_settings_select on public.leader_alert_settings for select to authenticated
  using ((select private.has_role(organization_id, array['owner', 'admin']::public.member_role[])));
create policy leader_alert_log_select on public.leader_alert_log for select to authenticated
  using ((select private.has_role(organization_id, array['owner', 'admin']::public.member_role[])));

-- Onboarding tasks of the "Líder de área" go to the hire's direct manager (user decision,
-- 2026-12-11; docs/modules/onboarding.md, section "Responsables de las tareas").
--
-- A step whose area is the leader label ("Líder de área", also without accents, or "Team lead" of
-- the English default template; the whole text, case-insensitively, never one of its `, ; /`
-- parts) belongs to the hire's direct manager (employees.manager_id), with `via` "manager". The
-- order of 20270202000100 stays: referente, picked person, typed person (none), then this rule,
-- then the area. The rule wins over a department that happens to be named like the label: the
-- task is never routed to an area. A hire without manager leaves the task with no portal owner
-- (nobody sees or completes it) until HR sets one; the onboarding editor warns about it.
--
-- Redefined here: private.onboarding_state_steps (new `via`), private.onboarding_task_mine (the
-- manager case), private.onboarding_task_assigned_notify (the mail also goes to the manager) and
-- public.onboarding_task_mail_context (renders the manager's steps). Listing and completion in
-- the portal use onboarding_task_mine, so they follow without changes.
--
-- Mail: the manager gets the same `onboarding_task_assigned` mail as a picked person (automation
-- off by default; only with live portal access). When HR sets or changes the manager of a hire in
-- onboarding, or a hire with manager enters onboarding, the manager is mailed the pending leader
-- steps (trigger on employees). The manager must be active or onboarding.

-- Whether a free-text area is the leader label (mirror: src/lib/onboarding-model.ts isLeaderArea).
create or replace function private.onboarding_is_leader_area(p_area text)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(lower(regexp_replace(btrim(p_area), '\s+', ' ', 'g'))
    in ('líder de área', 'lider de area', 'líder de area', 'lider de área', 'team lead'), false);
$$;

create or replace function private.onboarding_state_steps(p_state jsonb)
returns table (step_id bigint, title text, due date, done boolean, hidden boolean, phase_title text,
  via text, person_id uuid, area text)
language sql stable set search_path = ''
as $$
  select (s ->> 'id')::bigint,
    left(coalesce(nullif(trim(case when jsonb_typeof(s -> 'title') = 'string' then s ->> 'title' end), ''), '-'), 200),
    private.buddy_safe_date(case when jsonb_typeof(s -> 'due') = 'string' then s ->> 'due' end),
    coalesce(s -> 'done' = 'true'::jsonb, false),
    coalesce(jsonb_typeof(ph) = 'object' and jsonb_typeof(p_state -> 'hiddenPhaseIds') = 'array'
             and p_state -> 'hiddenPhaseIds' @> jsonb_build_array(ph -> 'id'), false)
    or coalesce(jsonb_typeof(p_state -> 'hiddenStepIds') = 'array'
                and p_state -> 'hiddenStepIds' @> jsonb_build_array(s -> 'id'), false),
    left(coalesce(nullif(trim(case when jsonb_typeof(ph -> 'title') = 'string' then ph ->> 'title' end), ''), ''), 120),
    case when s -> 'assignee' = '"buddy"'::jsonb then 'buddy'
         when jsonb_typeof(s -> 'personId') = 'string' and private.is_uuid(s ->> 'personId') then 'person'
         when jsonb_typeof(s -> 'person') = 'string' and nullif(trim(s ->> 'person'), '') is not null
           then null
         when private.onboarding_is_leader_area(case when jsonb_typeof(s -> 'area') = 'string' then s ->> 'area' end)
           then 'manager'
         when nullif(trim(case when jsonb_typeof(s -> 'area') = 'string' then s ->> 'area' end), '') is not null
           then 'area'
    end,
    case when s -> 'assignee' is distinct from '"buddy"'::jsonb and jsonb_typeof(s -> 'personId') = 'string'
              and private.is_uuid(s ->> 'personId') then (s ->> 'personId')::uuid end,
    left(nullif(trim(case when jsonb_typeof(s -> 'area') = 'string' then s ->> 'area' end), ''), 100)
  from jsonb_array_elements(
    case when jsonb_typeof(p_state) = 'object' and jsonb_typeof(p_state -> 'phases') = 'array'
         then p_state -> 'phases' else '[]'::jsonb end) ph
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(ph) = 'object' and jsonb_typeof(ph -> 'steps') = 'array' then ph -> 'steps' else '[]'::jsonb end) s
  where jsonb_typeof(s) = 'object' and jsonb_typeof(s -> 'id') = 'number'
    and (s ->> 'id') ~ '^[0-9]{1,15}$';
$$;

-- The hire's direct manager, when active or onboarding (null otherwise: a manager on their way out
-- (offboarding), not yet hired (upcoming_hire) or exited does not get the leader steps).
create or replace function private.onboarding_hire_manager(p_org uuid, p_hire uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select m.id from public.employees h
  join public.employees m on m.organization_id = h.organization_id and m.id = h.manager_id
  where h.organization_id = p_org and h.id = p_hire and m.stage in ('active', 'onboarding');
$$;

create or replace function private.onboarding_task_mine(p_org uuid, p_hire uuid, p_via text,
  p_person uuid, p_area text, p_emp uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_emp is not null and coalesce(case p_via
    when 'buddy' then exists (
      select 1 from public.onboarding_buddies b
      where b.organization_id = p_org and b.employee_id = p_hire and b.ended_at is null
        and b.buddy_employee_id = p_emp)
    when 'person' then p_person = p_emp
    when 'manager' then p_emp <> p_hire and private.onboarding_hire_manager(p_org, p_hire) = p_emp
    when 'area' then p_emp <> p_hire and exists (
      select 1 from public.employees e
      join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
      where e.organization_id = p_org and e.id = p_emp
        and e.stage in ('active', 'onboarding', 'offboarding')
        and private.onboarding_area_matches(p_area, d.name))
    else false end, false);
$$;

-- Enqueues one assignment mail (automation on, hire in onboarding and recipient with live portal
-- access are checked by the callers / here). Never raises: the mail never blocks HR's save.
create or replace function private.onboarding_task_enqueue(p_org uuid, p_hire uuid, p_recipient uuid,
  p_steps bigint[], p_key text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_mail text;
begin
  select e.work_email::text into v_mail from public.employees e
  where e.organization_id = p_org and e.id = p_recipient and e.stage <> 'exited'
    and e.work_email is not null
    and exists (select 1 from public.employee_accounts a where a.organization_id = e.organization_id
                  and a.employee_id = e.id and a.revoked_at is null);
  if v_mail is null or exists (select 1 from public.email_outbox o where o.idempotency_key = p_key) then
    return;
  end if;
  begin
    perform private.email_enqueue_auto(p_org, 'onboarding_task_assigned', 'onboarding_task_assigned',
      null, 'employee', p_recipient, v_mail,
      jsonb_build_object('employeeId', p_hire, 'stepIds', to_jsonb(p_steps)), p_key);
  exception when others then
    raise warning 'onboarding_task_assigned: enqueue failed (%)', sqlstate;
  end;
end;
$$;

create or replace function private.onboarding_task_assigned_notify()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r record;
  v_manager uuid;
begin
  if new.kind <> 'onboarding' then
    return null;
  end if;
  if not exists (select 1 from public.email_automations a where a.organization_id = new.organization_id
                   and a.type = 'onboarding_task_assigned' and a.enabled) then
    return null;
  end if;
  if not exists (select 1 from public.employees h where h.organization_id = new.organization_id
                   and h.id = new.employee_id and h.stage in ('upcoming_hire', 'onboarding')) then
    return null;
  end if;
  v_manager := private.onboarding_hire_manager(new.organization_id, new.employee_id);
  for r in
    select x.recipient, array_agg(x.step_id order by x.step_id) as steps
    from (
      select n.step_id,
        case n.via when 'person' then n.person_id when 'manager' then v_manager end as recipient,
        case o.via when 'person' then o.person_id when 'manager' then v_manager end as old_recipient,
        o.step_id as old_step, o.hidden as old_hidden
      from private.onboarding_state_steps(new.state) n
      left join private.onboarding_state_steps(case when tg_op = 'UPDATE' then old.state end) o
        on o.step_id = n.step_id
      where n.via in ('person', 'manager') and not n.done and not n.hidden) x
    where x.recipient is not null
      and (x.old_step is null or x.old_recipient is distinct from x.recipient or x.old_hidden)
    group by x.recipient
  loop
    perform private.onboarding_task_enqueue(new.organization_id, new.employee_id, r.recipient, r.steps,
      'auto:onboarding_task_assigned:' || new.employee_id || ':' || r.recipient || ':'
        || new.version || ':' || md5(array_to_string(r.steps, ',')));
  end loop;
  return null;
end;
$$;

-- A new manager of a hire in onboarding gets the pending leader steps of the saved checklist; so
-- does the manager of a hire that enters upcoming_hire / onboarding with the manager already set.
-- The key is the one of the checklist save, so a repeat (stage upcoming_hire -> onboarding, or
-- A -> B -> A without a save in between) mails nobody twice: A was already told once.
create or replace function private.onboarding_manager_changed_notify()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_manager uuid;
  v_version integer;
  v_steps bigint[];
begin
  if new.manager_id is null or new.stage not in ('upcoming_hire', 'onboarding')
     or (new.manager_id is not distinct from old.manager_id and new.stage is not distinct from old.stage) then
    return null;
  end if;
  if not exists (select 1 from public.email_automations a where a.organization_id = new.organization_id
                   and a.type = 'onboarding_task_assigned' and a.enabled) then
    return null;
  end if;
  v_manager := private.onboarding_hire_manager(new.organization_id, new.id);
  if v_manager is null then
    return null;
  end if;
  select c.version, array_agg(t.step_id order by t.step_id) into v_version, v_steps
  from public.employee_checklists c
  cross join lateral private.onboarding_state_steps(c.state) t
  where c.organization_id = new.organization_id and c.employee_id = new.id and c.kind = 'onboarding'
    and t.via = 'manager' and not t.done and not t.hidden
  group by c.version;
  if v_steps is null then
    return null;
  end if;
  perform private.onboarding_task_enqueue(new.organization_id, new.id, v_manager, v_steps,
    'auto:onboarding_task_assigned:' || new.id || ':' || v_manager || ':' || v_version || ':'
      || md5(array_to_string(v_steps, ',')));
  return null;
end;
$$;

create trigger employees_onboarding_manager_changed
  after update of manager_id, stage on public.employees
  for each row execute function private.onboarding_manager_changed_notify();

create or replace function public.onboarding_task_mail_context(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.email_outbox;
  v_hire uuid;
begin
  select * into o from public.email_outbox x where x.id = p_id;
  if o.id is null or o.kind <> 'onboarding_task_assigned' or not private.is_uuid(o.params ->> 'employeeId') then
    return null;
  end if;
  v_hire := (o.params ->> 'employeeId')::uuid;
  return (
    select jsonb_build_object('params', jsonb_build_object(
      'newHire', jsonb_build_object('firstName', h.first_name, 'lastName', h.last_name,
        'hireDate', to_char(h.hire_date, 'YYYY-MM-DD')),
      'tasks', coalesce((
        select jsonb_agg(jsonb_build_object('title', t.title, 'due', to_char(t.due, 'YYYY-MM-DD'))
          order by t.due nulls last, t.step_id)
        from private.onboarding_task_rows(o.organization_id, v_hire) t
        where not t.done and not t.hidden
          and ((t.via = 'person' and t.person_id = o.recipient_id)
               or (t.via = 'manager' and private.onboarding_hire_manager(o.organization_id, v_hire) = o.recipient_id))
          and jsonb_typeof(o.params -> 'stepIds') = 'array'
          and o.params -> 'stepIds' @> to_jsonb(t.step_id)), '[]'::jsonb)))
    from public.employees h
    where h.organization_id = o.organization_id and h.id = v_hire and h.stage in ('upcoming_hire', 'onboarding'));
end;
$$;

revoke all on function
  private.onboarding_is_leader_area(text),
  private.onboarding_state_steps(jsonb),
  private.onboarding_hire_manager(uuid, uuid),
  private.onboarding_task_mine(uuid, uuid, text, uuid, text, uuid),
  private.onboarding_task_enqueue(uuid, uuid, uuid, bigint[], text),
  private.onboarding_task_assigned_notify(),
  private.onboarding_manager_changed_notify()
  from public, anon, authenticated;
revoke all on function public.onboarding_task_mail_context(uuid) from public, anon, authenticated;
grant execute on function public.onboarding_task_mail_context(uuid) to service_role;

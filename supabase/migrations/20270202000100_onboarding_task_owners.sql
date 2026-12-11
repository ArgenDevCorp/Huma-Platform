-- Onboarding task follow-up: "Mis pendientes" in the employee portal and the mail on assignment
-- (docs/modules/onboarding.md, section "Responsables de las tareas").
--
-- A checklist step has one responsible, in this order:
--   1. the hire's live referente (buddy) when `assignee` is "buddy";
--   2. a person when the step has `personId` (an employee picked from the list);
--   3. none when the step only has a free-text `person` (older checklists): it was given to one
--      named person, so it is not opened to the whole area; it has no portal owner until HR picks
--      the person from the list;
--   4. otherwise its `area`, a free text matched with the departments by name (the whole text or
--      one of its parts split by , ; /), case-insensitively. An area that matches no department
--      (e.g. "Líder de área" of the default template) reaches no one in the portal.
-- Only saved checklists count: a hire whose checklist still is the unsaved template has nothing
-- in the portal until HR saves it (the onboarding page offers it).
-- The portal lists the pending, visible steps of the hires in upcoming_hire / onboarding whose
-- responsible is the caller (portal_my_onboarding_tasks) and lets them complete those steps only
-- (portal_complete_onboarding_task, checked here, audited with write_portal_audit). Area steps
-- belong to the active members of the matched department (never the hire). HR keeps the whole
-- checklist (save_employee_checklist, unchanged); a portal completion bumps the version, so an
-- open HR editor gets the usual stale_version reload.
--
-- Mail on assignment: automation `onboarding_task_assigned` (email_automations row; no row =
-- off). An AFTER trigger on employee_checklists diffs the old and new state and enqueues one mail
-- per person newly responsible for pending steps (or whose step was shown again), only to people
-- with live portal access (employee_accounts), since the mail sends them to «Mis pendientes». The
-- key carries the checklist version: a save without changes mails no one (empty diff), and a real
-- re-assignment (A, then B, then A again) mails again. Only person steps are mailed: referente steps
-- already go in the referente mails (assignment and daily reminder), and departments have no
-- leader, so mailing a whole area is not done. Params hold ids only; the worker reads the tasks
-- with onboarding_task_mail_context at render time (still pending and still theirs, otherwise the
-- mail is suppressed as nothing_pending). Every mail goes through the outbox, so the sandbox
-- applies. email_run_automations skips the type (no template), so it is not redefined.
--
-- No shared function is redefined.

-- ---------------------------------------------------------------------------
-- Helpers (no grants: definer functions only)
-- ---------------------------------------------------------------------------
-- Whether a free-text area names a department.
create or replace function private.onboarding_area_matches(p_area text, p_department text)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(btrim(p_area), '') <> '' and coalesce(btrim(p_department), '') <> '' and (
    lower(btrim(p_area)) = lower(btrim(p_department))
    or lower(btrim(p_department)) in (
      select lower(btrim(x)) from regexp_split_to_table(p_area, '[,;/]') x where btrim(x) <> ''));
$$;

-- Steps of one onboarding checklist state with their responsible (`via`: buddy, person, area or
-- null when the step has none). Tolerant of malformed JSON like private.checklist_steps.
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
         -- A free-text person without id (older checklists): no portal owner, not the area.
         when jsonb_typeof(s -> 'person') = 'string' and nullif(trim(s ->> 'person'), '') is not null
           then null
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

-- Steps of the saved onboarding checklist of one hire.
create or replace function private.onboarding_task_rows(p_org uuid, p_hire uuid)
returns table (step_id bigint, title text, due date, done boolean, hidden boolean, phase_title text,
  via text, person_id uuid, area text)
language sql stable security definer set search_path = ''
as $$
  select t.* from public.employee_checklists c
  cross join lateral private.onboarding_state_steps(c.state) t
  where c.organization_id = p_org and c.employee_id = p_hire and c.kind = 'onboarding';
$$;

-- Whether p_emp is the responsible of a step of p_hire (see the header).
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
    when 'area' then p_emp <> p_hire and exists (
      select 1 from public.employees e
      join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
      where e.organization_id = p_org and e.id = p_emp
        and e.stage in ('active', 'onboarding', 'offboarding')
        and private.onboarding_area_matches(p_area, d.name))
    else false end, false);
$$;

-- ---------------------------------------------------------------------------
-- Portal (private.current_employee)
-- ---------------------------------------------------------------------------
-- Pending, visible steps of the hires in onboarding whose responsible is the caller (at most 200).
create or replace function public.portal_my_onboarding_tasks(p_org uuid)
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
    select jsonb_agg(jsonb_build_object('employeeId', x.hire_id, 'hireName', x.hire_name,
        'hireDate', x.hire_date, 'stepId', x.step_id, 'title', x.title, 'due', x.due, 'phase', x.phase_title,
        'via', x.via, 'area', x.area)
      order by x.due nulls last, x.hire_name, x.step_id)
    from (
      select h.id as hire_id, h.full_name as hire_name, h.hire_date, t.step_id, t.title, t.due,
        t.phase_title, t.via, t.area
      from public.employees h
      cross join lateral private.onboarding_task_rows(p_org, h.id) t
      where h.organization_id = p_org and h.stage in ('upcoming_hire', 'onboarding')
        and not t.done and not t.hidden and t.via is not null
        and private.onboarding_task_mine(p_org, h.id, t.via, t.person_id, t.area, v_emp)
      order by t.due nulls last, h.full_name, t.step_id
      limit 200) x), '[]'::jsonb);
end;
$$;

-- Marks one step done, only for its responsible. Idempotent on a step already done.
create or replace function public.portal_complete_onboarding_task(p_org uuid, p_employee uuid,
  p_step bigint, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v_old jsonb;
  v_new jsonb;
  v_version integer;
  t record;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_employee is null or p_step is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee
                   and e.stage in ('upcoming_hire', 'onboarding')) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select c.state, c.version into v_old, v_version from public.employee_checklists c
  where c.organization_id = p_org and c.employee_id = p_employee and c.kind = 'onboarding'
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into t from private.onboarding_state_steps(v_old) x where x.step_id = p_step limit 1;
  if t.step_id is null or t.hidden then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.onboarding_task_mine(p_org, p_employee, t.via, t.person_id, t.area, v_emp) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if t.done then
    return jsonb_build_object('ok', true, 'alreadyDone', true, 'version', v_version);
  end if;

  select jsonb_set(v_old, '{phases}', coalesce(jsonb_agg(
           case when jsonb_typeof(ph) = 'object' and jsonb_typeof(ph -> 'steps') = 'array' then
             jsonb_set(ph, '{steps}', (
               select coalesce(jsonb_agg(
                 case when jsonb_typeof(s) = 'object' and jsonb_typeof(s -> 'id') = 'number'
                           and (s ->> 'id') = p_step::text
                      then s || '{"done": true}'::jsonb else s end order by so), '[]'::jsonb)
               from jsonb_array_elements(ph -> 'steps') with ordinality y(s, so)))
           else ph end order by po), '[]'::jsonb))
    into v_new
  from jsonb_array_elements(v_old -> 'phases') with ordinality x(ph, po);

  update public.employee_checklists as c
  set state = private.checklist_stamp_done(v_old, v_new, private.org_today(p_org)),
    version = c.version + 1, updated_by = (select auth.uid())
  where c.organization_id = p_org and c.employee_id = p_employee and c.kind = 'onboarding'
  returning c.version into v_version;
  perform private.write_portal_audit(p_org, 'onboarding_task.completed', 'employee', p_employee::text,
    jsonb_build_object('stepId', p_step, 'via', t.via, 'byEmployeeId', v_emp), p_ip);
  return jsonb_build_object('ok', true, 'alreadyDone', false, 'version', v_version);
end;
$$;

-- ---------------------------------------------------------------------------
-- Mail on assignment (automation onboarding_task_assigned)
-- ---------------------------------------------------------------------------
create or replace function private.onboarding_task_assigned_notify()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r record;
  v_key text;
  v_mail text;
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
  for r in
    select n.person_id, array_agg(n.step_id order by n.step_id) as steps
    from private.onboarding_state_steps(new.state) n
    left join private.onboarding_state_steps(case when tg_op = 'UPDATE' then old.state end) o
      on o.step_id = n.step_id
    where n.via = 'person' and not n.done and not n.hidden
      and (o.step_id is null or o.via is distinct from 'person' or o.person_id is distinct from n.person_id
           or o.hidden)
    group by n.person_id
  loop
    -- Only people who can open «Mis pendientes» (live portal account), like the mail says.
    select e.work_email::text into v_mail from public.employees e
    where e.organization_id = new.organization_id and e.id = r.person_id and e.stage <> 'exited'
      and e.work_email is not null
      and exists (select 1 from public.employee_accounts a where a.organization_id = e.organization_id
                    and a.employee_id = e.id and a.revoked_at is null);
    continue when v_mail is null;
    v_key := 'auto:onboarding_task_assigned:' || new.employee_id || ':' || r.person_id || ':'
      || new.version || ':' || md5(array_to_string(r.steps, ','));
    continue when exists (select 1 from public.email_outbox o where o.idempotency_key = v_key);
    -- The mail never blocks HR's save (quota is already handled inside email_enqueue_auto).
    begin
      perform private.email_enqueue_auto(new.organization_id, 'onboarding_task_assigned', 'onboarding_task_assigned',
        null, 'employee', r.person_id, v_mail,
        jsonb_build_object('employeeId', new.employee_id, 'stepIds', to_jsonb(r.steps)), v_key);
    exception when others then
      raise warning 'onboarding_task_assigned: enqueue failed (%)', sqlstate;
    end;
  end loop;
  return null;
end;
$$;

create trigger employee_checklists_task_assigned
  after insert or update of state on public.employee_checklists
  for each row execute function private.onboarding_task_assigned_notify();

-- Render data of the mail (worker, service_role): the hire and the steps of the mail that are
-- still pending, visible and assigned to the recipient. Null when the hire left onboarding.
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
        where not t.done and not t.hidden and t.via = 'person' and t.person_id = o.recipient_id
          and jsonb_typeof(o.params -> 'stepIds') = 'array'
          and o.params -> 'stepIds' @> to_jsonb(t.step_id)), '[]'::jsonb)))
    from public.employees h
    where h.organization_id = o.organization_id and h.id = v_hire and h.stage in ('upcoming_hire', 'onboarding'));
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function
  private.onboarding_area_matches(text, text),
  private.onboarding_state_steps(jsonb),
  private.onboarding_task_rows(uuid, uuid),
  private.onboarding_task_mine(uuid, uuid, text, uuid, text, uuid),
  private.onboarding_task_assigned_notify()
  from public, anon, authenticated;
revoke all on function
  public.portal_my_onboarding_tasks(uuid),
  public.portal_complete_onboarding_task(uuid, uuid, bigint, inet),
  public.onboarding_task_mail_context(uuid)
  from public, anon, authenticated;
grant execute on function
  public.portal_my_onboarding_tasks(uuid),
  public.portal_complete_onboarding_task(uuid, uuid, bigint, inet)
  to authenticated;
grant execute on function public.onboarding_task_mail_context(uuid) to service_role;

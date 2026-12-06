-- B20 part D: suggested buddy ranking (decisions 21 to 25) and the B13 fix that rejects the new
-- hire's leader as buddy (decision 24).
--
-- Ranking constants (also in docs/DATA.md; configurable weights are phase 2):
--   excluded: the new hire, their leader (manager_id), their direct reports, anyone not `active`,
--   without work mail, with less than 180 days of tenure, or with 3+ hires in charge.
--   "In charge" = live buddy row whose hire is not exited and is still upcoming_hire/onboarding or
--   was hired less than 90 days ago (fixed 90, decision 22).
--   +40 same_department, +20 same_location (neither remote), +5 same_modality,
--   +15 shares_language (hire's native language, only when it is not the org default_locale),
--   +15 tenure_sweet_spot (1-5 years), +10 tenure_senior (> 5 years), +5 tenure_recent (180-364 days),
--   +5 same_position (case-insensitive), +5 experienced (was a buddy before), +10 available (load 0),
--   -15 per hire in charge (load_1, load_2), -30 away_first_week (non-cancelled absence that
--   overlaps the hire's first 7 days).
--   Tie-break: lower load, longer tenure, name.
-- Only reason codes leave the function: never languages, absence types or dates (decision 25).

create or replace function public.onboarding_buddy_suggestions(p_org uuid, p_employee uuid, p_limit integer default 5)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_hire public.employees;
  v_today date;
  v_locale text;
  v_hire_lang text;
  v_limit integer := least(greatest(coalesce(p_limit, 5), 1), 20);
  v_result jsonb;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  if p_employee is null then
    raise exception 'invalid employee' using errcode = '22023';
  end if;
  select * into v_hire from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_hire.stage not in ('upcoming_hire', 'onboarding') then
    raise exception 'not_onboarding' using errcode = 'P0001';
  end if;
  v_today := private.org_today(p_org);
  select o.default_locale into v_locale from public.organizations o where o.id = p_org;
  select p.native_language into v_hire_lang from public.employee_personal p
  where p.organization_id = p_org and p.employee_id = p_employee;
  if v_hire_lang = v_locale then
    v_hire_lang := null;
  end if;

  with candidates as (
    select e.id, e.full_name, e.position, e.department_id, e.location_id, e.modality, e.hire_date,
      (v_today - e.hire_date) as tenure_days,
      (select count(*)::int from public.onboarding_buddies b
         join public.employees h on h.organization_id = b.organization_id and h.id = b.employee_id
        where b.organization_id = p_org and b.buddy_employee_id = e.id and b.ended_at is null
          and h.stage <> 'exited'
          and (h.stage in ('upcoming_hire', 'onboarding') or h.hire_date > v_today - 90)) as load,
      exists (select 1 from public.onboarding_buddies b
               where b.organization_id = p_org and b.buddy_employee_id = e.id) as experienced,
      (v_hire_lang is not null and exists (
         select 1 from public.employee_personal p
          where p.organization_id = p_org and p.employee_id = e.id
            and (p.native_language = v_hire_lang or v_hire_lang = any (p.secondary_languages)))) as shares_language,
      exists (select 1 from public.absences a
               where a.organization_id = p_org and a.employee_id = e.id and a.cancelled_at is null
                 and a.start_on <= v_hire.hire_date + 6 and a.end_on >= v_hire.hire_date) as away
    from public.employees e
    where e.organization_id = p_org
      and e.id <> p_employee
      and e.id is distinct from v_hire.manager_id
      and e.manager_id is distinct from p_employee
      and e.stage = 'active'
      and e.work_email is not null
      and e.hire_date <= v_today - 180
  ),
  scored as (
    select c.*,
      array_remove(array[
        case when c.department_id = v_hire.department_id then 'same_department' end,
        case when c.location_id is not null and c.location_id = v_hire.location_id
              and c.modality <> 'remote' and v_hire.modality <> 'remote' then 'same_location' end,
        case when c.modality = v_hire.modality then 'same_modality' end,
        case when c.shares_language then 'shares_language' end,
        case when c.tenure_days between 365 and 1825 then 'tenure_sweet_spot'
             when c.tenure_days > 1825 then 'tenure_senior'
             else 'tenure_recent' end,
        case when v_hire.position is not null and c.position is not null
              and lower(trim(c.position)) = lower(trim(v_hire.position)) then 'same_position' end,
        case when c.experienced then 'experienced' end,
        case when c.load = 0 then 'available' when c.load = 1 then 'load_1' else 'load_2' end,
        case when c.away then 'away_first_week' end
      ]::text[], null) as reasons
    from candidates c
    where c.load < 3
  ),
  ranked as (
    select s.*,
      (select coalesce(sum(case r
          when 'same_department' then 40 when 'same_location' then 20 when 'same_modality' then 5
          when 'shares_language' then 15 when 'tenure_sweet_spot' then 15 when 'tenure_senior' then 10
          when 'tenure_recent' then 5 when 'same_position' then 5 when 'experienced' then 5
          when 'available' then 10 when 'away_first_week' then -30 else 0 end), 0)::int
        from unnest(s.reasons) r) - 15 * s.load as score
    from scored s
  ),
  top as (
    select * from ranked order by score desc, load, hire_date, full_name, id limit v_limit
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'employeeId', t.id, 'name', t.full_name, 'position', t.position,
      'departmentName', d.name, 'locationName', case when l.id is null then null when l.city <> '' then l.city || ', ' || l.country else l.country end,
      'score', t.score, 'load', t.load, 'reasons', to_jsonb(t.reasons))
    order by t.score desc, t.load, t.hire_date, t.full_name, t.id), '[]'::jsonb)
  into v_result
  from top t
  left join public.departments d on d.organization_id = p_org and d.id = t.department_id
  left join public.locations l on l.organization_id = p_org and l.id = t.location_id;
  return v_result;
end;
$$;

comment on function public.onboarding_buddy_suggestions(uuid, uuid, integer) is
  'B20 decisions 21-25: top suggested buddies (onboarding:edit). Excludes the hire, their leader, their direct reports, non-active, no work mail, tenure < 180 days, load >= 3. Points: department +40, location +20 (not remote), modality +5, language +15 (only non-default), tenure 1-5y +15 / >5y +10 / 180-364d +5, position +5, experienced +5, available +10, -15 per hire in charge, away first week -30. Returns reason codes only.';

-- Same body as 20261222000100_buddy.sql plus the leader check (decision 24).
create or replace function public.assign_onboarding_buddy(
  p_org uuid,
  p_employee uuid,
  p_buddy uuid,
  p_token_hash text,
  p_token_nonce text,
  p_ip inet default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_hire public.employees;
  v_buddy public.employees;
  v_current public.onboarding_buddies;
  v_id uuid;
  v_link uuid;
  v_outbox uuid;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  if p_token_nonce is null or p_token_nonce !~ '^[A-Za-z0-9_-]{22}$'
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid token' using errcode = '22023';
  end if;
  if p_employee is null or p_buddy is null then
    raise exception 'invalid buddy' using errcode = '22023';
  end if;
  v_hire := private.lock_employee(p_org, p_employee);
  if v_hire.stage not in ('upcoming_hire', 'onboarding') then
    raise exception 'not_onboarding' using errcode = 'P0001';
  end if;
  if p_buddy = p_employee then
    raise exception 'buddy_is_new_hire' using errcode = 'P0001';
  end if;
  -- B20 decision 24 (B13 decision 6): the buddy is never the new hire's leader.
  if v_hire.manager_id is not null and p_buddy = v_hire.manager_id then
    raise exception 'buddy_is_manager' using errcode = 'P0001';
  end if;
  select * into v_buddy from public.employees e where e.organization_id = p_org and e.id = p_buddy;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_buddy.stage not in ('active', 'onboarding') then
    raise exception 'buddy_inactive' using errcode = 'P0001';
  end if;
  if v_buddy.work_email is null then
    raise exception 'buddy_no_work_email' using errcode = 'P0001';
  end if;

  select * into v_current from public.onboarding_buddies b
  where b.organization_id = p_org and b.employee_id = p_employee and b.ended_at is null
  for update;
  if v_current.id is not null and v_current.buddy_employee_id = p_buddy then
    return jsonb_build_object('buddyId', v_current.id, 'outboxId', null, 'unchanged', true);
  end if;
  if v_current.id is not null then
    update public.onboarding_buddies set ended_at = now(), ended_by = (select auth.uid())
    where id = v_current.id;
  end if;

  insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id, assigned_by)
  values (p_org, p_employee, p_buddy, (select auth.uid()))
  returning id into v_id;
  insert into public.onboarding_buddy_links (organization_id, buddy_id, token_nonce, token_hash, expires_at)
  values (p_org, v_id, p_token_nonce, p_token_hash, now() + interval '30 days')
  returning id into v_link;

  v_outbox := private.email_enqueue(p_org, 'buddy_assigned', 'onboarding_buddy_assigned', null, 'employee',
    p_buddy, v_buddy.work_email::text, jsonb_build_object('buddyId', v_id, 'employeeId', p_employee),
    'onboarding_buddy_links', v_link, 'buddy_kit', 'buddy:assigned:' || v_id, true);
  update public.onboarding_buddies set notified_at = now() where id = v_id;

  perform private.add_lifecycle_event(p_org, p_employee, 'buddy_changed', private.org_today(p_org),
    v_hire.stage, v_hire.stage,
    jsonb_build_object('buddyEmployeeId', jsonb_build_object('from', v_current.buddy_employee_id, 'to', p_buddy)));
  perform private.write_audit(p_org, 'onboarding_buddy.assigned', 'onboarding_buddy', v_id::text,
    jsonb_build_object('employeeId', p_employee, 'buddyEmployeeId', p_buddy,
      'previousBuddyId', v_current.id, 'outboxId', v_outbox), p_ip);
  return jsonb_build_object('buddyId', v_id, 'outboxId', v_outbox, 'unchanged', false);
end;
$$;

revoke all on function public.onboarding_buddy_suggestions(uuid, uuid, integer) from public, anon, service_role;
grant execute on function public.onboarding_buddy_suggestions(uuid, uuid, integer) to authenticated;

-- B19 security fixes.
--
-- 1. Salary amounts are inserted only by the Worker (service_role). Before, any member with
--    payroll:edit could call record_compensation through PostgREST with an arbitrary envelope
--    that matched the regex: the row is append-only, so a forged amount broke the salary panel
--    and the key rotation forever (the database cannot verify the GCM tag). Now:
--    - public.authorize_compensation_write(org): gate the Worker calls with the user's JWT
--      (private.require_access, so MFA and SSO of the session still apply);
--    - public.record_compensation(..., p_actor, p_ip): service_role only; re-checks the actor's
--      membership and payroll:edit, takes recorded_by and the audit actor from p_actor, and
--      rejects an envelope whose key version does not exist in org_keys(data). The key row is
--      locked FOR SHARE, so delete_retired_org_key (FOR UPDATE) cannot delete it in between.
--    The old 5-argument signature is dropped (it stayed executable by authenticated).
-- 2. The exit type (dismissal or resignation) no longer lives in offboarding_started events:
--    employment_lifecycle_events is readable with records:view, exit_details is not (B22
--    decision 13, B19 sources table). A BEFORE INSERT trigger strips changes.to.exitType for
--    every writer, and private.redact_exit_type_events() removes it from the stored rows. The
--    timeline already takes the exit type from exit_details.

-- ---------------------------------------------------------------------------
-- 1. Compensation writes
-- ---------------------------------------------------------------------------

-- Membership-level check for an explicit actor (service_role callers). Session factors (MFA,
-- SSO) depend on the JWT: the Worker checks them first with authorize_compensation_write.
create or replace function private.actor_can_access(
  org uuid,
  actor uuid,
  module public.app_module,
  level public.access_level
)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select actor is not null and exists (
    select 1 from public.memberships m
    left join public.module_permissions p on p.membership_id = m.id and p.module = actor_can_access.module
    where m.organization_id = org and m.user_id = actor and m.status = 'active'
      and (m.role in ('owner', 'admin') or coalesce(p.access, 'none'::public.access_level) >= level)
  );
$$;

create or replace function public.authorize_compensation_write(p_org uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['payroll']::public.app_module[], 'edit');
end;
$$;

drop function public.record_compensation(uuid, uuid, uuid, jsonb, inet);

-- p_entry = {effectiveOn, amount (v1 envelope sealed by the Worker), currency, period, reason}.
create function public.record_compensation(
  p_org uuid,
  p_employee uuid,
  p_id uuid,
  p_entry jsonb,
  p_actor uuid,
  p_ip inet default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_key text;
  v_raw text;
  v_amount text;
  v_effective date;
  v_currency text;
  v_period public.compensation_period;
  v_reason public.compensation_reason;
  v_today date;
begin
  if p_org is null or not private.actor_can_access(p_org, p_actor, 'payroll', 'edit') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_emp := private.lock_employee(p_org, p_employee);
  if p_id is null or p_entry is null or jsonb_typeof(p_entry) <> 'object' then
    raise exception 'invalid entry' using errcode = '22023';
  end if;
  for v_key in select jsonb_object_keys(p_entry) loop
    if v_key not in ('effectiveOn', 'amount', 'currency', 'period', 'reason') then
      raise exception 'unknown key %', v_key using errcode = '22023';
    end if;
  end loop;
  v_raw := p_entry ->> 'effectiveOn';
  if v_raw is null or v_raw !~ '^\d{4}-\d{2}-\d{2}$' then
    raise exception 'invalid effectiveOn' using errcode = '22023';
  end if;
  begin
    v_effective := v_raw::date;
  exception when others then
    raise exception 'invalid effectiveOn' using errcode = '22023';
  end;
  v_today := private.org_today(p_org);
  if v_effective < v_emp.hire_date or v_effective > v_today + 366
     or (v_emp.exit_date is not null and v_effective > v_emp.exit_date) then
    raise exception 'effectiveOn out of range' using errcode = '22023';
  end if;
  v_currency := coalesce(p_entry ->> 'currency', 'ARS');
  v_period := coalesce(p_entry ->> 'period', 'monthly')::public.compensation_period;
  v_reason := (p_entry ->> 'reason')::public.compensation_reason;
  if v_reason is null then
    raise exception 'invalid reason' using errcode = '22023';
  end if;

  v_amount := p_entry ->> 'amount';
  if v_amount is null or length(v_amount) > 512
     or v_amount !~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$' then
    raise exception 'invalid amount' using errcode = '22023';
  end if;
  -- The envelope's key must exist (active, or retired but not deleted yet). FOR SHARE keeps
  -- delete_retired_org_key from deleting it before this row commits; it then sees the row.
  perform 1 from public.org_keys k
  where k.organization_id = p_org and k.purpose = 'data'
    and k.version = split_part(v_amount, '.', 2)::integer
  for share;
  if not found then
    raise exception 'unknown_key' using errcode = '22023';
  end if;

  insert into public.employee_compensations (id, organization_id, employee_id, effective_from, amount, currency,
    period, reason, recorded_by)
  values (p_id, p_org, p_employee, v_effective, v_amount, v_currency, v_period, v_reason, p_actor);

  perform private.write_audit(p_org, 'employee_compensation.recorded', 'employee', p_employee::text,
    jsonb_build_object('employeeId', p_employee, 'compensationId', p_id, 'effectiveFrom', v_effective,
      'currency', v_currency, 'period', v_period, 'reason', v_reason), p_ip, p_actor);
  return p_id;
end;
$$;

revoke all on function private.actor_can_access(uuid, uuid, public.app_module, public.access_level)
  from public, anon, authenticated, service_role;
revoke all on function public.authorize_compensation_write(uuid) from public, anon;
grant execute on function public.authorize_compensation_write(uuid) to authenticated;
revoke all on function public.record_compensation(uuid, uuid, uuid, jsonb, uuid, inet)
  from public, anon, authenticated;
grant execute on function public.record_compensation(uuid, uuid, uuid, jsonb, uuid, inet) to service_role;

-- ---------------------------------------------------------------------------
-- 2. Exit type out of offboarding_started events
-- ---------------------------------------------------------------------------

create or replace function private.strip_event_exit_type()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.event_type = 'offboarding_started' and jsonb_typeof(new.changes -> 'to') = 'object'
     and (new.changes -> 'to') ? 'exitType' then
    new.changes := jsonb_set(new.changes, '{to}', (new.changes -> 'to') - 'exitType');
  end if;
  return new;
end;
$$;

create trigger employment_lifecycle_events_strip_exit_type
  before insert on public.employment_lifecycle_events
  for each row execute function private.strip_event_exit_type();

-- One-off redaction of the stored events. IRREVERSIBLE (backups keep the old values until they
-- expire); the exit type stays in exit_details. Same shape as private.redact_identity_events.
create or replace function private.redact_exit_type_events()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_total integer := 0;
  v_counts jsonb := '{}'::jsonb;
  v_org text;
  r record;
begin
  alter table public.employment_lifecycle_events disable trigger employment_lifecycle_events_no_update;

  for r in
    select ev.id, ev.organization_id, ev.changes
    from public.employment_lifecycle_events ev
    where ev.event_type = 'offboarding_started'
      and jsonb_typeof(ev.changes -> 'to') = 'object' and (ev.changes -> 'to') ? 'exitType'
    for update
  loop
    update public.employment_lifecycle_events
    set changes = jsonb_set(r.changes, '{to}', (r.changes -> 'to') - 'exitType')
    where id = r.id;
    v_total := v_total + 1;
    v_counts := jsonb_set(v_counts, array[r.organization_id::text],
      to_jsonb(coalesce((v_counts ->> r.organization_id::text)::int, 0) + 1));
  end loop;

  alter table public.employment_lifecycle_events enable trigger employment_lifecycle_events_no_update;

  for v_org in select jsonb_object_keys(v_counts) loop
    perform private.write_audit(v_org::uuid, 'employment_lifecycle_events.exit_type_redacted', 'organization',
      v_org, jsonb_build_object('rows', (v_counts ->> v_org)::int), null);
  end loop;
  return v_total;
end;
$$;

revoke all on function private.strip_event_exit_type(), private.redact_exit_type_events()
  from public, anon, authenticated, service_role;

select private.redact_exit_type_events();

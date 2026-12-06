-- B19 part B: informative salary history (docs/plan/B19-legajo-timeline.md, decisions 10-14).
-- The amount is a B10 v1 envelope sealed by the Worker over a fixed-width plaintext
-- ("000001500000.00"), AAD huma:v1:<org>:employee_compensations.amount:<row id>. The database never
-- sees amounts. Visible and writable only with payroll:edit (private.can_view_compensation).
-- Not the legal payroll book (LCT art. 52 / ARCA).

create type public.compensation_period as enum ('monthly', 'hourly', 'annual');
create type public.compensation_reason as enum ('hire', 'raise', 'promotion', 'adjustment', 'correction', 'other');

create table public.employee_compensations (
  id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  effective_from date not null,
  amount text not null check (amount ~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$' and length(amount) <= 512),
  currency text not null default 'ARS' check (currency ~ '^[A-Z]{3}$'),
  period public.compensation_period not null default 'monthly',
  reason public.compensation_reason not null,
  recorded_by uuid,
  recorded_at timestamptz not null default now(),
  voided_at timestamptz,
  voided_by uuid,
  void_reason text check (void_reason is null or length(trim(void_reason)) between 1 and 200),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  check ((voided_at is null) = (void_reason is null)),
  check (voided_at is not null or voided_by is null)
);
create unique index employee_compensations_one_per_day on public.employee_compensations (employee_id, effective_from)
  where voided_at is null;
create index employee_compensations_emp_idx
  on public.employee_compensations (organization_id, employee_id, effective_from desc);

create trigger employee_compensations_forbid_org_change before update on public.employee_compensations
  for each row execute function private.forbid_org_change();

-- Guard: only voided_* (null -> value) and amount from reseal_compensation_row
-- (huma.compensation_reseal = 'on'); delete only in the org cascade; truncate never.
create or replace function private.compensation_guard()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    raise exception 'employee_compensations is append-only' using errcode = '42501';
  end if;
  if tg_op = 'DELETE' then
    if not exists (select 1 from public.organizations o where o.id = old.organization_id) then
      return old;
    end if;
    raise exception 'employee_compensations is append-only' using errcode = '42501';
  end if;
  if new.id is distinct from old.id or new.employee_id is distinct from old.employee_id
     or new.effective_from is distinct from old.effective_from or new.currency is distinct from old.currency
     or new.period is distinct from old.period or new.reason is distinct from old.reason
     or new.recorded_by is distinct from old.recorded_by or new.recorded_at is distinct from old.recorded_at then
    raise exception 'employee_compensations is append-only' using errcode = '42501';
  end if;
  if new.amount is distinct from old.amount then
    if coalesce(current_setting('huma.compensation_reseal', true), '') <> 'on'
       or new.voided_at is distinct from old.voided_at or new.void_reason is distinct from old.void_reason
       or new.voided_by is distinct from old.voided_by then
      raise exception 'employee_compensations is append-only' using errcode = '42501';
    end if;
    return new;
  end if;
  if old.voided_at is not null or new.voided_at is null then
    raise exception 'employee_compensations is append-only' using errcode = '42501';
  end if;
  return new;
end;
$$;

create trigger employee_compensations_guard before update or delete on public.employee_compensations
  for each row execute function private.compensation_guard();
create trigger employee_compensations_no_truncate before truncate on public.employee_compensations
  for each statement execute function private.compensation_guard();

create or replace function private.can_view_compensation(org uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.can_access(org, 'payroll', 'edit');
$$;

-- p_entry = {effectiveOn, amount (v1 envelope), currency, period, reason}.
create or replace function public.record_compensation(p_org uuid, p_employee uuid, p_id uuid, p_entry jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_key text;
  v_raw text;
  v_effective date;
  v_currency text;
  v_period public.compensation_period;
  v_reason public.compensation_reason;
  v_today date;
begin
  perform private.require_access(p_org, array['payroll']::public.app_module[], 'edit');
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

  insert into public.employee_compensations (id, organization_id, employee_id, effective_from, amount, currency,
    period, reason, recorded_by)
  values (p_id, p_org, p_employee, v_effective, p_entry ->> 'amount', v_currency, v_period, v_reason, (select auth.uid()));

  perform private.write_audit(p_org, 'employee_compensation.recorded', 'employee', p_employee::text,
    jsonb_build_object('employeeId', p_employee, 'compensationId', p_id, 'effectiveFrom', v_effective,
      'currency', v_currency, 'period', v_period, 'reason', v_reason), p_ip);
  return p_id;
end;
$$;

create or replace function public.void_compensation(p_org uuid, p_id uuid, p_reason text, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row public.employee_compensations;
  v_reason text := trim(p_reason);
begin
  perform private.require_access(p_org, array['payroll']::public.app_module[], 'edit');
  select * into v_row from public.employee_compensations c where c.id = p_id and c.organization_id = p_org;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.lock_employee(p_org, v_row.employee_id);
  select * into v_row from public.employee_compensations c where c.id = p_id for update;
  if v_row.voided_at is not null then
    raise exception 'already_voided' using errcode = 'P0001';
  end if;
  if v_reason is null or length(v_reason) not between 1 and 200 then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  update public.employee_compensations set voided_at = now(), voided_by = (select auth.uid()), void_reason = v_reason
  where id = p_id;
  perform private.write_audit(p_org, 'employee_compensation.voided', 'employee', v_row.employee_id::text,
    jsonb_build_object('employeeId', v_row.employee_id, 'compensationId', p_id, 'effectiveFrom', v_row.effective_from,
      'currency', v_row.currency, 'period', v_row.period, 'reason', v_row.reason), p_ip);
end;
$$;

-- Compare-and-swap re-seal (key rotation), like reseal_sensitive_row. service_role only.
create or replace function public.reseal_compensation_row(p_org uuid, p_id uuid, p_expected text, p_amount text, p_reason text)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row public.employee_compensations;
begin
  if p_reason is null or p_reason not in ('encrypted', 'rotated') then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  if p_amount is null or p_amount !~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$' then
    raise exception 'values must be envelopes' using errcode = '22023';
  end if;
  select * into v_row from public.employee_compensations c
  where c.organization_id = p_org and c.id = p_id
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_row.amount is distinct from p_expected then
    return false;
  end if;
  perform set_config('huma.compensation_reseal', 'on', true);
  update public.employee_compensations set amount = p_amount where id = p_id;
  perform set_config('huma.compensation_reseal', '', true);
  perform private.write_audit(p_org, 'employee_compensation.' || p_reason, 'employee', v_row.employee_id::text,
    jsonb_build_object('employeeId', v_row.employee_id, 'compensationId', p_id), null);
  return true;
end;
$$;

-- Copy of 20261214100000_encryption_maintenance.sql plus employee_compensations.amount.
create or replace function public.delete_retired_org_key(
  p_org uuid,
  p_purpose public.org_key_purpose,
  p_version integer
)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_prefix text := 'v1.' || p_version || '.';
begin
  perform 1 from public.org_keys k
  where k.organization_id = p_org and k.purpose = p_purpose and k.version = p_version
    and k.status = 'retired'
  for update;
  if not found then
    return false;
  end if;
  if p_purpose = 'data' and (
    exists (
      select 1 from public.employee_sensitive es
      where es.organization_id = p_org and (
        starts_with(es.document_number, v_prefix) or starts_with(es.cuil, v_prefix)
        or starts_with(es.tax_id, v_prefix) or starts_with(es.bank_account, v_prefix)
        or starts_with(es.bank_alias, v_prefix) or starts_with(es.emergency_contacts, v_prefix)))
    or exists (
      select 1 from public.employee_drafts d
      where d.organization_id = p_org and (
        starts_with(d.payload ->> 'docNumber', v_prefix) or starts_with(d.payload ->> 'cuil', v_prefix)
        or starts_with(d.payload ->> 'emergency', v_prefix)))
    or exists (
      select 1 from public.employee_compensations c
      where c.organization_id = p_org and starts_with(c.amount, v_prefix))) then
    raise exception 'key_in_use' using errcode = '55006';
  end if;
  delete from public.org_keys
  where organization_id = p_org and purpose = p_purpose and version = p_version;
  perform private.write_audit(p_org, 'org_keys.deleted', 'organization', p_org::text,
    jsonb_build_object('purpose', p_purpose, 'version', p_version), null);
  return true;
end;
$$;

alter table public.employee_compensations enable row level security;
alter table public.employee_compensations force row level security;
create policy employee_compensations_select on public.employee_compensations for select to authenticated
  using (private.can_view_compensation(organization_id));

revoke all on public.employee_compensations from public, anon, authenticated, service_role;
grant select on public.employee_compensations to authenticated;
grant select, insert on public.employee_compensations to service_role;

revoke all on function private.compensation_guard(), private.can_view_compensation(uuid)
  from public, anon, authenticated, service_role;
grant execute on function private.can_view_compensation(uuid) to authenticated, service_role;

revoke all on function
  public.record_compensation(uuid, uuid, uuid, jsonb, inet),
  public.void_compensation(uuid, uuid, text, inet)
  from public, anon;
grant execute on function
  public.record_compensation(uuid, uuid, uuid, jsonb, inet),
  public.void_compensation(uuid, uuid, text, inet)
  to authenticated;
revoke all on function public.reseal_compensation_row(uuid, uuid, text, text, text) from public, anon, authenticated;
grant execute on function public.reseal_compensation_row(uuid, uuid, text, text, text) to service_role;
revoke all on function public.delete_retired_org_key(uuid, public.org_key_purpose, integer) from public, anon, authenticated;
grant execute on function public.delete_retired_org_key(uuid, public.org_key_purpose, integer) to service_role;

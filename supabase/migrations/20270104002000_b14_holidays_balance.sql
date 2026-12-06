-- B14 part B with B17 already in develop (B17 T5b, written by B14 because B17 merged first).
--
-- Ordering rule (docs/plan/README.md, docs/plan/B17-feriados-convenios.md T5b): this file sorts
-- after both blocks' migrations that define these objects, in CI (db reset) and staging
-- (db push --include-all applies B14's pending files in timestamp order):
--   * public.upsert_absence_type: combined version (B17's countsAsWorked from
--     20270104001000_labor_agreements.sql + B14's selfService, minNoticeDays, minRequestDays).
--   * private.add_business_days: skips the company's days off (private.org_days_off with the
--     company's default region; the deadline belongs to the approver, not to a location).
--   * private.absence_request_days: the balance rule of the agreement in force (calendar or
--     business days of the tier, days off excluded on business days), half day = 0.5.
--   * private.balance_inputs_for: everything the portal needs to run B17's ledger
--     (personLedger) without reading any table: agreements without notes, defaults,
--     assignments, days off, catalog years, adjustments with kind, ledger start.

create or replace function public.upsert_absence_type(p_org uuid, p_id uuid, p_type jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.absence_types;
  v_old public.absence_types;
  v_name text;
  v_color text;
  v_self public.absence_self_service;
  v_notice smallint;
  v_min numeric;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if p_type is null or jsonb_typeof(p_type) <> 'object' then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_type) k
             where k not in ('name', 'color', 'paid', 'countsAgainstBalance', 'requiresProof', 'sortOrder',
                             'countsAsWorked', 'selfService', 'minNoticeDays', 'minRequestDays')) then
    raise exception 'unknown type key' using errcode = '22023';
  end if;
  v_name := nullif(trim(p_type ->> 'name'), '');
  v_color := lower(coalesce(p_type ->> 'color', '#94a3b8'));
  if v_name is null or length(v_name) > 60 or v_color !~ '^#[0-9a-f]{6}$' then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  if p_id is not null then
    select * into v_old from public.absence_types t where t.organization_id = p_org and t.id = p_id;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  end if;
  begin
    v.paid := coalesce((p_type ->> 'paid')::boolean, true);
    v.counts_against_balance := coalesce((p_type ->> 'countsAgainstBalance')::boolean, false);
    v.requires_proof := coalesce((p_type ->> 'requiresProof')::boolean, false);
    v.sort_order := coalesce((p_type ->> 'sortOrder')::smallint, 100);
    v.counts_as_worked := (p_type ->> 'countsAsWorked')::boolean;
    v_self := coalesce((p_type ->> 'selfService')::public.absence_self_service, v_old.self_service, 'hr_only');
    v_notice := coalesce((p_type ->> 'minNoticeDays')::smallint, v_old.min_notice_days, 0);
    v_min := coalesce((p_type ->> 'minRequestDays')::numeric, v_old.min_request_days, 0);
  exception when invalid_text_representation or numeric_value_out_of_range then
    raise exception 'invalid type' using errcode = '22023';
  end;
  if v.sort_order not between 0 and 1000 or v_notice not between 0 and 365
     or v_min not between 0 and 60 or v_min * 2 <> trunc(v_min * 2) then
    raise exception 'invalid type' using errcode = '22023';
  end if;
  -- Decision 8: a notice never counts against the balance nor has a minimum.
  if v_self = 'notice' and (v.counts_against_balance or v_min > 0) then
    raise exception 'notice type cannot count against the balance nor have a minimum' using errcode = '22023';
  end if;

  if p_id is null then
    if (select count(*) from public.absence_types t where t.organization_id = p_org) >= 50 then
      raise exception 'too many types' using errcode = '22023';
    end if;
    insert into public.absence_types (organization_id, name, color, paid, counts_against_balance,
      requires_proof, sort_order, counts_as_worked, self_service, min_notice_days, min_request_days)
    values (p_org, v_name, v_color, v.paid, v.counts_against_balance, v.requires_proof, v.sort_order,
      coalesce(v.counts_as_worked, true), v_self, v_notice, v_min)
    returning * into v;
    perform private.write_audit(p_org, 'absence_type.created', 'absence_type', v.id::text,
      jsonb_build_object('paid', v.paid, 'countsAgainstBalance', v.counts_against_balance,
        'countsAsWorked', v.counts_as_worked, 'selfService', v.self_service, 'minNoticeDays', v.min_notice_days,
        'minRequestDays', v.min_request_days), p_ip);
  else
    update public.absence_types t
       set name = v_name, color = v_color, paid = v.paid, counts_against_balance = v.counts_against_balance,
           requires_proof = v.requires_proof, sort_order = v.sort_order,
           counts_as_worked = coalesce(v.counts_as_worked, t.counts_as_worked),
           self_service = v_self, min_notice_days = v_notice, min_request_days = v_min
     where t.organization_id = p_org and t.id = p_id
    returning * into v;
    perform private.write_audit(p_org, 'absence_type.updated', 'absence_type', p_id::text,
      jsonb_build_object('paid', v.paid, 'countsAgainstBalance', v.counts_against_balance,
        'countsAsWorked', v.counts_as_worked, 'archived', v.archived_at is not null,
        'selfService', v.self_service, 'minNoticeDays', v.min_notice_days, 'minRequestDays', v.min_request_days), p_ip);
  end if;
  return v.id;
end;
$$;

-- Business days for escalations: Monday to Friday minus the company's days off (default region).
create or replace function private.add_business_days(p_org uuid, p_from date, p_n integer)
returns date
language plpgsql stable security definer set search_path = ''
as $$
declare
  v date := p_from;
  v_left integer := greatest(coalesce(p_n, 0), 0);
  v_off date[];
begin
  if v_left = 0 then
    return v;
  end if;
  select coalesce(array_agg(d.on_date), '{}') into v_off
  from private.org_days_off(p_org, p_from, p_from + (v_left * 3 + 30), null) d;
  while v_left > 0 loop
    v := v + 1;
    if extract(isodow from v) < 6 and not (v = any (v_off)) then
      v_left := v_left - 1;
    end if;
  end loop;
  return v;
end;
$$;

-- Days of a request with the rule of the balance (decision 8 + B17): the unit of the agreement
-- tier in force at the start (calendar or business), business days skip the person's days off.
create or replace function private.absence_request_days(p_org uuid, p_employee uuid, p_start date, p_end date,
  p_half public.absence_half_day)
returns numeric
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_agr public.labor_agreements;
  v_unit text := 'calendar';
  v_years integer;
  v_weekdays smallint[] := '{1,2,3,4,5}';
  v_off date[];
  v_days numeric := 0;
  d date;
  v_half public.absence_half_day := coalesce(p_half, 'none');
begin
  select * into v_emp from public.employees e where e.organization_id = p_org and e.id = p_employee;
  select * into v_agr from public.labor_agreements a
  where a.organization_id = p_org and a.id = private.employee_agreement(p_org, p_employee, p_start);
  if v_agr.id is not null then
    v_years := greatest(0, extract(year from age(p_start, coalesce(v_emp.hire_date, p_start)))::integer);
    select t ->> 'unit' into v_unit
    from jsonb_array_elements(v_agr.tiers) t
    where (t ->> 'minYears')::integer <= v_years
    order by (t ->> 'minYears')::integer desc limit 1;
    v_weekdays := v_agr.business_weekdays;
  end if;
  if coalesce(v_unit, 'calendar') <> 'business' then
    return (p_end - p_start + 1)::numeric - case v_half when 'both' then 1 when 'none' then 0 else 0.5 end;
  end if;
  select coalesce(array_agg(x.on_date), '{}') into v_off
  from private.employee_days_off(p_org, p_employee, p_start, p_end) x;
  d := p_start;
  while d <= p_end loop
    if extract(isodow from d)::smallint = any (v_weekdays) and not (d = any (v_off)) then
      v_days := v_days + case
        when d = p_start and v_half in ('start', 'both') then 0.5
        when d = p_end and v_half in ('end', 'both') then 0.5
        else 1 end;
    end if;
    d := d + 1;
  end loop;
  return v_days;
end;
$$;

-- Balance inputs for B17's ledger (decision 12 + T5b). Same checks as before (the caller,
-- vacation_balance_inputs or absence_action_balance_inputs, already authorized).
create or replace function private.balance_inputs_for(p_org uuid, p_employee uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_settings public.org_time_off_settings;
  v_start integer;
  v_from date;
  v_to date;
  v_country text;
  v_sub text;
  v_agreements uuid[];
begin
  select * into v_emp from public.employees e where e.organization_id = p_org and e.id = p_employee;
  if not found then
    return null;
  end if;
  select * into v_settings from public.org_time_off_settings s where s.organization_id = p_org;
  v_start := coalesce(v_settings.ledger_start_year, 2026);
  v_to := make_date(greatest(extract(year from private.org_today(p_org))::integer, v_start) + 2, 12, 31);
  v_from := greatest(make_date(v_start, 1, 1), v_to - 2199);
  select r.country_code, r.subdivision_code into v_country, v_sub
  from private.location_region(p_org, v_emp.location_id) r;
  select coalesce(array_agg(distinct x.agreement_id) filter (where x.agreement_id is not null), '{}') into v_agreements
  from (
    select a.agreement_id from public.employee_labor_agreements a
    where a.organization_id = p_org and a.employee_id = p_employee
    union all
    select d.agreement_id from public.labor_agreement_defaults d
    where d.organization_id = p_org and (d.scope = 'organization'
      or (d.scope = 'department' and d.department_id = v_emp.department_id)
      or (d.scope = 'location' and d.location_id = v_emp.location_id))
  ) x;

  return jsonb_build_object(
    'employeeId', v_emp.id, 'hireDate', v_emp.hire_date, 'exitDate', v_emp.exit_date,
    'departmentId', v_emp.department_id, 'locationId', v_emp.location_id, 'contractType', v_emp.contract_type,
    'ledgerStartYear', v_start,
    'settings', jsonb_build_object('default_country_code', coalesce(v_settings.default_country_code, 'AR'),
      'default_subdivision_code', v_settings.default_subdivision_code,
      'observe_non_working', coalesce(v_settings.observe_non_working, true), 'ledger_start_year', v_start),
    'region', jsonb_build_object('countryCode', v_country, 'subdivisionCode', v_sub),
    'agreements', coalesce((select jsonb_agg(to_jsonb(la) - 'notes' - 'created_by' - 'updated_by' - 'organization_id')
                 from public.labor_agreements la where la.organization_id = p_org and la.id = any (v_agreements)),
               '[]'::jsonb),
    'defaults', coalesce((select jsonb_agg(jsonb_build_object('scope', d.scope, 'location_id', d.location_id,
                   'department_id', d.department_id, 'agreement_id', d.agreement_id))
                 from public.labor_agreement_defaults d
                 where d.organization_id = p_org and (d.scope = 'organization'
                   or (d.scope = 'department' and d.department_id = v_emp.department_id)
                   or (d.scope = 'location' and d.location_id = v_emp.location_id))), '[]'::jsonb),
    'assignments', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'employee_id', a.employee_id,
                   'agreement_id', a.agreement_id, 'effective_from', a.effective_from) order by a.effective_from)
                 from public.employee_labor_agreements a
                 where a.organization_id = p_org and a.employee_id = p_employee), '[]'::jsonb),
    'daysOff', coalesce((select jsonb_agg(jsonb_build_object('date', x.on_date, 'kind', x.kind) order by x.on_date)
                 from private.employee_days_off(p_org, p_employee, v_from, v_to) x), '[]'::jsonb),
    'daysOffFrom', v_from, 'daysOffTo', v_to,
    'catalogYears', coalesce((select jsonb_agg(distinct extract(year from h.on_date)::integer)
                 from public.holidays h where h.country_code = v_country), '[]'::jsonb),
    'absences', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'startOn', a.start_on, 'endOn', a.end_on,
                   'halfDay', a.half_day, 'countsAgainstBalance', t.counts_against_balance,
                   'countsAsWorked', t.counts_as_worked) order by a.start_on)
                 from public.absences a
                 join public.absence_types t on t.organization_id = a.organization_id and t.id = a.type_id
                 where a.organization_id = p_org and a.employee_id = p_employee and a.cancelled_at is null
                   and a.end_on >= make_date(v_start, 1, 1)
                   and (t.counts_against_balance or not t.counts_as_worked)), '[]'::jsonb),
    'adjustments', coalesce((select jsonb_agg(jsonb_build_object('year', j.year, 'days', j.days, 'kind', j.kind)
                   order by j.year, j.created_at)
                 from public.absence_balance_adjustments j
                 where j.organization_id = p_org and j.employee_id = p_employee and j.year >= v_start), '[]'::jsonb),
    'pending', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'startOn', r.start_on, 'endOn', r.end_on,
                   'halfDay', r.half_day) order by r.start_on)
                 from public.absence_requests r
                 join public.absence_types t on t.organization_id = r.organization_id and t.id = r.type_id
                 where r.organization_id = p_org and r.employee_id = p_employee and r.status = 'pending'
                   and t.counts_against_balance), '[]'::jsonb));
end;
$$;

revoke all on function
  private.add_business_days(uuid, date, integer),
  private.absence_request_days(uuid, uuid, date, date, public.absence_half_day),
  private.balance_inputs_for(uuid, uuid)
  from public, anon, authenticated, service_role;
revoke all on function public.upsert_absence_type(uuid, uuid, jsonb, inet) from public, anon, service_role;
grant execute on function public.upsert_absence_type(uuid, uuid, jsonb, inet) to authenticated;

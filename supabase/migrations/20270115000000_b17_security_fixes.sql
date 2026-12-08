-- B17 security fixes (review of the holidays and labor agreements block).
--
-- 1. private.absence_request_days (min_request_days check of submit_absence_request) picks the
--    tier like the ledger and the portal preview: the agreement in force at the end of the start
--    year (or at the exit date) and the seniority at that agreement's seniority_cutoff. It used
--    the agreement at the start date and age(start, hire), so the dialog and the server could
--    disagree on below_min_days (Bancarios 18/75 with an anniversary inside the year).
-- 2. private.balance_inputs_for (vacation_balance_inputs, absence_action_balance_inputs) no
--    longer hands out the dated rows of absences that do not count as worked (suspensions,
--    unjustified absences) to managers and approvers without absences:view. It returns the days
--    not worked per year and ISO weekday instead (all the art. 151 calculation needs), the
--    adjustments summed per year (kind = carryover when any of them cuts the automatic
--    carry-over), and no contractType. Days off are read year by year from January 1 of
--    ledger_start_year, so a start year 5 years back is no longer cut at 2,200 days.
-- 3. audit_log: labor_agreement_audit carries every rule that changes the balances, and
--    save_labor_agreement_days records the days before and after.
-- 4. assign_labor_agreement: at most 50 assignment rows per person and 15,000 per company
--    (the people roster reads at most 20,000); it and set_labor_agreement_default lock the
--    agreement row (for share) so an agreement archived concurrently cannot end up assigned.
-- 5. New companies start the ledger no earlier than the first year of their country's holiday
--    catalog.
--
-- Ordering rule: later than every migration in develop; each object starts from its current
-- definition (named in its comment).

-- ---------------------------------------------------------------------------
-- 1. Days of a request: tier of the start year's period
-- ---------------------------------------------------------------------------
-- From 20270104002000_b14_holidays_balance.sql.
create or replace function private.absence_request_days(p_org uuid, p_employee uuid, p_start date, p_end date,
  p_half public.absence_half_day)
returns numeric
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_agr public.labor_agreements;
  v_unit text;
  v_year integer := extract(year from p_start)::integer;
  v_cut date;
  v_seniority date;
  v_hire date;
  v_years integer := 0;
  v_weekdays smallint[] := '{1,2,3,4,5}';
  v_off date[];
  v_days numeric := 0;
  d date;
  v_half public.absence_half_day := coalesce(p_half, 'none');
begin
  select * into v_emp from public.employees e where e.organization_id = p_org and e.id = p_employee;
  -- Same as periodRule (src/lib/absences/period-balance.ts): agreement at the end of the year or
  -- at the exit date; seniority in whole years at the agreement's cutoff of that year.
  v_cut := make_date(v_year, 12, 31);
  if v_emp.exit_date is not null and v_emp.exit_date < v_cut then
    v_cut := v_emp.exit_date;
  end if;
  select * into v_agr from public.labor_agreements a
  where a.organization_id = p_org and a.id = private.employee_agreement(p_org, p_employee, v_cut);
  if v_agr.id is not null then
    v_hire := coalesce(v_emp.hire_date, p_start);
    v_seniority := make_date(v_year, split_part(v_agr.seniority_cutoff, '-', 1)::integer,
      split_part(v_agr.seniority_cutoff, '-', 2)::integer);
    if v_hire <= v_seniority then
      v_years := greatest(0, extract(year from age(v_seniority, v_hire))::integer);
    end if;
    -- tierFor: the last tier (array order) with minYears <= seniority, else the first one.
    select x.t ->> 'unit' into v_unit
    from jsonb_array_elements(v_agr.tiers) with ordinality x(t, i)
    where (x.t ->> 'minYears')::integer <= v_years
    order by x.i desc limit 1;
    v_unit := coalesce(v_unit, v_agr.tiers -> 0 ->> 'unit');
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

-- ---------------------------------------------------------------------------
-- 2. Balance inputs without dated not-worked absences
-- ---------------------------------------------------------------------------
-- From 20270104002000_b14_holidays_balance.sql. Callers (vacation_balance_inputs,
-- absence_action_balance_inputs) already authorized.
create or replace function private.balance_inputs_for(p_org uuid, p_employee uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp public.employees;
  v_settings public.org_time_off_settings;
  v_start integer;
  v_first date;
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
  v_first := make_date(v_start, 1, 1);
  v_to := make_date(greatest(extract(year from private.org_today(p_org))::integer, v_start) + 2, 12, 31);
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
    -- Department and location resolve the agreement defaults (parseBalanceInputs).
    'departmentId', v_emp.department_id, 'locationId', v_emp.location_id,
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
    -- One year at a time: employee_days_off accepts at most 2,200 days per call.
    'daysOff', coalesce((select jsonb_agg(jsonb_build_object('date', x.on_date, 'kind', x.kind) order by x.on_date)
                 from generate_series(v_start, extract(year from v_to)::integer) y
                 cross join lateral private.employee_days_off(p_org, p_employee, make_date(y, 1, 1),
                   make_date(y, 12, 31)) x), '[]'::jsonb),
    'daysOffFrom', v_first, 'daysOffTo', v_to,
    'catalogYears', coalesce((select jsonb_agg(distinct extract(year from h.on_date)::integer)
                 from public.holidays h where h.country_code = v_country), '[]'::jsonb),
    'absences', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'startOn', a.start_on, 'endOn', a.end_on,
                   'halfDay', a.half_day, 'countsAgainstBalance', true) order by a.start_on)
                 from public.absences a
                 join public.absence_types t on t.organization_id = a.organization_id and t.id = a.type_id
                 where a.organization_id = p_org and a.employee_id = p_employee and a.cancelled_at is null
                   and a.end_on >= v_first and t.counts_against_balance), '[]'::jsonb),
    -- Art. 151 (decision 16): days not worked per year and ISO weekday, inside the employment,
    -- half days 0.5 and overlaps capped at one day; the ledger keeps the agreement's weekdays.
    'nonWorked', coalesce((select jsonb_agg(jsonb_build_object('year', w.y, 'weekday', w.wd, 'days', w.days)
                   order by w.y, w.wd)
                 from (select extract(year from n.d)::integer y, extract(isodow from n.d)::integer wd, sum(n.v) days
                       from (select g.d::date d, least(1, sum(greatest(0, 1
                               - case when g.d::date = a.start_on and a.half_day in ('start', 'both') then 0.5 else 0 end
                               - case when g.d::date = a.end_on and a.half_day in ('end', 'both') then 0.5 else 0 end))) v
                             from public.absences a
                             join public.absence_types t on t.organization_id = a.organization_id and t.id = a.type_id
                             cross join lateral generate_series(greatest(a.start_on, v_first, v_emp.hire_date),
                               least(a.end_on, v_to, v_emp.exit_date), interval '1 day') g(d)
                             where a.organization_id = p_org and a.employee_id = p_employee and a.cancelled_at is null
                               and a.end_on >= v_first and not t.counts_as_worked
                             group by g.d) n
                       where n.v > 0
                       group by 1, 2) w), '[]'::jsonb),
    -- Summed per year: the ledger only needs the total and whether the automatic carry-over is cut.
    'adjustments', coalesce((select jsonb_agg(jsonb_build_object('year', j.year, 'days', j.days, 'kind', j.kind)
                   order by j.year)
                 from (select x.year, sum(x.days) days,
                         case when bool_or(x.kind in ('opening', 'carryover')) then 'carryover' else 'correction' end kind
                       from public.absence_balance_adjustments x
                       where x.organization_id = p_org and x.employee_id = p_employee and x.year >= v_start
                       group by x.year) j), '[]'::jsonb),
    'pending', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'startOn', r.start_on, 'endOn', r.end_on,
                   'halfDay', r.half_day) order by r.start_on)
                 from public.absence_requests r
                 join public.absence_types t on t.organization_id = r.organization_id and t.id = r.type_id
                 where r.organization_id = p_org and r.employee_id = p_employee and r.status = 'pending'
                   and t.counts_against_balance), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Audit of the rules that recalculate balances and of the agreement days
-- ---------------------------------------------------------------------------
-- From 20270104001000_labor_agreements.sql: still never notes.
create or replace function private.labor_agreement_audit(v public.labor_agreements)
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('name', v.name, 'kind', v.kind, 'code', v.code, 'templateKey', v.template_key,
    'countryCode', v.country_code, 'tiers', v.tiers, 'seniorityCutoff', v.seniority_cutoff,
    'proportionalDivisor', v.proportional_divisor, 'startRule', v.start_rule, 'noticeDays', v.notice_days,
    'windowStart', v.window_start, 'windowEnd', v.window_end, 'minFractionDays', v.min_fraction_days,
    'expires', v.expires, 'expiryMonthDay', v.expiry_month_day, 'carryoverMaxRatio', v.carryover_max_ratio,
    'businessWeekdays', to_jsonb(v.business_weekdays), 'nonWorkingDaysOff', v.non_working_days_off,
    'version', v.version, 'archived', v.archived_at is not null);
$$;

-- Days of one agreement in a year, for the audit (date, kind and name; at most 20 + the old ones).
create or replace function private.labor_agreement_days_audit(p_org uuid, p_agreement uuid, p_year integer)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('date', ld.on_date, 'kind', ld.kind, 'name', ld.name)
           order by ld.on_date), '[]'::jsonb)
  from public.labor_agreement_days ld
  where ld.organization_id = p_org and ld.agreement_id = p_agreement
    and ld.on_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31);
$$;

-- From 20270104001000_labor_agreements.sql, plus the days before and after in the audit row.
create or replace function public.save_labor_agreement_days(p_org uuid, p_agreement uuid, p_year integer,
  p_days jsonb, p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  d jsonb;
  v_date date;
  v_name text;
  v_kind text;
  v_count int := 0;
  v_before jsonb;
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if not exists (select 1 from public.labor_agreements a where a.organization_id = p_org and a.id = p_agreement) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_year is null or p_year not between 2000 and 2100 or p_days is null or jsonb_typeof(p_days) <> 'array'
     or jsonb_array_length(p_days) > 20 then
    raise exception 'invalid days' using errcode = '22023';
  end if;
  perform 1 from public.labor_agreements a where a.organization_id = p_org and a.id = p_agreement for update;
  v_before := private.labor_agreement_days_audit(p_org, p_agreement, p_year);
  delete from public.labor_agreement_days ld
   where ld.organization_id = p_org and ld.agreement_id = p_agreement
     and ld.on_date between make_date(p_year, 1, 1) and make_date(p_year, 12, 31);
  for d in select value from jsonb_array_elements(p_days) loop
    if jsonb_typeof(d) <> 'object'
       or exists (select 1 from jsonb_object_keys(d) k where k not in ('onDate', 'name', 'kind')) then
      raise exception 'invalid days' using errcode = '22023';
    end if;
    v_date := private.json_date(d, 'onDate');
    v_name := nullif(trim(d ->> 'name'), '');
    v_kind := coalesce(d ->> 'kind', 'holiday');
    if v_date is null or extract(year from v_date) <> p_year or v_name is null or length(v_name) > 120
       or v_kind not in ('holiday', 'non_working') then
      raise exception 'invalid days' using errcode = '22023';
    end if;
    begin
      insert into public.labor_agreement_days (organization_id, agreement_id, on_date, name, kind, created_by)
      values (p_org, p_agreement, v_date, v_name, v_kind::public.holiday_kind, (select auth.uid()));
    exception when unique_violation then
      raise exception 'duplicate date' using errcode = '22023';
    end;
    v_count := v_count + 1;
  end loop;
  perform private.write_audit(p_org, 'labor_agreement.days_saved', 'labor_agreement', p_agreement::text,
    jsonb_build_object('year', p_year, 'count', v_count, 'before', v_before,
      'after', private.labor_agreement_days_audit(p_org, p_agreement, p_year)), p_ip);
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Assignments: caps and lock against a concurrent archive
-- ---------------------------------------------------------------------------
-- From 20270104001000_labor_agreements.sql.
create or replace function public.assign_labor_agreement(p_org uuid, p_employees uuid[], p_agreement uuid,
  p_effective_from date, p_category text default null, p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
  v_emp uuid;
  v_from uuid;
  v_category text := nullif(trim(p_category), '');
begin
  perform private.require_access(p_org, array['absences', 'records', 'payroll']::public.app_module[], 'edit');
  if p_employees is null or cardinality(p_employees) not between 1 and 500 then
    raise exception 'invalid employees' using errcode = '22023';
  end if;
  select array_agg(distinct x) into v_ids from unnest(p_employees) x where x is not null;
  if v_ids is null or (select count(*) from public.employees e
                       where e.organization_id = p_org and e.id = any (v_ids)) <> cardinality(v_ids) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_effective_from is null or p_effective_from < '2000-01-01'
     or p_effective_from > private.org_today(p_org) + 366 then
    raise exception 'invalid effective date' using errcode = '22023';
  end if;
  if v_category is not null and length(v_category) > 60 then
    raise exception 'invalid category' using errcode = '22023';
  end if;
  if p_agreement is not null then
    -- Locks the row: archive_labor_agreement (for update) waits, or this sees it archived.
    perform 1 from public.labor_agreements a
    where a.organization_id = p_org and a.id = p_agreement and a.archived_at is null
    for share;
    if not found then
      raise exception 'invalid agreement' using errcode = '22023';
    end if;
  end if;

  foreach v_emp in array v_ids loop
    perform private.lock_employee(p_org, v_emp);
    if (select count(*) from public.employee_labor_agreements a
        where a.organization_id = p_org and a.employee_id = v_emp and a.effective_from <> p_effective_from) >= 50 then
      raise exception 'too many assignments' using errcode = '22023';
    end if;
    v_from := private.employee_agreement(p_org, v_emp, p_effective_from);
    insert into public.employee_labor_agreements (organization_id, employee_id, agreement_id, effective_from,
      category, created_by)
    values (p_org, v_emp, p_agreement, p_effective_from, v_category, (select auth.uid()))
    on conflict (organization_id, employee_id, effective_from)
      do update set agreement_id = excluded.agreement_id, category = excluded.category,
                    created_by = excluded.created_by, created_at = now();
    perform private.write_audit(p_org, 'labor_agreement.assigned', 'employee', v_emp::text,
      jsonb_build_object('effectiveFrom', p_effective_from, 'from', v_from, 'to', p_agreement,
        'resolvedTo', private.employee_agreement(p_org, v_emp, p_effective_from)), p_ip);
  end loop;
  -- Company ceiling, below the 20,000 rows the settings screen reads (fetchAllPages HARD_CAP).
  if (select count(*) from public.employee_labor_agreements a where a.organization_id = p_org) > 15000 then
    raise exception 'too many assignments' using errcode = '22023';
  end if;
  return cardinality(v_ids);
end;
$$;

-- From 20270104001000_labor_agreements.sql.
create or replace function public.set_labor_agreement_default(p_org uuid, p_scope public.labor_agreement_scope,
  p_target uuid, p_agreement uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['absences']::public.app_module[], 'edit');
  if p_scope is null then
    raise exception 'invalid scope' using errcode = '22023';
  end if;
  if p_scope = 'organization' and (p_target is not null or p_agreement is null) then
    raise exception 'invalid default' using errcode = '22023';
  end if;
  if p_scope = 'location' and not exists (
    select 1 from public.locations l where l.organization_id = p_org and l.id = p_target) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_scope = 'department' and not exists (
    select 1 from public.departments d where d.organization_id = p_org and d.id = p_target) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_agreement is not null then
    -- Locks the row: archive_labor_agreement (for update) waits, or this sees it archived.
    perform 1 from public.labor_agreements a
    where a.organization_id = p_org and a.id = p_agreement and a.archived_at is null
    for share;
    if not found then
      raise exception 'invalid agreement' using errcode = '22023';
    end if;
  end if;

  if p_agreement is null then
    delete from public.labor_agreement_defaults d
     where d.organization_id = p_org and d.scope = p_scope
       and coalesce(d.location_id, d.department_id) = p_target;
  else
    insert into public.labor_agreement_defaults (organization_id, scope, location_id, department_id, agreement_id,
      updated_by)
    values (p_org, p_scope,
      case when p_scope = 'location' then p_target end,
      case when p_scope = 'department' then p_target end,
      p_agreement, (select auth.uid()))
    on conflict (organization_id, scope, coalesce(location_id, department_id, '00000000-0000-0000-0000-000000000000'))
      do update set agreement_id = excluded.agreement_id, updated_by = excluded.updated_by;
  end if;
  perform private.write_audit(p_org, 'labor_agreement.default_set', 'organization', p_org::text,
    jsonb_build_object('scope', p_scope, 'target', p_target, 'agreementId', p_agreement), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- 5. New companies: ledger start no earlier than the holiday catalog
-- ---------------------------------------------------------------------------
-- From 20270104000000_holidays.sql: the year before creation, but not before the first year of
-- the country's catalog (nor after the current year).
create or replace function private.organizations_seed_time_off_settings()
returns trigger
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_year integer := coalesce(extract(year from private.org_today(new.id))::integer,
    extract(year from now())::integer);
  v_first integer;
begin
  select min(extract(year from h.on_date))::integer into v_first
  from public.holidays h where h.country_code = coalesce(new.country_code, 'AR');
  insert into public.org_time_off_settings (organization_id, default_country_code, ledger_start_year)
  values (new.id, coalesce(new.country_code, 'AR'),
    least(v_year, greatest(v_year - 1, coalesce(v_first, v_year - 1))))
  on conflict (organization_id) do nothing;
  return new;
end;
$$;

revoke all on function
  private.absence_request_days(uuid, uuid, date, date, public.absence_half_day),
  private.balance_inputs_for(uuid, uuid),
  private.labor_agreement_audit(public.labor_agreements),
  private.labor_agreement_days_audit(uuid, uuid, integer),
  private.organizations_seed_time_off_settings()
  from public, anon, authenticated, service_role;
revoke all on function
  public.save_labor_agreement_days(uuid, uuid, integer, jsonb, inet),
  public.assign_labor_agreement(uuid, uuid[], uuid, date, text, inet),
  public.set_labor_agreement_default(uuid, public.labor_agreement_scope, uuid, uuid, inet)
  from public, anon, service_role;
grant execute on function
  public.save_labor_agreement_days(uuid, uuid, integer, jsonb, inet),
  public.assign_labor_agreement(uuid, uuid[], uuid, date, text, inet),
  public.set_labor_agreement_default(uuid, public.labor_agreement_scope, uuid, uuid, inet)
  to authenticated;

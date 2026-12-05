-- People analytics computed in the database (replaces the client-side model that loaded the full
-- roster in the browser).
--
-- public.analytics_people returns code-keyed raw figures (counts and day sums) for the period and
-- area; src/lib/analytics/people.ts turns them into the shape the analytics page renders
-- (ratios, rounding, sorting and translated labels stay in TypeScript, so the numbers match the
-- previous model exactly).
--
-- Definitions (identical to the previous src/lib/analytics-model.ts):
--   * population: every roster row except "upcoming" hires (no exit date, hire date after today
--     and stage <> 'active'), optionally restricted to one department (by name).
--   * active on D: hire_date <= D and (exit_date is null or exit_date > D).
--   * hires in [a, b]: hire_date in [a, b]. Exits in [a, b]: exit_date in [a, b] and <= today.
--   * annualized turnover for [a, b] = exits / ((active on a + active on b) / 2, or 1 if 0)
--     * 365 / (days(a, b) + 1) * 100 (computed in TypeScript from these figures).
--
-- Security: security invoker, so RLS on employees / departments / locations / exit_details
-- applies to the caller exactly as on employee_roster; on top of that the caller needs
-- analytics:view. Read-only, so there is no audit_log entry.

-- Mirrors JavaScript Date.setUTCFullYear(y + dy, m + dm, d + dd): months and days overflow
-- instead of clamping (Mar 31 minus one month is Mar 3), like the `shift` helper of the UI.
create or replace function private.analytics_shift(d date, dy integer, dm integer, dd integer)
returns date
language sql immutable set search_path = ''
as $$
  select (make_date(extract(year from d)::integer + dy, 1, 1)
    + make_interval(months => extract(month from d)::integer - 1 + dm)
    + make_interval(days => extract(day from d)::integer - 1 + dd))::date;
$$;

create type private.analytics_person as (
  file_number integer,
  dept text,
  country text,
  hire date,
  exit date,
  exit_type public.exit_type,
  reason text,
  gender public.gender,
  birth date,
  modality public.work_modality,
  full_name text
);

create or replace function public.analytics_people(
  p_org uuid,
  p_from date,
  p_to date,
  p_area text default 'all',
  p_today date default null
)
returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  v_today date;
  v_area text := coalesce(nullif(p_area, ''), 'all');
  v_to date;
  v_span integer;
  v_prev_to date;
  v_prev_from date;
  v_ly_from date;
  v_ly_to date;
  v_to_m1 date;
  v_to_y1 date;
  v_year integer;
  v_people private.analytics_person[];
  v_hc_dates date[];
  v_ra date[];
  v_rb date[];
  v_last_q date;
  y integer;
  v_a date;
  v_b date;
  v_result jsonb;
begin
  if not private.can_access(p_org, 'analytics', 'view') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null then
    raise exception 'invalid period' using errcode = '22023';
  end if;

  v_today := coalesce(p_today, private.org_today(p_org));
  v_to := greatest(p_from, p_to);
  v_span := greatest(1, (v_to - p_from) + 1);
  v_prev_to := p_from - 1;
  v_prev_from := v_prev_to - (v_span - 1);
  v_ly_from := private.analytics_shift(p_from, -1, 0, 0);
  v_ly_to := private.analytics_shift(v_to, -1, 0, 0);
  v_to_m1 := private.analytics_shift(v_to, 0, -1, 0);
  v_to_y1 := v_ly_to;
  v_year := extract(year from v_to)::integer;

  -- Same rows and order (file number) as employee_roster, narrowed to the columns used here.
  select coalesce(array_agg(row(
      e.file_number, d.name, nullif(nullif(l.country, '—'), ''), e.hire_date, e.exit_date, x.exit_type,
      nullif(x.reason, ''), e.gender, e.birth_date, e.modality, e.full_name
    )::private.analytics_person order by e.file_number), '{}')
    into v_people
  from public.employees e
  join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
  left join public.locations l on l.organization_id = e.organization_id and l.id = e.location_id
  left join lateral (
    select xd.exit_type, xd.reason
    from public.exit_details xd
    where e.exit_date is not null
      and xd.organization_id = e.organization_id and xd.employee_id = e.id and xd.status <> 'cancelled'
    order by xd.created_at desc
    limit 1
  ) x on true
  where e.organization_id = p_org
    and not (e.exit_date is null and e.hire_date > v_today and e.stage <> 'active')
    and (v_area = 'all' or d.name = v_area);

  -- Dates where headcount is needed.
  v_hc_dates := array[p_from, v_to, v_prev_from, v_prev_to, v_ly_from, v_ly_to, v_to_m1];
  -- Ranges where hires / exits are needed.
  v_ra := array[p_from, v_prev_from, v_ly_from, v_to_y1];
  v_rb := array[v_to, v_prev_to, v_ly_to, v_to];
  foreach y in array array[v_year, v_year - 1] loop
    v_hc_dates := v_hc_dates || make_date(y, 1, 1);
    for m in 1..12 loop
      v_a := make_date(y, m, 1);
      v_b := private.analytics_shift(v_a, 0, 1, -1);
      v_hc_dates := v_hc_dates || v_b || least(v_b, v_today);
      v_ra := v_ra || v_a || make_date(y, 1, 1);
      v_rb := v_rb || v_b || v_b;
    end loop;
  end loop;
  for k in v_year - 4..v_year loop
    v_ra := v_ra || make_date(k, 1, 1);
    v_rb := v_rb || make_date(k, 12, 31);
  end loop;

  v_last_q := make_date(v_year, ((extract(month from v_to)::integer - 1) / 3) * 3 + 1, 1);

  with p as (select * from unnest(v_people)),
  active_now as (select * from p where p.hire <= v_to and (p.exit is null or p.exit > v_to)),
  period_exits as (
    select * from p where p.exit between p_from and v_to and p.exit <= v_today
  ),
  period_hires as (select * from p where p.hire between p_from and v_to),
  areas as (select p.dept as name, min(p.file_number) as first from p group by p.dept),
  countries as (
    select p.country as name, min(p.file_number) as first from p where p.country is not null group by p.country
  ),
  cohorts as (
    select k, private.analytics_shift(v_last_q, 0, -3 * k, 0) as qs from generate_series(0, 7) k
  )
  select jsonb_build_object(
    'today', v_today,
    'from', p_from,
    'to', v_to,
    'rosterCount', (select count(*) from public.employees e where e.organization_id = p_org),
    'hc', (
      select jsonb_object_agg(dt::text, (
        select count(*) from p where p.hire <= dt and (p.exit is null or p.exit > dt)))
      from (select distinct unnest(v_hc_dates) as dt) s
    ),
    -- [hires, exits, sum of days to exit, hires with 30+ days, exits before 182 days]
    'ranges', (
      select jsonb_object_agg(a::text || '_' || b::text, jsonb_build_array(
        (select count(*) from p where p.hire between a and b),
        (select count(*) from p where p.exit between a and b and p.exit <= v_today),
        (select coalesce(sum(greatest(0, p.exit - p.hire)), 0) from p
          where p.exit between a and b and p.exit <= v_today),
        (select count(*) from p where p.hire between a and b and greatest(0, v_today - p.hire) >= 30),
        (select count(*) from p where p.exit between a and b and p.exit <= v_today
          and greatest(0, p.exit - p.hire) < 182)
      ))
      from (select distinct a, b from unnest(v_ra, v_rb) r(a, b)) s
    ),
    -- [sum of tenure days, active count]
    'tenure', (
      select jsonb_object_agg(dt::text, jsonb_build_array(
        (select coalesce(sum(greatest(0, dt - p.hire)), 0) from p
          where p.hire <= dt and (p.exit is null or p.exit > dt)),
        (select count(*) from p where p.hire <= dt and (p.exit is null or p.exit > dt))))
      from unnest(array[v_to, v_to_m1, v_to_y1]) dt
    ),
    'allExits', (
      select jsonb_build_array(coalesce(sum(greatest(0, p.exit - p.hire)), 0), count(*))
      from p where p.exit <= v_today
    ),
    'areas', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', ar.name,
        'hcFrom', (select count(*) from p where p.dept = ar.name and p.hire <= p_from and (p.exit is null or p.exit > p_from)),
        'hcTo', (select count(*) from p where p.dept = ar.name and p.hire <= v_to and (p.exit is null or p.exit > v_to)),
        'hcYearAgo', (select count(*) from p where p.dept = ar.name and p.hire <= v_to_y1 and (p.exit is null or p.exit > v_to_y1)),
        'exits', (select count(*) from p where p.dept = ar.name and p.exit between p_from and v_to and p.exit <= v_today),
        'exits12', (select count(*) from p where p.dept = ar.name and p.exit between v_to_y1 and v_to and p.exit <= v_today)
      ) order by ar.first), '[]')
      from areas ar
    ),
    'countries', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', c.name,
        'hcFrom', (select count(*) from p where p.country = c.name and p.hire <= p_from and (p.exit is null or p.exit > p_from)),
        'hcTo', (select count(*) from p where p.country = c.name and p.hire <= v_to and (p.exit is null or p.exit > v_to)),
        'exits', (select count(*) from p where p.country = c.name and p.exit between p_from and v_to and p.exit <= v_today)
      ) order by c.first), '[]')
      from countries c
    ),
    'periodExits', jsonb_build_object(
      'byArea', (select coalesce(jsonb_object_agg(g.dept, g.n), '{}') from (
        select dept, count(*) as n from period_exits group by dept) g),
      'byTenure', (select coalesce(jsonb_object_agg(g.b, g.n), '{}') from (
        select case
            when greatest(0, exit - hire) < 91 then 'm0to3'
            when greatest(0, exit - hire) < 182 then 'm3to6'
            when greatest(0, exit - hire) < 365 then 'm6to12'
            when greatest(0, exit - hire) < 730 then 'y1to2'
            else 'y2plus' end as b, count(*) as n
        from period_exits group by 1) g),
      'early90', (select count(*) from period_exits where greatest(0, exit - hire) < 90),
      'voluntary', (select count(*) from period_exits where exit_type = 'resignation'),
      'involuntary', (select count(*) from period_exits where exit_type = 'termination'),
      'reasons', (select coalesce(jsonb_agg(jsonb_build_array(g.reason, g.n) order by g.n desc, g.first), '[]') from (
        select reason, count(*) as n, min(file_number) as first from period_exits
        where reason is not null group by reason) g)
    ),
    -- Hires of the period with at least 3, 5, 7, 30 and 35 days since joining.
    'funnel', (
      select jsonb_build_array(
        count(*) filter (where greatest(0, v_today - hire) >= 3),
        count(*) filter (where greatest(0, v_today - hire) >= 5),
        count(*) filter (where greatest(0, v_today - hire) >= 7),
        count(*) filter (where greatest(0, v_today - hire) >= 30),
        count(*) filter (where greatest(0, v_today - hire) >= 35))
      from period_hires
    ),
    'cohorts', (
      select jsonb_agg(jsonb_build_object(
        'start', c.qs,
        'end', private.analytics_shift(c.qs, 0, 3, -1),
        'hires', (select count(*) from p where p.hire between c.qs and private.analytics_shift(c.qs, 0, 3, -1)),
        'stayed', jsonb_build_array(
          (select count(*) from p where p.hire between c.qs and private.analytics_shift(c.qs, 0, 3, -1)
            and (p.exit is null or p.exit > private.analytics_shift(p.hire, 0, 3, 0))),
          (select count(*) from p where p.hire between c.qs and private.analytics_shift(c.qs, 0, 3, -1)
            and (p.exit is null or p.exit > private.analytics_shift(p.hire, 0, 6, 0))),
          (select count(*) from p where p.hire between c.qs and private.analytics_shift(c.qs, 0, 3, -1)
            and (p.exit is null or p.exit > private.analytics_shift(p.hire, 0, 12, 0))))
      ) order by c.k desc)
      from cohorts c
    ),
    -- Composition of the people active on `to`; `first` keeps the roster order for ties.
    'composition', jsonb_build_object(
      'gender', (select coalesce(jsonb_agg(jsonb_build_array(g.k, g.n) order by g.n desc, g.first), '[]') from (
        select case gender when 'female' then 'women' when 'male' then 'men'
            when 'non_binary' then 'nonBinary' else 'notReported' end as k,
          count(*) as n, min(file_number) as first
        from active_now group by 1) g),
      'modality', (select coalesce(jsonb_agg(jsonb_build_array(g.modality, g.n) order by g.n desc, g.first), '[]') from (
        select modality, count(*) as n, min(file_number) as first from active_now group by modality) g),
      'area', (select coalesce(jsonb_agg(jsonb_build_array(g.dept, g.n, g.days) order by g.n desc, g.first), '[]') from (
        select dept, count(*) as n, min(file_number) as first, sum(greatest(0, v_to - hire)) as days
        from active_now group by dept) g),
      'country', (select coalesce(jsonb_agg(jsonb_build_array(g.country, g.n) order by g.n desc, g.first), '[]') from (
        select country, count(*) as n, min(file_number) as first from active_now group by country) g),
      'age', (select coalesce(jsonb_object_agg(g.b, g.n), '{}') from (
        select case
            when floor(greatest(0, v_to - birth) / 365.25) <= 25 then '18-25'
            when floor(greatest(0, v_to - birth) / 365.25) <= 35 then '26-35'
            when floor(greatest(0, v_to - birth) / 365.25) <= 45 then '36-45'
            else '46+' end as b, count(*) as n
        from active_now where birth is not null group by 1) g),
      'tenure', (select coalesce(jsonb_object_agg(g.b, g.n), '{}') from (
        select case
            when greatest(0, v_to - hire) < 91 then 'm0to3'
            when greatest(0, v_to - hire) < 182 then 'm3to6'
            when greatest(0, v_to - hire) < 365 then 'm6to12'
            when greatest(0, v_to - hire) < 730 then 'y1to2'
            else 'y2plus' end as b, count(*) as n
        from active_now group by 1) g),
      'birthMonth', (select coalesce(jsonb_object_agg(g.mo, g.n), '{}') from (
        select extract(month from birth)::integer as mo, count(*) as n
        from active_now where birth is not null group by 1) g)
    ),
    -- Next work anniversaries within 60 days of today (people active today).
    'anniversaries', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', s.full_name, 'area', s.dept, 'years', s.years, 'when', s.nxt
      ) order by s.nxt, s.file_number), '[]')
      from (
        select r.*
        from (
          select q.*,
            extract(year from q.nxt_date)::integer - extract(year from q.hire)::integer as years
          from (
            select t.*,
              -- Same as the UI: "YYYY" + "-MM-DD" of the hire date; Feb 29 of a common year
              -- counts as Mar 1 for the distance but keeps its label.
              private.analytics_shift(make_date(t.y, 1, 1), 0,
                extract(month from t.hire)::integer - 1, extract(day from t.hire)::integer - 1) as nxt_date,
              t.y::text || to_char(t.hire, '-MM-DD') as nxt
            from (
              select p.full_name, p.dept, p.hire, p.file_number,
                case when extract(year from v_today)::integer::text || to_char(p.hire, '-MM-DD') < v_today::text
                  then extract(year from v_today)::integer + 1
                  else extract(year from v_today)::integer end as y
              from p
              where p.hire <= v_today and (p.exit is null or p.exit > v_today)
            ) t
          ) q
        ) r
        where r.years > 0 and greatest(0, r.nxt_date - v_today) <= 60
        order by r.nxt, r.file_number
        limit 4
      ) s
    )
  ) into v_result;

  return v_result;
end;
$$;

revoke all on function private.analytics_shift(date, integer, integer, integer) from public, anon;
grant execute on function private.analytics_shift(date, integer, integer, integer) to authenticated, service_role;
revoke all on type private.analytics_person from public, anon;
grant usage on type private.analytics_person to authenticated, service_role;
revoke all on function public.analytics_people(uuid, date, date, text, date) from public, anon;
grant execute on function public.analytics_people(uuid, date, date, text, date) to authenticated, service_role;

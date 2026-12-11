-- Employee portal: company directory and company calendar (privacy by design).
--
-- * public.portal_directory_settings: which directory fields every employee sees (owner/admin).
--   No row = name plus position, leader, area, office and work email. Name is always shown.
-- * public.employee_directory_profiles: each person's WhatsApp and their opt-ins for the personal
--   fields (birthday, nationality, languages, WhatsApp), all off by default. Only the person sets
--   the opt-ins (portal); HR (records edit) can correct the WhatsApp number, never an opt-in.
-- * A personal field is shown only when the company shows it AND the person opted in. Birthday
--   leaves the database as MM-DD only, never with the year. Nationality and languages come from
--   employee_personal; country/region from the work location; the office only for on-site or
--   hybrid people.
-- * Employees never read these tables: everything goes through security definer RPCs bound to
--   private.current_employee that build each row with the allowed columns only. Listed people:
--   active, onboarding from their hire date, and offboarding until their exit date (no upcoming
--   hires, not even in preboarding, and no exited records). Unlisted viewers (upcoming hires
--   with a portal account) do not see the directory or the calendar yet.
-- * portal_calendar: holidays of the viewer, opted-in birthdays, and absences as name + dates
--   only (never the type, notes, half day or the request), when the company shows absences.

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create or replace function private.directory_fields()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['position', 'leader', 'department', 'office', 'modality', 'region', 'work_email', 'birthday',
    'nationality', 'languages', 'whatsapp']::text[];
$$;

-- Fields that also need the person's own opt-in.
create or replace function private.directory_personal_fields()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['birthday', 'nationality', 'languages', 'whatsapp']::text[];
$$;

create table public.portal_directory_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  visible_fields text[] not null default array['position', 'leader', 'department', 'office', 'work_email']::text[]
    check (visible_fields <@ private.directory_fields() and cardinality(visible_fields) <= 11),
  show_absences boolean not null default true,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index portal_directory_settings_updated_by_idx on public.portal_directory_settings (updated_by);

create table public.employee_directory_profiles (
  employee_id uuid primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  whatsapp text check (whatsapp ~ '^\+?[0-9][0-9 ()-]{5,23}$'),
  show_birthday boolean not null default false,
  show_nationality boolean not null default false,
  show_languages boolean not null default false,
  show_whatsapp boolean not null default false,
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create index employee_directory_profiles_org_idx on public.employee_directory_profiles (organization_id, employee_id);
create index employee_directory_profiles_updated_by_idx on public.employee_directory_profiles (updated_by);

create trigger employee_directory_profiles_same_org before update on public.employee_directory_profiles
  for each row execute function private.portal_same_org();

alter table public.portal_directory_settings enable row level security;
alter table public.portal_directory_settings force row level security;
alter table public.employee_directory_profiles enable row level security;
alter table public.employee_directory_profiles force row level security;
-- No policies and no grants for authenticated / anon: RPCs only. service_role reads them for the
-- organization export.
revoke all on public.portal_directory_settings, public.employee_directory_profiles
  from public, anon, authenticated, service_role;
grant select on public.portal_directory_settings, public.employee_directory_profiles to service_role;

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function private.directory_visible_fields(p_org uuid)
returns text[]
language sql stable security definer set search_path = ''
as $$
  select coalesce((select s.visible_fields from public.portal_directory_settings s where s.organization_id = p_org),
    array['position', 'leader', 'department', 'office', 'work_email']::text[]);
$$;

-- Whether an employee is listed in the directory today: active, onboarding once the hire date
-- arrived (preboarding can start earlier and the hire can still be cancelled), and offboarding
-- until the exit date.
create or replace function private.directory_listed(e public.employees, p_today date)
returns boolean
language sql stable set search_path = ''
as $$
  select e.stage = 'active'
    or (e.stage = 'onboarding' and e.hire_date <= p_today)
    or (e.stage = 'offboarding' and (e.exit_date is null or e.exit_date >= p_today));
$$;

-- Whether the portal viewer is listed themselves: an upcoming hire with a portal account does
-- not see the directory or who is out yet.
create or replace function private.directory_viewer_listed(p_org uuid, p_employee uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select coalesce((select private.directory_listed(e, private.org_today(p_org)) from public.employees e
                   where e.organization_id = p_org and e.id = p_employee), false);
$$;

-- One directory entry with only the allowed columns (null = not shown).
create or replace function private.directory_entry(p_org uuid, p_employee uuid, p_fields text[], p_today date)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', e.id,
    'firstName', e.first_name,
    'lastName', e.last_name,
    'position', case when 'position' = any (p_fields) then e.position end,
    'managerId', case when 'leader' = any (p_fields) and m.id is not null and private.directory_listed(m, p_today)
                      then m.id end,
    'managerName', case when 'leader' = any (p_fields) and m.id is not null and private.directory_listed(m, p_today)
                        then m.full_name end,
    'department', case when 'department' = any (p_fields) then d.name end,
    'office', case when 'office' = any (p_fields) and e.modality in ('on_site', 'hybrid') and l.id is not null
                   then nullif(concat_ws(', ', nullif(l.city, ''), l.country), '') end,
    'modality', case when 'modality' = any (p_fields) then e.modality end,
    'country', case when 'region' = any (p_fields) and l.id is not null then l.country end,
    'region', case when 'region' = any (p_fields) and l.id is not null then r.name end,
    'workEmail', case when 'work_email' = any (p_fields) then e.work_email::text end,
    'birthday', case when 'birthday' = any (p_fields) and coalesce(dp.show_birthday, false) and e.birth_date is not null
                     then to_char(e.birth_date, 'MM-DD') end,
    'nationality', case when 'nationality' = any (p_fields) and coalesce(dp.show_nationality, false)
                        then nullif(p.nationality, '') end,
    'languages', case when 'languages' = any (p_fields) and coalesce(dp.show_languages, false)
                        and (p.native_language is not null or cardinality(p.secondary_languages) > 0)
                      then to_jsonb(array_remove(array[p.native_language], null)
                        || coalesce(array(select x from unnest(p.secondary_languages) x
                                          where x is distinct from p.native_language), '{}')) end,
    'whatsapp', case when 'whatsapp' = any (p_fields) and coalesce(dp.show_whatsapp, false) then dp.whatsapp end)
  from public.employees e
  left join public.employees m on m.organization_id = e.organization_id and m.id = e.manager_id
  left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
  left join public.locations l on l.organization_id = e.organization_id and l.id = e.location_id
  left join public.holiday_regions r on r.subdivision_code = l.subdivision_code
  left join public.employee_personal p on p.organization_id = e.organization_id and p.employee_id = e.id
  left join public.employee_directory_profiles dp on dp.organization_id = e.organization_id and dp.employee_id = e.id
  where e.organization_id = p_org and e.id = p_employee;
$$;

-- ---------------------------------------------------------------------------
-- Portal reads and writes (current_employee)
-- ---------------------------------------------------------------------------
create or replace function public.portal_directory(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v_fields text[];
  v_today date;
begin
  if v_emp is null or not private.directory_viewer_listed(p_org, v_emp) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_fields := private.directory_visible_fields(p_org);
  v_today := private.org_today(p_org);
  return jsonb_build_object(
    'fields', to_jsonb(v_fields),
    'people', coalesce((
      select jsonb_agg(private.directory_entry(p_org, e.id, v_fields, v_today) order by e.first_name, e.last_name, e.id)
      from public.employees e
      where e.organization_id = p_org and private.directory_listed(e, v_today)), '[]'::jsonb));
end;
$$;

-- The person's own directory profile: their opt-ins, WhatsApp, the company's visible fields and
-- how their own entry looks to colleagues.
create or replace function public.portal_directory_profile(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v_fields text[];
  dp public.employee_directory_profiles;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_fields := private.directory_visible_fields(p_org);
  select * into dp from public.employee_directory_profiles x where x.organization_id = p_org and x.employee_id = v_emp;
  return jsonb_build_object(
    'fields', to_jsonb(v_fields),
    'whatsapp', dp.whatsapp,
    'showBirthday', coalesce(dp.show_birthday, false),
    'showNationality', coalesce(dp.show_nationality, false),
    'showLanguages', coalesce(dp.show_languages, false),
    'showWhatsapp', coalesce(dp.show_whatsapp, false),
    'entry', private.directory_entry(p_org, v_emp, v_fields, private.org_today(p_org)));
end;
$$;

-- p_patch: any of whatsapp (string or null), showBirthday, showNationality, showLanguages,
-- showWhatsapp (booleans). Audited with the changed field names only.
create or replace function public.portal_save_directory_profile(p_org uuid, p_patch jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v_old public.employee_directory_profiles;
  v_new public.employee_directory_profiles;
  v_changed text[];
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) k
                where k not in ('whatsapp', 'showBirthday', 'showNationality', 'showLanguages', 'showWhatsapp'))
     or exists (select 1 from jsonb_each(p_patch) x
                where x.key <> 'whatsapp' and jsonb_typeof(x.value) <> 'boolean')
     or (p_patch ? 'whatsapp' and jsonb_typeof(p_patch -> 'whatsapp') not in ('string', 'null')) then
    raise exception 'invalid profile' using errcode = '22023';
  end if;
  insert into public.employee_directory_profiles (employee_id, organization_id) values (v_emp, p_org)
  on conflict (employee_id) do nothing;
  select * into v_old from public.employee_directory_profiles x where x.employee_id = v_emp for update;
  v_new := v_old;
  if p_patch ? 'whatsapp' then
    v_new.whatsapp := nullif(trim(p_patch ->> 'whatsapp'), '');
    if v_new.whatsapp is not null and v_new.whatsapp !~ '^\+?[0-9][0-9 ()-]{5,23}$' then
      raise exception 'invalid whatsapp' using errcode = '22023';
    end if;
  end if;
  v_new.show_birthday := coalesce((p_patch ->> 'showBirthday')::boolean, v_old.show_birthday);
  v_new.show_nationality := coalesce((p_patch ->> 'showNationality')::boolean, v_old.show_nationality);
  v_new.show_languages := coalesce((p_patch ->> 'showLanguages')::boolean, v_old.show_languages);
  v_new.show_whatsapp := coalesce((p_patch ->> 'showWhatsapp')::boolean, v_old.show_whatsapp);
  select coalesce(array_agg(f order by f), '{}') into v_changed
  from unnest(array['whatsapp', 'show_birthday', 'show_nationality', 'show_languages', 'show_whatsapp']) f
  where to_jsonb(v_new) -> f is distinct from to_jsonb(v_old) -> f;
  if cardinality(v_changed) > 0 then
    update public.employee_directory_profiles x set
      whatsapp = v_new.whatsapp, show_birthday = v_new.show_birthday, show_nationality = v_new.show_nationality,
      show_languages = v_new.show_languages, show_whatsapp = v_new.show_whatsapp,
      updated_by = (select auth.uid()), updated_at = now()
    where x.employee_id = v_emp;
    perform private.write_portal_audit(p_org, 'directory_profile.updated', 'employee', v_emp::text,
      jsonb_build_object('fields', to_jsonb(v_changed)), p_ip);
  end if;
  return public.portal_directory_profile(p_org);
end;
$$;

-- Company calendar of the portal for [p_from, p_to] (at most 93 days). Holidays and birthdays for
-- any month; absences only from the first day of last month to the end of the month a year ahead
-- (absencesFrom / absencesTo), so nobody can rebuild colleagues' absence history.
create or replace function public.portal_calendar(p_org uuid, p_from date, p_to date)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v_fields text[];
  v_today date;
  v_location uuid;
  v_country text;
  v_sub text;
  v_show_absences boolean;
  v_holidays jsonb;
  v_birthdays jsonb := '[]'::jsonb;
  v_absences jsonb := '[]'::jsonb;
  v_abs_from date;
  v_abs_to date;
begin
  if v_emp is null or not private.directory_viewer_listed(p_org, v_emp) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 92 then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  v_fields := private.directory_visible_fields(p_org);
  v_today := private.org_today(p_org);
  v_abs_from := (date_trunc('month', v_today) - interval '1 month')::date;
  v_abs_to := (date_trunc('month', v_today) + interval '13 months' - interval '1 day')::date;
  select e.location_id into v_location from public.employees e where e.organization_id = p_org and e.id = v_emp;
  select r.country_code, r.subdivision_code into v_country, v_sub from private.location_region(p_org, v_location) r;
  v_show_absences := coalesce((select s.show_absences from public.portal_directory_settings s
                               where s.organization_id = p_org), true);

  -- Holidays and days off of the viewer (their location and agreement), with a name when known.
  select coalesce(jsonb_agg(jsonb_build_object('date', d.on_date, 'kind', d.kind,
           'nameEs', coalesce(h.name_es, oh.name), 'nameEn', coalesce(h.name_en, oh.name)) order by d.on_date), '[]'::jsonb)
    into v_holidays
  from private.employee_days_off(p_org, v_emp, p_from, p_to) d
  left join lateral (
    select x.name_es, x.name_en from public.holidays x
    where x.country_code = v_country and (x.subdivision_code is null or x.subdivision_code = v_sub)
      and x.on_date = d.on_date
    order by x.subdivision_code nulls first limit 1) h on true
  left join lateral (
    select x.name from public.org_holidays x
    where x.organization_id = p_org and x.on_date = d.on_date
      and (x.location_id is null or x.location_id = v_location)
    order by x.location_id nulls last limit 1) oh on true;

  -- Birthdays: company shows them and the person opted in. Day and month only.
  if 'birthday' = any (v_fields) then
    select coalesce(jsonb_agg(jsonb_build_object('employeeId', b.id, 'firstName', b.first_name,
             'lastName', b.last_name, 'date', b.on_date) order by b.on_date, b.first_name, b.id), '[]'::jsonb)
      into v_birthdays
    from (
      select e.id, e.first_name, e.last_name,
        -- 29 February is celebrated on the 28th in non-leap years.
        make_date(y, extract(month from e.birth_date)::int,
          least(extract(day from e.birth_date)::int,
                extract(day from (make_date(y, extract(month from e.birth_date)::int, 1)
                                  + interval '1 month - 1 day'))::int)) as on_date
      from public.employees e
      join public.employee_directory_profiles dp on dp.organization_id = e.organization_id and dp.employee_id = e.id
      cross join generate_series(extract(year from p_from)::int, extract(year from p_to)::int) y
      where e.organization_id = p_org and e.birth_date is not null and dp.show_birthday
        and private.directory_listed(e, v_today)
    ) b
    where b.on_date between p_from and p_to;
  end if;

  -- Who is out: name and dates only (confirmed absences, never requests, types or notes).
  if v_show_absences then
    select coalesce(jsonb_agg(jsonb_build_object('employeeId', e.id, 'firstName', e.first_name,
             'lastName', e.last_name, 'startOn', a.start_on, 'endOn', a.end_on)
             order by a.start_on, e.first_name, e.id), '[]'::jsonb)
      into v_absences
    from public.absences a
    join public.employees e on e.organization_id = a.organization_id and e.id = a.employee_id
    where a.organization_id = p_org and a.cancelled_at is null
      and a.start_on <= least(p_to, v_abs_to) and a.end_on >= greatest(p_from, v_abs_from)
      and private.directory_listed(e, v_today);
  end if;

  return jsonb_build_object('from', p_from, 'to', p_to, 'holidays', v_holidays, 'birthdays', v_birthdays,
    'absences', v_absences, 'showAbsences', v_show_absences, 'absencesFrom', v_abs_from, 'absencesTo', v_abs_to);
end;
$$;

-- ---------------------------------------------------------------------------
-- Company settings (owner / admin) and HR contact edit (records)
-- ---------------------------------------------------------------------------
create or replace function public.get_portal_directory_settings(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'visibleFields', to_jsonb(private.directory_visible_fields(p_org)),
    'showAbsences', coalesce((select s.show_absences from public.portal_directory_settings s
                              where s.organization_id = p_org), true));
end;
$$;

-- p_patch: visibleFields (array of directory fields) and/or showAbsences (boolean).
create or replace function public.save_portal_directory_settings(p_org uuid, p_patch jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old_fields text[];
  v_old_abs boolean;
  v_fields text[];
  v_abs boolean;
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) k where k not in ('visibleFields', 'showAbsences'))
     or (p_patch ? 'showAbsences' and jsonb_typeof(p_patch -> 'showAbsences') <> 'boolean')
     or (p_patch ? 'visibleFields' and (jsonb_typeof(p_patch -> 'visibleFields') <> 'array'
         or exists (select 1 from jsonb_array_elements(p_patch -> 'visibleFields') x
                    where jsonb_typeof(x) <> 'string' or not ((x #>> '{}') = any (private.directory_fields()))))) then
    raise exception 'invalid settings' using errcode = '22023';
  end if;
  perform 1 from public.organizations o where o.id = p_org for update;
  v_old_fields := private.directory_visible_fields(p_org);
  v_old_abs := coalesce((select s.show_absences from public.portal_directory_settings s
                         where s.organization_id = p_org), true);
  if p_patch ? 'visibleFields' then
    select coalesce(array_agg(f order by array_position(private.directory_fields(), f)), '{}') into v_fields
    from (select distinct x #>> '{}' as f from jsonb_array_elements(p_patch -> 'visibleFields') x) s;
  else
    v_fields := v_old_fields;
  end if;
  v_abs := coalesce((p_patch ->> 'showAbsences')::boolean, v_old_abs);
  insert into public.portal_directory_settings as s (organization_id, visible_fields, show_absences, updated_by)
  values (p_org, v_fields, v_abs, (select auth.uid()))
  on conflict (organization_id) do update set visible_fields = excluded.visible_fields,
    show_absences = excluded.show_absences, updated_by = excluded.updated_by, updated_at = now();
  if v_fields is distinct from v_old_fields or v_abs is distinct from v_old_abs then
    perform private.write_audit(p_org, 'portal_directory_settings.updated', 'organization', p_org::text,
      jsonb_build_object('visibleFields', to_jsonb(v_fields), 'showAbsences', v_abs), p_ip);
  end if;
  return public.get_portal_directory_settings(p_org);
end;
$$;

-- WhatsApp and opt-ins of one employee as HR sees them (records view). HR never sets opt-ins.
create or replace function public.get_employee_directory_contact(p_org uuid, p_employee uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  dp public.employee_directory_profiles;
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  if not exists (select 1 from public.employees e where e.organization_id = p_org and e.id = p_employee) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into dp from public.employee_directory_profiles x where x.organization_id = p_org and x.employee_id = p_employee;
  return jsonb_build_object('whatsapp', dp.whatsapp,
    'showBirthday', coalesce(dp.show_birthday, false), 'showNationality', coalesce(dp.show_nationality, false),
    'showLanguages', coalesce(dp.show_languages, false), 'showWhatsapp', coalesce(dp.show_whatsapp, false));
end;
$$;

create or replace function public.update_employee_directory_contact(p_org uuid, p_employee uuid, p_whatsapp text,
  p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old text;
  v_new text := nullif(trim(coalesce(p_whatsapp, '')), '');
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  perform private.lock_employee(p_org, p_employee);
  if v_new is not null and v_new !~ '^\+?[0-9][0-9 ()-]{5,23}$' then
    raise exception 'invalid whatsapp' using errcode = '22023';
  end if;
  insert into public.employee_directory_profiles (employee_id, organization_id) values (p_employee, p_org)
  on conflict (employee_id) do nothing;
  select x.whatsapp into v_old from public.employee_directory_profiles x where x.employee_id = p_employee for update;
  if v_old is distinct from v_new then
    update public.employee_directory_profiles x set whatsapp = v_new, updated_by = (select auth.uid()), updated_at = now()
    where x.employee_id = p_employee;
    perform private.write_audit(p_org, 'employee_directory.contact_updated', 'employee', p_employee::text,
      jsonb_build_object('fields', jsonb_build_array('whatsapp')), p_ip);
  end if;
  return public.get_employee_directory_contact(p_org, p_employee);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function private.directory_fields(), private.directory_personal_fields(),
  private.directory_visible_fields(uuid), private.directory_listed(public.employees, date),
  private.directory_viewer_listed(uuid, uuid),
  private.directory_entry(uuid, uuid, text[], date)
  from public, anon, authenticated, service_role;
-- The table check calls the validator as the writing role.
grant execute on function private.directory_fields() to authenticated, service_role;

revoke all on function public.portal_directory(uuid), public.portal_directory_profile(uuid),
  public.portal_save_directory_profile(uuid, jsonb, inet), public.portal_calendar(uuid, date, date),
  public.get_portal_directory_settings(uuid), public.save_portal_directory_settings(uuid, jsonb, inet),
  public.get_employee_directory_contact(uuid, uuid), public.update_employee_directory_contact(uuid, uuid, text, inet)
  from public, anon, service_role;
grant execute on function public.portal_directory(uuid), public.portal_directory_profile(uuid),
  public.portal_save_directory_profile(uuid, jsonb, inet), public.portal_calendar(uuid, date, date),
  public.get_portal_directory_settings(uuid), public.save_portal_directory_settings(uuid, jsonb, inet),
  public.get_employee_directory_contact(uuid, uuid), public.update_employee_directory_contact(uuid, uuid, text, inet)
  to authenticated;

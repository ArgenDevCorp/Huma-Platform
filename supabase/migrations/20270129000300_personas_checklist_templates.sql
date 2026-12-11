-- Personas backlog, PL-07: per-organization onboarding and offboarding checklist templates.
--
-- One optional row per (organization, kind). No row, or a row whose template is null (after a
-- reset), = the built-in default checklist in the organization's language
-- (src/lib/checklist-templates/defaults.ts), so every organization, present or future, starts
-- "seeded" without duplicating the default texts in SQL; the first save stores the edited copy.
-- A reset keeps the row and bumps its version, so versions never repeat and a tab that loaded
-- an older version always gets stale_version. Templates only shape NEW checklists: a person's checklist is
-- copied from the template when it is first saved (or materialized by the cron) and is never
-- rewritten when the template changes.
--
-- template = {"phases": [{"id", "title", "subtitle", "steps": [{"id", "title", "owner",
--   "offsetDays", "automation"?, "assignee"?}]}]}; offsetDays are relative to the hire date
-- (onboarding) or the exit date (offboarding).

create table public.checklist_templates (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  kind public.checklist_kind not null,
  template jsonb check (jsonb_typeof(template) = 'object' and pg_column_size(template) <= 65536),
  version integer not null default 1 check (version > 0),
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, kind)
);
create index checklist_templates_updated_by_idx on public.checklist_templates (updated_by);

create trigger checklist_templates_set_updated_at before update on public.checklist_templates
  for each row execute function private.set_updated_at();

alter table public.checklist_templates enable row level security;
alter table public.checklist_templates force row level security;

-- Read by whoever sees the module the checklist belongs to. Writes only through the RPCs.
create policy checklist_templates_select on public.checklist_templates for select to authenticated
  using (
    (kind = 'onboarding' and (select private.can_access(organization_id, 'onboarding', 'view')))
    or (kind = 'offboarding' and (select private.can_access(organization_id, 'offboarding', 'view')))
  );

revoke all on public.checklist_templates from public, anon, authenticated, service_role;
grant select on public.checklist_templates to authenticated;
grant select on public.checklist_templates to service_role;

-- ---------------------------------------------------------------------------
-- Validation (same limits as src/lib/checklist-templates/model.ts)
-- ---------------------------------------------------------------------------
create or replace function private.checklist_template_valid(p_kind public.checklist_kind, p_template jsonb)
returns boolean
language plpgsql stable set search_path = ''
as $$
declare
  ph jsonb;
  s jsonb;
  v_id numeric;
  v_offset numeric;
  v_phase_ids text[] := array[]::text[];
  v_step_ids numeric[] := array[]::numeric[];
begin
  -- Sequential checks: SQL does not promise short-circuit evaluation, and a cast or
  -- jsonb_array_length on the wrong json type would raise instead of returning false.
  if p_kind is null or jsonb_typeof(p_template) is distinct from 'object' then
    return false;
  end if;
  if jsonb_typeof(p_template -> 'phases') is distinct from 'array' or pg_column_size(p_template) > 65536 then
    return false;
  end if;
  if jsonb_array_length(p_template -> 'phases') not between 1 and 20 then
    return false;
  end if;
  for ph in select x from jsonb_array_elements(p_template -> 'phases') x loop
    if jsonb_typeof(ph) <> 'object' then
      return false;
    end if;
    if jsonb_typeof(ph -> 'id') is distinct from 'string'
       or jsonb_typeof(ph -> 'title') is distinct from 'string'
       or jsonb_typeof(coalesce(ph -> 'subtitle', '""'::jsonb)) <> 'string'
       or jsonb_typeof(ph -> 'steps') is distinct from 'array' then
      return false;
    end if;
    if (ph ->> 'id') !~ '^[A-Za-z0-9_-]{1,40}$'
       or (ph ->> 'id') = any (v_phase_ids)
       or length(trim(ph ->> 'title')) not between 1 and 120
       or length(coalesce(ph ->> 'subtitle', '')) > 200
       or jsonb_array_length(ph -> 'steps') > 50 then
      return false;
    end if;
    v_phase_ids := v_phase_ids || (ph ->> 'id');
    for s in select y from jsonb_array_elements(ph -> 'steps') y loop
      if jsonb_typeof(s) <> 'object' then
        return false;
      end if;
      if jsonb_typeof(s -> 'id') is distinct from 'number'
         or jsonb_typeof(s -> 'title') is distinct from 'string'
         or jsonb_typeof(s -> 'owner') is distinct from 'string'
         or jsonb_typeof(s -> 'offsetDays') is distinct from 'number'
         or jsonb_typeof(coalesce(s -> 'automation', 'null'::jsonb)) not in ('string', 'null')
         or coalesce(s -> 'assignee', 'null'::jsonb) not in ('null'::jsonb, '"buddy"'::jsonb) then
        return false;
      end if;
      v_id := (s ->> 'id')::numeric;
      v_offset := (s ->> 'offsetDays')::numeric;
      if v_id <> trunc(v_id) or v_id not between 1 and 9007199254740991 or v_id = any (v_step_ids)
         or v_offset <> trunc(v_offset) or v_offset not between -365 and 730
         or length(trim(s ->> 'title')) not between 1 and 200
         -- Same rule as a checklist task's area (validTask): every step has an owner.
         or length(trim(s ->> 'owner')) not between 1 and 120
         or length(coalesce(s ->> 'automation', '')) > 80
         -- The buddy only exists during onboarding.
         or (p_kind = 'offboarding' and s -> 'assignee' = '"buddy"'::jsonb) then
        return false;
      end if;
      v_step_ids := v_step_ids || v_id;
    end loop;
  end loop;
  return cardinality(v_step_ids) <= 200;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
-- Saves the company template of `p_kind` (onboarding:edit / offboarding:edit). p_expected_version
-- is the version that was loaded (0 = none yet); a different one raises stale_version.
create or replace function public.save_checklist_template(
  p_org uuid,
  p_kind public.checklist_kind,
  p_template jsonb,
  p_expected_version integer,
  p_ip inet default null
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_version integer;
  v_steps integer;
begin
  perform private.require_access(p_org, array[p_kind::text::public.app_module], 'edit');
  if not private.checklist_template_valid(p_kind, p_template) or p_expected_version is null
     or p_expected_version < 0 then
    raise exception 'invalid template' using errcode = '22023';
  end if;

  select t.version into v_version from public.checklist_templates t
  where t.organization_id = p_org and t.kind = p_kind
  for update;
  if not found then
    if p_expected_version <> 0 then
      raise exception 'stale_version' using errcode = 'P0001';
    end if;
    insert into public.checklist_templates as t (organization_id, kind, template, version, updated_by)
    values (p_org, p_kind, jsonb_build_object('phases', p_template -> 'phases'), 1, (select auth.uid()))
    on conflict (organization_id, kind) do nothing
    returning t.version into v_version;
    if v_version is null then
      raise exception 'stale_version' using errcode = 'P0001';
    end if;
  else
    if v_version <> p_expected_version then
      raise exception 'stale_version' using errcode = 'P0001';
    end if;
    update public.checklist_templates as t
    set template = jsonb_build_object('phases', p_template -> 'phases'), version = t.version + 1,
      updated_by = (select auth.uid())
    where t.organization_id = p_org and t.kind = p_kind
    returning t.version into v_version;
  end if;

  select count(*)::integer into v_steps
  from jsonb_array_elements(p_template -> 'phases') ph, jsonb_array_elements(ph -> 'steps') s;
  perform private.write_audit(p_org, 'checklist_template.saved', 'checklist_template', p_kind::text,
    jsonb_build_object('version', v_version, 'phases', jsonb_array_length(p_template -> 'phases'),
      'steps', v_steps), p_ip);
  return v_version;
end;
$$;

-- Back to the built-in default: the row stays with template null and the next version, so the
-- version keeps growing. Same permission and optimistic check as saving; returns the version to
-- use next (0 when there was never a company template).
create or replace function public.reset_checklist_template(
  p_org uuid,
  p_kind public.checklist_kind,
  p_expected_version integer,
  p_ip inet default null
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_version integer;
  v_custom boolean;
begin
  perform private.require_access(p_org, array[p_kind::text::public.app_module], 'edit');
  if p_expected_version is null or p_expected_version < 0 then
    raise exception 'invalid version' using errcode = '22023';
  end if;
  select t.version, t.template is not null into v_version, v_custom from public.checklist_templates t
  where t.organization_id = p_org and t.kind = p_kind
  for update;
  if not found then
    if p_expected_version <> 0 then
      raise exception 'stale_version' using errcode = 'P0001';
    end if;
    return 0;
  end if;
  if v_version <> p_expected_version then
    raise exception 'stale_version' using errcode = 'P0001';
  end if;
  if not v_custom then
    return v_version;
  end if;
  update public.checklist_templates as t
  set template = null, version = t.version + 1, updated_by = (select auth.uid())
  where t.organization_id = p_org and t.kind = p_kind
  returning t.version into v_version;
  perform private.write_audit(p_org, 'checklist_template.reset', 'checklist_template', p_kind::text,
    jsonb_build_object('previousVersion', v_version - 1, 'version', v_version), p_ip);
  return v_version;
end;
$$;

-- ---------------------------------------------------------------------------
-- Cron: the hires to materialize now carry the company template and language
-- ---------------------------------------------------------------------------
drop function public.onboarding_materialize_due(timestamptz, integer);
create function public.onboarding_materialize_due(p_now timestamptz default now(), p_limit integer default 50)
returns table (organization_id uuid, employee_id uuid, hire_date date, locale text, template jsonb)
language plpgsql stable security definer set search_path = ''
as $$
#variable_conflict use_column
begin
  if p_limit is null or p_limit not between 1 and 500 then
    raise exception 'invalid limit' using errcode = '22023';
  end if;
  return query
  select e.organization_id, e.id, e.hire_date, o.default_locale::text,
    (select t.template from public.checklist_templates t
     where t.organization_id = e.organization_id and t.kind = 'onboarding')
  from public.employees e
  join public.organizations o on o.id = e.organization_id
  left join public.onboarding_pulse_settings s on s.organization_id = e.organization_id
  where e.stage in ('upcoming_hire', 'onboarding')
    and e.hire_date between (coalesce(p_now, now()) at time zone o.timezone)::date - coalesce(s.window_days, 90)
                        and (coalesce(p_now, now()) at time zone o.timezone)::date + 14
    and not exists (select 1 from public.employee_checklists c where c.employee_id = e.id and c.kind = 'onboarding')
  order by e.hire_date, e.id
  limit p_limit;
end;
$$;

revoke all on function private.checklist_template_valid(public.checklist_kind, jsonb)
  from public, anon, authenticated;
revoke all on function
  public.save_checklist_template(uuid, public.checklist_kind, jsonb, integer, inet),
  public.reset_checklist_template(uuid, public.checklist_kind, integer, inet)
  from public, anon;
grant execute on function
  public.save_checklist_template(uuid, public.checklist_kind, jsonb, integer, inet),
  public.reset_checklist_template(uuid, public.checklist_kind, integer, inet)
  to authenticated;
revoke all on function public.onboarding_materialize_due(timestamptz, integer) from public, anon, authenticated;
grant execute on function public.onboarding_materialize_due(timestamptz, integer) to service_role;

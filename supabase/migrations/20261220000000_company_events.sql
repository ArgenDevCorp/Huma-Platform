-- Company events of the Calendar (they used to live in the browser's localStorage).
-- Read: calendar view (the Calendar) or home view (Inicio's weekly news), forced RLS.
-- Write: only through the security definer RPCs below (calendar edit), each one writing
-- audit_log in the same transaction. Automatic events (birthdays, anniversaries, hires, exits)
-- are still derived from the employees and are not stored here.

create type public.company_event_kind as enum (
  'company', 'birthday', 'anniversary', 'first_month', 'hire', 'exit'
);
-- 'organization': everyone who can read the calendar or Inicio. 'editors': only calendar editors.
create type public.company_event_visibility as enum ('organization', 'editors');

create table public.company_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 200),
  description text check (description is null or length(description) <= 2000),
  kind public.company_event_kind not null default 'company',
  starts_on date not null,
  ends_on date,
  all_day boolean not null default true,
  location text check (location is null or length(location) <= 200),
  -- Free-text team or audience shown under the title ("Toda la empresa" when empty).
  audience text check (audience is null or length(audience) <= 120),
  visibility public.company_event_visibility not null default 'organization',
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint company_events_range check (ends_on is null or ends_on >= starts_on),
  constraint company_events_span check (ends_on is null or ends_on - starts_on <= 366)
);
create index company_events_org_starts_idx on public.company_events (organization_id, starts_on);
create index company_events_created_by_idx on public.company_events (created_by);
create index company_events_updated_by_idx on public.company_events (updated_by);

create trigger company_events_updated_at before update on public.company_events
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Validation (camelCase payload: title, description, kind, startsOn, endsOn, allDay, location,
-- audience, visibility). Raises 22023 on anything invalid; returns a row with normalized values.
-- ---------------------------------------------------------------------------
create or replace function private.company_event_from_json(p_org uuid, p jsonb)
returns public.company_events
language plpgsql stable set search_path = ''
as $$
declare
  v public.company_events;
  v_text text;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception 'invalid event' using errcode = '22023';
  end if;
  v.organization_id := p_org;
  v.title := nullif(trim(p ->> 'title'), '');
  if v.title is null or length(v.title) > 200 then
    raise exception 'invalid title' using errcode = '22023';
  end if;
  v.description := nullif(trim(p ->> 'description'), '');
  v.location := nullif(trim(p ->> 'location'), '');
  v.audience := nullif(trim(p ->> 'audience'), '');
  if length(v.description) > 2000 or length(v.location) > 200 or length(v.audience) > 120 then
    raise exception 'invalid text' using errcode = '22023';
  end if;
  begin
    v.kind := coalesce(p ->> 'kind', 'company')::public.company_event_kind;
    v.visibility := coalesce(p ->> 'visibility', 'organization')::public.company_event_visibility;
    v_text := p ->> 'startsOn';
    if v_text is null or v_text !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'invalid start' using errcode = '22023';
    end if;
    v.starts_on := v_text::date;
    v_text := nullif(p ->> 'endsOn', '');
    if v_text is not null and v_text !~ '^\d{4}-\d{2}-\d{2}$' then
      raise exception 'invalid end' using errcode = '22023';
    end if;
    v.ends_on := v_text::date;
    v.all_day := coalesce((p ->> 'allDay')::boolean, true);
  exception
    when invalid_text_representation or datetime_field_overflow or invalid_datetime_format then
      raise exception 'invalid event' using errcode = '22023';
  end;
  if v.ends_on = v.starts_on then
    v.ends_on := null;
  end if;
  if v.ends_on is not null and (v.ends_on < v.starts_on or v.ends_on - v.starts_on > 366) then
    raise exception 'invalid range' using errcode = '22023';
  end if;
  return v;
end;
$$;

-- Audit metadata: ids, kind and dates only (titles may name people).
create or replace function private.company_event_audit(v public.company_events)
returns jsonb
language sql immutable set search_path = ''
as $$
  select jsonb_build_object('kind', v.kind, 'startsOn', v.starts_on, 'endsOn', v.ends_on,
    'visibility', v.visibility);
$$;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
create or replace function public.create_company_event(p_org uuid, p_event jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.company_events;
begin
  perform private.require_access(p_org, array['calendar']::public.app_module[], 'edit');
  v := private.company_event_from_json(p_org, p_event);
  insert into public.company_events (organization_id, title, description, kind, starts_on, ends_on, all_day,
    location, audience, visibility, created_by, updated_by)
  values (p_org, v.title, v.description, v.kind, v.starts_on, v.ends_on, v.all_day, v.location, v.audience,
    v.visibility, (select auth.uid()), (select auth.uid()))
  returning * into v;
  perform private.write_audit(p_org, 'company_event.created', 'company_event', v.id::text,
    private.company_event_audit(v), p_ip);
  return v.id;
end;
$$;

create or replace function public.update_company_event(p_org uuid, p_id uuid, p_event jsonb,
  p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.company_events;
  v_new public.company_events;
begin
  perform private.require_access(p_org, array['calendar']::public.app_module[], 'edit');
  select * into v from public.company_events e
  where e.organization_id = p_org and e.id = p_id
  for update;
  if not found then
    raise exception 'event not found' using errcode = 'P0002';
  end if;
  v_new := private.company_event_from_json(p_org, p_event);
  update public.company_events e
     set title = v_new.title, description = v_new.description, kind = v_new.kind,
         starts_on = v_new.starts_on, ends_on = v_new.ends_on, all_day = v_new.all_day,
         location = v_new.location, audience = v_new.audience, visibility = v_new.visibility,
         updated_by = (select auth.uid())
   where e.organization_id = p_org and e.id = p_id
  returning * into v_new;
  perform private.write_audit(p_org, 'company_event.updated', 'company_event', p_id::text,
    jsonb_build_object('before', private.company_event_audit(v), 'after', private.company_event_audit(v_new)),
    p_ip);
end;
$$;

create or replace function public.delete_company_event(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.company_events;
begin
  perform private.require_access(p_org, array['calendar']::public.app_module[], 'edit');
  delete from public.company_events e
  where e.organization_id = p_org and e.id = p_id
  returning * into v;
  if not found then
    raise exception 'event not found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'company_event.deleted', 'company_event', p_id::text,
    private.company_event_audit(v), p_ip);
end;
$$;

-- One-time import of the events a browser kept in localStorage (at most 500, all or nothing).
create or replace function public.import_company_events(p_org uuid, p_events jsonb, p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.company_events;
  x jsonb;
  v_n integer := 0;
begin
  perform private.require_access(p_org, array['calendar']::public.app_module[], 'edit');
  if p_events is null or jsonb_typeof(p_events) <> 'array' or jsonb_array_length(p_events) = 0
     or jsonb_array_length(p_events) > 500 then
    raise exception 'invalid events' using errcode = '22023';
  end if;
  for x in select value from jsonb_array_elements(p_events) loop
    v := private.company_event_from_json(p_org, x);
    insert into public.company_events (organization_id, title, description, kind, starts_on, ends_on, all_day,
      location, audience, visibility, created_by, updated_by)
    values (p_org, v.title, v.description, v.kind, v.starts_on, v.ends_on, v.all_day, v.location, v.audience,
      v.visibility, (select auth.uid()), (select auth.uid()));
    v_n := v_n + 1;
  end loop;
  perform private.write_audit(p_org, 'company_event.imported', 'organization', p_org::text,
    jsonb_build_object('count', v_n), p_ip);
  return v_n;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.company_events from public, anon, authenticated, service_role;
grant select on public.company_events to authenticated, service_role;

revoke all on function
  private.company_event_from_json(uuid, jsonb),
  private.company_event_audit(public.company_events)
  from public, anon, authenticated, service_role;

revoke all on function
  public.create_company_event(uuid, jsonb, inet),
  public.update_company_event(uuid, uuid, jsonb, inet),
  public.delete_company_event(uuid, uuid, inet),
  public.import_company_events(uuid, jsonb, inet)
  from public, anon, service_role;
grant execute on function
  public.create_company_event(uuid, jsonb, inet),
  public.update_company_event(uuid, uuid, jsonb, inet),
  public.delete_company_event(uuid, uuid, inet),
  public.import_company_events(uuid, jsonb, inet)
  to authenticated;

alter table public.company_events enable row level security;
alter table public.company_events force row level security;

create policy company_events_select on public.company_events for select to authenticated
  using (
    case visibility
      when 'editors' then (select private.can_access(organization_id, 'calendar', 'edit'))
      else (select private.can_access(organization_id, 'calendar', 'view'))
        or (select private.can_access(organization_id, 'home', 'view'))
    end
  );

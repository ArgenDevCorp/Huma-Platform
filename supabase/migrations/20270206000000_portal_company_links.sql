-- Company links for the employee portal ("Enlaces de la empresa" widget on the portal home).
--
-- Owners and admins keep a short ordered list (max 12) of https links in Ajustes > Portal, the same
-- role check as the portal directory settings. Employees read the list through
-- portal_company_links (private.current_employee). Saving replaces the whole list atomically and is
-- audited. No direct table access for authenticated or anon.

create table public.company_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  label text not null check (length(trim(label)) between 1 and 80 and label !~ '[\r\n]'),
  url text not null check (url ~ '^https://[^\s<>"]+$' and length(url) <= 2048),
  position smallint not null check (position between 0 and 11),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  unique (organization_id, position)
);
create index company_links_created_by_idx on public.company_links (created_by);

create trigger company_links_same_org before update on public.company_links
  for each row execute function private.portal_same_org();

alter table public.company_links enable row level security;
alter table public.company_links force row level security;
revoke all on public.company_links from public, anon, authenticated, service_role;
grant select on public.company_links to service_role;

create or replace function private.company_links_json(p_org uuid)
returns jsonb
language sql stable set search_path = ''
as $$
  select coalesce(jsonb_agg(jsonb_build_object('label', l.label, 'url', l.url) order by l.position), '[]'::jsonb)
  from public.company_links l where l.organization_id = p_org;
$$;

-- Employees of the organization (portal account). Same visibility as the portal home.
create or replace function public.portal_company_links(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if private.current_employee(p_org) is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return private.company_links_json(p_org);
end;
$$;

create or replace function public.admin_company_links(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return private.company_links_json(p_org);
end;
$$;

-- p_links: [{label, url}] in display order (0..12 items). Replaces the whole list.
create or replace function public.admin_save_company_links(p_org uuid, p_links jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old jsonb;
  v_new jsonb;
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_links is null or jsonb_typeof(p_links) <> 'array' or jsonb_array_length(p_links) > 12
     or exists (
       select 1 from jsonb_array_elements(p_links) x
       where jsonb_typeof(x) <> 'object'
          or exists (select 1 from jsonb_object_keys(x) k where k not in ('label', 'url'))
          or jsonb_typeof(x -> 'label') is distinct from 'string'
          or jsonb_typeof(x -> 'url') is distinct from 'string'
          or length(trim(x ->> 'label')) not between 1 and 80 or (x ->> 'label') ~ '[\r\n]'
          or trim(x ->> 'url') !~ '^https://[^\s<>"]+$' or length(trim(x ->> 'url')) > 2048) then
    raise exception 'invalid links' using errcode = '22023';
  end if;
  perform 1 from public.organizations o where o.id = p_org for update;
  v_old := private.company_links_json(p_org);
  delete from public.company_links l where l.organization_id = p_org;
  insert into public.company_links (organization_id, label, url, position, created_by)
  select p_org, trim(x ->> 'label'), trim(x ->> 'url'), (n - 1)::smallint, (select auth.uid())
  from jsonb_array_elements(p_links) with ordinality as t (x, n);
  v_new := private.company_links_json(p_org);
  if v_new is distinct from v_old then
    perform private.write_audit(p_org, 'company_links.updated', 'organization', p_org::text,
      jsonb_build_object('count', jsonb_array_length(v_new)), p_ip);
  end if;
  return v_new;
end;
$$;

revoke all on function private.company_links_json(uuid) from public, anon, authenticated, service_role;
revoke all on function public.portal_company_links(uuid), public.admin_company_links(uuid),
  public.admin_save_company_links(uuid, jsonb, inet)
  from public, anon, service_role;
grant execute on function public.portal_company_links(uuid), public.admin_company_links(uuid),
  public.admin_save_company_links(uuid, jsonb, inet)
  to authenticated;

-- B9: administration and company settings (docs/plan/B9-administracion.md, "Contrato de datos").
-- Module permissions, organization settings, the company logo and the department/location
-- catalog stop being writable directly by `authenticated`: every write goes through a security
-- definer RPC that checks the role or module permission, reads the row inside the organization,
-- writes, and appends audit_log in the same transaction.

-- ---------------------------------------------------------------------------
-- Permission matrix validator
-- ---------------------------------------------------------------------------
-- The matrix covers the 10 modules a leader/member can be granted. `admin` and `settings`
-- depend only on the role (owner/admin) and are never part of it.
create or replace function private.matrix_modules()
returns public.app_module[]
language sql immutable set search_path = ''
as $$
  select array['home', 'onboarding', 'payroll', 'records', 'documents', 'offboarding',
               'calendar', 'analytics', 'surveys', 'templates']::public.app_module[];
$$;

-- jsonb object whose keys are matrix modules and whose values are 'none' | 'view' | 'edit'.
create or replace function private.valid_permission_matrix(p jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select p is not null
    and jsonb_typeof(p) = 'object'
    and not exists (
      select 1 from jsonb_each(p) as j
      where j.key not in ('home', 'onboarding', 'payroll', 'records', 'documents', 'offboarding',
                          'calendar', 'analytics', 'surveys', 'templates')
        or jsonb_typeof(j.value) <> 'string'
        or (j.value #>> '{}') not in ('none', 'view', 'edit')
    );
$$;

-- Current matrix of a membership: only the 10 matrix modules, 'none' rows omitted.
create or replace function private.membership_matrix(p_membership uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(jsonb_object_agg(p.module::text, p.access::text order by p.module), '{}'::jsonb)
  from public.module_permissions p
  where p.membership_id = p_membership
    and p.access <> 'none'
    and p.module = any (private.matrix_modules());
$$;

-- ---------------------------------------------------------------------------
-- Invitations carry the initial matrix (applied by the server when accepted)
-- ---------------------------------------------------------------------------
alter table public.invitations
  add column module_permissions jsonb not null default '{}'::jsonb
    constraint invitations_module_permissions_valid check (private.valid_permission_matrix(module_permissions)),
  -- Owners and admins have implicit full access: an invitation for them carries no matrix.
  add constraint invitations_module_permissions_role
    check (role in ('leader', 'member') or module_permissions = '{}'::jsonb);

-- ---------------------------------------------------------------------------
-- Direct writes revoked (decisions 1 and 6)
-- ---------------------------------------------------------------------------
drop policy module_permissions_insert on public.module_permissions;
drop policy module_permissions_update on public.module_permissions;
drop policy module_permissions_delete on public.module_permissions;
revoke insert, update, delete on public.module_permissions from authenticated;

drop policy organizations_update on public.organizations;
revoke update on public.organizations from authenticated;

-- ---------------------------------------------------------------------------
-- Organization settings
-- ---------------------------------------------------------------------------
alter table public.organizations
  add column display_name text check (display_name is null or length(trim(display_name)) between 1 and 80),
  add column legal_name text check (legal_name is null or length(trim(legal_name)) between 1 and 150),
  add column tax_id text check (tax_id is null or tax_id ~ '^\d{11}$'),
  add column country_code text check (country_code is null or country_code ~ '^[A-Z]{2}$'),
  add column default_locale text not null default 'es' check (default_locale in ('es', 'en')),
  add column logo_path text check (logo_path is null or length(logo_path) <= 200),
  add column reply_to_email text check (reply_to_email is null or (length(reply_to_email) <= 255
    and reply_to_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'));

-- Argentine CUIT/CUIL: 11 digits with a mod-11 check digit.
create or replace function private.valid_cuit(p text)
returns boolean
language plpgsql immutable set search_path = ''
as $$
declare
  v_weights int[] := array[5, 4, 3, 2, 7, 6, 5, 4, 3, 2];
  v_sum int := 0;
  v_check int;
begin
  if p is null or p !~ '^\d{11}$' then
    return false;
  end if;
  for i in 1..10 loop
    v_sum := v_sum + substr(p, i, 1)::int * v_weights[i];
  end loop;
  v_check := 11 - (v_sum % 11);
  if v_check = 11 then
    v_check := 0;
  elsif v_check = 10 then
    return false;
  end if;
  return v_check = substr(p, 11, 1)::int;
end;
$$;

-- ---------------------------------------------------------------------------
-- Catalog: archive instead of delete; names unique per organization ignoring case
-- ---------------------------------------------------------------------------
alter table public.departments add column archived_at timestamptz;
alter table public.locations add column archived_at timestamptz;

-- Merge pre-existing rows that differ only in case (created before this rule) into the oldest
-- one, so the case-insensitive unique indexes can be built.
with ranked as (
  select d.id, first_value(d.id) over (partition by d.organization_id, lower(d.name)
                                       order by d.created_at, d.id) as keeper
  from public.departments d
)
update public.employees e set department_id = r.keeper
from ranked r
where e.department_id = r.id and r.id <> r.keeper;
with ranked as (
  select d.id, first_value(d.id) over (partition by d.organization_id, lower(d.name)
                                       order by d.created_at, d.id) as keeper
  from public.departments d
)
delete from public.departments d using ranked r where d.id = r.id and r.id <> r.keeper;

with ranked as (
  select l.id, first_value(l.id) over (partition by l.organization_id, lower(l.country), lower(l.city)
                                       order by l.created_at, l.id) as keeper
  from public.locations l
)
update public.employees e set location_id = r.keeper
from ranked r
where e.location_id = r.id and r.id <> r.keeper;
with ranked as (
  select l.id, first_value(l.id) over (partition by l.organization_id, lower(l.country), lower(l.city)
                                       order by l.created_at, l.id) as keeper
  from public.locations l
)
delete from public.locations l using ranked r where l.id = r.id and r.id <> r.keeper;

create unique index departments_org_name_ci_key on public.departments (organization_id, lower(name));
create unique index locations_org_place_ci_key on public.locations (organization_id, lower(country), lower(city));

-- Hire / edit resolve a department by name ignoring case. An archived match is reused and
-- unarchived (audited), never duplicated (decision 8).
create or replace function private.resolve_department(org uuid, dept_name text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text := trim(dept_name);
  v_id uuid;
  v_archived timestamptz;
begin
  if v_name is null or v_name = '' then
    raise exception 'department is required' using errcode = '22023';
  end if;
  insert into public.departments (organization_id, name) values (org, v_name)
  on conflict do nothing;
  select d.id, d.archived_at into v_id, v_archived
  from public.departments d
  where d.organization_id = org and lower(d.name) = lower(v_name)
  for update;
  if v_archived is not null then
    update public.departments d set archived_at = null where d.id = v_id;
    perform private.write_audit(org, 'department.unarchived', 'department', v_id::text,
      jsonb_build_object('via', 'employee'));
  end if;
  return v_id;
end;
$$;

-- Null when no country is given.
create or replace function private.resolve_location(org uuid, loc_country text, loc_city text)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_country text := nullif(trim(loc_country), '');
  v_city text := coalesce(trim(loc_city), '');
  v_id uuid;
  v_archived timestamptz;
begin
  if v_country is null then
    return null;
  end if;
  insert into public.locations (organization_id, country, city) values (org, v_country, v_city)
  on conflict do nothing;
  select l.id, l.archived_at into v_id, v_archived
  from public.locations l
  where l.organization_id = org and lower(l.country) = lower(v_country) and lower(l.city) = lower(v_city)
  for update;
  if v_archived is not null then
    update public.locations l set archived_at = null where l.id = v_id;
    perform private.write_audit(org, 'location.unarchived', 'location', v_id::text,
      jsonb_build_object('via', 'employee'));
  end if;
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Branding bucket (decision 7). Public read so mails and invoices get a stable URL; a logo is
-- not sensitive. NO storage.objects policy for anon or authenticated, like org-files: only the
-- server uploads and deletes, with the secret key, after validating magic bytes and size.
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('org-branding', 'org-branding', true, 524288, array['image/png', 'image/jpeg', 'image/webp'])
on conflict (id) do update set public = true, file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

-- ---------------------------------------------------------------------------
-- RPCs
-- ---------------------------------------------------------------------------
-- Members of the organization with email (from auth.users) and matrix. Owner/admin only.
create or replace function public.list_org_members(p_org uuid)
returns table (
  membership_id uuid,
  user_id uuid,
  role public.member_role,
  status public.membership_status,
  first_name text,
  last_name text,
  email text,
  permissions jsonb
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select m.id, m.user_id, m.role, m.status, p.first_name, p.last_name, u.email::text,
    case when m.role in ('owner', 'admin') then '{}'::jsonb else private.membership_matrix(m.id) end
  from public.memberships m
  join auth.users u on u.id = m.user_id
  left join public.profiles p on p.user_id = m.user_id
  where m.organization_id = p_org
  order by array_position(array['owner', 'admin', 'leader', 'member']::public.member_role[], m.role),
    m.created_at, m.id;
end;
$$;

-- Replaces the full matrix of a leader/member: modules absent from p_permissions end up 'none'
-- (no row). Returns the resulting matrix.
create or replace function public.set_member_permissions(
  p_org uuid,
  p_membership uuid,
  p_permissions jsonb,
  p_ip inet default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_member public.memberships;
  v_before jsonb;
  v_after jsonb;
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not private.valid_permission_matrix(p_permissions) then
    raise exception 'invalid permission matrix' using errcode = '22023';
  end if;
  select * into v_member from public.memberships m
  where m.id = p_membership and m.organization_id = p_org
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_member.role not in ('leader', 'member') then
    raise exception 'owners and admins have full access' using errcode = '22023';
  end if;

  v_before := private.membership_matrix(v_member.id);

  delete from public.module_permissions mp
  where mp.membership_id = v_member.id
    and mp.module = any (private.matrix_modules())
    and coalesce(p_permissions ->> mp.module::text, 'none') = 'none';

  insert into public.module_permissions (membership_id, module, access)
  select v_member.id, j.key::public.app_module, (j.value #>> '{}')::public.access_level
  from jsonb_each(p_permissions) as j
  where (j.value #>> '{}') <> 'none'
  on conflict (membership_id, module) do update set access = excluded.access
    where public.module_permissions.access is distinct from excluded.access;

  v_after := private.membership_matrix(v_member.id);

  perform private.write_audit(p_org, 'membership.permissions_changed', 'membership', v_member.id::text,
    jsonb_build_object('userId', v_member.user_id, 'before', v_before, 'after', v_after), p_ip);
  return v_after;
end;
$$;

-- Patch of the editable organization settings (camelCase or snake_case keys). Keys present
-- with null clear the value (except timezone and defaultLocale, which are required).
create or replace function public.update_organization_settings(p_org uuid, p_patch jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_cols jsonb;
  v_old public.organizations;
  v_new public.organizations;
  v_key text;
  v_value jsonb;
  v_text text;
  v_changed text[] := '{}'::text[];
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_cols := private.patch_to_columns(p_patch, array['display_name', 'legal_name', 'tax_id', 'country_code',
    'timezone', 'default_locale', 'reply_to_email']);
  if v_cols = '{}'::jsonb then
    raise exception 'empty patch' using errcode = '22023';
  end if;

  select * into v_old from public.organizations o where o.id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_new := v_old;

  for v_key, v_value in select j.key, j.value from jsonb_each(v_cols) as j loop
    if jsonb_typeof(v_value) not in ('string', 'null') then
      raise exception 'field % must be a string', v_key using errcode = '22023';
    end if;
    v_text := nullif(trim(v_value #>> '{}'), '');
    case v_key
      when 'display_name' then
        if v_text is not null and length(v_text) > 80 then
          raise exception 'display name too long' using errcode = '22023';
        end if;
        v_new.display_name := v_text;
      when 'legal_name' then
        if v_text is not null and length(v_text) > 150 then
          raise exception 'legal name too long' using errcode = '22023';
        end if;
        v_new.legal_name := v_text;
      when 'tax_id' then
        v_text := nullif(regexp_replace(coalesce(v_text, ''), '[\s.-]', '', 'g'), '');
        if v_text is not null and not private.valid_cuit(v_text) then
          raise exception 'invalid tax id' using errcode = '22023';
        end if;
        v_new.tax_id := v_text;
      when 'country_code' then
        v_text := upper(v_text);
        if v_text is not null and v_text !~ '^[A-Z]{2}$' then
          raise exception 'invalid country code' using errcode = '22023';
        end if;
        v_new.country_code := v_text;
      when 'timezone' then
        -- The B2 trigger validates the IANA name on update (22023).
        if v_text is null then
          raise exception 'timezone is required' using errcode = '22023';
        end if;
        v_new.timezone := v_text;
      when 'default_locale' then
        if v_text is null or v_text not in ('es', 'en') then
          raise exception 'invalid locale' using errcode = '22023';
        end if;
        v_new.default_locale := v_text;
      when 'reply_to_email' then
        v_text := lower(v_text);
        if v_text is not null and (length(v_text) > 255 or v_text !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$') then
          raise exception 'invalid email' using errcode = '22023';
        end if;
        v_new.reply_to_email := v_text;
    end case;
  end loop;

  if v_new.display_name is distinct from v_old.display_name then v_changed := array_append(v_changed, 'displayName'); end if;
  if v_new.legal_name is distinct from v_old.legal_name then v_changed := array_append(v_changed, 'legalName'); end if;
  if v_new.tax_id is distinct from v_old.tax_id then v_changed := array_append(v_changed, 'taxId'); end if;
  if v_new.country_code is distinct from v_old.country_code then v_changed := array_append(v_changed, 'countryCode'); end if;
  if v_new.timezone is distinct from v_old.timezone then v_changed := array_append(v_changed, 'timezone'); end if;
  if v_new.default_locale is distinct from v_old.default_locale then v_changed := array_append(v_changed, 'defaultLocale'); end if;
  if v_new.reply_to_email is distinct from v_old.reply_to_email then v_changed := array_append(v_changed, 'replyToEmail'); end if;

  if cardinality(v_changed) = 0 then
    return;
  end if;

  begin
    update public.organizations o set
      display_name = v_new.display_name, legal_name = v_new.legal_name, tax_id = v_new.tax_id,
      country_code = v_new.country_code, timezone = v_new.timezone, default_locale = v_new.default_locale,
      reply_to_email = v_new.reply_to_email
    where o.id = p_org;
  exception when check_violation then
    raise exception 'invalid settings' using errcode = '22023';
  end;

  perform private.write_audit(p_org, 'organization.settings_updated', 'organization', p_org::text,
    jsonb_build_object('changed', to_jsonb(v_changed)), p_ip);
end;
$$;

-- Binds an object already uploaded by the server to org-branding as the organization logo.
-- Returns the previous path (the server deletes that object).
create or replace function public.set_organization_logo(p_org uuid, p_object_path text, p_ip inet default null)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ext text;
  v_size text;
  v_mime text;
  v_expected text;
  v_old text;
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_object_path is null
     or p_object_path !~ ('^' || p_org::text || '/logo-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|jpeg|webp)$') then
    raise exception 'invalid logo path' using errcode = '22023';
  end if;
  v_ext := substring(p_object_path from '\.([a-z]+)$');

  select o.metadata ->> 'size', o.metadata ->> 'mimetype' into v_size, v_mime
  from storage.objects o
  where o.bucket_id = 'org-branding' and o.name = p_object_path;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_size is null or v_size !~ '^[0-9]{1,12}$' or v_size::bigint > 524288 or v_size::bigint = 0 then
    raise exception 'invalid logo size' using errcode = '22023';
  end if;
  v_expected := case v_ext when 'png' then 'image/png' when 'webp' then 'image/webp' else 'image/jpeg' end;
  if v_mime is distinct from v_expected then
    raise exception 'invalid logo type' using errcode = '22023';
  end if;

  select o.logo_path into v_old from public.organizations o where o.id = p_org for update;
  if v_old is not distinct from p_object_path then
    return null;
  end if;
  update public.organizations o set logo_path = p_object_path where o.id = p_org;

  perform private.write_audit(p_org, 'organization.logo_updated', 'organization', p_org::text,
    jsonb_build_object('path', p_object_path, 'previous', v_old), p_ip);
  return v_old;
end;
$$;

-- Creates (p_id null) or renames a department. Creating with the name of an archived one
-- reuses and unarchives it.
create or replace function public.upsert_department(p_org uuid, p_id uuid, p_name text, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text := trim(p_name);
  v_row public.departments;
  v_other public.departments;
begin
  perform private.require_access(p_org, array['payroll']::public.app_module[], 'edit');
  if v_name is null or length(v_name) not between 1 and 100 then
    raise exception 'invalid department name' using errcode = '22023';
  end if;

  select * into v_other from public.departments d
  where d.organization_id = p_org and lower(d.name) = lower(v_name)
  for update;

  if p_id is null then
    if found then
      if v_other.archived_at is null then
        raise exception 'department_name_taken' using errcode = '23505';
      end if;
      update public.departments d set archived_at = null where d.id = v_other.id;
      perform private.write_audit(p_org, 'department.unarchived', 'department', v_other.id::text,
        jsonb_build_object('via', 'create'), p_ip);
      return v_other.id;
    end if;
    insert into public.departments (organization_id, name) values (p_org, v_name)
    returning * into v_row;
    perform private.write_audit(p_org, 'department.created', 'department', v_row.id::text,
      jsonb_build_object('name', v_name), p_ip);
    return v_row.id;
  end if;

  if found and v_other.id <> p_id then
    raise exception 'department_name_taken' using errcode = '23505';
  end if;
  select * into v_row from public.departments d
  where d.id = p_id and d.organization_id = p_org
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_row.name is distinct from v_name then
    update public.departments d set name = v_name where d.id = p_id;
    perform private.write_audit(p_org, 'department.renamed', 'department', p_id::text,
      jsonb_build_object('from', v_row.name, 'to', v_name), p_ip);
  end if;
  return p_id;
end;
$$;

create or replace function public.set_department_archived(p_org uuid, p_id uuid, p_archived boolean, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row public.departments;
begin
  perform private.require_access(p_org, array['payroll']::public.app_module[], 'edit');
  if p_archived is null then
    raise exception 'archived is required' using errcode = '22023';
  end if;
  select * into v_row from public.departments d
  where d.id = p_id and d.organization_id = p_org
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if (v_row.archived_at is not null) = p_archived then
    return;
  end if;
  update public.departments d set archived_at = case when p_archived then now() end where d.id = p_id;
  perform private.write_audit(p_org, case when p_archived then 'department.archived' else 'department.unarchived' end,
    'department', p_id::text, '{}'::jsonb, p_ip);
end;
$$;

-- Creates (p_id null) or edits a location (country + city, '' = no office).
create or replace function public.upsert_location(p_org uuid, p_id uuid, p_country text, p_city text, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_country text := trim(p_country);
  v_city text := coalesce(trim(p_city), '');
  v_row public.locations;
  v_other public.locations;
begin
  perform private.require_access(p_org, array['payroll']::public.app_module[], 'edit');
  if v_country is null or length(v_country) not between 1 and 100 or length(v_city) > 100 then
    raise exception 'invalid location' using errcode = '22023';
  end if;

  select * into v_other from public.locations l
  where l.organization_id = p_org and lower(l.country) = lower(v_country) and lower(l.city) = lower(v_city)
  for update;

  if p_id is null then
    if found then
      if v_other.archived_at is null then
        raise exception 'location_taken' using errcode = '23505';
      end if;
      update public.locations l set archived_at = null where l.id = v_other.id;
      perform private.write_audit(p_org, 'location.unarchived', 'location', v_other.id::text,
        jsonb_build_object('via', 'create'), p_ip);
      return v_other.id;
    end if;
    insert into public.locations (organization_id, country, city) values (p_org, v_country, v_city)
    returning * into v_row;
    perform private.write_audit(p_org, 'location.created', 'location', v_row.id::text,
      jsonb_build_object('country', v_country, 'city', v_city), p_ip);
    return v_row.id;
  end if;

  if found and v_other.id <> p_id then
    raise exception 'location_taken' using errcode = '23505';
  end if;
  select * into v_row from public.locations l
  where l.id = p_id and l.organization_id = p_org
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_row.country is distinct from v_country or v_row.city is distinct from v_city then
    update public.locations l set country = v_country, city = v_city where l.id = p_id;
    perform private.write_audit(p_org, 'location.renamed', 'location', p_id::text,
      jsonb_build_object('from', jsonb_build_object('country', v_row.country, 'city', v_row.city),
                         'to', jsonb_build_object('country', v_country, 'city', v_city)), p_ip);
  end if;
  return p_id;
end;
$$;

create or replace function public.set_location_archived(p_org uuid, p_id uuid, p_archived boolean, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row public.locations;
begin
  perform private.require_access(p_org, array['payroll']::public.app_module[], 'edit');
  if p_archived is null then
    raise exception 'archived is required' using errcode = '22023';
  end if;
  select * into v_row from public.locations l
  where l.id = p_id and l.organization_id = p_org
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if (v_row.archived_at is not null) = p_archived then
    return;
  end if;
  update public.locations l set archived_at = case when p_archived then now() end where l.id = p_id;
  perform private.write_audit(p_org, case when p_archived then 'location.archived' else 'location.unarchived' end,
    'location', p_id::text, '{}'::jsonb, p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on function
  private.matrix_modules(),
  private.valid_permission_matrix(jsonb),
  private.membership_matrix(uuid),
  private.valid_cuit(text)
  from public, anon, authenticated, service_role;
-- The invitations check constraint calls the validator on inserts by authenticated (RLS
-- insert policy) and service_role (scripts); it is pure and leaks nothing.
grant execute on function private.matrix_modules(), private.valid_permission_matrix(jsonb)
  to authenticated, service_role;

revoke all on function
  public.list_org_members(uuid),
  public.set_member_permissions(uuid, uuid, jsonb, inet),
  public.update_organization_settings(uuid, jsonb, inet),
  public.set_organization_logo(uuid, text, inet),
  public.upsert_department(uuid, uuid, text, inet),
  public.set_department_archived(uuid, uuid, boolean, inet),
  public.upsert_location(uuid, uuid, text, text, inet),
  public.set_location_archived(uuid, uuid, boolean, inet)
  from public, anon, service_role;
grant execute on function
  public.list_org_members(uuid),
  public.set_member_permissions(uuid, uuid, jsonb, inet),
  public.update_organization_settings(uuid, jsonb, inet),
  public.set_organization_logo(uuid, text, inet),
  public.upsert_department(uuid, uuid, text, inet),
  public.set_department_archived(uuid, uuid, boolean, inet),
  public.upsert_location(uuid, uuid, text, text, inet),
  public.set_location_archived(uuid, uuid, boolean, inet)
  to authenticated;

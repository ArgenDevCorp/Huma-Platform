-- B12 A02: tenant/environment-scoped machine credentials. No key issuance route.
alter table private.recruiting_settings add column api_enabled boolean not null default false;

create type private.recruiting_api_scope as enum (
  'jobs:read', 'applications:read', 'applications:write', 'applications:move',
  'assessments:read', 'assessments:write'
);

create table private.recruiting_api_credentials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  environment text not null check (environment in ('sandbox', 'live')),
  label text not null check (length(trim(label)) between 1 and 60),
  secret_hash bytea not null check (octet_length(secret_hash) = 32),
  scopes private.recruiting_api_scope[] not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null check (expires_at > created_at),
  created_by uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  replaces_id uuid,
  unique (organization_id, environment, id),
  unique (replaces_id),
  foreign key (organization_id, environment, replaces_id)
    references private.recruiting_api_credentials (organization_id, environment, id)
    on delete set null (replaces_id),
  check (array_ndims(scopes) = 1 and cardinality(scopes) between 1 and 6),
  check (revoked_at is not null or revoked_by is null)
);
create index recruiting_api_credentials_org_idx
  on private.recruiting_api_credentials (organization_id, environment, created_at, id);
revoke all on private.recruiting_api_credentials from public, anon, authenticated, service_role;

create function private.recruiting_api_is_enabled(p_org uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from private.recruiting_settings s
    where s.organization_id = p_org and s.enabled and s.api_enabled
  );
$$;

-- Called only by the private management commands. Plaintext exists only as the return value.
create function private.recruiting_create_api_credential(
  p_org uuid, p_environment text, p_label text, p_scopes private.recruiting_api_scope[],
  p_expires_at timestamptz, p_replaces_id uuid
)
returns table (credential_id uuid, token text)
language plpgsql set search_path = ''
as $$
declare
  v_secret text;
  v_id uuid;
begin
  if p_environment is null or p_environment not in ('sandbox', 'live')
    or p_label is null or length(trim(p_label)) not between 1 and 60
    or p_expires_at is null or not isfinite(p_expires_at)
    or p_expires_at <= now() or p_expires_at > now() + interval '365 days'
    or array_ndims(p_scopes) is distinct from 1 or cardinality(p_scopes) not between 1 and 6
    or (select count(distinct scope) from unnest(p_scopes) as s(scope)) <> cardinality(p_scopes) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  v_secret := encode(extensions.gen_random_bytes(32), 'hex');
  insert into private.recruiting_api_credentials (
    organization_id, environment, label, secret_hash, scopes, expires_at, created_by, replaces_id
  ) values (
    p_org, p_environment, trim(p_label), extensions.digest(v_secret, 'sha256'), p_scopes, p_expires_at,
    (select auth.uid()), p_replaces_id
  )
  returning id into v_id;
  perform private.write_audit(p_org,
    case when p_replaces_id is null then 'recruiting.api_credential.issued' else 'recruiting.api_credential.rotated' end,
    'recruiting_api_credential', v_id::text,
    jsonb_build_object('environment', p_environment, 'scopes', p_scopes, 'replacesId', p_replaces_id));
  return query select v_id, 'huma_' || v_id::text || '.' || v_secret;
end;
$$;

create function private.recruiting_issue_api_credential(
  p_org uuid, p_environment text, p_label text, p_scopes private.recruiting_api_scope[], p_expires_at timestamptz
)
returns table (credential_id uuid, token text)
language plpgsql security definer set search_path = ''
as $$
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[])
    or not private.recruiting_api_is_enabled(p_org) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select * from private.recruiting_create_api_credential(
    p_org, p_environment, p_label, p_scopes, p_expires_at, null
  );
end;
$$;

create function private.recruiting_rotate_api_credential(p_org uuid, p_credential uuid, p_expires_at timestamptz)
returns table (credential_id uuid, token text)
language plpgsql security definer set search_path = ''
as $$
declare
  v_old private.recruiting_api_credentials;
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[])
    or not private.recruiting_api_is_enabled(p_org) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select c.* into v_old from private.recruiting_api_credentials c
  where (c.organization_id, c.id) = (p_org, p_credential)
  for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_old.revoked_at is not null then raise exception 'conflict' using errcode = '40001'; end if;
  update private.recruiting_api_credentials
  set revoked_at = now(), revoked_by = (select auth.uid())
  where id = v_old.id;
  return query select * from private.recruiting_create_api_credential(
    p_org, v_old.environment, v_old.label, v_old.scopes, p_expires_at, v_old.id
  );
end;
$$;

create function private.recruiting_revoke_api_credential(p_org uuid, p_credential uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_target private.recruiting_api_credentials;
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select c.* into v_target from private.recruiting_api_credentials c
  where (c.organization_id, c.id) = (p_org, p_credential)
  for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_target.revoked_at is not null then return; end if;
  update private.recruiting_api_credentials
  set revoked_at = now(), revoked_by = (select auth.uid())
  where id = v_target.id;
  perform private.write_audit(p_org, 'recruiting.api_credential.revoked',
    'recruiting_api_credential', v_target.id::text, jsonb_build_object('environment', v_target.environment));
end;
$$;

-- Executable exclusively by the API Worker identity, not end users or partners.
create function public.recruiting_authenticate_api_credential(
  p_credential uuid, p_secret_sha256 text, p_environment text
)
returns table (credential_id uuid, organization_id uuid, environment text, scopes text[], expires_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_key private.recruiting_api_credentials;
  v_hash bytea;
  v_mismatch integer := 0;
begin
  if p_credential is null or p_secret_sha256 is null or p_secret_sha256 !~ '^[0-9a-f]{64}$'
    or p_environment is null or p_environment not in ('sandbox', 'live') then
    return;
  end if;
  select c.* into v_key from private.recruiting_api_credentials c where c.id = p_credential;
  if not found then return; end if;
  v_hash := decode(p_secret_sha256, 'hex');
  for i in 0..31 loop
    v_mismatch := v_mismatch | (get_byte(v_hash, i) # get_byte(v_key.secret_hash, i));
  end loop;
  if v_mismatch <> 0 or v_key.revoked_at is not null or v_key.expires_at <= now()
    or v_key.environment <> p_environment or not private.recruiting_api_is_enabled(v_key.organization_id) then
    return;
  end if;
  return query select v_key.id, v_key.organization_id, v_key.environment, v_key.scopes::text[], v_key.expires_at;
end;
$$;

revoke all on function private.recruiting_api_is_enabled(uuid),
  private.recruiting_create_api_credential(uuid, text, text, private.recruiting_api_scope[], timestamptz, uuid),
  private.recruiting_issue_api_credential(uuid, text, text, private.recruiting_api_scope[], timestamptz),
  private.recruiting_rotate_api_credential(uuid, uuid, timestamptz),
  private.recruiting_revoke_api_credential(uuid, uuid)
from public, anon, authenticated, service_role;
grant execute on function
  private.recruiting_issue_api_credential(uuid, text, text, private.recruiting_api_scope[], timestamptz),
  private.recruiting_rotate_api_credential(uuid, uuid, timestamptz),
  private.recruiting_revoke_api_credential(uuid, uuid)
to authenticated;
revoke all on function public.recruiting_authenticate_api_credential(uuid, text, text)
  from public, anon, authenticated, service_role;
grant execute on function public.recruiting_authenticate_api_credential(uuid, text, text)
  to service_role;

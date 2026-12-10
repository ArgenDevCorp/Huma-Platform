-- ATS public API v1 (read jobs, applications and candidates; create applications from external
-- sources, move them and reject them with a reason). No PDA/assessments and no webhooks.
--
-- Off by default at three levels: the recruiting pilot (`enabled`, HUMA platform), the company
-- switch `api_enabled` (owners/admins, aal2) and the Worker deployment flag
-- RECRUITING_API_ENABLED (only local by default). A pentest is required before turning it on
-- for a client.
--
-- Credentials: `huma_<uuid>.<64 hex>`. Only SHA-256 of the secret is stored; the token is
-- returned once. Management RPCs (authenticated) require owner/admin, and an aal2 session to
-- turn the API on or issue a credential (turning it off and revoking only reduce access, so
-- they work without MFA in an emergency). Credentials belong to the company: they outlive the
-- admin who created it (the overview flags when that person is no longer an active owner or
-- admin, so another admin can revoke them). Data RPCs are executable only by service_role (the API Worker) and take the
-- credential id: each one re-checks revocation, expiry, both switches and the scope, and
-- derives the company from the credential, never from the request.

alter table private.recruiting_settings add column api_enabled boolean not null default false;

create function private.recruiting_api_scopes()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['jobs:read', 'applications:read', 'applications:write', 'candidates:read']::text[];
$$;
revoke all on function private.recruiting_api_scopes() from public, anon, authenticated, service_role;

create table private.recruiting_api_credentials (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  label text not null check (length(trim(label)) between 1 and 60),
  secret_hash bytea not null check (octet_length(secret_hash) = 32),
  scopes text[] not null check (
    array_ndims(scopes) = 1 and cardinality(scopes) between 1 and 4
    and scopes <@ array['jobs:read', 'applications:read', 'applications:write', 'candidates:read']::text[]
  ),
  created_at timestamptz not null default now(),
  created_by uuid references auth.users (id) on delete set null,
  expires_at timestamptz not null check (expires_at > created_at),
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  last_used_at timestamptz,
  unique (organization_id, id)
);
create index recruiting_api_credentials_org_idx
  on private.recruiting_api_credentials (organization_id, created_at desc, id);
revoke all on private.recruiting_api_credentials from public, anon, authenticated, service_role;

-- Replays of writes: keyed by credential and Idempotency-Key, with the request fingerprint and
-- the response. The response holds IDs and statuses only (never names or e-mails), so it does
-- not escape subject deletion or retention. Purged after 24 hours.
create table private.recruiting_api_idempotency (
  credential_id uuid not null references private.recruiting_api_credentials (id) on delete cascade,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_.:-]{8,128}$'),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  operation text not null check (operation in ('applications.create', 'applications.move', 'applications.reject')),
  request_hash text not null check (request_hash ~ '^[0-9a-f]{64}$'),
  response_status integer not null check (response_status in (200, 201)),
  response jsonb not null,
  created_at timestamptz not null default now(),
  primary key (credential_id, idempotency_key)
);
create index recruiting_api_idempotency_created_idx on private.recruiting_api_idempotency (created_at);
revoke all on private.recruiting_api_idempotency from public, anon, authenticated, service_role;

-- Keyset pagination of the API lists: newest first by (created_at, id) within the company.
create index recruiting_jobs_org_created_idx
  on public.recruiting_jobs (organization_id, created_at desc, id desc);
create index recruiting_applications_org_created_idx
  on public.recruiting_applications (organization_id, created_at desc, id desc);

-- ---------------------------------------------------------------------------------------------
-- Guards
-- ---------------------------------------------------------------------------------------------

create function private.recruiting_api_is_enabled(p_org uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from private.recruiting_settings s
    where s.organization_id = p_org and s.enabled and s.api_enabled
  );
$$;
revoke all on function private.recruiting_api_is_enabled(uuid) from public, anon, authenticated, service_role;

-- Owner/admin of the company with an aal2 (MFA) session, whatever the company MFA policy:
-- a credential reads candidate data without a person behind it.
create function private.recruiting_require_api_admin(p_org uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.recruiting_require_settings_admin(p_org);
  if private.session_aal() <> 'aal2' then
    raise exception 'mfa_required' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.recruiting_require_api_admin(uuid) from public, anon, authenticated, service_role;

-- The company of an active credential that holds p_scope. 28000 when the credential is
-- unknown, revoked, expired or its company has the API (or the pilot) off; 42501 without
-- the scope.
create function private.recruiting_api_principal(p_credential uuid, p_scope text)
returns uuid
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_key private.recruiting_api_credentials;
begin
  select c.* into v_key from private.recruiting_api_credentials c where c.id = p_credential;
  if not found or v_key.revoked_at is not null or v_key.expires_at <= now()
    or not private.recruiting_api_is_enabled(v_key.organization_id) then
    raise exception 'invalid_credential' using errcode = '28000';
  end if;
  if p_scope is null or not (p_scope = any (v_key.scopes)) then
    raise exception 'insufficient_scope' using errcode = '42501';
  end if;
  return v_key.organization_id;
end;
$$;
revoke all on function private.recruiting_api_principal(uuid, text) from public, anon, authenticated, service_role;

create function private.recruiting_api_has_scope(p_credential uuid, p_scope text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from private.recruiting_api_credentials c
    where c.id = p_credential and p_scope = any (c.scopes)
  );
$$;
revoke all on function private.recruiting_api_has_scope(uuid, text) from public, anon, authenticated, service_role;

-- Same answer as public.recruiting_rejection_reasons_for without the session check: the
-- company list when it has one, the built-in codes otherwise.
create function private.recruiting_rejection_code_active(p_org uuid, p_code text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select case
    when exists (select 1 from public.recruiting_rejection_reasons r where r.organization_id = p_org)
      then exists (select 1 from public.recruiting_rejection_reasons r
                   where r.organization_id = p_org and r.code = p_code and r.active)
    else p_code = any (private.recruiting_builtin_rejection_codes())
  end;
$$;
revoke all on function private.recruiting_rejection_code_active(uuid, text) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Management (Settings → Selección → API), owners and admins
-- ---------------------------------------------------------------------------------------------

-- Metadata only: never the hash. Readable without aal2 (the screen explains that changes
-- need it) and with the API off, so a company can still see and revoke its keys.
create function public.recruiting_api_overview(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  return jsonb_build_object(
    'pilotEnabled', exists (select 1 from private.recruiting_settings s where s.organization_id = p_org and s.enabled),
    'apiEnabled', exists (select 1 from private.recruiting_settings s
                          where s.organization_id = p_org and s.enabled and s.api_enabled),
    'mfa', private.session_aal() = 'aal2',
    'credentials', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', c.id,
        'label', c.label,
        'scopes', to_jsonb(c.scopes),
        'createdAt', c.created_at,
        'createdBy', nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''),
        -- False when the creator left the company or is no longer owner/admin: the credential
        -- keeps working (it is the company's), and the screen suggests reviewing it.
        'creatorActive', exists (select 1 from public.memberships m
                                 where (m.organization_id, m.user_id) = (p_org, c.created_by)
                                   and m.status = 'active' and m.role in ('owner', 'admin')),
        'expiresAt', c.expires_at,
        'revokedAt', c.revoked_at,
        'lastUsedAt', c.last_used_at
      ) order by c.created_at desc, c.id)
      from private.recruiting_api_credentials c
      left join public.profiles p on p.user_id = c.created_by
      where c.organization_id = p_org
    ), '[]'::jsonb)
  );
end;
$$;
revoke all on function public.recruiting_api_overview(uuid) from public, anon, service_role;
grant execute on function public.recruiting_api_overview(uuid) to authenticated;

-- Turning it on needs the pilot on and an aal2 session. Turning it off only needs owner/admin
-- (no MFA: it is the emergency stop) and stops every credential at once (they are kept, so
-- turning it back on restores them unless revoked).
create function public.recruiting_api_set_enabled(p_org uuid, p_enabled boolean)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_settings private.recruiting_settings;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  if p_enabled is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_enabled then
    perform private.recruiting_require_api_admin(p_org);
  end if;
  select s.* into v_settings from private.recruiting_settings s where s.organization_id = p_org for update;
  if p_enabled and not coalesce(v_settings.enabled, false) then
    raise exception 'pilot_disabled' using errcode = 'P0001';
  end if;
  if found and v_settings.api_enabled is distinct from p_enabled then
    update private.recruiting_settings set api_enabled = p_enabled where organization_id = p_org;
    perform private.write_audit(p_org, 'recruiting.api.set_enabled', 'organization', p_org::text,
      jsonb_build_object('enabled', p_enabled));
  end if;
  return public.recruiting_api_overview(p_org);
end;
$$;
revoke all on function public.recruiting_api_set_enabled(uuid, boolean) from public, anon, service_role;
grant execute on function public.recruiting_api_set_enabled(uuid, boolean) to authenticated;

-- The plaintext token exists only as this return value. Up to 10 usable credentials per
-- company, scopes from the fixed list, 1 to 365 days.
create function public.recruiting_api_issue_credential(
  p_org uuid, p_label text, p_scopes text[], p_expires_in_days integer
)
returns table (credential_id uuid, token text, expires_at timestamptz)
language plpgsql security definer set search_path = ''
as $$
declare
  v_label text := trim(p_label);
  v_secret text;
  v_id uuid;
  v_expires timestamptz;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_api_admin(p_org);
  if not private.recruiting_api_is_enabled(p_org) then
    raise exception 'api_disabled' using errcode = 'P0001';
  end if;
  if v_label is null or length(v_label) not between 1 and 60
    or p_expires_in_days is null or p_expires_in_days not between 1 and 365
    or p_scopes is null or array_ndims(p_scopes) is distinct from 1
    or cardinality(p_scopes) not between 1 and 4
    or not (p_scopes <@ private.recruiting_api_scopes())
    or (select count(distinct s) from unnest(p_scopes) s) <> cardinality(p_scopes) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('recruiting_api:' || p_org::text, 0));
  if (select count(*) from private.recruiting_api_credentials c
      where c.organization_id = p_org and c.revoked_at is null and c.expires_at > now()) >= 10 then
    raise exception 'credential_limit' using errcode = 'P0001';
  end if;
  v_secret := encode(extensions.gen_random_bytes(32), 'hex');
  v_expires := now() + make_interval(days => p_expires_in_days);
  insert into private.recruiting_api_credentials (organization_id, label, secret_hash, scopes, expires_at, created_by)
  values (p_org, v_label, extensions.digest(v_secret, 'sha256'),
    array(select s from unnest(private.recruiting_api_scopes()) s where s = any (p_scopes)),
    v_expires, (select auth.uid()))
  returning id into v_id;
  perform private.write_audit(p_org, 'recruiting.api_credential.issued', 'recruiting_api_credential', v_id::text,
    jsonb_build_object('scopes', to_jsonb(p_scopes), 'expiresAt', v_expires));
  return query select v_id, 'huma_' || v_id::text || '.' || v_secret, v_expires;
end;
$$;
revoke all on function public.recruiting_api_issue_credential(uuid, text, text[], integer) from public, anon, service_role;
grant execute on function public.recruiting_api_issue_credential(uuid, text, text[], integer) to authenticated;

-- Immediate and idempotent; allowed with the API or the pilot off, and without MFA (it only
-- reduces access, and must work in an emergency).
create function public.recruiting_api_revoke_credential(p_org uuid, p_credential uuid)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_target private.recruiting_api_credentials;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  select c.* into v_target from private.recruiting_api_credentials c
  where (c.organization_id, c.id) = (p_org, p_credential)
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_target.revoked_at is not null then
    return;
  end if;
  update private.recruiting_api_credentials
  set revoked_at = now(), revoked_by = (select auth.uid())
  where id = v_target.id;
  delete from private.recruiting_api_idempotency i where i.credential_id = v_target.id;
  perform private.write_audit(p_org, 'recruiting.api_credential.revoked', 'recruiting_api_credential',
    v_target.id::text);
end;
$$;
revoke all on function public.recruiting_api_revoke_credential(uuid, uuid) from public, anon, service_role;
grant execute on function public.recruiting_api_revoke_credential(uuid, uuid) to authenticated;

-- The platform switch also turns the API off, like the portal: re-enabling the pilot must
-- not silently reopen machine access.
create or replace function public.platform_set_recruiting_enabled(p_org uuid, p_enabled boolean)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  v_previous boolean;
  v_portal boolean;
  v_apply boolean;
  v_api boolean;
begin
  perform private.require_platform_admin();
  if p_org is null or p_enabled is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform 1 from public.organizations o where o.id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select s.enabled, s.public_careers_enabled, s.public_apply_enabled, s.api_enabled
    into v_previous, v_portal, v_apply, v_api
    from private.recruiting_settings s
    where s.organization_id = p_org for update;
  -- Turning it off also turns the careers portal and the API off: while disabled the company
  -- cannot change its settings, so re-enabling must not silently republish or reopen them.
  insert into private.recruiting_settings as s (organization_id, enabled)
  values (p_org, p_enabled)
  on conflict (organization_id) do update set
    enabled = excluded.enabled,
    public_careers_enabled = case when excluded.enabled then s.public_careers_enabled else false end,
    public_apply_enabled = case when excluded.enabled then s.public_apply_enabled else false end,
    api_enabled = case when excluded.enabled then s.api_enabled else false end;
  -- Direct insert: private.write_audit requires the actor to be a member of the company, and a
  -- platform admin usually is not. The row is the company's, so its owners see it too.
  insert into public.audit_log (organization_id, actor_user_id, action, target_type, target_id, metadata)
  values (p_org, (select auth.uid()), 'platform.recruiting.set_enabled', 'organization', p_org::text,
    jsonb_build_object('enabled', p_enabled, 'previous', coalesce(v_previous, false))
      || case when not p_enabled and (coalesce(v_portal, false) or coalesce(v_apply, false))
           then jsonb_build_object('publicCareersTurnedOff', true) else '{}'::jsonb end
      || case when not p_enabled and coalesce(v_api, false)
           then jsonb_build_object('apiTurnedOff', true) else '{}'::jsonb end);
  return p_enabled;
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Authentication (API Worker only)
-- ---------------------------------------------------------------------------------------------

-- Zero rows for an unknown, wrong, revoked or expired key, or a company with the API off.
-- Constant-time comparison of the hash; last_used_at is refreshed at most once a minute.
create function public.recruiting_api_authenticate(p_credential uuid, p_secret_sha256 text)
returns table (credential_id uuid, organization_id uuid, scopes text[])
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_key private.recruiting_api_credentials;
  v_hash bytea;
  v_mismatch integer := 0;
begin
  if p_credential is null or p_secret_sha256 is null or p_secret_sha256 !~ '^[0-9a-f]{64}$' then
    return;
  end if;
  select c.* into v_key from private.recruiting_api_credentials c where c.id = p_credential;
  if not found then
    return;
  end if;
  v_hash := decode(p_secret_sha256, 'hex');
  for i in 0..31 loop
    v_mismatch := v_mismatch | (get_byte(v_hash, i) # get_byte(v_key.secret_hash, i));
  end loop;
  if v_mismatch <> 0 or v_key.revoked_at is not null or v_key.expires_at <= now()
    or not private.recruiting_api_is_enabled(v_key.organization_id) then
    return;
  end if;
  if v_key.last_used_at is null or v_key.last_used_at < now() - interval '1 minute' then
    update private.recruiting_api_credentials c set last_used_at = now() where c.id = v_key.id;
  end if;
  return query select v_key.id, v_key.organization_id, v_key.scopes;
end;
$$;
revoke all on function public.recruiting_api_authenticate(uuid, text) from public, anon, authenticated;
grant execute on function public.recruiting_api_authenticate(uuid, text) to service_role;

-- ---------------------------------------------------------------------------------------------
-- Representations
-- ---------------------------------------------------------------------------------------------

create function private.recruiting_api_job_json(p_job public.recruiting_jobs)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_job.id,
    'title', p_job.title,
    'description', p_job.description,
    'status', p_job.status,
    'capacity', p_job.capacity,
    'department', (select jsonb_build_object('id', d.id, 'name', d.name) from public.departments d
                   where (d.organization_id, d.id) = (p_job.organization_id, p_job.department_id)),
    'location', (select jsonb_build_object('id', l.id, 'city', nullif(l.city, ''), 'country', l.country)
                 from public.locations l
                 where (l.organization_id, l.id) = (p_job.organization_id, p_job.location_id)),
    'version', p_job.version,
    'created_at', p_job.created_at,
    'updated_at', p_job.updated_at
  );
$$;
revoke all on function private.recruiting_api_job_json(public.recruiting_jobs) from public, anon, authenticated, service_role;

-- Candidate name and e-mail only with candidates:read (p_with_candidate). candidate_id too:
-- without that scope it would let a credential link an e-mail it submitted to every other
-- application of that person (p_with_candidate_id, default p_with_candidate, adds only the id
-- to write responses, which never carry names or e-mails). CVs are never exposed in v1: only
-- whether one is attached.
create function private.recruiting_api_application_json(
  p_app public.recruiting_applications, p_with_candidate boolean, p_with_cv boolean default false,
  p_with_candidate_id boolean default null
)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_app.id,
    'job_id', p_app.job_id,
    'stage', (select jsonb_build_object('id', s.id, 'name', s.name, 'type', s.type) from public.recruiting_stages s
              where (s.organization_id, s.job_id, s.id) = (p_app.organization_id, p_app.job_id, p_app.stage_id)),
    'status', p_app.status,
    'source', p_app.source,
    'version', p_app.version,
    'stage_entered_at', p_app.stage_entered_at,
    'created_at', p_app.created_at,
    'updated_at', p_app.updated_at
  )
  || case when coalesce(p_with_candidate_id, p_with_candidate)
       then jsonb_build_object('candidate_id', p_app.candidate_id) else '{}'::jsonb end
  || case when p_with_candidate then jsonb_build_object('candidate', (
       select jsonb_build_object('id', c.id, 'first_name', c.first_name, 'last_name', c.last_name, 'email', c.email)
       from public.recruiting_candidates c
       where (c.organization_id, c.id) = (p_app.organization_id, p_app.candidate_id)))
     else '{}'::jsonb end
  || case when p_with_cv then jsonb_build_object('has_cv', exists (
       select 1 from private.recruiting_application_files f
       where (f.organization_id, f.job_id, f.application_id) = (p_app.organization_id, p_app.job_id, p_app.id)
         and f.replaced_at is null))
     else '{}'::jsonb end;
$$;
revoke all on function private.recruiting_api_application_json(public.recruiting_applications, boolean, boolean, boolean)
  from public, anon, authenticated, service_role;

create function private.recruiting_api_check_page(p_limit integer, p_after_created timestamptz, p_after_id uuid)
returns void
language plpgsql immutable set search_path = ''
as $$
begin
  if p_limit is null or p_limit not between 1 and 100 or ((p_after_created is null) <> (p_after_id is null)) then
    raise exception 'invalid' using errcode = '22023';
  end if;
end;
$$;
revoke all on function private.recruiting_api_check_page(integer, timestamptz, uuid) from public, anon, authenticated, service_role;

-- ---------------------------------------------------------------------------------------------
-- Reads (API Worker only). Lists are newest first by (created_at, id) with keyset pagination:
-- `next` is the position of the last row when there are more.
-- ---------------------------------------------------------------------------------------------

create function public.recruiting_api_list_jobs(
  p_credential uuid, p_status text default null, p_limit integer default 25,
  p_after_created timestamptz default null, p_after_id uuid default null
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.recruiting_api_principal(p_credential, 'jobs:read');
  v_ids uuid[];
  v_last_created timestamptz;
  v_last_id uuid;
begin
  perform private.recruiting_api_check_page(p_limit, p_after_created, p_after_id);
  if p_status is not null and p_status not in ('draft', 'open', 'paused', 'closed', 'archived') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select coalesce(array_agg(j.id order by j.created_at desc, j.id desc), '{}') into v_ids
  from (
    select j.id, j.created_at from public.recruiting_jobs j
    where j.organization_id = v_org
      and (p_status is null or j.status = p_status::public.recruiting_job_status)
      and (p_after_created is null or (j.created_at, j.id) < (p_after_created, p_after_id))
    order by j.created_at desc, j.id desc
    limit p_limit + 1
  ) j;
  if cardinality(v_ids) > p_limit then
    select j.created_at, j.id into v_last_created, v_last_id from public.recruiting_jobs j
    where (j.organization_id, j.id) = (v_org, v_ids[p_limit]);
  end if;
  return jsonb_build_object(
    'data', coalesce((
      select jsonb_agg(private.recruiting_api_job_json(j) order by x.n)
      from unnest(v_ids[1:p_limit]) with ordinality as x(id, n)
      join public.recruiting_jobs j on (j.organization_id, j.id) = (v_org, x.id)), '[]'::jsonb),
    'next', case when v_last_id is not null
      then jsonb_build_object('created_at', v_last_created, 'id', v_last_id) end
  );
end;
$$;
revoke all on function public.recruiting_api_list_jobs(uuid, text, integer, timestamptz, uuid) from public, anon, authenticated;
grant execute on function public.recruiting_api_list_jobs(uuid, text, integer, timestamptz, uuid) to service_role;

create function public.recruiting_api_get_job(p_credential uuid, p_job uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.recruiting_api_principal(p_credential, 'jobs:read');
  v_job public.recruiting_jobs;
begin
  select j.* into v_job from public.recruiting_jobs j where (j.organization_id, j.id) = (v_org, p_job);
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return private.recruiting_api_job_json(v_job) || jsonb_build_object('stages', coalesce((
    select jsonb_agg(jsonb_build_object('id', s.id, 'name', s.name, 'type', s.type, 'position', s.position)
      order by s.position, s.id)
    from public.recruiting_stages s where (s.organization_id, s.job_id) = (v_org, p_job)), '[]'::jsonb));
end;
$$;
revoke all on function public.recruiting_api_get_job(uuid, uuid) from public, anon, authenticated;
grant execute on function public.recruiting_api_get_job(uuid, uuid) to service_role;

-- Active reasons for rejecting: code and the company label (null keeps the HUMA wording of a
-- built-in code).
create function public.recruiting_api_rejection_reasons(p_credential uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.recruiting_api_principal(p_credential, 'applications:read');
begin
  if exists (select 1 from public.recruiting_rejection_reasons r where r.organization_id = v_org) then
    return coalesce((select jsonb_agg(jsonb_build_object('code', r.code, 'label', r.label,
        'builtin', r.code = any (private.recruiting_builtin_rejection_codes())) order by r.position, r.code)
      from public.recruiting_rejection_reasons r where r.organization_id = v_org and r.active), '[]'::jsonb);
  end if;
  return (select jsonb_agg(jsonb_build_object('code', c.code, 'label', null, 'builtin', true) order by c.n)
    from unnest(private.recruiting_builtin_rejection_codes()) with ordinality as c(code, n));
end;
$$;
revoke all on function public.recruiting_api_rejection_reasons(uuid) from public, anon, authenticated;
grant execute on function public.recruiting_api_rejection_reasons(uuid) to service_role;

create function public.recruiting_api_list_applications(
  p_credential uuid, p_job uuid default null, p_status text default null,
  p_updated_since timestamptz default null, p_limit integer default 25,
  p_after_created timestamptz default null, p_after_id uuid default null
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.recruiting_api_principal(p_credential, 'applications:read');
  v_candidates boolean := private.recruiting_api_has_scope(p_credential, 'candidates:read');
  v_ids uuid[];
  v_last_created timestamptz;
  v_last_id uuid;
begin
  perform private.recruiting_api_check_page(p_limit, p_after_created, p_after_id);
  if p_status is not null and p_status not in ('active', 'rejected', 'hired') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select coalesce(array_agg(a.id order by a.created_at desc, a.id desc), '{}') into v_ids
  from (
    select a.id, a.created_at from public.recruiting_applications a
    where a.organization_id = v_org
      and (p_job is null or a.job_id = p_job)
      and (p_status is null or a.status = p_status::public.recruiting_application_status)
      and (p_updated_since is null or a.updated_at >= p_updated_since)
      and (p_after_created is null or (a.created_at, a.id) < (p_after_created, p_after_id))
    order by a.created_at desc, a.id desc
    limit p_limit + 1
  ) a;
  if cardinality(v_ids) > p_limit then
    select a.created_at, a.id into v_last_created, v_last_id from public.recruiting_applications a
    where (a.organization_id, a.id) = (v_org, v_ids[p_limit]);
  end if;
  return jsonb_build_object(
    'data', coalesce((
      select jsonb_agg(private.recruiting_api_application_json(a, v_candidates) order by x.n)
      from unnest(v_ids[1:p_limit]) with ordinality as x(id, n)
      join public.recruiting_applications a on (a.organization_id, a.id) = (v_org, x.id)), '[]'::jsonb),
    'next', case when v_last_id is not null
      then jsonb_build_object('created_at', v_last_created, 'id', v_last_id) end
  );
end;
$$;
revoke all on function public.recruiting_api_list_applications(uuid, uuid, text, timestamptz, integer, timestamptz, uuid)
  from public, anon, authenticated;
grant execute on function public.recruiting_api_list_applications(uuid, uuid, text, timestamptz, integer, timestamptz, uuid)
  to service_role;

create function public.recruiting_api_get_application(p_credential uuid, p_application uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.recruiting_api_principal(p_credential, 'applications:read');
  v_app public.recruiting_applications;
begin
  select a.* into v_app from public.recruiting_applications a where (a.organization_id, a.id) = (v_org, p_application);
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return private.recruiting_api_application_json(v_app,
    private.recruiting_api_has_scope(p_credential, 'candidates:read'), true);
end;
$$;
revoke all on function public.recruiting_api_get_application(uuid, uuid) from public, anon, authenticated;
grant execute on function public.recruiting_api_get_application(uuid, uuid) to service_role;

create function public.recruiting_api_get_candidate(p_credential uuid, p_candidate uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_org uuid := private.recruiting_api_principal(p_credential, 'candidates:read');
  v_candidate public.recruiting_candidates;
begin
  select c.* into v_candidate from public.recruiting_candidates c where (c.organization_id, c.id) = (v_org, p_candidate);
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- The person's applications (jobs, stages, statuses) only with applications:read as well.
  return jsonb_build_object(
    'id', v_candidate.id,
    'first_name', v_candidate.first_name,
    'last_name', v_candidate.last_name,
    'email', v_candidate.email,
    'created_at', v_candidate.created_at,
    'updated_at', v_candidate.updated_at
  ) || case when private.recruiting_api_has_scope(p_credential, 'applications:read') then
    jsonb_build_object('applications', coalesce((
      select jsonb_agg(jsonb_build_object('id', a.id, 'job_id', a.job_id, 'status', a.status, 'stage_id', a.stage_id,
        'created_at', a.created_at) order by a.created_at desc, a.id desc)
      from public.recruiting_applications a where (a.organization_id, a.candidate_id) = (v_org, p_candidate)),
      '[]'::jsonb))
    else '{}'::jsonb end;
end;
$$;
revoke all on function public.recruiting_api_get_candidate(uuid, uuid) from public, anon, authenticated;
grant execute on function public.recruiting_api_get_candidate(uuid, uuid) to service_role;

-- ---------------------------------------------------------------------------------------------
-- Writes (API Worker only). Idempotency-Key per credential: the same key with the same body
-- replays the stored response; with another body or operation it is a conflict (P0001
-- idempotency_conflict). Failed calls store nothing (the transaction rolls back).
-- ---------------------------------------------------------------------------------------------

create function private.recruiting_api_replay(
  p_credential uuid, p_key text, p_operation text, p_request_hash text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_row private.recruiting_api_idempotency;
begin
  if p_key is null or p_key !~ '^[A-Za-z0-9_.:-]{8,128}$'
    or p_request_hash is null or p_request_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(
    pg_catalog.hashtextextended('recruiting_api_idem:' || p_credential::text || ':' || p_key, 0));
  select i.* into v_row from private.recruiting_api_idempotency i
  where (i.credential_id, i.idempotency_key) = (p_credential, p_key);
  if not found then
    return null;
  end if;
  -- Replays last 24 hours even if the purge is behind: an older row is dropped and the key
  -- counts as new.
  if v_row.created_at <= now() - interval '24 hours' then
    delete from private.recruiting_api_idempotency i
    where (i.credential_id, i.idempotency_key) = (p_credential, p_key);
    return null;
  end if;
  if v_row.operation <> p_operation or v_row.request_hash <> p_request_hash then
    raise exception 'idempotency_conflict' using errcode = 'P0001';
  end if;
  return jsonb_build_object('status', v_row.response_status, 'body', v_row.response, 'replayed', true);
end;
$$;
revoke all on function private.recruiting_api_replay(uuid, text, text, text) from public, anon, authenticated, service_role;

create function private.recruiting_api_remember(
  p_credential uuid, p_org uuid, p_key text, p_operation text, p_request_hash text, p_status integer, p_body jsonb
)
returns jsonb
language sql security definer set search_path = ''
as $$
  insert into private.recruiting_api_idempotency (
    credential_id, idempotency_key, organization_id, operation, request_hash, response_status, response
  ) values (p_credential, p_key, p_org, p_operation, p_request_hash, p_status, p_body);
  select jsonb_build_object('status', p_status, 'body', p_body, 'replayed', false);
$$;
revoke all on function private.recruiting_api_remember(uuid, uuid, text, text, text, integer, jsonb)
  from public, anon, authenticated, service_role;

-- New application from an external source. The credential sees the whole company, so an
-- existing candidate with the same e-mail is reused (the oldest), and an application that
-- already exists for that candidate and vacancy is returned with status 200 instead of 201.
-- Same invariants as recruiting_add_application: open vacancy, capacity, one applied stage.
create function public.recruiting_api_create_application(
  p_credential uuid, p_idempotency_key text, p_request_hash text, p_job uuid,
  p_first_name text, p_last_name text, p_email text default null, p_source text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.recruiting_api_principal(p_credential, 'applications:write');
  v_replay jsonb;
  v_job public.recruiting_jobs;
  v_app public.recruiting_applications;
  v_first_name text := trim(p_first_name);
  v_last_name text := trim(p_last_name);
  v_email text := nullif(lower(trim(p_email)), '');
  v_source text := coalesce(nullif(trim(p_source), ''), 'api');
  v_candidate uuid;
  v_stages uuid[];
begin
  v_replay := private.recruiting_api_replay(p_credential, p_idempotency_key, 'applications.create', p_request_hash);
  if v_replay is not null then
    return v_replay;
  end if;

  select j.* into v_job from public.recruiting_jobs j where (j.organization_id, j.id) = (v_org, p_job) for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_first_name is null or length(v_first_name) not between 1 and 120
    or v_last_name is null or length(v_last_name) not between 1 and 120
    or length(v_source) > 120
    or (v_email is not null and (
      length(v_email) > 254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@.]+$'
    )) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  if v_email is not null then
    -- Same lock as recruiting_add_application and the public confirmation.
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(v_org::text || ':' || v_email, 12712));
    select c.id into v_candidate from public.recruiting_candidates c
    where c.organization_id = v_org and c.email = v_email
    order by c.created_at, c.id limit 1;
    if v_candidate is not null then
      select a.* into v_app from public.recruiting_applications a
      where (a.organization_id, a.job_id, a.candidate_id) = (v_org, p_job, v_candidate);
      if found then
        return private.recruiting_api_remember(p_credential, v_org, p_idempotency_key, 'applications.create',
          p_request_hash, 200, private.recruiting_api_application_json(v_app, false, false,
          private.recruiting_api_has_scope(p_credential, 'candidates:read')));
      end if;
    end if;
  end if;

  if v_job.status <> 'open' then
    raise exception 'job_not_open' using errcode = 'P0001';
  end if;
  if v_job.capacity <= (
    select count(*) from public.recruiting_applications a
    where (a.organization_id, a.job_id) = (v_org, p_job) and a.status = 'hired'
  ) then
    raise exception 'capacity_reached' using errcode = 'P0001';
  end if;
  select array(
    select s.id from public.recruiting_stages s
    where (s.organization_id, s.job_id) = (v_org, p_job) and s.type = 'applied'
    order by s.id limit 2
  ) into v_stages;
  if cardinality(v_stages) <> 1 then
    raise exception 'invalid' using errcode = '22023';
  end if;

  if v_candidate is null then
    insert into public.recruiting_candidates (organization_id, first_name, last_name, email)
    values (v_org, v_first_name, v_last_name, v_email)
    returning id into v_candidate;
  end if;
  insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id, source)
  values (v_org, p_job, v_candidate, v_stages[1], v_source)
  returning * into v_app;
  insert into public.recruiting_application_history (
    organization_id, job_id, application_id, application_version, type, to_stage_id
  ) values (v_org, p_job, v_app.id, v_app.version, 'application.created', v_stages[1]);
  perform private.write_audit(v_org, 'recruiting.application.created', 'recruiting_application', v_app.id::text,
    jsonb_build_object('via', 'api', 'credentialId', p_credential, 'jobId', p_job));
  return private.recruiting_api_remember(p_credential, v_org, p_idempotency_key, 'applications.create',
    p_request_hash, 201, private.recruiting_api_application_json(v_app, false, false,
          private.recruiting_api_has_scope(p_credential, 'candidates:read')));
end;
$$;
revoke all on function public.recruiting_api_create_application(uuid, text, text, uuid, text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.recruiting_api_create_application(uuid, text, text, uuid, text, text, text, text)
  to service_role;

-- Move to another stage or reject with a reason code (and an optional note). Mirrors
-- recruiting_transition_application for 'move' and 'reject' (reopen stays in the app):
-- expected version, vacancy open or paused, active application, no skipping over open
-- stages, no move to hired/rejected, an active reason, note up to 500 characters, history,
-- rejection mail and audit. A rejection without p_to_stage uses the first rejected stage.
create function public.recruiting_api_transition_application(
  p_credential uuid, p_idempotency_key text, p_request_hash text, p_application uuid, p_action text,
  p_expected_version integer, p_to_stage uuid default null, p_reason_code text default null, p_note text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_org uuid := private.recruiting_api_principal(p_credential, 'applications:write');
  v_operation text;
  v_replay jsonb;
  v_job_id uuid;
  v_job public.recruiting_jobs;
  v_app public.recruiting_applications;
  v_from public.recruiting_stages;
  v_to public.recruiting_stages;
  v_note text := nullif(trim(p_note), '');
  v_code text := nullif(trim(p_reason_code), '');
begin
  if p_action is null or p_action not in ('move', 'reject') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  v_operation := 'applications.' || p_action;
  v_replay := private.recruiting_api_replay(p_credential, p_idempotency_key, v_operation, p_request_hash);
  if v_replay is not null then
    return v_replay;
  end if;

  select a.job_id into v_job_id from public.recruiting_applications a where (a.organization_id, a.id) = (v_org, p_application);
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Same lock order as the app: vacancy first, then the application.
  select j.* into v_job from public.recruiting_jobs j where (j.organization_id, j.id) = (v_org, v_job_id) for update;
  select a.* into v_app from public.recruiting_applications a
  where (a.organization_id, a.job_id, a.id) = (v_org, v_job_id, p_application)
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_expected_version is null or p_expected_version <= 0 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_expected_version <> v_app.version then
    raise exception 'conflict' using errcode = '40001';
  end if;
  if v_job.status not in ('open', 'paused') or v_app.status <> 'active'
    or length(v_note) > 500
    or (p_action = 'reject' and (v_code is null or not private.recruiting_rejection_code_active(v_org, v_code)))
    or (p_action = 'move' and (v_code is not null or p_to_stage is null)) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select s.* into v_from from public.recruiting_stages s
  where (s.organization_id, s.job_id, s.id) = (v_org, v_job_id, v_app.stage_id);
  if v_from.type in ('hired', 'rejected') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_action = 'reject' and p_to_stage is null then
    select s.* into v_to from public.recruiting_stages s
    where (s.organization_id, s.job_id) = (v_org, v_job_id) and s.type = 'rejected'
    order by s.position, s.id limit 1;
  else
    select s.* into v_to from public.recruiting_stages s
    where (s.organization_id, s.job_id, s.id) = (v_org, v_job_id, p_to_stage);
  end if;
  if v_to.id is null or v_to.id = v_from.id
    or (p_action = 'reject' and v_to.type <> 'rejected')
    or (p_action = 'move' and v_to.type in ('hired', 'rejected')) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_action = 'move' and exists (
    select 1 from public.recruiting_stages s
    where (s.organization_id, s.job_id) = (v_org, v_job_id)
      and s.type not in ('hired', 'rejected')
      and s.position > least(v_from.position, v_to.position)
      and s.position < greatest(v_from.position, v_to.position)
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  update public.recruiting_applications
  set stage_id = v_to.id,
      status = (case when p_action = 'reject' then 'rejected' else 'active' end)::public.recruiting_application_status,
      version = version + 1
  where (organization_id, job_id, id) = (v_org, v_job_id, p_application)
  returning * into v_app;
  insert into public.recruiting_application_history (
    organization_id, job_id, application_id, application_version, type, from_stage_id, to_stage_id,
    reason_code, note
  ) values (v_org, v_job_id, p_application, v_app.version, 'application.stage_changed', v_from.id, v_to.id,
    v_code, v_note);
  if p_action = 'reject' then
    perform private.recruiting_queue_rejection_email(v_app, v_code);
  end if;
  perform private.write_audit(
    v_org, 'recruiting.application.stage_changed', 'recruiting_application', p_application::text,
    jsonb_build_object('jobId', v_job_id, 'fromStageId', v_from.id, 'toStageId', v_to.id, 'version', v_app.version,
      'reasonCode', v_code, 'via', 'api', 'credentialId', p_credential)
  );
  return private.recruiting_api_remember(p_credential, v_org, p_idempotency_key, v_operation, p_request_hash,
    200, private.recruiting_api_application_json(v_app, false, false,
          private.recruiting_api_has_scope(p_credential, 'candidates:read')));
end;
$$;
revoke all on function public.recruiting_api_transition_application(uuid, text, text, uuid, text, integer, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.recruiting_api_transition_application(uuid, text, text, uuid, text, integer, uuid, text, text)
  to service_role;

-- Cron: replays older than 24 hours.
create function public.recruiting_api_purge_idempotency(p_limit integer default 1000)
returns integer
language plpgsql security definer set search_path = ''
as $$
declare
  v_count integer;
begin
  delete from private.recruiting_api_idempotency i
  where (i.credential_id, i.idempotency_key) in (
    select x.credential_id, x.idempotency_key from private.recruiting_api_idempotency x
    where x.created_at < now() - interval '24 hours'
    order by x.created_at
    limit greatest(1, least(coalesce(p_limit, 1000), 5000))
  );
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;
revoke all on function public.recruiting_api_purge_idempotency(integer) from public, anon, authenticated;
grant execute on function public.recruiting_api_purge_idempotency(integer) to service_role;

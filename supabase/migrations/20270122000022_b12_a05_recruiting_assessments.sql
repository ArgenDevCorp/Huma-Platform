-- B12 A05: simulator-only persistence. No provider keys or external dispatch.
alter table private.recruiting_settings add column assessments_enabled boolean not null default false;

create table private.recruiting_assessment_connections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  provider text not null default 'simulator' check (provider = 'simulator'),
  environment text not null default 'sandbox' check (environment = 'sandbox'),
  status text not null default 'paused' check (status in ('active', 'paused')),
  created_at timestamptz not null default now(),
  unique (organization_id, id)
);

create table private.recruiting_assessment_catalog (
  organization_id uuid not null,
  connection_id uuid not null,
  assessment_key text not null check (assessment_key ~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,79}$'),
  enabled boolean not null default false,
  primary key (organization_id, connection_id, assessment_key),
  foreign key (organization_id, connection_id)
    references private.recruiting_assessment_connections (organization_id, id) on delete cascade
);

create table private.recruiting_assessment_requests (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  application_id uuid not null,
  connection_id uuid not null,
  assessment_key text not null,
  status text not null default 'queued' check (status in ('queued', 'sent', 'completed', 'failed', 'cancelled')),
  dispatch_state text not null default 'ready'
    check (dispatch_state in ('ready', 'awaiting_reconciliation', 'settled')),
  version integer not null default 1 check (version > 0),
  external_request_id text check (external_request_id ~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$'),
  report_ref text check (report_ref ~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  completed_at timestamptz,
  completion_event_id uuid unique,
  unique (organization_id, application_id, connection_id, assessment_key),
  unique (connection_id, external_request_id),
  foreign key (organization_id, job_id, application_id)
    references public.recruiting_applications (organization_id, job_id, id) on delete cascade,
  foreign key (organization_id, connection_id, assessment_key)
    references private.recruiting_assessment_catalog (organization_id, connection_id, assessment_key)
    on delete cascade,
  check ((status = 'queued') = (dispatch_state in ('ready', 'awaiting_reconciliation'))),
  check (status not in ('sent', 'completed') or external_request_id is not null),
  check ((status = 'completed') = (report_ref is not null)),
  check ((status = 'completed') = (completed_at is not null)),
  check ((status = 'completed') = (completion_event_id is not null))
);
create index recruiting_assessment_requests_app_idx
  on private.recruiting_assessment_requests (organization_id, job_id, application_id);
create index recruiting_assessment_requests_dispatch_idx
  on private.recruiting_assessment_requests (organization_id, status, dispatch_state, created_at, id);

revoke all on private.recruiting_assessment_connections, private.recruiting_assessment_catalog,
  private.recruiting_assessment_requests from public, anon, authenticated, service_role;

create function private.recruiting_assessments_enabled(p_org uuid)
returns boolean
language sql stable set search_path = ''
as $$
  select exists (
    select 1 from private.recruiting_settings s
    where s.organization_id = p_org and s.enabled and s.assessments_enabled
  );
$$;

create function private.recruiting_assessment_metadata(p_request private.recruiting_assessment_requests)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object(
    'id', p_request.id, 'job_id', p_request.job_id, 'application_id', p_request.application_id,
    'connection_id', p_request.connection_id, 'assessment_key', p_request.assessment_key,
    'status', p_request.status, 'dispatch_state', p_request.dispatch_state, 'version', p_request.version,
    'created_at', p_request.created_at, 'updated_at', p_request.updated_at,
    'has_report', p_request.report_ref is not null
  );
$$;
revoke all on function private.recruiting_assessments_enabled(uuid),
  private.recruiting_assessment_metadata(private.recruiting_assessment_requests)
from public, anon, authenticated, service_role;

create function public.recruiting_request_assessment(
  p_org uuid, p_job uuid, p_application uuid, p_connection uuid, p_assessment_key text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_connection private.recruiting_assessment_connections;
  v_request private.recruiting_assessment_requests;
  v_application_status public.recruiting_application_status;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  if not private.recruiting_assessments_enabled(p_org)
    or not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Follow the job-then-application lock order used by transitions and hiring.
  perform 1 from public.recruiting_jobs j
  where (j.organization_id, j.id) = (p_org, p_job) for update;
  if not found or not private.recruiting_assessments_enabled(p_org)
    or not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select a.status into v_application_status from public.recruiting_applications a
  where (a.organization_id, a.job_id, a.id) = (p_org, p_job, p_application) for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  -- Serialize with connection pauses and concurrent repeats on the same connection.
  select c.* into v_connection from private.recruiting_assessment_connections c
  where (c.organization_id, c.id) = (p_org, p_connection)
  for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;

  select r.* into v_request from private.recruiting_assessment_requests r
  where (r.organization_id, r.application_id, r.connection_id, r.assessment_key) =
    (p_org, p_application, p_connection, p_assessment_key);
  if found then return private.recruiting_assessment_metadata(v_request); end if;

  if v_connection.status <> 'active' or v_application_status <> 'active' then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if not exists (
    select 1 from private.recruiting_assessment_catalog c
    where (c.organization_id, c.connection_id, c.assessment_key) = (p_org, p_connection, p_assessment_key)
      and c.enabled
  ) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  insert into private.recruiting_assessment_requests (organization_id, job_id, application_id, connection_id, assessment_key)
  values (p_org, p_job, p_application, p_connection, p_assessment_key)
  returning * into v_request;
  perform private.write_audit(p_org, 'recruiting.assessment.requested', 'recruiting_application', p_application::text,
    jsonb_build_object('requestId', v_request.id, 'connectionId', p_connection));
  return private.recruiting_assessment_metadata(v_request);
end;
$$;

create function public.recruiting_get_assessment(
  p_org uuid, p_job uuid, p_application uuid, p_request uuid
)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_request private.recruiting_assessment_requests;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if not private.recruiting_assessments_enabled(p_org)
    or not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select r.* into v_request from private.recruiting_assessment_requests r
  where (r.organization_id, r.job_id, r.application_id, r.id) = (p_org, p_job, p_application, p_request);
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  return private.recruiting_assessment_metadata(v_request);
end;
$$;

create function public.recruiting_update_assessment(
  p_connection uuid, p_request uuid, p_status text, p_dispatch_state text,
  p_external_request_id text default null, p_report_ref text default null
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_request private.recruiting_assessment_requests;
  v_external_id text;
  v_previous_status text;
begin
  select r.* into v_request from private.recruiting_assessment_requests r
  where (r.connection_id, r.id) = (p_connection, p_request)
  for update;
  if not found or not private.recruiting_assessments_enabled(v_request.organization_id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_previous_status := v_request.status;

  -- Terminal states and late queued updates cannot undo work already confirmed.
  if v_previous_status in ('completed', 'failed', 'cancelled')
    or (v_previous_status = 'sent' and p_status = 'queued') then
    return private.recruiting_assessment_metadata(v_request) || jsonb_build_object('changed', false);
  end if;

  v_external_id := coalesce(p_external_request_id, v_request.external_request_id);
  if p_status is null or p_status not in ('queued', 'sent', 'completed', 'failed', 'cancelled')
    or p_dispatch_state is null or p_dispatch_state not in ('ready', 'awaiting_reconciliation', 'settled')
    or ((p_status = 'queued') <> (p_dispatch_state in ('ready', 'awaiting_reconciliation')))
    or (p_status = 'queued' and v_external_id is not null)
    or (p_status in ('sent', 'completed') and v_external_id is null)
    or ((p_status = 'completed') <> (p_report_ref is not null))
    or (v_request.external_request_id is not null and v_external_id <> v_request.external_request_id)
    or (v_external_id is not null and v_external_id !~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$')
    or (p_report_ref is not null and p_report_ref !~ '^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,199}$') then
    raise exception 'invalid' using errcode = '22023';
  end if;

  if (p_status, p_dispatch_state, v_external_id) is not distinct from
    (v_request.status, v_request.dispatch_state, v_request.external_request_id) then
    return private.recruiting_assessment_metadata(v_request) || jsonb_build_object('changed', false);
  end if;

  update private.recruiting_assessment_requests r
  set status = p_status, dispatch_state = p_dispatch_state, external_request_id = v_external_id,
    report_ref = p_report_ref, version = r.version + 1, updated_at = now(),
    completed_at = case when p_status = 'completed' then now() end,
    completion_event_id = case when p_status = 'completed' then gen_random_uuid() end
  where r.id = v_request.id
  returning r.* into v_request;
  return private.recruiting_assessment_metadata(v_request) || jsonb_build_object('changed', true);
end;
$$;

revoke all on function public.recruiting_request_assessment(uuid, uuid, uuid, uuid, text),
  public.recruiting_get_assessment(uuid, uuid, uuid, uuid),
  public.recruiting_update_assessment(uuid, uuid, text, text, text, text)
from public, anon, authenticated, service_role;
grant execute on function public.recruiting_request_assessment(uuid, uuid, uuid, uuid, text),
  public.recruiting_get_assessment(uuid, uuid, uuid, uuid) to authenticated;
grant execute on function public.recruiting_update_assessment(uuid, uuid, text, text, text, text) to service_role;

-- A07: dispatch is armed for reconciliation before the provider may be contacted.
alter table private.recruiting_assessment_requests
  add column worker_due_at timestamptz not null default now(),
  add column worker_lease_token uuid,
  add column worker_lease_until timestamptz,
  add column worker_lease_version integer,
  add column worker_operation text check (worker_operation in ('dispatch', 'reconcile')),
  add constraint recruiting_assessment_worker_lease_complete check (
    num_nulls(worker_lease_token, worker_lease_until, worker_lease_version, worker_operation) in (0, 4)
  );
create index recruiting_assessment_worker_due_idx
  on private.recruiting_assessment_requests (worker_due_at, id)
  where status in ('queued', 'sent');

create function public.recruiting_claim_assessments(
  p_limit integer default 10,
  p_lease_seconds integer default 60
)
returns table (
  request_id uuid, organization_id uuid, connection_id uuid, assessment_key text,
  operation text, external_request_id text, lease_token uuid, lease_until timestamptz
)
language plpgsql security definer set search_path = ''
as $$
declare
  v_now timestamptz := clock_timestamp();
begin
  if p_limit is null or p_limit not between 1 and 50
    or p_lease_seconds is null or p_lease_seconds not between 5 and 600 then
    raise exception 'invalid' using errcode = '22023';
  end if;

  return query
    with picked as (
      select r.id, case when r.status = 'queued' and r.dispatch_state = 'ready'
        then 'dispatch' else 'reconcile' end as claim_operation
      from private.recruiting_assessment_requests r
      join private.recruiting_settings s on s.organization_id = r.organization_id
      join private.recruiting_assessment_connections c
        on (c.organization_id, c.id) = (r.organization_id, r.connection_id)
      join private.recruiting_assessment_catalog k
        on (k.organization_id, k.connection_id, k.assessment_key) = (r.organization_id, r.connection_id, r.assessment_key)
      where s.enabled and s.assessments_enabled and r.status in ('queued', 'sent')
        and r.worker_due_at <= v_now
        and (r.worker_lease_until is null or r.worker_lease_until <= v_now)
        and (r.status <> 'queued' or r.dispatch_state <> 'ready' or (c.status = 'active' and k.enabled))
      order by r.worker_due_at, r.id
      limit p_limit
      for update of r skip locked
    )
    update private.recruiting_assessment_requests r
    set worker_lease_token = gen_random_uuid(),
      worker_lease_until = v_now + make_interval(secs => p_lease_seconds),
      worker_lease_version = case when p.claim_operation = 'dispatch' then r.version + 1 else r.version end,
      worker_operation = p.claim_operation,
      dispatch_state = case when p.claim_operation = 'dispatch' then 'awaiting_reconciliation' else r.dispatch_state end,
      version = case when p.claim_operation = 'dispatch' then r.version + 1 else r.version end,
      updated_at = case when p.claim_operation = 'dispatch' then v_now else r.updated_at end
    from picked p
    where r.id = p.id
    returning r.id, r.organization_id, r.connection_id, r.assessment_key, r.worker_operation,
      r.external_request_id, r.worker_lease_token, r.worker_lease_until;
end;
$$;

create function public.recruiting_settle_assessment(
  p_request uuid, p_connection uuid, p_lease_token uuid, p_status text, p_dispatch_state text,
  p_external_request_id text default null, p_report_ref text default null, p_retry_after_seconds integer default 60
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_request private.recruiting_assessment_requests;
  v_result jsonb;
begin
  if p_lease_token is null then return null; end if;
  if p_retry_after_seconds is null or p_retry_after_seconds not between 5 and 86400 then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select r.* into v_request from private.recruiting_assessment_requests r
  where (r.id, r.connection_id, r.worker_lease_token) = (p_request, p_connection, p_lease_token)
  for update;
  if not found or v_request.worker_lease_until <= clock_timestamp() then return null; end if;

  if v_request.worker_lease_version <> v_request.version
    or not private.recruiting_assessments_enabled(v_request.organization_id) then
    update private.recruiting_assessment_requests
    set worker_lease_token = null, worker_lease_until = null, worker_lease_version = null, worker_operation = null
    where id = p_request;
    return null;
  end if;
  if p_status = 'queued' and p_dispatch_state = 'ready' and v_request.worker_operation <> 'reconcile' then
    raise exception 'invalid' using errcode = '22023';
  end if;

  v_result := public.recruiting_update_assessment(
    p_connection, p_request, p_status, p_dispatch_state, p_external_request_id, p_report_ref
  );
  update private.recruiting_assessment_requests
  set worker_lease_token = null, worker_lease_until = null, worker_lease_version = null, worker_operation = null,
    worker_due_at = clock_timestamp() + make_interval(secs => p_retry_after_seconds)
  where id = p_request;
  return v_result;
end;
$$;

revoke all on function public.recruiting_claim_assessments(integer, integer),
  public.recruiting_settle_assessment(uuid, uuid, uuid, text, text, text, text, integer)
from public, anon, authenticated, service_role;
grant execute on function public.recruiting_claim_assessments(integer, integer),
  public.recruiting_settle_assessment(uuid, uuid, uuid, text, text, text, text, integer)
to service_role;

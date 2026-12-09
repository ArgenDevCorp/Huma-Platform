-- B12 N07: durable events are written with application history and contain IDs only.
create table private.recruiting_events (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  application_id uuid not null,
  application_version integer not null check (application_version > 0),
  type public.recruiting_application_history_type not null,
  schema_version integer not null default 1 check (schema_version > 0),
  from_stage_id uuid,
  to_stage_id uuid,
  employee_id uuid,
  occurred_at timestamptz not null,
  unique (organization_id, id),
  unique (organization_id, job_id, application_id, application_version),
  foreign key (organization_id, job_id, application_id, application_version)
    references public.recruiting_application_history
      (organization_id, job_id, application_id, application_version) on delete cascade
);
create index recruiting_events_feed_idx on private.recruiting_events (organization_id, occurred_at, id);
revoke all on private.recruiting_events from public, anon, authenticated;
grant select on private.recruiting_events to service_role;

create function private.record_recruiting_history_event(p_history public.recruiting_application_history)
returns void
language sql set search_path = ''
as $$
  insert into private.recruiting_events (
    organization_id, job_id, application_id, application_version, type,
    from_stage_id, to_stage_id, employee_id, occurred_at
  ) values (
    p_history.organization_id, p_history.job_id, p_history.application_id, p_history.application_version,
    p_history.type, p_history.from_stage_id, p_history.to_stage_id, p_history.employee_id, p_history.occurred_at
  ) on conflict (organization_id, job_id, application_id, application_version) do nothing;
$$;

create function private.recruiting_history_emit_event()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.record_recruiting_history_event(new);
  return new;
end;
$$;

revoke all on function
  private.record_recruiting_history_event(public.recruiting_application_history),
  private.recruiting_history_emit_event()
from public, anon, authenticated, service_role;

create trigger recruiting_history_emit_event
  after insert on public.recruiting_application_history
  for each row execute function private.recruiting_history_emit_event();

-- Reconcile history written before the trigger without duplicating rows emitted by the trigger.
select private.record_recruiting_history_event(h) from public.recruiting_application_history h;

create function public.recruiting_transition_application(
  p_org uuid,
  p_job uuid,
  p_application uuid,
  p_expected_version integer,
  p_action text,
  p_to_stage uuid default null,
  p_reason text default null
)
returns public.recruiting_applications
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_app public.recruiting_applications;
  v_from public.recruiting_stages;
  v_to public.recruiting_stages;
  v_destination uuid := p_to_stage;
  v_reason text := nullif(trim(p_reason), '');
  v_next_status public.recruiting_application_status;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select j.* into v_job from public.recruiting_jobs j
  where (j.organization_id, j.id) = (p_org, p_job)
  for update;
  if not found or not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select a.* into v_app from public.recruiting_applications a
  where (a.organization_id, a.job_id, a.id) = (p_org, p_job, p_application)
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
  if p_action is null or p_action not in ('move', 'reject', 'reopen')
    or v_job.status not in ('open', 'paused') or v_app.status = 'hired'
    or length(v_reason) > 500
    or (p_action in ('reject', 'reopen') and v_reason is null) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select s.* into v_from from public.recruiting_stages s
  where (s.organization_id, s.job_id, s.id) = (p_org, p_job, v_app.stage_id);

  if p_action = 'reopen' then
    if v_app.status <> 'rejected' or v_from.type <> 'rejected' then
      raise exception 'invalid' using errcode = '22023';
    end if;
    select h.from_stage_id into v_destination from public.recruiting_application_history h
    where (h.organization_id, h.job_id, h.application_id) = (p_org, p_job, p_application)
      and h.type = 'application.stage_changed' and h.to_stage_id = v_app.stage_id
      and h.application_version <= v_app.version
    order by h.application_version desc
    limit 1;
    if not found or (p_to_stage is not null and p_to_stage <> v_destination) then
      raise exception 'invalid' using errcode = '22023';
    end if;
  elsif v_app.status <> 'active' or v_from.type in ('hired', 'rejected') then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select s.* into v_to from public.recruiting_stages s
  where (s.organization_id, s.job_id, s.id) = (p_org, p_job, v_destination);
  if not found or v_to.id = v_from.id
    or (p_action = 'reject' and v_to.type <> 'rejected')
    or (p_action in ('move', 'reopen') and v_to.type in ('hired', 'rejected')) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_action = 'move' and exists (
    select 1 from public.recruiting_stages s
    where (s.organization_id, s.job_id) = (p_org, p_job)
      and s.type not in ('hired', 'rejected')
      and s.position > least(v_from.position, v_to.position)
      and s.position < greatest(v_from.position, v_to.position)
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  v_next_status := (case when p_action = 'reject' then 'rejected' else 'active' end)::public.recruiting_application_status;
  update public.recruiting_applications
  set stage_id = v_to.id, status = v_next_status, version = version + 1
  where (organization_id, job_id, id) = (p_org, p_job, p_application)
  returning * into v_app;

  insert into public.recruiting_application_history (
    organization_id, job_id, application_id, application_version, type, from_stage_id, to_stage_id, reason
  ) values (p_org, p_job, p_application, v_app.version, 'application.stage_changed', v_from.id, v_to.id, v_reason);

  perform private.write_audit(
    p_org, 'recruiting.application.stage_changed', 'recruiting_application', p_application::text,
    jsonb_build_object('jobId', p_job, 'fromStageId', v_from.id, 'toStageId', v_to.id, 'version', v_app.version)
  );
  return v_app;
end;
$$;

revoke all on function public.recruiting_transition_application(uuid, uuid, uuid, integer, text, uuid, text)
  from public, anon, authenticated;
grant execute on function public.recruiting_transition_application(uuid, uuid, uuid, integer, text, uuid, text)
  to authenticated;

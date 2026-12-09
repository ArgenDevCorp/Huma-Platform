-- B12 N10: reuse the People hire RPC within the ATS transaction.
create function public.recruiting_confirm_hire(
  p_org uuid,
  p_job uuid,
  p_application uuid,
  p_expected_version integer,
  p_employee jsonb,
  p_personal jsonb,
  p_sensitive jsonb,
  p_start_onboarding boolean,
  p_draft_id uuid default null,
  p_ip inet default null
)
returns table (
  employee_id uuid,
  file_number integer,
  employee_stage public.employee_stage,
  application_version integer,
  job_status public.recruiting_job_status
)
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_app public.recruiting_applications;
  v_employee uuid;
  v_from_stage uuid;
  v_hired_stage uuid;
  v_hires bigint;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['payroll', 'records']::public.app_module[], 'edit');
  if p_sensitive is not null and p_sensitive <> '{}'::jsonb and jsonb_typeof(p_sensitive) = 'object' then
    perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  end if;
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  -- Shared lock order with vacancy edits, manual application creation and transitions.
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

  -- The committed application-to-employee link is the idempotency key.
  if v_app.status = 'hired' and v_app.employee_id is not null then
    return query
      select e.id, e.file_number, e.stage, v_app.version, v_job.status
      from public.employees e
      where (e.organization_id, e.id) = (p_org, v_app.employee_id);
    return;
  end if;

  if p_expected_version is null or p_expected_version <= 0 or p_start_onboarding is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_expected_version <> v_app.version then
    raise exception 'conflict' using errcode = '40001';
  end if;
  if v_app.status <> 'active' or v_app.employee_id is not null then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select count(*) into v_hires from public.recruiting_applications a
  where (a.organization_id, a.job_id) = (p_org, p_job) and a.status = 'hired';
  if v_hires >= v_job.capacity then
    raise exception 'capacity_reached' using errcode = 'P0001';
  end if;
  if v_job.status not in ('open', 'paused') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if (p_employee ->> 'birthDate')::date > private.org_today(p_org) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  v_from_stage := v_app.stage_id;
  select s.id into v_hired_stage from public.recruiting_stages s
  where (s.organization_id, s.job_id) = (p_org, p_job) and s.type = 'hired'
  order by s.position, s.id
  limit 1;

  select h.id into strict v_employee from public.hire_employee(
    p_org, p_employee, p_personal, p_sensitive, p_start_onboarding, p_draft_id, p_ip
  ) h;

  update public.recruiting_applications a
  set employee_id = v_employee, stage_id = coalesce(v_hired_stage, v_from_stage),
    status = 'hired', version = a.version + 1
  where (a.organization_id, a.job_id, a.id) = (p_org, p_job, p_application)
  returning a.* into v_app;

  if v_hires + 1 = v_job.capacity then
    update public.recruiting_jobs j
    set status = 'closed', version = j.version + 1
    where (j.organization_id, j.id) = (p_org, p_job)
    returning j.* into v_job;
    perform private.write_audit(
      p_org, 'recruiting.job.status_changed', 'recruiting_job', p_job::text,
      jsonb_build_object('to', 'closed', 'cause', 'capacity_reached'), p_ip
    );
  end if;

  -- The N07 trigger emits hire.confirmed for post-commit consumers, including
  -- publication reconciliation and separately authorized preboarding delivery.
  insert into public.recruiting_application_history (
    organization_id, job_id, application_id, application_version, type,
    from_stage_id, to_stage_id, employee_id
  ) values (p_org, p_job, p_application, v_app.version, 'hire.confirmed',
    v_from_stage, v_app.stage_id, v_employee);
  perform private.write_audit(
    p_org, 'recruiting.hire.confirmed', 'recruiting_application', p_application::text,
    jsonb_build_object('jobId', p_job, 'employeeId', v_employee, 'version', v_app.version), p_ip
  );

  return query
    select e.id, e.file_number, e.stage, v_app.version, v_job.status
    from public.employees e
    where (e.organization_id, e.id) = (p_org, v_employee);
end;
$$;

revoke all on function public.recruiting_confirm_hire(uuid, uuid, uuid, integer, jsonb, jsonb, jsonb, boolean, uuid, inet)
  from public, anon, authenticated;
grant execute on function public.recruiting_confirm_hire(uuid, uuid, uuid, integer, jsonb, jsonb, jsonb, boolean, uuid, inet)
  to authenticated;

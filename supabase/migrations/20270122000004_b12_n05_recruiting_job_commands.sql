-- Vacancy commands lock the job first, before modifying its stages or team.
create function private.lock_recruiting_job_for_edit(
  p_org uuid, p_job uuid, p_expected_version integer
)
returns public.recruiting_jobs
language plpgsql set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
begin
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select * into v_job
    from public.recruiting_jobs j
    where j.organization_id = p_org and j.id = p_job
    for update;
  if not found or not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_expected_version is null or p_expected_version <= 0 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_expected_version <> v_job.version then
    raise exception 'conflict' using errcode = '40001';
  end if;
  return v_job;
end;
$$;

-- Shared finalizer for commands that mutate only child tables.
create function private.finish_recruiting_job_edit(
  p_org uuid, p_job uuid, p_action text, p_metadata jsonb default '{}'::jsonb
)
returns public.recruiting_jobs
language plpgsql set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
begin
  update public.recruiting_jobs
     set version = version + 1
   where organization_id = p_org and id = p_job
   returning * into v_job;
  perform private.write_audit(p_org, p_action, 'recruiting_job', p_job::text, p_metadata);
  return v_job;
end;
$$;

create function public.recruiting_create_job(
  p_org uuid, p_title text, p_capacity integer, p_applied_stage_name text, p_description text default null
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_job public.recruiting_jobs;
begin
  if v_actor is null or not coalesce(private.recruiting_is_enabled(p_org), false)
    or not coalesce(private.can_access(p_org, 'recruiting', 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_title is null or length(trim(p_title)) not between 1 and 120
    or p_capacity is null or p_capacity <= 0
    or p_applied_stage_name is null or length(trim(p_applied_stage_name)) not between 1 and 120 then
    raise exception 'invalid' using errcode = '22023';
  end if;

  insert into public.recruiting_jobs (organization_id, title, description, capacity, owner_user_id)
  values (p_org, trim(p_title), p_description, p_capacity, v_actor)
  returning * into v_job;
  insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
  values (p_org, v_job.id, v_actor, 'recruiter', 'edit');
  insert into public.recruiting_stages (organization_id, job_id, name, type, position)
  values (p_org, v_job.id, trim(p_applied_stage_name), 'applied', 0);
  perform private.write_audit(p_org, 'recruiting.job.created', 'recruiting_job', v_job.id::text);
  return v_job;
end;
$$;

create function public.recruiting_update_job(
  p_org uuid, p_job uuid, p_expected_version integer, p_title text, p_description text,
  p_capacity integer
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  v_job := private.lock_recruiting_job_for_edit(p_org, p_job, p_expected_version);
  if p_title is null or length(trim(p_title)) not between 1 and 120
    or p_capacity is null or p_capacity <= 0
    or (p_capacity <> v_job.capacity and v_job.status <> 'draft')
    or v_job.status in ('closed', 'archived') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  update public.recruiting_jobs
     set title = trim(p_title), description = p_description, capacity = p_capacity, version = version + 1
   where organization_id = p_org and id = p_job
   returning * into v_job;
  perform private.write_audit(p_org, 'recruiting.job.updated', 'recruiting_job', p_job::text);
  return v_job;
end;
$$;

create function public.recruiting_set_job_status(
  p_org uuid, p_job uuid, p_expected_version integer, p_status public.recruiting_job_status
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_previous_status public.recruiting_job_status;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  v_job := private.lock_recruiting_job_for_edit(p_org, p_job, p_expected_version);
  v_previous_status := v_job.status;
  if not coalesce(
    (v_job.status = 'draft' and p_status = 'open')
    or (v_job.status = 'open' and p_status in ('paused', 'closed'))
    or (v_job.status = 'paused' and p_status in ('open', 'closed')),
    false
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  update public.recruiting_jobs
     set status = p_status, version = version + 1
   where organization_id = p_org and id = p_job
   returning * into v_job;
  perform private.write_audit(
    p_org, 'recruiting.job.status_changed', 'recruiting_job', p_job::text,
    jsonb_build_object('from', v_previous_status, 'to', p_status)
  );
  return v_job;
end;
$$;

-- A null role and access remove the assignment. A user with edit scope can
-- delegate within this vacancy, but cannot remove or downgrade their own scope.
create function public.recruiting_set_job_team_member(
  p_org uuid, p_job uuid, p_expected_version integer, p_user uuid,
  p_role public.recruiting_job_team_role, p_access public.access_level
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  perform private.lock_recruiting_job_for_edit(p_org, p_job, p_expected_version);
  if p_user is null or (p_role is null) <> (p_access is null)
    or p_access = 'none'
    or (p_user = (select auth.uid()) and p_access is distinct from 'edit') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_role is null then
    delete from public.recruiting_job_team
     where organization_id = p_org and job_id = p_job and user_id = p_user;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  else
    if not exists (
      select 1 from public.memberships m
       where m.organization_id = p_org and m.user_id = p_user and m.status = 'active'
    ) then
      raise exception 'invalid' using errcode = '22023';
    end if;
    insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
    values (p_org, p_job, p_user, p_role, p_access)
    on conflict (organization_id, job_id, user_id)
    do update set role = excluded.role, access = excluded.access;
  end if;
  return private.finish_recruiting_job_edit(
    p_org, p_job, 'recruiting.job.team_member_changed',
    jsonb_build_object('user_id', p_user, 'role', p_role, 'access', p_access)
  );
end;
$$;

-- A new stage is appended. Existing stages retain their ID and type.
-- Stage deletion/merging requires its own history-aware operation.
create function public.recruiting_save_stage(
  p_org uuid, p_job uuid, p_expected_version integer, p_stage uuid, p_name text,
  p_type public.recruiting_stage_type
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  v_job := private.lock_recruiting_job_for_edit(p_org, p_job, p_expected_version);
  if v_job.status in ('closed', 'archived')
    or p_name is null or length(trim(p_name)) not between 1 and 120 or p_type is null
    or (p_stage is null and p_type = 'applied') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_stage is null then
    insert into public.recruiting_stages (organization_id, job_id, name, type, position)
    select p_org, p_job, trim(p_name), p_type, coalesce(max(position) + 1, 0)
      from public.recruiting_stages where organization_id = p_org and job_id = p_job;
  else
    update public.recruiting_stages set name = trim(p_name)
     where organization_id = p_org and job_id = p_job and id = p_stage and type = p_type;
    if not found then
      raise exception 'invalid' using errcode = '22023';
    end if;
  end if;
  return private.finish_recruiting_job_edit(p_org, p_job, 'recruiting.job.stage_saved');
end;
$$;

create function public.recruiting_reorder_stages(
  p_org uuid, p_job uuid, p_expected_version integer, p_stage_ids uuid[]
)
returns public.recruiting_jobs
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_stage_count integer;
  v_matched_count integer;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  v_job := private.lock_recruiting_job_for_edit(p_org, p_job, p_expected_version);
  select count(*), count(*) filter (where id = any(p_stage_ids))
    into v_stage_count, v_matched_count
    from public.recruiting_stages where organization_id = p_org and job_id = p_job;
  if v_job.status in ('closed', 'archived')
    or p_stage_ids is null or array_ndims(p_stage_ids) is distinct from 1
    or cardinality(p_stage_ids) <> v_stage_count or v_matched_count <> v_stage_count then
    raise exception 'invalid' using errcode = '22023';
  end if;

  update public.recruiting_stages s
     set position = (ordered.ordinal - 1)::integer
    from unnest(p_stage_ids) with ordinality as ordered(id, ordinal)
   where s.organization_id = p_org and s.job_id = p_job and s.id = ordered.id;
  return private.finish_recruiting_job_edit(p_org, p_job, 'recruiting.job.stages_reordered');
end;
$$;

revoke all on function private.lock_recruiting_job_for_edit(uuid, uuid, integer),
  private.finish_recruiting_job_edit(uuid, uuid, text, jsonb) from public, anon, authenticated;

revoke all on function
  public.recruiting_create_job(uuid, text, integer, text, text),
  public.recruiting_update_job(uuid, uuid, integer, text, text, integer),
  public.recruiting_set_job_status(uuid, uuid, integer, public.recruiting_job_status),
  public.recruiting_set_job_team_member(uuid, uuid, integer, uuid, public.recruiting_job_team_role, public.access_level),
  public.recruiting_save_stage(uuid, uuid, integer, uuid, text, public.recruiting_stage_type),
  public.recruiting_reorder_stages(uuid, uuid, integer, uuid[])
from public, anon, authenticated;

grant execute on function
  public.recruiting_create_job(uuid, text, integer, text, text),
  public.recruiting_update_job(uuid, uuid, integer, text, text, integer),
  public.recruiting_set_job_status(uuid, uuid, integer, public.recruiting_job_status),
  public.recruiting_set_job_team_member(uuid, uuid, integer, uuid, public.recruiting_job_team_role, public.access_level),
  public.recruiting_save_stage(uuid, uuid, integer, uuid, text, public.recruiting_stage_type),
  public.recruiting_reorder_stages(uuid, uuid, integer, uuid[])
to authenticated;

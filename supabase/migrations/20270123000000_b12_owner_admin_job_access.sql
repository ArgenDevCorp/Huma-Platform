-- B12 review (HIGH): only the creator of a vacancy could see it, and the team could not be
-- managed from the app. Owners and admins now see and manage every vacancy of their
-- organization; other members keep the per-vacancy team scope. Every policy and command
-- that calls private.can_access_recruiting_job inherits the change.

create or replace function private.can_access_recruiting_job(p_org uuid, p_job uuid, p_level public.access_level)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_level in ('view', 'edit')
    and private.recruiting_is_enabled(p_org)
    and private.can_access(p_org, 'recruiting', p_level)
    and (
      private.has_role(p_org, array['owner', 'admin']::public.member_role[])
      or exists (
        select 1 from public.recruiting_job_team t
        where t.organization_id = p_org
          and t.job_id = p_job
          and t.user_id = (select auth.uid())
          and t.access >= p_level
      )
    );
$$;

-- Same rule for a service-role command acting for an authenticated actor (CV upload).
create function private.recruiting_actor_can_access_job(
  p_org uuid, p_job uuid, p_actor uuid, p_level public.access_level
)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_actor is not null and p_level in ('view', 'edit')
    and private.recruiting_is_enabled(p_org)
    and private.actor_can_access(p_org, p_actor, 'recruiting', p_level)
    and (
      exists (
        select 1 from public.memberships m
        where (m.organization_id, m.user_id) = (p_org, p_actor)
          and m.status = 'active' and m.role in ('owner', 'admin')
      )
      or exists (
        select 1 from public.recruiting_job_team t
        where (t.organization_id, t.job_id, t.user_id) = (p_org, p_job, p_actor)
          and t.access >= p_level
      )
    );
$$;
revoke all on function private.recruiting_actor_can_access_job(uuid, uuid, uuid, public.access_level)
  from public, anon, authenticated, service_role;

-- A member can join a vacancy team only if the module lets them see recruiting at all;
-- otherwise the assignment would silently grant nothing.
create function private.recruiting_member_eligible(p_org uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.memberships m
    left join public.module_permissions p on p.membership_id = m.id and p.module = 'recruiting'
    where (m.organization_id, m.user_id) = (p_org, p_user) and m.status = 'active'
      and (m.role in ('owner', 'admin') or coalesce(p.access, 'none'::public.access_level) >= 'view')
  );
$$;
revoke all on function private.recruiting_member_eligible(uuid, uuid) from public, anon, authenticated, service_role;

create or replace function public.recruiting_set_job_team_member(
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
    or (p_user = (select auth.uid()) and p_access is distinct from 'edit'
        and not private.has_role(p_org, array['owner', 'admin']::public.member_role[])) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_role is null then
    delete from public.recruiting_job_team
     where organization_id = p_org and job_id = p_job and user_id = p_user;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  else
    if not private.recruiting_member_eligible(p_org, p_user) then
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

-- People of a vacancy for its editor: the team with display names, plus (for editors) the
-- members who could join it. Names come from profiles, falling back to the account email,
-- which members of the same organization already see in the admin panel.
create function public.recruiting_job_people(p_org uuid, p_job uuid)
returns table (
  user_id uuid,
  display_name text,
  team_role public.recruiting_job_team_role,
  team_access public.access_level
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_editor boolean;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false)
    or not exists (select 1 from public.recruiting_jobs j where (j.organization_id, j.id) = (p_org, p_job)) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_editor := coalesce(private.can_access_recruiting_job(p_org, p_job, 'edit'), false);
  return query
    select m.user_id,
      coalesce(nullif(trim(concat_ws(' ', pr.first_name, pr.last_name)), ''), u.email::text, m.user_id::text),
      t.role, t.access
    from public.memberships m
    left join public.profiles pr on pr.user_id = m.user_id
    left join auth.users u on u.id = m.user_id
    left join public.recruiting_job_team t
      on (t.organization_id, t.job_id, t.user_id) = (p_org, p_job, m.user_id)
    where m.organization_id = p_org
      and (t.user_id is not null
        or (v_editor and m.status = 'active' and private.recruiting_member_eligible(p_org, m.user_id)))
    order by 2, 1;
end;
$$;
revoke all on function public.recruiting_job_people(uuid, uuid) from public, anon, authenticated;
grant execute on function public.recruiting_job_people(uuid, uuid) to authenticated;

-- List figures for the vacancies the caller can see: filled seats, active and new
-- applications (still in an "applied" stage), owner name and the caller's own access.
create function public.recruiting_job_summaries(p_org uuid, p_jobs uuid[])
returns table (
  job_id uuid,
  filled integer,
  active integer,
  new_applications integer,
  owner_name text,
  my_access public.access_level,
  on_team boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if p_jobs is null or cardinality(p_jobs) > 100 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  return query
    select j.id,
      (select count(*)::integer from public.recruiting_applications a
        where (a.organization_id, a.job_id) = (p_org, j.id) and a.status = 'hired'),
      (select count(*)::integer from public.recruiting_applications a
        where (a.organization_id, a.job_id) = (p_org, j.id) and a.status = 'active'),
      (select count(*)::integer from public.recruiting_applications a
        join public.recruiting_stages s
          on (s.organization_id, s.job_id, s.id) = (a.organization_id, a.job_id, a.stage_id)
        where (a.organization_id, a.job_id) = (p_org, j.id) and a.status = 'active' and s.type = 'applied'),
      (select coalesce(nullif(trim(concat_ws(' ', pr.first_name, pr.last_name)), ''), u.email::text)
        from auth.users u left join public.profiles pr on pr.user_id = u.id
        where u.id = j.owner_user_id),
      case when private.can_access_recruiting_job(p_org, j.id, 'edit') then 'edit'::public.access_level
        else 'view'::public.access_level end,
      exists (select 1 from public.recruiting_job_team t
        where (t.organization_id, t.job_id, t.user_id) = (p_org, j.id, (select auth.uid())))
    from public.recruiting_jobs j
    where j.organization_id = p_org and j.id = any(p_jobs)
      and private.can_access_recruiting_job(p_org, j.id, 'view');
end;
$$;
revoke all on function public.recruiting_job_summaries(uuid, uuid[]) from public, anon, authenticated;
grant execute on function public.recruiting_job_summaries(uuid, uuid[]) to authenticated;

create or replace function public.register_recruiting_cv(
  p_job uuid, p_application uuid, p_actor uuid, p_file jsonb
)
returns table (id uuid, scan_status public.file_scan_status)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_org uuid;
  v_file_id uuid;
  v_previous public.stored_files;
begin
  select j.organization_id into v_org from public.recruiting_jobs j
  where j.id = p_job for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.recruiting_actor_can_access_job(v_org, p_job, p_actor, 'edit') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform 1 from public.recruiting_applications a
  where (a.organization_id, a.job_id, a.id) = (v_org, p_job, p_application)
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not coalesce(private.is_uuid(p_file ->> 'id'), false) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  v_file_id := (p_file ->> 'id')::uuid;

  select f.* into v_previous
  from private.recruiting_application_files l
  join public.stored_files f on (f.organization_id, f.id) = (l.organization_id, l.file_id)
  where (l.organization_id, l.job_id, l.application_id, l.file_id) =
    (v_org, p_job, p_application, v_file_id)
    and l.replaced_at is null and f.area = 'recruiting';
  if found then
    if v_previous.sha256 is distinct from p_file ->> 'sha256' then
      raise exception 'conflict' using errcode = '40001';
    end if;
    return query select v_previous.id, v_previous.scan_status;
    return;
  end if;

  v_file_id := private.register_stored_file(
    v_org, 'recruiting', null, p_file, 'app', array['application/pdf']
  );
  update private.recruiting_application_files l set replaced_at = now()
  where (l.organization_id, l.job_id, l.application_id) = (v_org, p_job, p_application)
    and l.replaced_at is null;
  insert into private.recruiting_application_files (organization_id, job_id, application_id, file_id)
  values (v_org, p_job, p_application, v_file_id);
  perform private.write_audit(v_org, 'recruiting.cv.uploaded', 'recruiting_application', p_application::text,
    jsonb_build_object('fileId', v_file_id), p_actor_user_id => p_actor);
  return query select f.id, f.scan_status from public.stored_files f where f.id = v_file_id;
end;
$$;

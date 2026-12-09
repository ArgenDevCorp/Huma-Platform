-- B12 N08: CV files share the B3 bucket, registry and antivirus queue.
alter table public.stored_files drop constraint stored_files_object_path_layout;
alter table public.stored_files add constraint stored_files_object_path_layout check (
  object_path = case area
    when 'employees' then organization_id::text || '/employees/' || employee_id::text || '/' || id::text
    when 'org_resources' then organization_id::text || '/org_resources/' || id::text
    when 'payslips' then organization_id::text || '/payslips/' || id::text
    when 'recruiting' then organization_id::text || '/recruiting/' || id::text
    else organization_id::text || '/documents/' || id::text
  end
);

-- Keep the current B3 register function and add the recruiting prefix.
create or replace function private.register_stored_file(
  p_org uuid,
  p_area public.file_area,
  p_employee uuid,
  p_file jsonb,
  p_via text,
  p_allowed_mimes text[]
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_path text;
  v_mime text;
  v_size bigint;
  v_scan public.file_scan_status;
  v_obj_size text;
  v_obj_mime text;
  v_res private.payslip_upload_reservations;
begin
  if p_file is null or jsonb_typeof(p_file) <> 'object' then
    raise exception 'file must be an object' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_file) k
             where k not in ('id', 'originalName', 'mimeType', 'sizeBytes', 'sha256', 'scanStatus', 'scanEngine')) then
    raise exception 'unknown file key' using errcode = '22023';
  end if;
  if not private.is_uuid(p_file ->> 'id') then
    raise exception 'invalid file id' using errcode = '22023';
  end if;
  v_id := (p_file ->> 'id')::uuid;
  v_mime := p_file ->> 'mimeType';
  if jsonb_typeof(p_file -> 'sizeBytes') is distinct from 'number' then
    raise exception 'invalid file size' using errcode = '22023';
  end if;
  v_size := (p_file ->> 'sizeBytes')::bigint;
  v_scan := coalesce(p_file ->> 'scanStatus', 'not_scanned')::public.file_scan_status;
  if v_scan = 'infected' then
    raise exception 'infected files are never stored' using errcode = '22023';
  end if;
  if v_mime is null or not (v_mime = any (p_allowed_mimes)) then
    raise exception 'file type not allowed here' using errcode = '22023';
  end if;

  v_path := case p_area
    when 'employees' then p_org::text || '/employees/' || p_employee::text || '/' || v_id::text
    when 'org_resources' then p_org::text || '/org_resources/' || v_id::text
    when 'payslips' then p_org::text || '/payslips/' || v_id::text
    when 'recruiting' then p_org::text || '/recruiting/' || v_id::text
    else p_org::text || '/documents/' || v_id::text
  end;
  select o.metadata ->> 'size', o.metadata ->> 'mimetype' into v_obj_size, v_obj_mime
  from storage.objects o
  where o.bucket_id = 'org-files' and o.name = v_path;
  if not found or v_obj_size is null or v_obj_size !~ '^[0-9]{1,12}$'
     or v_obj_size::bigint <> v_size or v_obj_mime is distinct from v_mime then
    raise exception 'object_mismatch' using errcode = 'P0001';
  end if;

  if p_area = 'payslips' then
    -- A removed payslip's object is queued for deletion: it is never registered again.
    if exists (select 1 from private.payslip_object_trash t where t.object_path = v_path) then
      raise exception 'object_mismatch' using errcode = 'P0001';
    end if;
    delete from private.payslip_upload_reservations u
    where u.file_id = v_id and u.organization_id = p_org and u.object_path = v_path
    returning * into v_res;
    if v_res.file_id is null or (p_file ->> 'sha256') is distinct from v_res.sha256 or v_scan <> v_res.scan_status then
      raise exception 'object_mismatch' using errcode = 'P0001';
    end if;
  end if;

  insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type,
    size_bytes, sha256, scan_status, scanned_at, scan_engine, uploaded_by, uploaded_via)
  values (v_id, p_org, p_area, p_employee, v_path, p_file ->> 'originalName', v_mime, v_size, p_file ->> 'sha256',
    v_scan, case when v_scan in ('clean', 'skipped') then now() end, p_file ->> 'scanEngine',
    case when p_via = 'app' then (select auth.uid()) end, p_via);
  return v_id;
end;
$$;

-- Lives alongside the application. Keep replaced links for the retention process.
create table private.recruiting_application_files (
  organization_id uuid not null,
  job_id uuid not null,
  application_id uuid not null,
  file_id uuid primary key,
  linked_at timestamptz not null default now(),
  replaced_at timestamptz,
  foreign key (organization_id, job_id, application_id)
    references public.recruiting_applications (organization_id, job_id, id) on delete cascade,
  foreign key (organization_id, file_id)
    references public.stored_files (organization_id, id) on delete cascade
);
create unique index recruiting_application_files_current_idx
  on private.recruiting_application_files (organization_id, job_id, application_id)
  where replaced_at is null;
create index recruiting_application_files_app_idx
  on private.recruiting_application_files (organization_id, job_id, application_id);
revoke all on private.recruiting_application_files from public, anon, authenticated;
grant select, delete on private.recruiting_application_files to service_role;

create function private.require_recruiting_cv_application(
  p_org uuid, p_job uuid, p_application uuid, p_level public.access_level
)
returns void
language plpgsql stable set search_path = ''
as $$
begin
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false)
    or not exists (
      select 1 from public.recruiting_applications a
      where (a.organization_id, a.job_id, a.id) = (p_org, p_job, p_application)
    ) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, p_level), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;

create function public.authorize_recruiting_cv_upload(p_org uuid, p_job uuid, p_application uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  perform private.require_recruiting_cv_application(p_org, p_job, p_application, 'edit');
end;
$$;

-- Service-only: the Worker supplies the scanner's verdict and the authenticated
-- actor. Derive the organization from the application, then recheck the actor
-- after locking the vacancy and application in the same order as transitions.
create function public.register_recruiting_cv(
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
  if not private.recruiting_is_enabled(v_org)
    or not private.actor_can_access(v_org, p_actor, 'recruiting', 'edit')
    or not exists (
      select 1 from public.recruiting_job_team t
      where (t.organization_id, t.job_id, t.user_id) = (v_org, p_job, p_actor)
        and t.access = 'edit'
    ) then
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

create function public.get_recruiting_cv(p_org uuid, p_job uuid, p_application uuid)
returns table (id uuid, scan_status public.file_scan_status)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.require_recruiting_cv_application(p_org, p_job, p_application, 'view');
  return query
    select f.id, f.scan_status
    from private.recruiting_application_files l
    join public.stored_files f on (f.organization_id, f.id) = (l.organization_id, l.file_id)
    where (l.organization_id, l.job_id, l.application_id) = (p_org, p_job, p_application)
      and l.replaced_at is null and f.area = 'recruiting';
end;
$$;

create function public.authorize_recruiting_cv_download(
  p_org uuid, p_job uuid, p_application uuid, p_ip inet default null
)
returns table (object_path text, download_name text, mime_type text)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_file public.stored_files;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.require_recruiting_cv_application(p_org, p_job, p_application, 'view');
  select f.* into v_file
  from private.recruiting_application_files l
  join public.stored_files f on (f.organization_id, f.id) = (l.organization_id, l.file_id)
  where (l.organization_id, l.job_id, l.application_id) = (p_org, p_job, p_application)
    and l.replaced_at is null and f.area = 'recruiting' and f.mime_type = 'application/pdf';
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_file.scan_status <> 'clean' then
    raise exception 'file_not_ready' using errcode = 'P0001';
  end if;
  perform private.write_audit(p_org, 'recruiting.cv.downloaded', 'recruiting_application',
    p_application::text, jsonb_build_object('fileId', v_file.id), p_ip);
  return query select v_file.object_path, v_file.original_name, v_file.mime_type;
end;
$$;

revoke all on function private.require_recruiting_cv_application(uuid, uuid, uuid, public.access_level)
  from public, anon, authenticated, service_role;
revoke all on function public.register_recruiting_cv(uuid, uuid, uuid, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.register_recruiting_cv(uuid, uuid, uuid, jsonb) to service_role;
revoke all on function public.authorize_recruiting_cv_upload(uuid, uuid, uuid),
  public.get_recruiting_cv(uuid, uuid, uuid),
  public.authorize_recruiting_cv_download(uuid, uuid, uuid, inet)
  from public, anon, authenticated, service_role;
grant execute on function public.authorize_recruiting_cv_upload(uuid, uuid, uuid),
  public.get_recruiting_cv(uuid, uuid, uuid),
  public.authorize_recruiting_cv_download(uuid, uuid, uuid, inet)
  to authenticated;

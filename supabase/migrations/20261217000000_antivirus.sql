-- B10 part C, task C3: antivirus in the B3 file layer
-- (docs/plan/B10-seguridad-y-lanzamiento.md, part C decision 4).
--
-- With a scanner configured (AV_SCANNER_URL + AV_SCANNER_TOKEN), a file whose inline scan did
-- not finish is stored as 'pending' (the plan's `pending_scan`; the enum value already exists
-- since B3) and nobody can download it until a scan marks it 'clean'. Without a scanner files
-- stay 'not_scanned' exactly as in B3 (downloadable, attachment-only from the Supabase origin).
--
-- 1. public.authorize_file_download blocks 'pending' (file_pending_scan) as well as 'infected'.
-- 2. public.record_file_scan: service-role-only verdict writer for the cron re-scan, with the
--    transition guard (only from 'pending') and the audit row in the same transaction.

create or replace function public.authorize_file_download(p_org uuid, p_kind text, p_id uuid, p_ip inet default null)
returns table (object_path text, download_name text, mime_type text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_file public.stored_files;
begin
  if p_kind = 'employee_file' then
    perform private.require_access(p_org, array['records']::public.app_module[], 'view');
    select sf.* into v_file
    from public.employee_files ef
    join public.stored_files sf on sf.organization_id = ef.organization_id and sf.id = ef.file_id
    where ef.organization_id = p_org and ef.id = p_id;
  elsif p_kind = 'document_recipient' then
    perform private.require_access(p_org, array['documents']::public.app_module[], 'view');
    select sf.* into v_file
    from public.document_recipients r
    join public.documents d on d.organization_id = r.organization_id and d.id = r.document_id
    join public.stored_files sf on sf.organization_id = d.organization_id and sf.id = d.file_id
    where r.organization_id = p_org and r.id = p_id;
  else
    raise exception 'invalid kind' using errcode = '22023';
  end if;
  if v_file.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_file.scan_status = 'infected' then
    raise exception 'file_blocked' using errcode = 'P0001';
  end if;
  if v_file.scan_status = 'pending' then
    raise exception 'file_pending_scan' using errcode = 'P0001';
  end if;

  perform private.write_audit(p_org, 'file.downloaded', p_kind, p_id::text,
    jsonb_build_object('kind', p_kind, 'id', p_id, 'fileId', v_file.id), p_ip);
  return query select v_file.object_path, v_file.original_name, v_file.mime_type;
end;
$$;

-- Verdict of the background re-scan. Only 'pending' files change; a verdict of 'pending' (scanner
-- still unavailable) is a no-op. Returns whether the row changed. Audits clean and infected
-- verdicts with ids only.
create or replace function public.record_file_scan(p_file uuid, p_status public.file_scan_status, p_engine text)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_file public.stored_files;
begin
  if p_file is null or p_status is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_status not in ('clean', 'infected', 'pending') then
    raise exception 'invalid verdict' using errcode = '22023';
  end if;
  if p_engine is not null and length(p_engine) > 100 then
    raise exception 'invalid engine' using errcode = '22023';
  end if;

  select * into v_file from public.stored_files sf where sf.id = p_file for update;
  if v_file.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_file.scan_status <> 'pending' or p_status = 'pending' then
    return false;
  end if;

  update public.stored_files
  set scan_status = p_status, scanned_at = now(), scan_engine = p_engine
  where id = p_file;

  perform private.write_audit(v_file.organization_id,
    case p_status when 'infected' then 'file.scan_infected' else 'file.scan_clean' end,
    'stored_file', p_file::text,
    jsonb_build_object('fileId', p_file, 'engine', p_engine), null);
  return true;
end;
$$;

revoke all on function public.record_file_scan(uuid, public.file_scan_status, text) from public, anon, authenticated;
grant execute on function public.record_file_scan(uuid, public.file_scan_status, text) to service_role;

-- The cron re-scan lists pending files oldest first.
create index if not exists stored_files_pending_scan_idx on public.stored_files (created_at)
  where scan_status = 'pending';

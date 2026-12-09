-- B12 review: ATS CVs required `clean` even when no scanner is configured, unlike every other
-- file of the app. Align with authorize_file_download: with no scanner (AV_SCANNER_URL unset)
-- files are `not_scanned` and downloadable; with the ClamAV adapter of B10 C3 configured,
-- uploads are `clean`, `infected` (never stored) or `pending` until the cron re-scan decides.

create or replace function public.authorize_recruiting_cv_download(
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
  -- Same rule as every other file (B3/B10 C3): only `pending` and `infected` block.
  -- Without a scanner, uploads are `not_scanned` and downloadable as attachments.
  if v_file.scan_status in ('pending', 'infected') then
    raise exception 'file_not_ready' using errcode = 'P0001';
  end if;
  perform private.write_audit(p_org, 'recruiting.cv.downloaded', 'recruiting_application',
    p_application::text, jsonb_build_object('fileId', v_file.id), p_ip);
  return query select v_file.object_path, v_file.original_name, v_file.mime_type;
end;
$$;

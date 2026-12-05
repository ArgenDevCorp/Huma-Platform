-- B6 security review (lens 2): IP and user agent of the signer are personal data shown only
-- with documents:edit (list_signature_events masks them for documents:view). Two paths leaked
-- them to documents:view anyway:
--   1. the select policy on signature_events (direct REST read of ip / user_agent / data);
--   2. downloading the constancia (it prints IP, user agent and the event list) or the paper
--      scan through authorize_file_download.
-- documents:view keeps the status (document_rows, list_signature_events without IP). Records
-- access to the employee's legajo (employee_file kind, records:view) is unchanged.

drop policy signature_events_select on public.signature_events;
create policy signature_events_select on public.signature_events for select to authenticated
  using ((select private.can_access(organization_id, 'documents', 'edit')));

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
  elsif p_kind = 'signature_evidence' then
    perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
    select sf.* into v_file
    from public.document_recipients r
    join public.stored_files sf on sf.organization_id = r.organization_id and sf.id = r.evidence_file_id
    where r.organization_id = p_org and r.id = p_id;
  elsif p_kind = 'signature_offline' then
    perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
    select sf.* into v_file
    from public.document_recipients r
    join public.stored_files sf on sf.organization_id = r.organization_id and sf.id = r.offline_file_id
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

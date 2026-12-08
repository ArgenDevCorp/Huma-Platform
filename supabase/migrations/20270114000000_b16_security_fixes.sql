-- B16 security fixes (review of the document templates block).
--
-- 1. A PDF generated from a version with DNI/CUIL (uses_sensitive) and sent for signature lives
--    in the documents area as a B6 document. Downloading it (and the paper scan of the signed
--    copy) now also needs records:view, the same scope as the save-mode PDF and the signed copy
--    in the record (decision 11: "like a scanned DNI in the record"). Its generated_documents
--    row is no longer readable through documents:view alone.
-- 2. generated_documents: a save-mode row is visible only if its employee_files row is (same
--    payslips gate as the record, decision 34 of B15).
-- 3. private.doc_lock_item: a replay of an item already generated/sent stays `already_done`; a
--    cancelled/expired job answers job_closed/job_expired, and an item that failed or was
--    skipped answers `item_not_pending` (it was reported as generated/sent before).
-- 4. cancel_generation_job, retry_generation_items and mark_generation_item_failed need the same
--    rights as creating the job (records:edit for a sensitive version, records/payroll:edit in
--    save mode), without the "published / not archived" checks of require_doc_generation (a job
--    of an archived template can still be cancelled).
--
-- Ordering rule: later than every migration in develop; each object starts from its current
-- definition (named in its comment).

-- ---------------------------------------------------------------------------
-- 1. Downloads of sensitive generated documents sent for signature
-- ---------------------------------------------------------------------------
-- Whether a B6 recipient carries a document generated from a sensitive version.
create or replace function private.doc_recipient_sensitive(p_org uuid, p_recipient uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.generated_documents g
                 where g.organization_id = p_org and g.recipient_id = p_recipient and g.uses_sensitive);
$$;

-- Latest: 20270113000000_b15_security_fixes.sql. Adds records:view for the document and the
-- paper scan of a sensitive generated document.
create or replace function public.authorize_file_download(p_org uuid, p_kind text, p_id uuid, p_ip inet default null)
returns table (object_path text, download_name text, mime_type text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_file public.stored_files;
  v_category text;
  v_source text;
  v_recipient uuid;
begin
  if p_kind = 'employee_file' then
    perform private.require_access(p_org, array['records']::public.app_module[], 'view');
    select sf.* into v_file
    from public.employee_files ef
    join public.stored_files sf on sf.organization_id = ef.organization_id and sf.id = ef.file_id
    where ef.organization_id = p_org and ef.id = p_id;
    select ef.category, ef.source::text, ef.document_recipient_id into v_category, v_source, v_recipient
    from public.employee_files ef
    where ef.organization_id = p_org and ef.id = p_id;
    -- Decision 34: the Payslips folder also needs payslips:view.
    if v_category = 'payslips' then
      perform private.require_access(p_org, array['payslips']::public.app_module[], 'view');
    end if;
    -- Decision 32: the constancia and the paper scan of a payslip carry IP and browser.
    if v_source in ('signature_evidence', 'signature_offline')
       and (v_category = 'payslips' or private.recipient_module(p_org, v_recipient) = 'payslips') then
      perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
    end if;
  elsif p_kind = 'document_recipient' then
    perform private.require_access(p_org, array[private.recipient_module(p_org, p_id)], 'view');
    -- B16: the PDF carries DNI/CUIL in clear text: record scope, as in save mode.
    if private.doc_recipient_sensitive(p_org, p_id) then
      perform private.require_access(p_org, array['records']::public.app_module[], 'view');
    end if;
    select sf.* into v_file
    from public.document_recipients r
    join public.documents d on d.organization_id = r.organization_id and d.id = r.document_id
    join public.stored_files sf on sf.organization_id = d.organization_id and sf.id = d.file_id
    where r.organization_id = p_org and r.id = p_id;
  elsif p_kind = 'signature_evidence' then
    perform private.require_access(p_org, array[private.recipient_module(p_org, p_id)], 'edit');
    select sf.* into v_file
    from public.document_recipients r
    join public.stored_files sf on sf.organization_id = r.organization_id and sf.id = r.evidence_file_id
    where r.organization_id = p_org and r.id = p_id;
  elsif p_kind = 'signature_offline' then
    perform private.require_access(p_org, array[private.recipient_module(p_org, p_id)], 'edit');
    -- B16: the scan of the signed paper copy carries the same DNI/CUIL.
    if private.doc_recipient_sensitive(p_org, p_id) then
      perform private.require_access(p_org, array['records']::public.app_module[], 'view');
    end if;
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

-- ---------------------------------------------------------------------------
-- 2. generated_documents visibility
-- ---------------------------------------------------------------------------
-- Latest: 20270103000100_doc_templates.sql.
-- - records:view: sign rows, and save rows whose employee_files row the caller can read (the
--   subquery runs under employee_files_select, so a payslips-category row needs payslips:view).
-- - documents:view alone: sign rows without sensitive variables.
drop policy generated_documents_select on public.generated_documents;
create policy generated_documents_select on public.generated_documents for select to authenticated
  using (
    ((select private.can_access(organization_id, 'records', 'view'))
     and (mode = 'sign'
          or exists (select 1 from public.employee_files ef
                     where ef.organization_id = generated_documents.organization_id
                       and ef.id = generated_documents.employee_file_id)))
    or (mode = 'sign' and not uses_sensitive
        and (select private.can_access(organization_id, 'documents', 'view')))
  );

-- ---------------------------------------------------------------------------
-- 3. Job items: real state instead of already_done
-- ---------------------------------------------------------------------------
-- Latest: 20270103000100_doc_templates.sql. A replay of a generated/sent item is still
-- already_done (also once the job is done); a closed or expired job is reported before a failed
-- or skipped item, which answers item_not_pending.
create or replace function private.doc_lock_item(
  p_org uuid,
  p_item uuid,
  p_version uuid,
  p_locale text,
  p_employee uuid,
  p_mode public.doc_generation_mode
)
returns public.document_generation_jobs
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_item public.document_generation_items;
  v_job public.document_generation_jobs;
begin
  select * into v_item from public.document_generation_items i
  where i.id = p_item and i.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into v_job from public.document_generation_jobs j
  where j.organization_id = p_org and j.id = v_item.job_id;
  if v_job.version_id <> p_version or v_job.locale <> p_locale or v_job.mode <> p_mode
     or v_item.employee_id <> p_employee then
    raise exception 'invalid' using errcode = 'P0001';
  end if;
  if v_item.status in ('generated', 'sent') then
    raise exception 'already_done' using errcode = 'P0001';
  end if;
  if v_job.status <> 'open' then
    raise exception 'job_closed' using errcode = 'P0001';
  end if;
  if v_job.created_at < now() - interval '7 days' then
    raise exception 'job_expired' using errcode = 'P0001';
  end if;
  if v_item.status <> 'pending' then
    raise exception 'item_not_pending' using errcode = 'P0001';
  end if;
  return v_job;
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Job management with the rights of the job
-- ---------------------------------------------------------------------------
-- The access part of private.require_doc_generation for an existing job (no published /
-- archived checks: a job of an archived template can still be cancelled or marked).
create or replace function private.require_doc_job_access(p_org uuid, p_job public.document_generation_jobs)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  if p_job.mode = 'save' then
    perform private.require_access(p_org, array['records', 'payroll']::public.app_module[], 'edit');
  end if;
  if exists (select 1 from public.document_template_versions v
             where v.organization_id = p_org and v.id = p_job.version_id and v.uses_sensitive) then
    perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  end if;
end;
$$;

-- Latest: 20270103000100_doc_templates.sql.
create or replace function public.cancel_generation_job(p_org uuid, p_job uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_generation_jobs;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  select * into v from public.document_generation_jobs j where j.id = p_job and j.organization_id = p_org;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.require_doc_job_access(p_org, v);
  v := private.doc_open_job(p_org, p_job);
  update public.document_generation_items set status = 'skipped'
  where organization_id = p_org and job_id = v.id and status = 'pending';
  update public.document_generation_jobs set status = 'cancelled', cancelled_at = now() where id = v.id;
  perform private.write_audit(p_org, 'document_generation_job.cancelled', 'document_generation_job', v.id::text, '{}'::jsonb, p_ip);
end;
$$;

-- Latest: 20270103000100_doc_templates.sql.
create or replace function public.retry_generation_items(p_org uuid, p_job uuid, p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_generation_jobs;
  v_count integer;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  select * into v from public.document_generation_jobs j where j.id = p_job and j.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.require_doc_job_access(p_org, v);
  if v.status = 'cancelled' then
    raise exception 'job_closed' using errcode = 'P0001';
  end if;
  if v.created_at < now() - interval '7 days' then
    raise exception 'job_expired' using errcode = 'P0001';
  end if;
  update public.document_generation_items set status = 'pending', error_code = null
  where organization_id = p_org and job_id = v.id and status = 'failed' and attempts < 5;
  get diagnostics v_count = row_count;
  if v_count > 0 and v.status = 'done' then
    update public.document_generation_jobs set status = 'open', finished_at = null where id = v.id;
  end if;
  perform private.write_audit(p_org, 'document_generation_job.retried', 'document_generation_job', v.id::text,
    jsonb_build_object('items', v_count), p_ip);
  return v_count;
end;
$$;

-- Latest: 20270103000100_doc_templates.sql.
create or replace function public.mark_generation_item_failed(p_org uuid, p_item uuid, p_code text, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_item public.document_generation_items;
  v_job public.document_generation_jobs;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  if p_code is null or p_code !~ '^[a-z_]{1,40}$' then
    raise exception 'invalid code' using errcode = '22023';
  end if;
  select * into v_item from public.document_generation_items i
  where i.id = p_item and i.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_job := private.doc_open_job(p_org, v_item.job_id);
  perform private.require_doc_job_access(p_org, v_job);
  if v_item.status <> 'pending' then
    raise exception 'already_done' using errcode = 'P0001';
  end if;
  update public.document_generation_items set status = 'failed', error_code = p_code,
    attempts = least(attempts + 1, 5)
  where id = v_item.id;
  if not exists (select 1 from public.document_generation_items i
                 where i.organization_id = p_org and i.job_id = v_job.id and i.status = 'pending') then
    update public.document_generation_jobs set status = 'done', finished_at = now() where id = v_job.id;
  end if;
  perform private.write_audit(p_org, 'document_generation_item.failed', 'document_generation_job', v_job.id::text,
    jsonb_build_object('itemId', v_item.id, 'code', p_code), p_ip);
end;
$$;

revoke all on function
  private.doc_recipient_sensitive(uuid, uuid),
  private.require_doc_job_access(uuid, public.document_generation_jobs)
  from public, anon, authenticated, service_role;

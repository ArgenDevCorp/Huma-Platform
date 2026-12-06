-- B15 T2: payslips on top of the B6 signature flow (contract: docs/B15-DESIGN.md).
--
-- 1. Module per document: documents of a payslip batch are governed by `payslips`, never by
--    `documents` (decision 33), in policies, the link summary, downloads and the B6 RPCs.
-- 2. Dispatch: one B6 document per item, progressive and fair between companies (decision 26).
-- 3. Bulk and per-item actions: replace, retry, void, resume, cancel, remind, reissue.
-- 4. Consent version `[vp]` per kind, notifications, generic reminder and daily cap.
--
-- Every redefined function copies the latest body named in its comment.

-- ---------------------------------------------------------------------------
-- Module helpers
-- ---------------------------------------------------------------------------
-- 'documents' for a null or unknown recipient, so a permission probe fails with 42501 before
-- reading anything.
create or replace function private.recipient_module(p_org uuid, p_recipient uuid)
returns public.app_module
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select private.batch_module(d.organization_id, d.batch_id)
    from public.document_recipients r
    join public.documents d on d.organization_id = r.organization_id and d.id = r.document_id
    where r.organization_id = p_org and r.id = p_recipient
  ), 'documents'::public.app_module);
$$;

-- Whether a given user (not the caller) may still dispatch payslips (decision 26).
create or replace function private.user_can_edit_payslips(p_org uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_user is not null and exists (
    select 1 from public.memberships m
    where m.organization_id = p_org and m.user_id = p_user and m.status = 'active'
      and (m.role in ('owner', 'admin') or exists (
        select 1 from public.module_permissions p
        where p.membership_id = m.id and p.module = 'payslips' and p.access = 'edit'))
  );
$$;

-- Same body as 20261219000100_signatures.sql; the permission follows the recipient's module.
create or replace function private.sig_link_info(p_org uuid, p_recipient uuid)
returns table (expires_at timestamptz, signer_email text, viewed_at timestamptz, electronic boolean)
language sql stable security definer set search_path = ''
as $$
  select l.expires_at, l.signer_email::text, l.viewed_at,
         exists (select 1 from public.signature_consents c where c.recipient_id = p_recipient)
  from (select 1) one
  left join lateral (
    select x.expires_at, x.signer_email, x.viewed_at from public.signature_links x
    where x.organization_id = p_org and x.recipient_id = p_recipient and x.revoked_at is null
    order by x.created_at desc limit 1
  ) l on true
  where private.can_access(p_org, private.recipient_module(p_org, p_recipient), 'view');
$$;

-- ---------------------------------------------------------------------------
-- Policies (decision 33)
-- ---------------------------------------------------------------------------
drop policy documents_select on public.documents;
create policy documents_select on public.documents for select to authenticated
  using ((select private.can_access(organization_id,
    case when batch_id is null then 'documents'::public.app_module
         else private.batch_module(organization_id, batch_id) end, 'view')));

drop policy document_recipients_select on public.document_recipients;
create policy document_recipients_select on public.document_recipients for select to authenticated
  using (private.can_access(organization_id, private.recipient_module(organization_id, id), 'view'));

drop policy signature_events_select on public.signature_events;
create policy signature_events_select on public.signature_events for select to authenticated
  using (private.can_access(organization_id, private.recipient_module(organization_id, recipient_id), 'edit'));

-- Consent version: 'v' for documents, 'p' for payslips (decision 29). Existing rows are 'v'.
alter table public.signature_consents drop constraint signature_consents_consent_version_check;
alter table public.signature_consents add constraint signature_consents_consent_version_check
  check (consent_version ~ '^[0-9]{4}-[0-9]{2}-[vp][0-9]+$');

-- ---------------------------------------------------------------------------
-- Downloads (latest: 20261219000200_signatures_hardening.sql)
-- ---------------------------------------------------------------------------
create or replace function public.authorize_file_download(p_org uuid, p_kind text, p_id uuid, p_ip inet default null)
returns table (object_path text, download_name text, mime_type text)
language plpgsql volatile security definer set search_path = ''
as $$
#variable_conflict use_column
declare
  v_file public.stored_files;
  v_category text;
begin
  if p_kind = 'employee_file' then
    perform private.require_access(p_org, array['records']::public.app_module[], 'view');
    select sf.* into v_file
    from public.employee_files ef
    join public.stored_files sf on sf.organization_id = ef.organization_id and sf.id = ef.file_id
    where ef.organization_id = p_org and ef.id = p_id;
    select ef.category into v_category from public.employee_files ef
    where ef.organization_id = p_org and ef.id = p_id;
    -- Decision 34: the Payslips folder also needs payslips:view.
    if v_category = 'payslips' then
      perform private.require_access(p_org, array['payslips']::public.app_module[], 'view');
    end if;
  elsif p_kind = 'document_recipient' then
    perform private.require_access(p_org, array[private.recipient_module(p_org, p_id)], 'view');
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
-- Link issuing for payslips
-- ---------------------------------------------------------------------------
-- Like private.sig_issue_link, with params {payslip: true} and an explicit actor (the cron
-- dispatches on behalf of send_started_by).
create or replace function private.payslip_issue_link(
  p_org uuid,
  p_recipient public.document_recipients,
  p_nonce text,
  p_hash text,
  p_email text,
  p_sha256 text,
  p_expires_at timestamptz,
  p_actor uuid,
  p_ip inet
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link uuid;
  v_outbox uuid;
begin
  insert into public.signature_links (organization_id, recipient_id, token_nonce, token_hash, signer_email,
    document_sha256, expires_at, created_by, created_at)
  values (p_org, p_recipient.id, p_nonce, p_hash, p_email, p_sha256, p_expires_at, p_actor, clock_timestamp())
  returning id into v_link;
  perform private.sig_event(p_org, p_recipient.id, v_link, 'link_issued', p_ip, null, p_actor,
    jsonb_build_object('expiresAt', p_expires_at));
  v_outbox := private.email_enqueue(p_org, 'signature_request', 'signature_request', null, 'employee',
    p_recipient.employee_id, p_email,
    jsonb_build_object('documentId', p_recipient.document_id, 'recipientId', p_recipient.id, 'payslip', true),
    'signature_links', v_link, 'signature', 'sig_request:' || v_link, false);
  perform private.sig_event(p_org, p_recipient.id, v_link, 'request_sent', p_ip, null, p_actor,
    jsonb_build_object('outboxId', v_outbox));
  return v_link;
end;
$$;

-- Payslip context of a recipient: the batch row and the employee mail (personal first for exits).
create or replace function private.payslip_of_recipient(p_org uuid, p_recipient uuid)
returns public.payslip_batches
language sql stable security definer set search_path = ''
as $$
  select b.* from public.document_recipients r
  join public.documents d on d.organization_id = r.organization_id and d.id = r.document_id
  join public.payslip_batches b on b.organization_id = d.organization_id and b.id = d.batch_id
  where r.organization_id = p_org and r.id = p_recipient;
$$;

-- Revokes the live link of a recipient and records the event. Returns the revoked link id.
create or replace function private.sig_revoke_live(
  p_org uuid, p_recipient uuid, p_type public.signature_event_type, p_actor uuid, p_ip inet)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link uuid;
begin
  update public.signature_links set revoked_at = now()
  where organization_id = p_org and recipient_id = p_recipient and revoked_at is null
  returning id into v_link;
  if v_link is not null or exists (select 1 from public.signature_links l where l.recipient_id = p_recipient) then
    perform private.sig_event(p_org, p_recipient, v_link, p_type, p_ip, null, p_actor);
  end if;
  return v_link;
end;
$$;

-- ---------------------------------------------------------------------------
-- B6 RPCs by module (latest: 20261219000100_signatures.sql)
-- ---------------------------------------------------------------------------
create or replace function public.issue_signature_link(
  p_org uuid,
  p_recipient uuid,
  p_token_nonce text,
  p_token_hash text,
  p_expires_at timestamptz,
  p_ip inet default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
  v_doc public.documents;
  v_sha text;
  v_email text;
  v_old uuid;
  v_link uuid;
  v_bucket text;
  v_payslip boolean;
begin
  perform private.require_access(p_org, array[private.recipient_module(p_org, p_recipient)], 'edit');
  v := private.lock_document_recipient(p_org, p_recipient);
  if p_token_nonce is null or p_token_nonce !~ '^[A-Za-z0-9_-]{22}$'
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_expires_at is null or p_expires_at < now() + interval '1 hour'
     or p_expires_at > now() + interval '90 days' then
    raise exception 'invalid link' using errcode = '22023';
  end if;
  if v.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  v_bucket := 'sig:issue:' || p_recipient;
  if not private.rate_limit_peek(v_bucket, 5, 86400) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select * into v_doc from public.documents d where d.organization_id = p_org and d.id = v.document_id for update;
  if v_doc.file_id is null then
    raise exception 'document_without_file' using errcode = 'P0001';
  end if;
  v_payslip := private.batch_module(p_org, v_doc.batch_id) = 'payslips';
  -- Payslips of exited employees go to the personal mail first (decision 5).
  v_email := private.employee_mail(p_org, v.employee_id,
    v_payslip and exists (select 1 from public.employees e
                          where e.organization_id = p_org and e.id = v.employee_id and e.stage = 'exited'));
  if v_email is null then
    raise exception 'recipient_without_email' using errcode = 'P0001', detail = jsonb_build_array(v.employee_id)::text;
  end if;
  if not v_doc.signature_required then
    update public.documents set signature_required = true where id = v_doc.id;
  end if;
  select sf.sha256 into v_sha from public.stored_files sf where sf.organization_id = p_org and sf.id = v_doc.file_id;

  v_old := private.sig_revoke_live(p_org, p_recipient, 'link_revoked', (select auth.uid()), p_ip);
  if v_payslip then
    v_link := private.payslip_issue_link(p_org, v, p_token_nonce, p_token_hash, v_email, v_sha, p_expires_at,
      (select auth.uid()), p_ip);
  else
    v_link := private.sig_issue_link(p_org, v, p_token_nonce, p_token_hash, v_email, v_sha, p_expires_at, p_ip);
  end if;
  perform private.rate_limit_hit(v_bucket, 5, 86400);

  perform private.write_audit(p_org, 'document.signature_link_issued', 'document_recipient', p_recipient::text,
    jsonb_build_object('documentId', v.document_id, 'linkId', v_link, 'replaced', v_old), p_ip);
  return v_link;
end;
$$;

-- Payslips: params {payslip: true}; without a live link -> 'link_expired' (decision 41).
create or replace function public.remind_document(p_org uuid, p_recipient uuid, p_ip inet default null)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
  v_now timestamptz := now();
  v_to text;
  v_link public.signature_links;
  v_outbox uuid;
  v_bucket text := 'sig:remind:' || p_recipient;
  v_payslip boolean;
begin
  perform private.require_access(p_org, array[private.recipient_module(p_org, p_recipient)], 'edit');
  v := private.lock_document_recipient(p_org, p_recipient);
  if v.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  v_payslip := private.recipient_module(p_org, p_recipient) = 'payslips';
  select * into v_link from public.signature_links l
  where l.organization_id = p_org and l.recipient_id = p_recipient and l.revoked_at is null and l.expires_at > v_now;
  if v_payslip and v_link.id is null then
    raise exception 'link_expired' using errcode = 'P0001';
  end if;
  if not private.rate_limit_peek(v_bucket || ':h', 1, 3600) or not private.rate_limit_peek(v_bucket || ':d', 3, 86400) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  perform private.rate_limit_hit(v_bucket || ':h', 1, 3600);
  perform private.rate_limit_hit(v_bucket || ':d', 3, 86400);
  update public.document_recipients set reminded_at = v_now where id = p_recipient;

  if v_link.id is not null then
    v_to := v_link.signer_email::text;
    v_outbox := private.email_enqueue(p_org, 'signature_reminder', 'signature_reminder', null, 'employee',
      v.employee_id, v_to,
      jsonb_build_object('documentId', v.document_id, 'recipientId', v.id)
        || case when v_payslip then '{"payslip": true}'::jsonb else '{}'::jsonb end,
      'signature_links', v_link.id, 'signature',
      'sig_remind:' || v.id || ':' || floor(extract(epoch from v_now))::bigint, true);
    perform private.sig_event(p_org, p_recipient, v_link.id, 'reminded', p_ip, null, (select auth.uid()),
      jsonb_build_object('outboxId', v_outbox));
  else
    v_to := private.employee_mail(p_org, v.employee_id, false);
    if v_to is not null then
      perform private.email_enqueue(p_org, 'document_reminder', 'document_reminder', null, 'employee',
        v.employee_id, v_to, jsonb_build_object('documentId', v.document_id, 'recipientId', v.id),
        null, null, null, 'doc_reminder:' || v.id || ':' || floor(extract(epoch from v_now))::bigint, true);
    end if;
  end if;
  perform private.write_audit(p_org, 'document.reminded', 'document_recipient', p_recipient::text,
    jsonb_build_object('documentId', v.document_id, 'mailed', v_to is not null, 'signatureLink', v_link.id is not null), p_ip);
  return v_now;
end;
$$;

create or replace function public.cancel_document(p_org uuid, p_recipient uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
begin
  perform private.require_access(p_org, array[private.recipient_module(p_org, p_recipient)], 'edit');
  v := private.lock_document_recipient(p_org, p_recipient);
  if v.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.document_recipients set status = 'cancelled', cancelled_at = now() where id = p_recipient;
  perform private.sig_revoke_live(p_org, p_recipient, 'cancelled', (select auth.uid()), p_ip);
  perform private.write_audit(p_org, 'document.cancelled', 'document_recipient', p_recipient::text,
    jsonb_build_object('documentId', v.document_id), p_ip);
end;
$$;

create or replace function public.mark_document_signed_offline(
  p_org uuid,
  p_recipient uuid,
  p_file jsonb,
  p_ip inet default null
)
returns date
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
  v_doc public.documents;
  v_today date;
  v_name text;
  v_file uuid;
  v_link uuid;
  v_uid uuid := (select auth.uid());
begin
  perform private.require_access(p_org, array[private.recipient_module(p_org, p_recipient)], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  v := private.lock_document_recipient(p_org, p_recipient);
  if v.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if p_file is null then
    raise exception 'a scanned copy is required' using errcode = '22023';
  end if;
  select * into v_doc from public.documents d where d.organization_id = p_org and d.id = v.document_id;
  v_today := private.org_today(p_org);
  v_name := coalesce(nullif(trim(regexp_replace(v_doc.name, '\.pdf$', '', 'i')), ''), v_doc.name);
  v_file := private.register_stored_file(p_org, 'employees', v.employee_id, p_file, 'app',
    array['application/pdf', 'image/png', 'image/jpeg', 'image/webp']);

  update public.signature_links set revoked_at = now()
  where recipient_id = p_recipient and revoked_at is null
  returning id into v_link;
  update public.document_recipients set status = 'signed_offline', signed_on = v_today, offline_file_id = v_file
  where id = p_recipient;
  if v_doc.file_id is not null then
    insert into public.employee_files
      (organization_id, employee_id, file_id, name, category, source, document_recipient_id, created_by)
    values (p_org, v.employee_id, v_doc.file_id, v_name, v_doc.category, 'signature', p_recipient, v_uid);
  end if;
  insert into public.employee_files
    (organization_id, employee_id, file_id, name, category, source, document_recipient_id, created_by)
  values (p_org, v.employee_id, v_file, left(v_name || ' (papel)', 200), v_doc.category, 'signature_offline',
    p_recipient, v_uid);
  perform private.sig_event(p_org, p_recipient, v_link, 'signed_offline', p_ip, null, v_uid,
    jsonb_build_object('fileId', v_file));

  perform private.write_audit(p_org, 'document.signed_offline', 'document_recipient', p_recipient::text,
    jsonb_build_object('documentId', v.document_id, 'employeeId', v.employee_id, 'fileId', v_file), p_ip);
  return v_today;
end;
$$;

create or replace function public.list_signature_events(p_org uuid, p_recipient uuid)
returns table (type public.signature_event_type, occurred_at timestamptz, ip inet, user_agent text, actor_name text)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_module public.app_module := private.recipient_module(p_org, p_recipient);
  v_edit boolean;
begin
  perform private.require_access(p_org, array[v_module], 'view');
  v_edit := private.can_access(p_org, v_module, 'edit');
  if not exists (select 1 from public.document_recipients r where r.organization_id = p_org and r.id = p_recipient) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return query
  select ev.type, ev.occurred_at,
         case when v_edit then ev.ip end,
         case when v_edit then ev.user_agent end,
         nullif(trim(concat_ws(' ', p.first_name, p.last_name)), '')
  from public.signature_events ev
  left join public.profiles p on p.user_id = ev.actor
  where ev.organization_id = p_org and ev.recipient_id = p_recipient
  order by ev.occurred_at, ev.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Public flow (latest: 20261219000100_signatures.sql)
-- ---------------------------------------------------------------------------
create or replace function public.signature_resolve(p_token_hash text, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  l public.signature_links;
  r public.document_recipients;
  d public.documents;
  sf public.stored_files;
  v_state text;
  v_org jsonb;
  v_first text;
begin
  if not private.sig_invalid_ok(p_ip)
     or not private.rate_limit_hit(private.pb_ip_bucket('sig_resolve', p_ip), 60, 600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into l from public.signature_links x where x.token_hash = p_token_hash;
  end if;
  if l.id is not null then
    if not private.rate_limit_hit('sig:resolve:tok:' || l.token_hash, 60, 3600) then
      return jsonb_build_object('status', 'rate_limited');
    end if;
    select * into r from public.document_recipients x where x.organization_id = l.organization_id and x.id = l.recipient_id;
  end if;
  v_state := private.sig_state(l, r);
  if v_state = 'invalid' then
    perform private.sig_count_invalid(p_ip);
    return jsonb_build_object('status', 'invalid');
  end if;

  select * into d from public.documents x where x.organization_id = r.organization_id and x.id = r.document_id;
  select * into sf from public.stored_files x where x.organization_id = d.organization_id and x.id = d.file_id;
  select jsonb_build_object('displayName', coalesce(g.display_name, g.name), 'logoPath', g.logo_path,
           'locale', g.default_locale, 'timezone', g.timezone)
    into v_org
  from public.organizations g where g.id = l.organization_id;
  select e.first_name into v_first from public.employees e
  where e.organization_id = r.organization_id and e.id = r.employee_id;

  return jsonb_build_object(
    'status', v_state,
    'org', v_org,
    'document', jsonb_build_object('name', d.name, 'message', d.message, 'sha256', l.document_sha256,
      'sizeBytes', sf.size_bytes, 'dueDate', d.due_date,
      'kind', case when private.batch_module(d.organization_id, d.batch_id) = 'payslips'
                   then 'payslip' else 'document' end),
    'signer', jsonb_build_object('firstName', v_first, 'emailMasked', private.sig_mask_email(l.signer_email::text)),
    'otp', jsonb_build_object(
      'verified', l.otp_verified_at is not null and l.otp_verified_at > now() - interval '15 minutes',
      'expiresAt', case when l.otp_expires_at > now() then l.otp_expires_at end),
    'viewed', l.viewed_at is not null,
    'expiresAt', l.expires_at,
    'signedAt', r.signed_at,
    'declinedAt', r.declined_at,
    'evidenceReady', r.evidence_file_id is not null
  );
end;
$$;

-- Consent letter must match the kind ('p' payslips, 'v' documents); no document_signed for
-- payslips (decision 31).
create or replace function public.signature_sign(
  p_token_hash text,
  p_document_sha256 text,
  p_signed_name text,
  p_consent jsonb,
  p_ip inet,
  p_user_agent text
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v record;
  l public.signature_links;
  r public.document_recipients;
  d public.documents;
  v_file_sha text;
  v_text text;
  v_name text := trim(p_signed_name);
  v_registered text;
  v_doc_name text;
  v_now timestamptz := now();
  v_today date;
  v_payslip boolean;
begin
  select * into v from private.sig_ready(p_token_hash, p_ip);
  if v.status <> 'ok' then
    return jsonb_build_object('status', v.status);
  end if;
  -- Both rows are already locked by sig_ready in this transaction.
  select * into l from public.signature_links x where x.id = v.link_id;
  select * into r from public.document_recipients x where x.id = v.recipient_id;

  if p_consent is null or jsonb_typeof(p_consent) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_consent) k where k not in ('version', 'locale', 'text', 'textSha256'))
     or coalesce(p_consent ->> 'version', '') !~ '^[0-9]{4}-[0-9]{2}-[vp][0-9]+$'
     or coalesce(p_consent ->> 'locale', '') not in ('es', 'en')
     or length(coalesce(p_consent ->> 'text', '')) not between 20 and 4000
     or coalesce(p_consent ->> 'textSha256', '') !~ '^[0-9a-f]{64}$'
     or v_name is null or length(v_name) not between 3 and 150 or v_name ~ '[\r\n]' then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  v_text := p_consent ->> 'text';
  select * into d from public.documents x where x.organization_id = r.organization_id and x.id = r.document_id;
  v_payslip := private.batch_module(d.organization_id, d.batch_id) = 'payslips';
  -- The stored text is exactly the hashed one, names this document's fingerprint and its
  -- version letter matches the kind of document.
  if encode(extensions.digest(convert_to(v_text, 'UTF8'), 'sha256'), 'hex') <> p_consent ->> 'textSha256'
     or position(left(l.document_sha256, 16) in v_text) = 0
     or (substring(p_consent ->> 'version' from '-([vp])[0-9]+$') = 'p') <> v_payslip then
    return jsonb_build_object('status', 'consent_mismatch');
  end if;

  select sf.sha256 into v_file_sha from public.stored_files sf where sf.organization_id = d.organization_id and sf.id = d.file_id;
  if p_document_sha256 is null or p_document_sha256 <> l.document_sha256 or v_file_sha is distinct from l.document_sha256 then
    return jsonb_build_object('status', 'document_changed');
  end if;

  select e.full_name into v_registered from public.employees e
  where e.organization_id = r.organization_id and e.id = r.employee_id;
  v_today := private.org_today(r.organization_id);
  v_doc_name := coalesce(nullif(trim(regexp_replace(d.name, '\.pdf$', '', 'i')), ''), d.name);

  insert into public.signature_consents (recipient_id, organization_id, consent_version, consent_locale, consent_text,
    consent_text_sha256, signed_name, registered_name)
  values (r.id, r.organization_id, p_consent ->> 'version', p_consent ->> 'locale', v_text, p_consent ->> 'textSha256',
    v_name, left(v_registered, 200));
  update public.document_recipients set status = 'signed', signed_at = v_now, signed_on = v_today where id = r.id;
  update public.signature_links set otp_verified_at = null where id = l.id;
  insert into public.employee_files
    (organization_id, employee_id, file_id, name, category, source, document_recipient_id)
  values (r.organization_id, r.employee_id, d.file_id, v_doc_name, d.category, 'signature', r.id);
  perform private.sig_event(r.organization_id, r.id, l.id, 'signed', p_ip, p_user_agent, null,
    jsonb_build_object('documentSha256', l.document_sha256, 'consentVersion', p_consent ->> 'version',
      'consentLocale', p_consent ->> 'locale', 'consentTextSha256', p_consent ->> 'textSha256',
      'method', 'huma_electronic'));
  if not v_payslip then
    insert into public.org_notifications (organization_id, kind, module, employee_id, params)
    values (r.organization_id, 'document_signed', 'documents', r.employee_id,
      jsonb_build_object('employeeName', v_registered, 'documentName', left(d.name, 200), 'recipientId', r.id));
  end if;
  perform private.email_enqueue(r.organization_id, 'signature_receipt', 'signature_receipt', null, 'employee',
    r.employee_id, l.signer_email::text,
    jsonb_build_object('documentId', d.id, 'recipientId', r.id)
      || case when v_payslip then '{"payslip": true}'::jsonb else '{}'::jsonb end,
    'signature_links', l.id, 'signature', 'sig_receipt:' || r.id, false);
  perform private.write_audit(r.organization_id, 'document.signed_electronic', 'document_recipient', r.id::text,
    jsonb_build_object('recipientId', r.id, 'documentSha256', l.document_sha256), p_ip, null);
  return jsonb_build_object('status', 'signed', 'recipientId', r.id, 'signedAt', v_now);
end;
$$;

create or replace function public.signature_decline(p_token_hash text, p_reason text, p_ip inet, p_user_agent text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v record;
  l public.signature_links;
  r public.document_recipients;
  v_reason text := trim(p_reason);
  v_name text;
  v_doc public.documents;
  v_module public.app_module;
  v_now timestamptz := now();
begin
  select * into v from private.sig_ready(p_token_hash, p_ip);
  if v.status <> 'ok' then
    return jsonb_build_object('status', v.status);
  end if;
  -- Both rows are already locked by sig_ready in this transaction.
  select * into l from public.signature_links x where x.id = v.link_id;
  select * into r from public.document_recipients x where x.id = v.recipient_id;
  if v_reason is null or length(v_reason) not between 3 and 1000 then
    return jsonb_build_object('status', 'invalid_input');
  end if;
  select e.full_name into v_name from public.employees e where e.organization_id = r.organization_id and e.id = r.employee_id;
  select * into v_doc from public.documents d where d.organization_id = r.organization_id and d.id = r.document_id;
  v_module := private.batch_module(v_doc.organization_id, v_doc.batch_id);

  update public.document_recipients set status = 'declined', declined_at = v_now, decline_reason = v_reason where id = r.id;
  update public.signature_links set otp_verified_at = null where id = l.id;
  perform private.sig_event(r.organization_id, r.id, l.id, 'declined', p_ip, p_user_agent, null);
  insert into public.org_notifications (organization_id, kind, module, employee_id, params)
  values (r.organization_id, 'document_declined', v_module, r.employee_id,
    jsonb_build_object('employeeName', v_name, 'documentName', left(v_doc.name, 200), 'recipientId', r.id)
      || case when v_module = 'payslips' then jsonb_build_object('batchId', v_doc.batch_id) else '{}'::jsonb end);
  perform private.write_audit(r.organization_id, 'document.declined', 'document_recipient', r.id::text,
    jsonb_build_object('recipientId', r.id), p_ip, null);
  return jsonb_build_object('status', 'declined', 'recipientId', r.id, 'declinedAt', v_now);
end;
$$;

create or replace function public.signature_evidence_context(p_recipient uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r public.document_recipients;
  c public.signature_consents;
  l public.signature_links;
  v_signed public.signature_events;
  v_out jsonb;
begin
  select * into r from public.document_recipients x where x.id = p_recipient;
  select * into c from public.signature_consents x where x.recipient_id = p_recipient;
  if r.id is null or r.status <> 'signed' or c.recipient_id is null then
    return jsonb_build_object('status', 'not_signed');
  end if;
  select * into v_signed from public.signature_events x
  where x.recipient_id = r.id and x.type = 'signed' order by x.occurred_at desc limit 1;
  select * into l from public.signature_links x where x.id = v_signed.link_id;

  select jsonb_build_object(
    'status', 'ok',
    'recipientId', r.id,
    'organizationId', r.organization_id,
    'employeeId', r.employee_id,
    'evidenceFileId', r.evidence_file_id,
    'org', (select jsonb_build_object('name', g.name, 'displayName', coalesce(g.display_name, g.name),
              'legalName', g.legal_name, 'taxId', g.tax_id, 'timezone', g.timezone, 'locale', g.default_locale)
            from public.organizations g where g.id = r.organization_id),
    'document', (select jsonb_build_object('name', d.name, 'category', d.category, 'sizeBytes', sf.size_bytes,
                   'sentAt', d.created_at, 'sha256', coalesce(v_signed.data ->> 'documentSha256', sf.sha256),
                   'kind', case when private.batch_module(d.organization_id, d.batch_id) = 'payslips'
                                then 'payslip' else 'document' end)
                 from public.documents d
                 left join public.stored_files sf on sf.organization_id = d.organization_id and sf.id = d.file_id
                 where d.organization_id = r.organization_id and d.id = r.document_id),
    'signer', (select jsonb_build_object('signedName', c.signed_name, 'registeredName', c.registered_name,
                 'fileNumber', e.file_number, 'email', l.signer_email::text)
               from public.employees e where e.organization_id = r.organization_id and e.id = r.employee_id),
    'signature', jsonb_build_object('signedAt', r.signed_at, 'ip', host(v_signed.ip), 'userAgent', v_signed.user_agent),
    'consent', jsonb_build_object('text', c.consent_text, 'version', c.consent_version, 'locale', c.consent_locale,
                 'textSha256', c.consent_text_sha256),
    'events', coalesce((select jsonb_agg(jsonb_build_object('type', ev.type, 'occurredAt', ev.occurred_at,
                          'ip', host(ev.ip)) order by ev.occurred_at, ev.id)
                        from public.signature_events ev where ev.recipient_id = r.id), '[]'::jsonb)
  ) into v_out;
  return v_out;
end;
$$;

-- Same body as 20261219000100_signatures.sql, except that a constancia arriving after the
-- payslip was voided (decision 55) is stored on the recipient but never filed in the record of
-- the person who signed by mistake (void_payslip_item already removed the other copies).
create or replace function public.signature_attach_evidence(p_recipient uuid, p_file jsonb)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r public.document_recipients;
  d public.documents;
  v_file uuid;
  v_sha text;
  v_locale text;
  v_doc_name text;
begin
  select * into r from public.document_recipients x where x.id = p_recipient for update;
  if r.id is null or r.status <> 'signed'
     or not exists (select 1 from public.signature_consents c where c.recipient_id = r.id) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if r.evidence_file_id is not null then
    return r.evidence_file_id;
  end if;
  select * into d from public.documents x where x.organization_id = r.organization_id and x.id = r.document_id;
  select g.default_locale into v_locale from public.organizations g where g.id = r.organization_id;
  v_doc_name := coalesce(nullif(trim(regexp_replace(d.name, '\.pdf$', '', 'i')), ''), d.name);
  v_file := private.register_stored_file(r.organization_id, 'employees', r.employee_id, p_file, 'signature',
    array['application/pdf']);
  select sf.sha256 into v_sha from public.stored_files sf where sf.id = v_file;

  update public.document_recipients set evidence_file_id = v_file where id = r.id;
  if not exists (select 1 from public.payslip_batch_items i
                 where i.organization_id = r.organization_id and i.recipient_id = r.id and i.status = 'voided') then
    insert into public.employee_files
      (organization_id, employee_id, file_id, name, category, source, document_recipient_id)
    values (r.organization_id, r.employee_id, v_file,
      left(case when v_locale = 'en' then 'Acknowledgement record – ' else 'Constancia de conformidad – ' end || v_doc_name, 200),
      d.category, 'signature_evidence', r.id);
  end if;
  perform private.sig_event(r.organization_id, r.id, null, 'evidence_stored', null, null, null,
    jsonb_build_object('fileId', v_file, 'sha256', v_sha));
  perform private.write_audit(r.organization_id, 'document.evidence_stored', 'document_recipient', r.id::text,
    jsonb_build_object('fileId', v_file, 'sha256', v_sha), null, null);
  return v_file;
end;
$$;

-- ---------------------------------------------------------------------------
-- Mail: generic reminder excludes payslips (decision 40); signature mails off the daily cap
-- (decision 52). Latest: 20261222000100_buddy.sql / 20261211000000_email.sql.
-- ---------------------------------------------------------------------------
create or replace function private.email_daily_cap(p_org uuid)
returns integer
language sql stable set search_path = ''
as $$
  select 500 + (
    select count(*)::integer from public.email_outbox o
    where o.organization_id = p_org
      and o.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
      and o.status in ('queued', 'sending', 'sent', 'failed')
      and o.kind in ('signature_request', 'signature_reminder', 'signature_otp', 'signature_receipt'));
$$;

create or replace function public.email_run_automations(p_now timestamptz default now())
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  a record;
  r record;
  v_now timestamptz := coalesce(p_now, now());
  v_today date;
  v_days integer;
  v_key text;
  v_count integer := 0;
  v_link public.signature_links;
  v_outbox uuid;
begin
  for a in
    select au.*, g.timezone
    from public.email_automations au
    join public.organizations g on g.id = au.organization_id
    where au.enabled and au.type <> 'preboarding_submitted_hr'
      and extract(hour from v_now at time zone g.timezone) = au.send_hour_local
  loop
    v_today := (v_now at time zone a.timezone)::date;

    if a.type = 'document_reminder' then
      v_days := coalesce((a.options ->> 'days')::integer, 3);
      for r in
        select dr.id, dr.employee_id, dr.document_id
        from public.document_recipients dr
        join public.employees e on e.organization_id = dr.organization_id and e.id = dr.employee_id
        join public.documents d on d.organization_id = dr.organization_id and d.id = dr.document_id
        where dr.organization_id = a.organization_id and dr.status = 'pending' and e.stage <> 'exited'
          and dr.sent_on <= v_today - v_days
          and (dr.reminded_at is null or dr.reminded_at < v_now - make_interval(days => v_days))
          -- B15: payslips have their own staggered reminders.
          and private.batch_module(d.organization_id, d.batch_id) = 'documents'
      loop
        v_key := 'auto:document_reminder:' || r.id || ':' || v_today;
        continue when exists (select 1 from public.email_outbox o where o.idempotency_key = v_key);
        update public.document_recipients set reminded_at = v_now where id = r.id;
        v_link := null;
        select * into v_link from public.signature_links l
        where l.organization_id = a.organization_id and l.recipient_id = r.id and l.revoked_at is null
          and l.expires_at > v_now;
        if v_link.id is not null then
          begin
            v_outbox := private.email_enqueue(a.organization_id, 'signature_reminder', 'signature_reminder', null,
              'employee', r.employee_id, v_link.signer_email::text,
              jsonb_build_object('documentId', r.document_id, 'recipientId', r.id, 'automatic', true),
              'signature_links', v_link.id, 'signature', v_key, true);
          exception when sqlstate 'P0001' then
            insert into public.email_outbox (organization_id, kind, template_key, recipient_type, recipient_id,
              to_address, params, status, last_error_code, idempotency_key)
            values (a.organization_id, 'signature_reminder', 'signature_reminder', 'employee', r.employee_id,
              v_link.signer_email, jsonb_build_object('documentId', r.document_id, 'recipientId', r.id, 'automatic', true),
              'suppressed', 'quota', v_key)
            on conflict (idempotency_key) do nothing
            returning id into v_outbox;
          end;
          perform private.sig_event(a.organization_id, r.id, v_link.id, 'reminded', null, null, null,
            jsonb_build_object('outboxId', v_outbox, 'automatic', true));
        else
          perform private.email_enqueue_auto(a.organization_id, 'document_reminder', 'document_reminder', null,
            'employee', r.employee_id, private.employee_mail(a.organization_id, r.employee_id, false),
            jsonb_build_object('documentId', r.document_id, 'recipientId', r.id, 'automatic', true), v_key);
        end if;
        v_count := v_count + 1;
      end loop;
      continue;
    end if;

    -- B13: daily reminder to onboarding buddies (system mail, no template).
    if a.type = 'onboarding_buddy_reminder' then
      v_count := v_count + private.buddy_run_reminders(a.organization_id,
        case when (a.options ->> 'days') ~ '^[0-9]{1,2}$' then least((a.options ->> 'days')::integer, 30) else 2 end,
        v_today);
      continue;
    end if;

    -- Template-based automations need a live template of the same organization.
    continue when a.template_id is null or not exists (
      select 1 from public.email_templates t
      where t.organization_id = a.organization_id and t.id = a.template_id and t.archived_at is null);

    for r in
      select e.id from public.employees e
      where e.organization_id = a.organization_id and e.stage <> 'exited'
        and case a.type
              when 'birthday' then private.email_same_day(e.birth_date, v_today)
              when 'anniversary' then private.email_same_day(e.hire_date, v_today)
                                      and e.hire_date <= (v_today - interval '1 year')::date
              when 'first_month' then (e.hire_date + interval '1 month')::date = v_today
              else false
            end
    loop
      v_key := 'auto:' || a.type || ':' || r.id || ':' || v_today;
      continue when exists (select 1 from public.email_outbox o where o.idempotency_key = v_key);
      perform private.email_enqueue_auto(a.organization_id, 'automation', a.type::text, a.template_id,
        'employee', r.id, private.employee_mail(a.organization_id, r.id, false),
        jsonb_build_object('automation', a.type, 'employeeId', r.id), v_key);
      v_count := v_count + 1;
    end loop;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Dispatch (decisions 26 to 28)
-- ---------------------------------------------------------------------------
-- p_links = [{itemId, tokenNonce, tokenHash}] (1..40, no repeats), derived in the Worker.
create or replace function private.payslip_links_valid(p_links jsonb, p_max integer)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_links is not null and jsonb_typeof(p_links) = 'array'
    and jsonb_array_length(p_links) between 1 and p_max
    and not exists (
      select 1 from jsonb_array_elements(p_links) x
      where jsonb_typeof(x) <> 'object'
         or (select count(*) from jsonb_object_keys(x)) <> 3
         or not (x ? 'tokenNonce' and x ? 'tokenHash' and (x ? 'itemId' or x ? 'recipientId'))
         or coalesce(x ->> 'itemId', x ->> 'recipientId') !~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
         or coalesce(x ->> 'tokenNonce', '') !~ '^[A-Za-z0-9_-]{22}$'
         or coalesce(x ->> 'tokenHash', '') !~ '^[0-9a-f]{64}$')
    and (select count(distinct coalesce(x ->> 'itemId', x ->> 'recipientId')) from jsonb_array_elements(p_links) x)
        = jsonb_array_length(p_links)
    and (select count(distinct x ->> 'tokenHash') from jsonb_array_elements(p_links) x) = jsonb_array_length(p_links);
$$;

-- Link expiry of a batch: link_days from now, clamped to the end of the due date (org timezone).
create or replace function private.payslip_link_expiry(p_org uuid, p_batch public.payslip_batches, p_clamp boolean)
returns timestamptz
language sql stable security definer set search_path = ''
as $$
  select case when p_clamp and p_batch.due_date is not null
    then greatest(least(now() + make_interval(days => p_batch.link_days),
                        ((p_batch.due_date + 1)::timestamp at time zone g.timezone)),
                  now() + interval '1 hour')
    else now() + make_interval(days => p_batch.link_days) end
  from public.organizations g where g.id = p_org;
$$;

create or replace function private.payslip_dispatch(p_org uuid, p_batch uuid, p_links jsonb, p_actor uuid, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
  x record;
  it public.payslip_batch_items;
  v_scan public.file_scan_status;
  v_sha text;
  v_stage public.employee_stage;
  v_email text;
  v_doc uuid;
  v_rec public.document_recipients;
  v_link uuid;
  v_today date;
  v_dispatched integer := 0;
  v_failed integer := 0;
  v_skipped integer := 0;
  v_outboxes jsonb := '[]'::jsonb;
  v_counts jsonb;
begin
  if not private.payslip_links_valid(p_links, 40) then
    raise exception 'invalid links' using errcode = '22023';
  end if;
  select * into b from public.payslip_batches pb where pb.organization_id = p_org and pb.id = p_batch for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if b.status <> 'sending' then
    return jsonb_build_object('dispatched', 0, 'failed', 0, 'skipped', jsonb_array_length(p_links),
      'outboxIds', '[]'::jsonb, 'status', b.status);
  end if;
  v_today := private.org_today(p_org);

  for x in select (l ->> 'itemId')::uuid as item_id, l ->> 'tokenNonce' as nonce, l ->> 'tokenHash' as hash
           from jsonb_array_elements(p_links) l
  loop
    select * into it from public.payslip_batch_items i
    where i.organization_id = p_org and i.batch_id = p_batch and i.id = x.item_id and i.status = 'ready'
    for update skip locked;
    if not found then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    select sf.scan_status, sf.sha256 into v_scan, v_sha from public.stored_files sf
    where sf.organization_id = p_org and sf.id = it.file_id;
    if v_scan = 'pending' then
      if b.send_started_at < now() - interval '24 hours' then
        update public.payslip_batch_items set status = 'failed', error_code = 'scan_timeout' where id = it.id;
        v_failed := v_failed + 1;
      else
        v_skipped := v_skipped + 1;
      end if;
      continue;
    end if;
    if v_scan = 'infected' then
      update public.payslip_batch_items set status = 'failed', error_code = 'file_infected' where id = it.id;
      v_failed := v_failed + 1;
      continue;
    end if;
    if not private.payslip_eligible(p_org, it.employee_id, b.period) then
      update public.payslip_batch_items set status = 'failed', error_code = 'employee_not_eligible' where id = it.id;
      v_failed := v_failed + 1;
      continue;
    end if;
    select e.stage into v_stage from public.employees e where e.organization_id = p_org and e.id = it.employee_id;
    v_email := private.employee_mail(p_org, it.employee_id, v_stage = 'exited');
    if v_email is null then
      update public.payslip_batch_items set status = 'failed', error_code = 'no_email' where id = it.id;
      v_failed := v_failed + 1;
      continue;
    end if;
    begin
      insert into public.documents (organization_id, name, category, message, due_date, file_id, signature_required,
        created_by, batch_id)
      values (p_org, b.document_name, 'payslips', b.message, b.due_date, it.file_id, true, p_actor, p_batch)
      returning id into v_doc;
      insert into public.document_recipients (organization_id, document_id, employee_id, status, sent_on)
      values (p_org, v_doc, it.employee_id, 'pending', v_today)
      returning * into v_rec;
      v_link := private.payslip_issue_link(p_org, v_rec, x.nonce, x.hash, v_email, v_sha,
        private.payslip_link_expiry(p_org, b, true), p_actor, p_ip);
      update public.payslip_batch_items set status = 'dispatched', document_id = v_doc, recipient_id = v_rec.id,
        dispatched_at = now()
      where id = it.id;
      v_outboxes := v_outboxes || coalesce((select to_jsonb(o.id) from public.email_outbox o
        where o.idempotency_key = 'sig_request:' || v_link), '[]'::jsonb);
      v_dispatched := v_dispatched + 1;
    exception when others then
      update public.payslip_batch_items set status = 'failed', error_code = 'dispatch_failed' where id = it.id;
      v_failed := v_failed + 1;
    end;
  end loop;

  update public.payslip_batches set last_dispatch_at = now() where id = p_batch;
  if not exists (select 1 from public.payslip_batch_items i where i.batch_id = p_batch and i.status = 'ready') then
    update public.payslip_batches set status = 'sent', sent_at = now() where id = p_batch;
    select jsonb_build_object(
      'dispatched', count(*) filter (where i.status = 'dispatched'),
      'failed', count(*) filter (where i.status = 'failed'))
      into v_counts
    from public.payslip_batch_items i where i.batch_id = p_batch;
    insert into public.org_notifications (organization_id, kind, module, params)
    values (p_org, 'payslip_batch_sent', 'payslips',
      jsonb_build_object('batchId', p_batch, 'label', b.label) || v_counts);
  end if;
  perform private.write_audit(p_org, 'payslip.items_dispatched', 'payslip_batch', p_batch::text,
    jsonb_build_object('dispatched', v_dispatched, 'failed', v_failed, 'skipped', v_skipped), p_ip, p_actor);
  return jsonb_build_object('dispatched', v_dispatched, 'failed', v_failed, 'skipped', v_skipped,
    'outboxIds', v_outboxes, 'status', case when v_counts is null then 'sending' else 'sent' end);
end;
$$;

create or replace function public.start_payslip_batch_send(p_org uuid, p_batch uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  select * into b from public.payslip_batches x where x.organization_id = p_org and x.id = p_batch for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if b.status <> 'draft' then
    raise exception 'batch_not_draft' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.payslip_batch_items i where i.batch_id = p_batch and i.status = 'ready') then
    raise exception 'nothing_to_send' using errcode = 'P0001';
  end if;
  update public.payslip_batches set status = 'sending', send_started_at = now(), send_started_by = (select auth.uid())
  where id = p_batch;
  perform private.write_audit(p_org, 'payslip.batch_send_started', 'payslip_batch', p_batch::text,
    jsonb_build_object('items', (select count(*) from public.payslip_batch_items i
                                 where i.batch_id = p_batch and i.status = 'ready')), p_ip);
end;
$$;

create or replace function public.dispatch_payslip_items(p_org uuid, p_batch uuid, p_links jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  return private.payslip_dispatch(p_org, p_batch, p_links, (select auth.uid()), p_ip);
end;
$$;

-- Next items to dispatch, round robin between batches (decision 26), skipping paused batches.
-- Also fails items whose file stayed `pending` 24 h after the send started (decision 27).
create or replace function public.payslip_dispatch_queue(p_limit integer default 40)
returns table (organization_id uuid, batch_id uuid, item_id uuid)
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_limit integer := least(greatest(coalesce(p_limit, 40), 1), 40);
begin
  update public.payslip_batch_items i set status = 'failed', error_code = 'scan_timeout'
  from public.payslip_batches b, public.stored_files sf
  where b.organization_id = i.organization_id and b.id = i.batch_id and b.status = 'sending'
    and b.send_started_at < now() - interval '24 hours'
    and sf.organization_id = i.organization_id and sf.id = i.file_id and sf.scan_status = 'pending'
    and i.status = 'ready';

  return query
  with batches as (
    select b.organization_id, b.id,
           row_number() over (order by b.last_dispatch_at nulls first, b.send_started_at, b.id) as rn,
           count(*) over () as n
    from public.payslip_batches b
    where b.status = 'sending'
      -- Paused batches (send_started_by lost payslips:edit) wait for resume_payslip_batch_send
      -- instead of taking their share of the tick.
      and private.user_can_edit_payslips(b.organization_id, b.send_started_by)
  ), items as (
    select i.organization_id, i.batch_id, i.id,
           row_number() over (partition by i.batch_id order by i.created_at, i.id) as k
    from public.payslip_batch_items i
    join batches bb on bb.id = i.batch_id
    join public.stored_files sf on sf.organization_id = i.organization_id and sf.id = i.file_id
    where i.status = 'ready' and sf.scan_status <> 'pending'
  )
  select it.organization_id, it.batch_id, it.id
  from items it join batches bb on bb.id = it.batch_id
  where it.k <= ceil(v_limit::numeric / bb.n)
  order by it.k, bb.rn
  limit v_limit;
end;
$$;

-- Cron dispatch on behalf of send_started_by; paused when that user lost the permission.
create or replace function public.payslip_dispatch_items_service(p_batch uuid, p_links jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
begin
  select * into b from public.payslip_batches x where x.id = p_batch;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.user_can_edit_payslips(b.organization_id, b.send_started_by) then
    return jsonb_build_object('paused', true);
  end if;
  return private.payslip_dispatch(b.organization_id, p_batch, p_links, b.send_started_by, null);
end;
$$;

create or replace function public.resume_payslip_batch_send(p_org uuid, p_batch uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  select * into b from public.payslip_batches x where x.organization_id = p_org and x.id = p_batch for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if b.status <> 'sending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.payslip_batches set send_started_by = (select auth.uid()) where id = p_batch;
  perform private.write_audit(p_org, 'payslip.batch_send_resumed', 'payslip_batch', p_batch::text,
    jsonb_build_object('previous', b.send_started_by), p_ip);
end;
$$;

-- ---------------------------------------------------------------------------
-- Item actions
-- ---------------------------------------------------------------------------
-- Replace a dispatched payslip whose recipient is pending, declined or cancelled (decision 4).
-- Returns the new item id, or null on match_mismatch.
create or replace function public.replace_payslip_item(
  p_org uuid,
  p_item uuid,
  p_file jsonb,
  p_match jsonb,
  p_ip inet default null
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  it public.payslip_batch_items;
  b public.payslip_batches;
  v_status public.document_recipient_status;
  v_file uuid;
  v_new uuid;
  v_uid uuid := (select auth.uid());
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  select * into it from public.payslip_batch_items x where x.organization_id = p_org and x.id = p_item;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select * into b from public.payslip_batches x where x.organization_id = p_org and x.id = it.batch_id for update;
  select * into it from public.payslip_batch_items x where x.id = p_item for update;
  if b.status = 'cancelled' then
    raise exception 'batch_closed' using errcode = 'P0001';
  end if;
  if it.status <> 'dispatched' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  select r.status into v_status from public.document_recipients r
  where r.organization_id = p_org and r.id = it.recipient_id for update;
  if v_status in ('signed', 'signed_offline') then
    raise exception 'already_signed' using errcode = 'P0001';
  end if;
  if not private.payslip_precheck(p_org, b, it.employee_id, p_match, p_ip) then
    return null;
  end if;

  if v_status = 'pending' then
    update public.document_recipients set status = 'cancelled', cancelled_at = now() where id = it.recipient_id;
    perform private.sig_revoke_live(p_org, it.recipient_id, 'cancelled', v_uid, p_ip);
  else
    perform private.sig_revoke_live(p_org, it.recipient_id, 'link_revoked', v_uid, p_ip);
  end if;
  update public.payslip_batch_items set status = 'replaced' where id = it.id;
  v_file := private.register_stored_file(p_org, 'payslips', null, p_file, 'app', array['application/pdf']);
  v_new := private.payslip_insert_item(p_org, it.batch_id, it.employee_id, v_file, p_match, it.id);
  if b.status = 'sent' then
    update public.payslip_batches set status = 'sending' where id = b.id;
  end if;
  perform private.write_audit(p_org, 'payslip.item_replaced', 'payslip_batch', b.id::text,
    jsonb_build_object('itemId', it.id, 'newItemId', v_new, 'employeeId', it.employee_id,
                       'recipientStatus', v_status, 'sha256', p_file ->> 'sha256', 'method', p_match ->> 'method'), p_ip);
  return v_new;
end;
$$;

create or replace function public.retry_payslip_items(p_org uuid, p_batch uuid, p_items uuid[], p_ip inet default null)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
  v_n integer;
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  select * into b from public.payslip_batches x where x.organization_id = p_org and x.id = p_batch for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if b.status = 'cancelled' then
    raise exception 'batch_closed' using errcode = 'P0001';
  end if;
  if coalesce(cardinality(p_items), 0) not between 1 and 2000 then
    raise exception 'invalid items' using errcode = '22023';
  end if;
  update public.payslip_batch_items i set status = 'ready', error_code = null
  where i.organization_id = p_org and i.batch_id = p_batch and i.id = any (p_items) and i.status = 'failed'
    and i.error_code in ('no_email', 'employee_not_eligible', 'scan_timeout', 'dispatch_failed');
  get diagnostics v_n = row_count;
  if v_n > 0 and b.status = 'sent' then
    update public.payslip_batches set status = 'sending' where id = p_batch;
  end if;
  perform private.write_audit(p_org, 'payslip.items_retried', 'payslip_batch', p_batch::text,
    jsonb_build_object('items', v_n), p_ip);
  return v_n;
end;
$$;

-- Decision 55: a payslip signed by the wrong person. Keeps the evidence, removes it from the
-- wrong record and frees the employee for a new item.
create or replace function public.void_payslip_item(p_org uuid, p_item uuid, p_reason text, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  it public.payslip_batch_items;
  v_status public.document_recipient_status;
  v_reason text := trim(p_reason);
  v_removed integer;
  v_uid uuid := (select auth.uid());
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  if v_reason is null or length(v_reason) not between 3 and 500 then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  select * into it from public.payslip_batch_items x where x.organization_id = p_org and x.id = p_item for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select r.status into v_status from public.document_recipients r
  where r.organization_id = p_org and r.id = it.recipient_id;
  if it.status <> 'dispatched' or v_status not in ('signed', 'signed_offline') then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  delete from public.employee_files ef
  where ef.organization_id = p_org and ef.document_recipient_id = it.recipient_id
    and ef.source in ('signature', 'signature_evidence', 'signature_offline');
  get diagnostics v_removed = row_count;
  perform private.sig_revoke_live(p_org, it.recipient_id, 'link_revoked', v_uid, p_ip);
  update public.payslip_batch_items set status = 'voided', voided_at = now(), voided_by = v_uid, void_reason = v_reason
  where id = it.id;
  perform private.write_audit(p_org, 'payslip.item_voided', 'payslip_batch', it.batch_id::text,
    jsonb_build_object('itemId', it.id, 'employeeId', it.employee_id, 'reason', v_reason,
                       'recordFilesRemoved', v_removed), p_ip);
end;
$$;

create or replace function public.cancel_payslip_batch(p_org uuid, p_batch uuid, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
  it record;
  v_paths jsonb := '[]'::jsonb;
  v_path text;
  v_cancelled integer := 0;
  v_viewed integer := 0;
  v_uid uuid := (select auth.uid());
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  select * into b from public.payslip_batches x where x.organization_id = p_org and x.id = p_batch for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if b.status = 'cancelled' then
    raise exception 'batch_closed' using errcode = 'P0001';
  end if;
  for it in select i.id, i.status, i.file_id, i.recipient_id from public.payslip_batch_items i
            where i.batch_id = p_batch for update loop
    if it.status in ('ready', 'failed') then
      delete from public.payslip_batch_items where id = it.id;
      v_path := private.payslip_drop_file(p_org, it.file_id);
      if v_path is not null then
        v_paths := v_paths || to_jsonb(v_path);
      end if;
    elsif it.status = 'dispatched' and exists (
      select 1 from public.document_recipients r where r.id = it.recipient_id and r.status = 'pending') then
      if exists (select 1 from public.signature_links l
                 where l.recipient_id = it.recipient_id and l.viewed_at is not null) then
        v_viewed := v_viewed + 1;
      end if;
      update public.document_recipients set status = 'cancelled', cancelled_at = now() where id = it.recipient_id;
      perform private.sig_revoke_live(p_org, it.recipient_id, 'cancelled', v_uid, p_ip);
      v_cancelled := v_cancelled + 1;
    end if;
  end loop;
  update public.payslip_batches set status = 'cancelled', cancelled_at = now(), cancelled_by = v_uid where id = p_batch;
  perform private.write_audit(p_org, 'payslip.batch_cancelled', 'payslip_batch', p_batch::text,
    jsonb_build_object('from', b.status, 'cancelled', v_cancelled, 'viewed', v_viewed,
                       'removedFiles', jsonb_array_length(v_paths)), p_ip);
  return jsonb_build_object('objectPaths', v_paths, 'cancelled', v_cancelled, 'viewedCount', v_viewed);
end;
$$;

-- Bulk reminders (decision 41): same per-recipient limits as remind_document.
create or replace function public.remind_payslip_recipients(p_org uuid, p_batch uuid, p_recipients uuid[], p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r record;
  v_now timestamptz := now();
  v_bucket text;
  v_outbox uuid;
  v_reminded integer := 0;
  v_limited integer := 0;
  v_skipped integer := 0;
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  if coalesce(cardinality(p_recipients), 0) not between 1 and 500 then
    raise exception 'invalid recipients' using errcode = '22023';
  end if;
  if not exists (select 1 from public.payslip_batches b
                 where b.organization_id = p_org and b.id = p_batch and b.status <> 'cancelled') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  for r in
    select dr.id, dr.employee_id, dr.document_id, l.id as link_id, l.signer_email
    from unnest(p_recipients) as q (rid)
    join public.payslip_batch_items i on i.organization_id = p_org and i.batch_id = p_batch and i.recipient_id = q.rid
      and i.status = 'dispatched'
    join public.document_recipients dr on dr.organization_id = p_org and dr.id = q.rid and dr.status = 'pending'
    left join public.signature_links l on l.organization_id = p_org and l.recipient_id = dr.id
      and l.revoked_at is null and l.expires_at > v_now
  loop
    if r.link_id is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_bucket := 'sig:remind:' || r.id;
    if not private.rate_limit_peek(v_bucket || ':h', 1, 3600) or not private.rate_limit_peek(v_bucket || ':d', 3, 86400) then
      v_limited := v_limited + 1;
      continue;
    end if;
    begin
      v_outbox := private.email_enqueue(p_org, 'signature_reminder', 'signature_reminder', null, 'employee',
        r.employee_id, r.signer_email::text,
        jsonb_build_object('documentId', r.document_id, 'recipientId', r.id, 'payslip', true),
        'signature_links', r.link_id, 'signature',
        'sig_remind:' || r.id || ':' || floor(extract(epoch from v_now))::bigint, true);
    exception when sqlstate 'P0001' then
      v_limited := v_limited + 1;
      continue;
    end;
    perform private.rate_limit_hit(v_bucket || ':h', 1, 3600);
    perform private.rate_limit_hit(v_bucket || ':d', 3, 86400);
    update public.document_recipients set reminded_at = v_now where id = r.id;
    perform private.sig_event(p_org, r.id, r.link_id, 'reminded', p_ip, null, (select auth.uid()),
      jsonb_build_object('outboxId', v_outbox));
    v_reminded := v_reminded + 1;
  end loop;
  v_skipped := cardinality(p_recipients) - v_reminded - v_limited;
  perform private.write_audit(p_org, 'payslip.reminded', 'payslip_batch', p_batch::text,
    jsonb_build_object('reminded', v_reminded, 'rateLimited', v_limited), p_ip);
  return jsonb_build_object('reminded', v_reminded, 'rateLimited', v_limited, 'skipped', v_skipped);
end;
$$;

-- Bulk reissue (decision 41): [{recipientId, tokenNonce, tokenHash}] <= 200, link_days from
-- now, never clamped to the due date (decision 28).
create or replace function public.reissue_payslip_links(p_org uuid, p_batch uuid, p_links jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  b public.payslip_batches;
  x record;
  v_rec public.document_recipients;
  v_sha text;
  v_email text;
  v_bucket text;
  v_issued integer := 0;
  v_limited integer := 0;
  v_skipped integer := 0;
  v_uid uuid := (select auth.uid());
begin
  perform private.require_access(p_org, array['payslips']::public.app_module[], 'edit');
  if not private.payslip_links_valid(p_links, 200)
     or exists (select 1 from jsonb_array_elements(p_links) l where not (l ? 'recipientId')) then
    raise exception 'invalid links' using errcode = '22023';
  end if;
  select * into b from public.payslip_batches pb where pb.organization_id = p_org and pb.id = p_batch;
  if not found or b.status = 'cancelled' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  for x in select (l ->> 'recipientId')::uuid as rid, l ->> 'tokenNonce' as nonce, l ->> 'tokenHash' as hash
           from jsonb_array_elements(p_links) l
  loop
    select dr.* into v_rec from public.document_recipients dr
    join public.payslip_batch_items i on i.organization_id = dr.organization_id and i.recipient_id = dr.id
      and i.batch_id = p_batch and i.status = 'dispatched'
    where dr.organization_id = p_org and dr.id = x.rid and dr.status = 'pending'
    for update of dr;
    if not found then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    v_bucket := 'sig:issue:' || x.rid;
    if not private.rate_limit_peek(v_bucket, 5, 86400) then
      v_limited := v_limited + 1;
      continue;
    end if;
    v_email := private.employee_mail(p_org, v_rec.employee_id,
      exists (select 1 from public.employees e where e.organization_id = p_org and e.id = v_rec.employee_id
              and e.stage = 'exited'));
    if v_email is null then
      v_skipped := v_skipped + 1;
      continue;
    end if;
    select sf.sha256 into v_sha from public.documents d
    join public.stored_files sf on sf.organization_id = d.organization_id and sf.id = d.file_id
    where d.organization_id = p_org and d.id = v_rec.document_id;
    perform private.sig_revoke_live(p_org, x.rid, 'link_revoked', v_uid, p_ip);
    perform private.payslip_issue_link(p_org, v_rec, x.nonce, x.hash, v_email, v_sha,
      private.payslip_link_expiry(p_org, b, false), v_uid, p_ip);
    perform private.rate_limit_hit(v_bucket, 5, 86400);
    v_issued := v_issued + 1;
  end loop;
  perform private.write_audit(p_org, 'payslip.links_reissued', 'payslip_batch', p_batch::text,
    jsonb_build_object('issued', v_issued, 'rateLimited', v_limited), p_ip);
  return jsonb_build_object('issued', v_issued, 'rateLimited', v_limited, 'skipped', v_skipped);
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
revoke all on function
  private.recipient_module(uuid, uuid),
  private.user_can_edit_payslips(uuid, uuid),
  private.payslip_issue_link(uuid, public.document_recipients, text, text, text, text, timestamptz, uuid, inet),
  private.payslip_of_recipient(uuid, uuid),
  private.sig_revoke_live(uuid, uuid, public.signature_event_type, uuid, inet),
  private.payslip_links_valid(jsonb, integer),
  private.payslip_link_expiry(uuid, public.payslip_batches, boolean),
  private.payslip_dispatch(uuid, uuid, jsonb, uuid, inet)
  from public, anon, authenticated;
-- Used by policies evaluated as the caller.
grant execute on function private.recipient_module(uuid, uuid) to authenticated, service_role;

revoke all on function
  public.start_payslip_batch_send(uuid, uuid, inet),
  public.dispatch_payslip_items(uuid, uuid, jsonb, inet),
  public.resume_payslip_batch_send(uuid, uuid, inet),
  public.replace_payslip_item(uuid, uuid, jsonb, jsonb, inet),
  public.retry_payslip_items(uuid, uuid, uuid[], inet),
  public.void_payslip_item(uuid, uuid, text, inet),
  public.cancel_payslip_batch(uuid, uuid, inet),
  public.remind_payslip_recipients(uuid, uuid, uuid[], inet),
  public.reissue_payslip_links(uuid, uuid, jsonb, inet)
  from public, anon;
grant execute on function
  public.start_payslip_batch_send(uuid, uuid, inet),
  public.dispatch_payslip_items(uuid, uuid, jsonb, inet),
  public.resume_payslip_batch_send(uuid, uuid, inet),
  public.replace_payslip_item(uuid, uuid, jsonb, jsonb, inet),
  public.retry_payslip_items(uuid, uuid, uuid[], inet),
  public.void_payslip_item(uuid, uuid, text, inet),
  public.cancel_payslip_batch(uuid, uuid, inet),
  public.remind_payslip_recipients(uuid, uuid, uuid[], inet),
  public.reissue_payslip_links(uuid, uuid, jsonb, inet)
  to authenticated, service_role;

revoke all on function
  public.payslip_dispatch_queue(integer),
  public.payslip_dispatch_items_service(uuid, jsonb)
  from public, anon, authenticated;
grant execute on function
  public.payslip_dispatch_queue(integer),
  public.payslip_dispatch_items_service(uuid, jsonb)
  to service_role;

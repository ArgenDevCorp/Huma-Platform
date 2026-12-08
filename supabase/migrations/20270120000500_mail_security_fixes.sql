-- MAIL security fixes.
--
-- 1. organizations.email_sandbox / email_sandbox_allowlist (medium): `authenticated` had
--    table-level SELECT on organizations and organizations_select only checks membership, so any
--    member or leader could read the sandbox flag and the allowlist (personal addresses) through
--    PostgREST, bypassing the owner/admin-only get_email_sandbox. The table-level grant is
--    replaced by a column-level one over every other column; only the security definer RPCs
--    (get_email_sandbox, set_email_sandbox, email_sandbox_policy) read the two columns.
--    A new organizations column is NOT readable by authenticated until it is granted
--    (`grant select (col) on public.organizations to authenticated`); the pgTAP test
--    mail_security_fixes asserts that the only non-readable columns are these two.
-- 2. Daily caps (low): email_enqueue checked the per-org / per-recipient counts and inserted
--    without a lock, so concurrent enqueues overshot the caps. The quota check now runs under a
--    per-org transaction advisory lock, also taken by create_portal_invitations before it reads
--    portal_invite_capacity (the reserve of 100 for automatic mails).
-- 3. Audit (low): get_email_sandbox_copy writes email_outbox.sandbox_copy_viewed when it returns a
--    copy (now volatile), and set_email_sandbox records the allowlist entries added and removed
--    (domains in clear, exact addresses masked).
--
-- Functions redefined from their current definitions (email.sql, employee_portal.sql,
-- org_email_sandbox.sql; no later migration redefines them).

-- ---------------------------------------------------------------------------
-- 1. Column-level SELECT on organizations
-- ---------------------------------------------------------------------------
revoke select on public.organizations from authenticated;
do $$
declare
  v_cols text;
begin
  select string_agg(quote_ident(a.attname), ', ' order by a.attnum) into v_cols
  from pg_attribute a
  where a.attrelid = 'public.organizations'::regclass and a.attnum > 0 and not a.attisdropped
    and a.attname not in ('email_sandbox', 'email_sandbox_allowlist');
  execute format('grant select (%s) on public.organizations to authenticated', v_cols);
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Per-organization quota lock
-- ---------------------------------------------------------------------------
create or replace function private.email_quota_lock(p_org uuid)
returns void
language sql volatile set search_path = ''
as $$
  select pg_advisory_xact_lock(hashtextextended('email_quota:' || p_org::text, 0));
$$;

create or replace function private.email_enqueue(
  p_org uuid,
  p_kind public.email_kind,
  p_template_key text,
  p_template_id uuid,
  p_recipient_type public.email_recipient_type,
  p_recipient_id uuid,
  p_to text,
  p_params jsonb,
  p_link_table text,
  p_link_id uuid,
  p_link_purpose text,
  p_idempotency_key text,
  p_enforce_quota boolean
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_to text := private.email_normalize(p_to);
  v_status public.email_status := 'queued'::public.email_status;
  v_error text;
  v_day timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
begin
  if p_idempotency_key is null then
    raise exception 'idempotency key required' using errcode = '22023';
  end if;
  select o.id into v_id from public.email_outbox o where o.idempotency_key = p_idempotency_key;
  if v_id is not null then
    return v_id;
  end if;

  if v_to is null then
    v_status := 'failed';
    v_error := 'no_address';
  elsif exists (select 1 from public.email_suppressions s where s.address = v_to::extensions.citext) then
    v_status := 'suppressed';
    v_error := 'suppressed_address';
  elsif private.email_reserved(v_to) then
    v_status := 'suppressed_env';
    v_error := 'reserved_domain';
  end if;

  if coalesce(p_enforce_quota, false) and v_status = 'queued' and p_org is not null then
    -- One quota check at a time per organization (held until commit): without it, concurrent
    -- enqueues all see the same count and overshoot both caps.
    perform private.email_quota_lock(p_org);
    if (select count(*) from public.email_outbox o
        where o.organization_id = p_org and o.created_at >= v_day
          and o.status in ('queued', 'sending', 'sent', 'failed')) >= private.email_daily_cap(p_org)
       or (select count(*) from public.email_outbox o
           where o.organization_id = p_org and o.created_at >= v_day
             and o.status in ('queued', 'sending', 'sent', 'failed')
             -- by address (an invitee gets a new id per invitation) or by person
             and (o.to_address = v_to::extensions.citext
                  or (p_recipient_id is not null and o.recipient_type = p_recipient_type
                      and o.recipient_id = p_recipient_id))) >= 20 then
      raise exception 'email_quota_exceeded' using errcode = 'P0001';
    end if;
  end if;

  insert into public.email_outbox (organization_id, kind, template_key, template_id, recipient_type,
    recipient_id, to_address, params, link_table, link_id, link_purpose, status, last_error_code,
    idempotency_key, created_by, created_at)
  values (p_org, p_kind, p_template_key, p_template_id, p_recipient_type, p_recipient_id, v_to,
    coalesce(p_params, '{}'::jsonb), p_link_table, p_link_id, p_link_purpose, v_status, v_error,
    p_idempotency_key, (select auth.uid()), clock_timestamp())
  on conflict (idempotency_key) do nothing
  returning id into v_id;
  if v_id is null then
    select o.id into v_id from public.email_outbox o where o.idempotency_key = p_idempotency_key;
  end if;
  return v_id;
end;
$$;


create or replace function public.create_portal_invitations(p_org uuid, p_items jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_item jsonb;
  v_emp public.employees;
  v_email text;
  v_personal text;
  v_hash text;
  v_nonce text;
  v_id uuid;
  v_prev uuid;
  v_out jsonb := '[]'::jsonb;
  v_n integer;
  v_capacity integer;
  v_seen uuid[] := '{}'::uuid[];
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'invalid items' using errcode = '22023';
  end if;
  v_n := jsonb_array_length(p_items);
  if v_n < 1 or v_n > 200 then
    raise exception 'invalid items' using errcode = '22023';
  end if;
  -- Before creating anything: the whole batch must fit in today's quota minus the reserve.
  -- Under the org quota lock, so two concurrent batches cannot both take the same capacity.
  perform private.email_quota_lock(p_org);
  v_capacity := private.portal_invite_capacity(p_org);
  if v_n > v_capacity then
    return jsonb_build_object('status', 'email_quota_exceeded', 'available', v_capacity);
  end if;

  for v_item in select * from jsonb_array_elements(p_items) loop
    if not private.is_uuid(v_item ->> 'employeeId') then
      raise exception 'invalid employee' using errcode = '22023';
    end if;
    v_hash := v_item ->> 'tokenHash';
    v_nonce := v_item ->> 'tokenNonce';
    if v_hash is null or v_hash !~ '^[0-9a-f]{64}$' or v_nonce is null or v_nonce !~ '^[A-Za-z0-9_-]{22}$' then
      raise exception 'invalid token' using errcode = '22023';
    end if;
    v_emp := private.lock_employee(p_org, (v_item ->> 'employeeId')::uuid);
    if v_emp.id = any (v_seen) then
      raise exception 'duplicate employee' using errcode = '22023';
    end if;
    v_seen := v_seen || v_emp.id;
    if v_emp.stage = 'exited' then
      raise exception 'employee_exited' using errcode = 'P0001';
    end if;
    if exists (select 1 from public.employee_accounts a where a.organization_id = p_org
               and a.employee_id = v_emp.id and a.revoked_at is null) then
      raise exception 'account_exists' using errcode = 'P0001';
    end if;
    -- Decision 2: only one of the record's addresses (work or personal).
    v_email := private.email_normalize(v_item ->> 'email');
    select p.personal_email::text into v_personal from public.employee_personal p
    where p.organization_id = p_org and p.employee_id = v_emp.id;
    if v_email is null or not (v_email = lower(coalesce(v_emp.work_email::text, ''))
                               or v_email = lower(coalesce(v_personal, ''))) then
      raise exception 'email_not_in_record' using errcode = 'P0001';
    end if;

    update public.portal_invitations i set revoked_at = now()
    where i.organization_id = p_org and i.employee_id = v_emp.id and i.accepted_at is null and i.revoked_at is null
    returning i.id into v_prev;

    insert into public.portal_invitations (organization_id, employee_id, email, token_nonce, token_hash,
      expires_at, invited_by)
    values (p_org, v_emp.id, v_email, v_nonce, v_hash, now() + interval '14 days', (select auth.uid()))
    returning id into v_id;

    perform private.email_enqueue(p_org, 'portal_invitation', 'portal_invitation', null, 'employee', v_emp.id,
      v_email, jsonb_build_object('invitationId', v_id), 'portal_invitations', v_id, 'portal_invite',
      'portal:invite:' || v_id || ':1', true);
    perform private.write_audit(p_org, 'portal_invitation.created', 'portal_invitation', v_id::text,
      jsonb_build_object('employeeId', v_emp.id, 'previousInvitationId', v_prev,
        'address', case when v_email = lower(coalesce(v_emp.work_email::text, '')) then 'work' else 'personal' end),
      p_ip);
    v_out := v_out || jsonb_build_object('employeeId', v_emp.id, 'invitationId', v_id, 'status', 'sent');
  end loop;
  return jsonb_build_object('status', 'ok', 'items', v_out);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Audit of the sandbox
-- ---------------------------------------------------------------------------
-- Allowlist entries for the audit log: `*@domain` in clear, `user@domain` as `u***@domain`.
create or replace function private.email_sandbox_audit_entries(p_list text[])
returns jsonb
language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_agg(
    case when left(e, 2) = '*@' then e
         else left(split_part(e, '@', 1), 1) || '***@' || split_part(e, '@', 2) end
    order by e), '[]'::jsonb)
  from unnest(coalesce(p_list, '{}'::text[])) e;
$$;

create or replace function public.set_email_sandbox(
  p_org uuid,
  p_enabled boolean,
  p_allowlist text[],
  p_ip inet default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_old record;
  v_list text[];
  v_added text[];
  v_removed text[];
begin
  if p_org is null or not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_enabled is null then
    raise exception 'invalid' using errcode = '22023';
  end if;
  v_list := private.email_sandbox_normalize_allowlist(p_allowlist);
  select o.email_sandbox, o.email_sandbox_allowlist into v_old
  from public.organizations o where o.id = p_org for update;
  if not found then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  v_added := array(select e from unnest(v_list) e where not e = any (v_old.email_sandbox_allowlist));
  v_removed := array(select e from unnest(v_old.email_sandbox_allowlist) e where not e = any (v_list));
  update public.organizations
  set email_sandbox = p_enabled, email_sandbox_allowlist = v_list
  where id = p_org;
  -- Which entries widened or narrowed real delivery: domains in clear, exact addresses masked
  -- (the audit log is immutable and outlives the setting).
  perform private.write_audit(p_org, 'organization.email_sandbox_updated', 'organization', p_org::text,
    jsonb_build_object('enabled', p_enabled, 'was_enabled', v_old.email_sandbox,
      'allowlist_count', cardinality(v_list),
      'allowlist_added', private.email_sandbox_audit_entries(v_added),
      'allowlist_removed', private.email_sandbox_audit_entries(v_removed)), p_ip);
  return jsonb_build_object('enabled', p_enabled, 'allowlist', to_jsonb(v_list));
end;
$$;

create or replace function public.get_email_sandbox_copy(p_org uuid, p_id uuid)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v jsonb;
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object('subject', o.sandbox_subject, 'text', o.sandbox_text)
    into v
  from public.email_outbox o
  where o.organization_id = p_org and o.id = p_id and o.last_error_code = 'org_sandbox'
    and o.sandbox_text is not null;
  -- Reading a rendered copy (names, dates, comments) is audited like other personal-data reads.
  if v is not null then
    perform private.write_audit(p_org, 'email_outbox.sandbox_copy_viewed', 'email_outbox', p_id::text,
      '{}'::jsonb, null);
  end if;
  return v;
end;
$$;

revoke all on function
  private.email_quota_lock(uuid),
  private.email_sandbox_audit_entries(text[])
  from public, anon, authenticated, service_role;

-- B10 part B, task B3: service RPCs for the maintenance scripts of docs/B10-ENCRYPTION.md §4.3
-- and §7 (admin:encrypt-sensitive, admin:rotate-org-key, admin:rewrap-org-keys).
-- All of them are executable by service_role only: the scripts run with the secret key and the
-- keys never reach Postgres unwrapped. Every value write is a compare-and-swap against what the
-- script read, so a concurrent Worker write is never overwritten, and reruns are idempotent.
-- Audit entries carry field names only, never values.

-- ---------------------------------------------------------------------------
-- employee_sensitive: replace values with envelopes (encrypt legacy plaintext, re-encrypt with a
-- new DEK version, or recompute the blind index with a new IK)
-- ---------------------------------------------------------------------------
create or replace function public.reseal_sensitive_row(
  p_org uuid,
  p_employee uuid,
  p_expected jsonb,
  p_values jsonb,
  p_reason text
)
returns text[]
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_row public.employee_sensitive;
  v_key text;
  v_value jsonb;
  v_cols jsonb := '{}'::jsonb;
  v_fields text[] := '{}'::text[];
  v_new public.employee_sensitive;
begin
  if p_reason is null or p_reason not in ('encrypted', 'rotated', 'reindexed') then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  if jsonb_typeof(p_values) is distinct from 'object' or jsonb_typeof(p_expected) is distinct from 'object' then
    raise exception 'invalid patch' using errcode = '22023';
  end if;
  for v_key, v_value in select * from jsonb_each(p_values) loop
    if v_key = 'document_hmac' then
      if jsonb_typeof(v_value) <> 'string' or (v_value #>> '{}') !~ '^[0-9a-f]{64}$' then
        raise exception 'invalid document_hmac' using errcode = '22023';
      end if;
    elsif v_key = any (private.encrypted_sensitive_columns()) then
      if jsonb_typeof(v_value) <> 'string'
         or (v_value #>> '{}') !~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$' then
        raise exception 'values must be envelopes' using errcode = '22023';
      end if;
    else
      raise exception 'column not allowed' using errcode = '22023';
    end if;
  end loop;
  if (p_values ? 'document_number') <> (p_values ? 'document_hmac') then
    raise exception 'document_number and document_hmac go together' using errcode = '22023';
  end if;

  select * into v_row from public.employee_sensitive es
  where es.organization_id = p_org and es.employee_id = p_employee
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  -- Compare-and-swap per column: only what still holds the value the script read.
  for v_key in select k from jsonb_object_keys(p_values) as k where k <> 'document_hmac' order by k loop
    if (to_jsonb(v_row) ->> v_key) is not distinct from (p_expected ->> v_key) then
      v_cols := v_cols || jsonb_build_object(v_key, p_values -> v_key);
      v_fields := v_fields || v_key;
      if v_key = 'document_number' then
        v_cols := v_cols || jsonb_build_object('document_hmac', p_values -> 'document_hmac');
      end if;
    end if;
  end loop;
  if cardinality(v_fields) = 0 then
    return v_fields;
  end if;

  v_new := jsonb_populate_record(v_row, v_cols);
  update public.employee_sensitive set
    document_number = v_new.document_number, document_hmac = v_new.document_hmac,
    cuil = v_new.cuil, tax_id = v_new.tax_id, bank_account = v_new.bank_account,
    bank_alias = v_new.bank_alias, emergency_contacts = v_new.emergency_contacts
  where employee_id = p_employee and organization_id = p_org;

  perform private.write_audit(p_org, 'employee_sensitive.' || p_reason, 'employee', p_employee::text,
    jsonb_build_object('fields', to_jsonb(v_fields)), null);
  return v_fields;
end;
$$;

-- ---------------------------------------------------------------------------
-- employee_drafts: same for the encrypted payload keys (docNumber, cuil, emergency)
-- ---------------------------------------------------------------------------
create or replace function public.reseal_draft(
  p_org uuid,
  p_draft uuid,
  p_expected jsonb,
  p_values jsonb,
  p_reason text
)
returns text[]
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_payload jsonb;
  v_key text;
  v_value jsonb;
  v_fields text[] := '{}'::text[];
begin
  if p_reason is null or p_reason not in ('encrypted', 'rotated') then
    raise exception 'invalid reason' using errcode = '22023';
  end if;
  if jsonb_typeof(p_values) is distinct from 'object' or jsonb_typeof(p_expected) is distinct from 'object' then
    raise exception 'invalid patch' using errcode = '22023';
  end if;
  for v_key, v_value in select * from jsonb_each(p_values) loop
    if v_key not in ('docNumber', 'cuil', 'emergency') then
      raise exception 'key not allowed' using errcode = '22023';
    end if;
    if jsonb_typeof(v_value) <> 'string'
       or (v_value #>> '{}') !~ '^v1\.[1-9][0-9]{0,8}\.[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{22,}$' then
      raise exception 'values must be envelopes' using errcode = '22023';
    end if;
  end loop;

  select d.payload into v_payload from public.employee_drafts d
  where d.organization_id = p_org and d.id = p_draft
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  for v_key in select k from jsonb_object_keys(p_values) as k order by k loop
    if (v_payload -> v_key) is not distinct from (p_expected -> v_key) then
      v_payload := v_payload || jsonb_build_object(v_key, p_values -> v_key);
      v_fields := v_fields || v_key;
    end if;
  end loop;
  if cardinality(v_fields) = 0 then
    return v_fields;
  end if;

  -- updated_at is left alone: this is not an edit by the draft's author.
  update public.employee_drafts set payload = v_payload
  where id = p_draft and organization_id = p_org;

  perform private.write_audit(p_org, 'employee_draft.' || p_reason, 'employee_draft', p_draft::text,
    jsonb_build_object('fields', to_jsonb(v_fields)), null);
  return v_fields;
end;
$$;

-- ---------------------------------------------------------------------------
-- org_keys maintenance (§4.3)
-- ---------------------------------------------------------------------------

-- Starts a rotation: the active version p_from_version becomes retired and p_from_version + 1
-- (wrapped by the script) becomes active, in one transaction. Fails if the active version is not
-- p_from_version (another rotation won) so a key is never orphaned.
create or replace function public.rotate_org_key(
  p_org uuid,
  p_purpose public.org_key_purpose,
  p_from_version integer,
  p_wrapped text,
  p_kek_id text
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_active integer;
begin
  select k.version into v_active from public.org_keys k
  where k.organization_id = p_org and k.purpose = p_purpose and k.status = 'active'
  for update;
  if not found or v_active <> p_from_version then
    raise exception 'stale_key_version' using errcode = '40001';
  end if;
  update public.org_keys set status = 'retired', retired_at = now()
  where organization_id = p_org and purpose = p_purpose and version = v_active;
  insert into public.org_keys (organization_id, purpose, version, kek_id, wrapped_key)
  values (p_org, p_purpose, v_active + 1, p_kek_id, p_wrapped);
  perform private.write_audit(p_org, 'org_keys.rotated', 'organization', p_org::text,
    jsonb_build_object('purpose', p_purpose, 'version', v_active + 1, 'kekId', p_kek_id), null);
  return v_active + 1;
end;
$$;

-- Re-wraps one key with a new master key (KEK rotation): only if it is still wrapped by
-- p_old_kek_id. The key itself (and so every envelope) does not change.
create or replace function public.rewrap_org_key(
  p_org uuid,
  p_purpose public.org_key_purpose,
  p_version integer,
  p_old_kek_id text,
  p_wrapped text,
  p_kek_id text
)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.org_keys set wrapped_key = p_wrapped, kek_id = p_kek_id
  where organization_id = p_org and purpose = p_purpose and version = p_version
    and kek_id = p_old_kek_id;
  if not found then
    return false;
  end if;
  perform private.write_audit(p_org, 'org_keys.rewrapped', 'organization', p_org::text,
    jsonb_build_object('purpose', p_purpose, 'version', p_version, 'kekId', p_kek_id), null);
  return true;
end;
$$;

-- Deletes a retired key once nothing uses it. For a DEK the database checks that no envelope
-- of that version is left; for an IK the script recomputed every blind index first (an HMAC
-- does not say which key made it).
create or replace function public.delete_retired_org_key(
  p_org uuid,
  p_purpose public.org_key_purpose,
  p_version integer
)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_prefix text := 'v1.' || p_version || '.';
begin
  perform 1 from public.org_keys k
  where k.organization_id = p_org and k.purpose = p_purpose and k.version = p_version
    and k.status = 'retired'
  for update;
  if not found then
    return false;
  end if;
  if p_purpose = 'data' and (
    exists (
      select 1 from public.employee_sensitive es
      where es.organization_id = p_org and (
        starts_with(es.document_number, v_prefix) or starts_with(es.cuil, v_prefix)
        or starts_with(es.tax_id, v_prefix) or starts_with(es.bank_account, v_prefix)
        or starts_with(es.bank_alias, v_prefix) or starts_with(es.emergency_contacts, v_prefix)))
    or exists (
      select 1 from public.employee_drafts d
      where d.organization_id = p_org and (
        starts_with(d.payload ->> 'docNumber', v_prefix) or starts_with(d.payload ->> 'cuil', v_prefix)
        or starts_with(d.payload ->> 'emergency', v_prefix)))) then
    raise exception 'key_in_use' using errcode = '55006';
  end if;
  delete from public.org_keys
  where organization_id = p_org and purpose = p_purpose and version = p_version;
  perform private.write_audit(p_org, 'org_keys.deleted', 'organization', p_org::text,
    jsonb_build_object('purpose', p_purpose, 'version', p_version), null);
  return true;
end;
$$;

revoke all on function public.reseal_sensitive_row(uuid, uuid, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.reseal_sensitive_row(uuid, uuid, jsonb, jsonb, text) to service_role;
revoke all on function public.reseal_draft(uuid, uuid, jsonb, jsonb, text) from public, anon, authenticated;
grant execute on function public.reseal_draft(uuid, uuid, jsonb, jsonb, text) to service_role;
revoke all on function public.rotate_org_key(uuid, public.org_key_purpose, integer, text, text) from public, anon, authenticated;
grant execute on function public.rotate_org_key(uuid, public.org_key_purpose, integer, text, text) to service_role;
revoke all on function public.rewrap_org_key(uuid, public.org_key_purpose, integer, text, text, text) from public, anon, authenticated;
grant execute on function public.rewrap_org_key(uuid, public.org_key_purpose, integer, text, text, text) to service_role;
revoke all on function public.delete_retired_org_key(uuid, public.org_key_purpose, integer) from public, anon, authenticated;
grant execute on function public.delete_retired_org_key(uuid, public.org_key_purpose, integer) to service_role;

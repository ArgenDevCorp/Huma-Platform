-- B10 part B, task B4: delete an organization at the end of the contract
-- (docs/plan/B10-seguridad-y-lanzamiento.md, part B decision 5; script `admin:delete-org`).
--
-- One service-role-only function deletes the organization and everything that hangs from it
-- (FK cascade), purges its audit_log rows and writes a deletion record that stays outside the
-- deleted organization (an audit_log row with organization_id null, ids and counts only), all
-- in one transaction. Storage objects are removed by the script through the Storage API, after
-- this function succeeds. Also a service-role-only reader for the mail tables, which are closed
-- to service_role (public.org_export_email_rows, used by `admin:export-org`).

-- ---------------------------------------------------------------------------
-- audit_log: still append-only, except rows of an organization that no longer exists
-- ---------------------------------------------------------------------------
-- Same state-based approach as private.lifecycle_events_immutable: the exception depends only
-- on database state (the row's organization is gone), never on anything a caller can set.
-- Nobody but the table owner can delete anyway (delete is revoked from every API role), so in
-- practice only public.delete_organization below uses it. Truncate stays blocked.
create or replace function private.audit_log_immutable()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if tg_op = 'DELETE'
     and old.organization_id is not null
     and not exists (select 1 from public.organizations o where o.id = old.organization_id) then
    return old;
  end if;
  raise exception 'audit_log is append-only' using errcode = '42501';
end;
$$;

-- ---------------------------------------------------------------------------
-- Rows per organization-scoped table (dry run and deletion record)
-- ---------------------------------------------------------------------------
-- Every base table in public/private with an organization_id column, read from the catalog so
-- a new table is counted (and checked after the delete) without touching this function.
create or replace function private.org_row_counts(p_organization_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  r record;
  v_count bigint;
  v_out jsonb := '{}'::jsonb;
begin
  for r in
    select c.table_schema, c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name
    where c.table_schema in ('public', 'private') and c.column_name = 'organization_id'
      and t.table_type = 'BASE TABLE'
    order by c.table_schema, c.table_name
  loop
    execute format('select count(*) from %I.%I where organization_id = $1', r.table_schema, r.table_name)
      into v_count using p_organization_id;
    if v_count > 0 then
      v_out := v_out || jsonb_build_object(r.table_schema || '.' || r.table_name, v_count);
    end if;
  end loop;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- public.org_deletion_preview / public.delete_organization (service_role only)
-- ---------------------------------------------------------------------------
create or replace function public.org_deletion_preview(p_organization_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not exists (select 1 from public.organizations o where o.id = p_organization_id) then
    raise exception 'organization not found' using errcode = 'P0002';
  end if;
  return private.org_row_counts(p_organization_id);
end;
$$;

-- p_slug is the second confirmation: it must match the organization's slug.
-- p_operator: short label of who ran it (no e-mail). p_reason: short code, e.g. contract_end.
-- p_storage_objects_deleted: objects the script listed under <org>/ and removes right after.
create or replace function public.delete_organization(
  p_organization_id uuid,
  p_slug text,
  p_operator text,
  p_reason text,
  p_storage_objects_deleted integer
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_slug text;
  v_counts jsonb;
  v_audit bigint;
  v_left jsonb;
  v_orphans jsonb;
begin
  if p_operator is null or p_operator !~ '^[A-Za-z0-9._-]{1,40}$' then
    raise exception 'invalid operator label' using errcode = '22023';
  end if;
  if p_reason is null or p_reason !~ '^[a-z0-9_]{1,40}$' then
    raise exception 'invalid reason code' using errcode = '22023';
  end if;
  if p_storage_objects_deleted is null or p_storage_objects_deleted < 0 then
    raise exception 'invalid storage count' using errcode = '22023';
  end if;

  select o.slug into v_slug from public.organizations o where o.id = p_organization_id for update;
  if not found then
    raise exception 'organization not found' using errcode = 'P0002';
  end if;
  if v_slug is distinct from p_slug then
    raise exception 'slug does not match' using errcode = '22023';
  end if;

  v_counts := private.org_row_counts(p_organization_id);
  -- Members with no other organization: the script may delete those accounts (opt-in), also on
  -- a rerun, so their ids go into the deletion record.
  select coalesce(jsonb_agg(distinct m.user_id order by m.user_id), '[]'::jsonb) into v_orphans
  from public.memberships m
  where m.organization_id = p_organization_id
    and not exists (select 1 from public.memberships o
                    where o.user_id = m.user_id and o.organization_id <> p_organization_id);

  delete from public.organizations o where o.id = p_organization_id;
  delete from public.audit_log a where a.organization_id = p_organization_id;
  get diagnostics v_audit = row_count;

  -- Nothing of the organization may survive (a table without the cascade would show here).
  v_left := private.org_row_counts(p_organization_id);
  if v_left <> '{}'::jsonb then
    raise exception 'organization rows left after delete: %', v_left using errcode = 'P0001';
  end if;

  insert into public.audit_log (organization_id, actor_user_id, action, target_type, target_id, metadata)
  values (null, null, 'organization.deleted', 'organization', p_organization_id::text, jsonb_build_object(
    'operator', p_operator,
    'reason', p_reason,
    'row_counts', v_counts - 'public.audit_log',
    'audit_rows_deleted', v_audit,
    'storage_objects_deleted', p_storage_objects_deleted,
    'orphan_user_ids', v_orphans
  ));

  return jsonb_build_object('row_counts', v_counts, 'audit_rows_deleted', v_audit,
    'orphan_user_ids', v_orphans);
end;
$$;

-- ---------------------------------------------------------------------------
-- public.org_export_email_rows (service_role only; admin:export-org)
-- ---------------------------------------------------------------------------
-- The mail tables are closed to service_role on purpose (B4 mail: only their RPCs touch them),
-- so the export reads them through this function: one allowlisted table, one organization,
-- one page, ordered by a stable key. Rows come back as jsonb.
create or replace function public.org_export_email_rows(
  p_organization_id uuid,
  p_table text,
  p_offset integer,
  p_limit integer
)
returns setof jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_order text;
begin
  v_order := case p_table
    when 'email_templates' then 'id'
    when 'email_automations' then 'type'
    when 'email_member_subscriptions' then 'user_id, type'
    when 'email_outbox' then 'id'
    when 'email_events' then 'id'
  end;
  if v_order is null then
    raise exception 'table not exportable here' using errcode = '22023';
  end if;
  if p_offset is null or p_offset < 0 or p_limit is null or p_limit < 1 or p_limit > 1000 then
    raise exception 'invalid page' using errcode = '22023';
  end if;
  return query execute format(
    'select to_jsonb(t) from public.%I t where t.organization_id = $1 order by %s offset $2 limit $3',
    p_table, v_order)
  using p_organization_id, p_offset, p_limit;
end;
$$;

revoke all on function public.org_export_email_rows(uuid, text, integer, integer) from public, anon, authenticated;
grant execute on function public.org_export_email_rows(uuid, text, integer, integer) to service_role;

revoke all on function private.org_row_counts(uuid) from public, anon, authenticated, service_role;
revoke all on function public.org_deletion_preview(uuid) from public, anon, authenticated;
revoke all on function public.delete_organization(uuid, text, text, text, integer) from public, anon, authenticated;
grant execute on function public.org_deletion_preview(uuid) to service_role;
grant execute on function public.delete_organization(uuid, text, text, text, integer) to service_role;

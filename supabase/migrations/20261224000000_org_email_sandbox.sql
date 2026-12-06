-- Per-organization mail sandbox. A test company (e.g. the staging org "HUMA Test", full of
-- fictitious employees) must not consume the provider quota. With `email_sandbox` on, the worker
-- renders every mail of the org but only delivers to the optional allowlist (exact address or
-- `*@domain`); everything else is marked `suppressed` / `org_sandbox` with a copy of the rendered
-- subject and text (links and codes replaced by placeholders: no token is ever stored) so HR can
-- inspect it in the send history. Suppressed rows do not count toward the daily cap.
--
-- New objects only: email_enqueue, email_render_context, email_daily_cap and email_purge are not
-- redefined (shared with other blocks). Password reset mails come from Supabase Auth, not from
-- this outbox, and are out of scope.

alter table public.organizations
  add column email_sandbox boolean not null default false,
  add column email_sandbox_allowlist text[] not null default '{}'::text[]
    check (cardinality(email_sandbox_allowlist) <= 20);

alter table public.email_outbox
  add column sandbox_subject text check (length(sandbox_subject) <= 500),
  add column sandbox_text text check (length(sandbox_text) <= 60000);

-- The 90-day purge (email_purge) nulls the address; drop the rendered copy with it (it holds PII).
create or replace function private.email_outbox_purge_sandbox_copy()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.address_purged_at is not null then
    new.sandbox_subject := null;
    new.sandbox_text := null;
  end if;
  return new;
end;
$$;
create trigger email_outbox_purge_sandbox_copy before update on public.email_outbox
  for each row execute function private.email_outbox_purge_sandbox_copy();

-- Normalizes and validates an allowlist: lower-case, `domain` / `@domain` -> `*@domain`.
create or replace function private.email_sandbox_normalize_allowlist(p_list text[])
returns text[]
language plpgsql immutable set search_path = ''
as $$
declare
  v_entry text;
  v_out text[] := '{}'::text[];
begin
  foreach v_entry in array coalesce(p_list, '{}'::text[]) loop
    v_entry := lower(trim(v_entry));
    continue when v_entry = '';
    if v_entry !~ '@' then
      v_entry := '*@' || v_entry;
    elsif left(v_entry, 1) = '@' then
      v_entry := '*' || v_entry;
    end if;
    if length(v_entry) > 254
       or v_entry !~ '^(\*|[^\s@*]+)@[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$' then
      raise exception 'invalid allowlist entry' using errcode = '22023';
    end if;
    if not v_entry = any (v_out) then
      v_out := v_out || v_entry;
    end if;
  end loop;
  if cardinality(v_out) > 20 then
    raise exception 'allowlist too long' using errcode = '22023';
  end if;
  return v_out;
end;
$$;

-- Owner/admin read of the setting (organizations columns are not exposed to the client).
create or replace function public.get_email_sandbox(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v jsonb;
begin
  if p_org is null or not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object('enabled', o.email_sandbox, 'allowlist', to_jsonb(o.email_sandbox_allowlist))
    into v
  from public.organizations o where o.id = p_org;
  return v;
end;
$$;

-- Owner-only toggle (+ allowlist), audited.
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
  update public.organizations
  set email_sandbox = p_enabled, email_sandbox_allowlist = v_list
  where id = p_org;
  perform private.write_audit(p_org, 'organization.email_sandbox_updated', 'organization', p_org::text,
    jsonb_build_object('enabled', p_enabled, 'was_enabled', v_old.email_sandbox,
      'allowlist_count', cardinality(v_list)), p_ip);
  return jsonb_build_object('enabled', p_enabled, 'allowlist', to_jsonb(v_list));
end;
$$;

-- Worker (service role): sandbox policy of the organization of one outbox row.
create or replace function public.email_sandbox_policy(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce(
    (select jsonb_build_object('enabled', org.email_sandbox,
                               'allowlist', to_jsonb(org.email_sandbox_allowlist))
     from public.email_outbox o
     join public.organizations org on org.id = o.organization_id
     where o.id = p_id),
    jsonb_build_object('enabled', false, 'allowlist', '[]'::jsonb));
$$;

-- Worker (service role): final mark of a sandboxed row, keeping the rendered copy.
create or replace function public.email_mark_sandboxed(p_id uuid, p_subject text, p_text text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  update public.email_outbox
  set status = 'suppressed', last_error_code = 'org_sandbox', locked_until = null,
    sandbox_subject = left(p_subject, 500), sandbox_text = left(p_text, 60000)
  where id = p_id and status in ('queued', 'sending');
end;
$$;

-- Owner/admin: rendered copy of one simulated mail of the organization.
create or replace function public.get_email_sandbox_copy(p_org uuid, p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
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
  return v;
end;
$$;

revoke all on function
  private.email_outbox_purge_sandbox_copy(),
  private.email_sandbox_normalize_allowlist(text[]),
  public.get_email_sandbox(uuid),
  public.set_email_sandbox(uuid, boolean, text[], inet),
  public.email_sandbox_policy(uuid),
  public.email_mark_sandboxed(uuid, text, text),
  public.get_email_sandbox_copy(uuid, uuid)
  from public, anon, authenticated, service_role;
grant execute on function
  public.get_email_sandbox(uuid),
  public.set_email_sandbox(uuid, boolean, text[], inet),
  public.get_email_sandbox_copy(uuid, uuid)
  to authenticated;
grant execute on function
  public.email_sandbox_policy(uuid),
  public.email_mark_sandboxed(uuid, text, text)
  to service_role;

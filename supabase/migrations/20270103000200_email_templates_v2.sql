-- B16 part F (T9): mail templates v2 (docs/plan/B16-documentos-pdf-firma.md, decisions 33 to 37).
--
-- * email_templates.body_format ('text' | 'html'), backfilled with today's detection.
-- * email_template_versions: a copy per create / update (last 50 per template).
-- * create / update / copy_email_template accept 'bodyFormat' (derived from the body when absent:
--   the previous Worker keeps working during the deploy).
-- * send_email_template_test: the saved template to the caller only (kind 'template_test').
-- * email_template_render_extras(outbox id): bodyFormat, company blocks and company variables for
--   the queue (service_role only). email_render_context is NOT redefined (decision 34).
--
-- Ordering (docs/plan/README.md): the three mail RPCs were only ever defined in
-- 20261211000000_email.sql; nothing after it redefines them, so this timestamp is safe both in
-- `db reset` and in `db push --include-all`.

-- ---------------------------------------------------------------------------
-- body_format
-- ---------------------------------------------------------------------------
-- Same detection as `isHtmlBody` (src/lib/email-templates/rich-text.ts). `div` only appears with
-- B16 blocks, so on existing rows this is exactly the detection of before B16.
create or replace function private.email_body_format(p_body text)
returns text
language sql immutable set search_path = ''
as $$
  select case when coalesce(p_body, '') ~* '^\s*<(p|h[1-3]|ul|ol|table|blockquote|hr|div)[\s>/]' then 'html' else 'text' end;
$$;

alter table public.email_templates
  add column body_format text not null default 'text' check (body_format in ('text', 'html'));

update public.email_templates set body_format = private.email_body_format(body)
where body_format is distinct from private.email_body_format(body);

-- ---------------------------------------------------------------------------
-- Versions (decision 36)
-- ---------------------------------------------------------------------------
create table public.email_template_versions (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  template_id uuid not null,
  version integer not null check (version >= 1),
  name text not null check (length(trim(name)) between 1 and 120 and name !~ '[\r\n]'),
  subject text not null check (length(trim(subject)) between 1 and 200 and subject !~ '[\r\n]'),
  body text not null check (length(body) between 1 and 20000),
  body_format text not null check (body_format in ('text', 'html')),
  -- historical: no FK, so deleting an auth user never rewrites history
  created_by uuid,
  created_at timestamptz not null default now(),
  unique (template_id, version),
  unique (organization_id, id),
  foreign key (organization_id, template_id) references public.email_templates (organization_id, id) on delete cascade
);
create index email_template_versions_org_idx on public.email_template_versions (organization_id, template_id, version desc);

create trigger email_template_versions_forbid_org_change before update on public.email_template_versions
  for each row execute function private.forbid_org_change();

insert into public.email_template_versions (organization_id, template_id, version, name, subject, body, body_format,
  created_by, created_at)
select t.organization_id, t.id, 1, t.name, t.subject, t.body, t.body_format, t.created_by, t.updated_at
from public.email_templates t;

-- Snapshot of the row as it is now; keeps the last 50 (the fact stays in audit_log).
create or replace function private.email_template_snapshot(p_org uuid, p_template uuid)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_no integer;
begin
  select coalesce(max(v.version), 0) + 1 into v_no from public.email_template_versions v where v.template_id = p_template;
  insert into public.email_template_versions (organization_id, template_id, version, name, subject, body, body_format, created_by)
  select t.organization_id, t.id, v_no, t.name, t.subject, t.body, t.body_format, (select auth.uid())
  from public.email_templates t where t.organization_id = p_org and t.id = p_template;
  delete from public.email_template_versions v where v.template_id = p_template and v.version <= v_no - 50;
  return v_no;
end;
$$;

-- 'bodyFormat' from the request, or derived from the body (never the column default blindly).
create or replace function private.email_fields_format(p_fields jsonb, p_current text)
returns text
language plpgsql immutable set search_path = ''
as $$
begin
  if p_fields ? 'bodyFormat' then
    if jsonb_typeof(p_fields -> 'bodyFormat') <> 'string' or (p_fields ->> 'bodyFormat') not in ('text', 'html') then
      raise exception 'invalid body format' using errcode = '22023';
    end if;
    return p_fields ->> 'bodyFormat';
  end if;
  if p_fields ? 'body' then
    return private.email_body_format(p_fields ->> 'body');
  end if;
  return p_current;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPCs redefined from 20261211000000_email.sql (+ bodyFormat + versions)
-- ---------------------------------------------------------------------------
create or replace function public.create_email_template(p_org uuid, p_fields jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_fields is null or jsonb_typeof(p_fields) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('name', 'subject', 'body', 'category', 'bodyFormat')) then
    raise exception 'invalid fields' using errcode = '22023';
  end if;
  insert into public.email_templates (organization_id, name, subject, body, body_format, category, kind, created_by)
  values (p_org, p_fields ->> 'name', p_fields ->> 'subject', p_fields ->> 'body',
    private.email_fields_format(p_fields, 'text'),
    nullif(trim(p_fields ->> 'category'), ''), 'original', (select auth.uid()))
  returning id into v_id;
  perform private.email_template_snapshot(p_org, v_id);
  perform private.write_audit(p_org, 'email_template.created', 'email_template', v_id::text, '{}'::jsonb, p_ip);
  return v_id;
end;
$$;

create or replace function public.update_email_template(p_org uuid, p_template uuid, p_fields jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.email_templates;
  v_no integer;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_fields is null or jsonb_typeof(p_fields) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('name', 'subject', 'body', 'category', 'bodyFormat')) then
    raise exception 'invalid fields' using errcode = '22023';
  end if;
  select * into v from public.email_templates t where t.id = p_template and t.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.email_templates set
    name = case when p_fields ? 'name' then p_fields ->> 'name' else name end,
    subject = case when p_fields ? 'subject' then p_fields ->> 'subject' else subject end,
    body = case when p_fields ? 'body' then p_fields ->> 'body' else body end,
    body_format = private.email_fields_format(p_fields, body_format),
    category = case when p_fields ? 'category' then nullif(trim(p_fields ->> 'category'), '') else category end,
    kind = case when kind = 'huma' then 'copy'::public.email_template_kind else kind end
  where id = v.id;
  v_no := private.email_template_snapshot(p_org, v.id);
  perform private.write_audit(p_org, 'email_template.updated', 'email_template', v.id::text,
    jsonb_build_object('fields', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(p_fields) k),
      'version', v_no),
    p_ip);
end;
$$;

-- Copy from the in-code catalog (T5). Keys starting with "huma." or "huma_" are HUMA models.
create or replace function public.copy_email_template(p_org uuid, p_source_key text, p_fields jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_source_key is null or p_source_key !~ '^[a-z0-9_.-]{1,64}$' then
    raise exception 'invalid source key' using errcode = '22023';
  end if;
  if p_fields is null or jsonb_typeof(p_fields) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('name', 'subject', 'body', 'category', 'bodyFormat')) then
    raise exception 'invalid fields' using errcode = '22023';
  end if;
  insert into public.email_templates (organization_id, source_key, name, subject, body, body_format, category, kind, created_by)
  values (p_org, p_source_key, p_fields ->> 'name', p_fields ->> 'subject', p_fields ->> 'body',
    private.email_fields_format(p_fields, 'text'),
    nullif(trim(p_fields ->> 'category'), ''),
    case when p_source_key ~ '^huma[._]' then 'huma' else 'original' end::public.email_template_kind,
    (select auth.uid()))
  returning id into v_id;
  perform private.email_template_snapshot(p_org, v_id);
  perform private.write_audit(p_org, 'email_template.copied', 'email_template', v_id::text,
    jsonb_build_object('sourceKey', p_source_key), p_ip);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- "Send me a test" (decision 37): the saved template, to the caller's own address only.
-- ---------------------------------------------------------------------------
create or replace function public.send_email_template_test(p_org uuid, p_template uuid, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_tpl public.email_templates;
  v_uid uuid := (select auth.uid());
  v_to text;
  v_id uuid;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  select * into v_tpl from public.email_templates t where t.id = p_template and t.organization_id = p_org;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select u.email::text into v_to
  from public.memberships m join auth.users u on u.id = m.user_id
  where m.organization_id = p_org and m.user_id = v_uid and m.status = 'active';
  if v_to is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not private.rate_limit_hit('tpl_test:' || v_uid, 10, 3600) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  v_id := private.email_enqueue(p_org, 'template_test', v_tpl.source_key, v_tpl.id, 'member', v_uid, v_to,
    jsonb_build_object('templateId', v_tpl.id), null, null, null,
    'template_test:' || v_tpl.id || ':' || gen_random_uuid(), true);
  perform private.write_audit(p_org, 'email_template.test_sent', 'email_template', v_tpl.id::text,
    jsonb_build_object('outboxId', v_id), p_ip);
  return v_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Render extras for the queue (decisions 33 and 34; pattern of leader_alert_render_vars).
-- ---------------------------------------------------------------------------
create or replace function public.email_template_render_extras(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.email_outbox;
  t public.email_templates;
  v_org public.organizations;
  v_vars jsonb;
  v_blocks jsonb := '{}'::jsonb;
  v_out jsonb;
begin
  select * into o from public.email_outbox x where x.id = p_id;
  if not found or o.kind not in ('template', 'automation', 'template_test') or o.organization_id is null then
    return '{}'::jsonb;
  end if;
  select * into v_org from public.organizations g where g.id = o.organization_id;
  v_vars := jsonb_build_object(
    'razon_social', coalesce(nullif(trim(v_org.legal_name), ''), v_org.display_name, v_org.name, ''),
    'cuit_empresa', coalesce(v_org.tax_id, ''));
  if o.template_id is null then
    return jsonb_build_object('variables', v_vars);
  end if;
  select * into t from public.email_templates x where x.organization_id = o.organization_id and x.id = o.template_id;
  if not found then
    return jsonb_build_object('variables', v_vars);
  end if;
  select coalesce(jsonb_object_agg(b.key, b.body), '{}'::jsonb) into v_blocks
  from public.template_blocks b
  where b.organization_id = o.organization_id and b.archived_at is null
    and b.key in (select (regexp_matches(t.body, '<div data-block="([a-z][a-z_]{1,39})"></div>', 'g'))[1]);
  v_out := jsonb_build_object('bodyFormat', t.body_format, 'blocks', v_blocks, 'variables', v_vars);
  if o.kind = 'template_test' then
    v_out := v_out || jsonb_build_object('template',
      jsonb_build_object('subject', t.subject, 'body', t.body, 'bodyFormat', t.body_format));
  end if;
  return v_out;
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.email_template_versions from public, anon, authenticated, service_role;
grant select on public.email_template_versions to authenticated, service_role;

alter table public.email_template_versions enable row level security;
alter table public.email_template_versions force row level security;
create policy email_template_versions_select on public.email_template_versions for select to authenticated
  using ((select private.can_access(organization_id, 'templates', 'view')));

revoke all on function
  private.email_body_format(text),
  private.email_template_snapshot(uuid, uuid),
  private.email_fields_format(jsonb, text)
  from public, anon, authenticated, service_role;

revoke all on function
  public.create_email_template(uuid, jsonb, inet),
  public.update_email_template(uuid, uuid, jsonb, inet),
  public.copy_email_template(uuid, text, jsonb, inet),
  public.send_email_template_test(uuid, uuid, inet)
  from public, anon, service_role;
grant execute on function
  public.create_email_template(uuid, jsonb, inet),
  public.update_email_template(uuid, uuid, jsonb, inet),
  public.copy_email_template(uuid, text, jsonb, inet),
  public.send_email_template_test(uuid, uuid, inet)
  to authenticated;

revoke all on function public.email_template_render_extras(uuid) from public, anon, authenticated;
grant execute on function public.email_template_render_extras(uuid) to service_role;

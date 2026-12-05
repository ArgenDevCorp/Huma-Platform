-- B4: transactional mail outbox, provider events, suppressions, per-org templates and
-- automations, public leads and derived links (docs/B4-DESIGN.md section 2).
--
-- Every feature enqueues in the same transaction as its business change; a separate worker
-- (service role, src/server/email) sends. No token is ever stored: links that travel by mail
-- are derived with HMAC from a nonce kept on the link row (decision 3).

-- ---------------------------------------------------------------------------
-- Types
-- ---------------------------------------------------------------------------
create type public.email_kind as enum ('invitation', 'preboarding_link', 'document_reminder',
  'preboarding_submitted', 'template', 'automation', 'lead_notification');
create type public.email_status as enum ('queued', 'sending', 'sent', 'failed', 'suppressed',
  'suppressed_env');
create type public.email_recipient_type as enum ('employee', 'member', 'invitee', 'system');
create type public.email_event_type as enum ('sent', 'delivered', 'delivery_delayed', 'bounced',
  'complained', 'failed', 'other');
create type public.email_template_kind as enum ('original', 'copy', 'huma');
create type public.email_automation_type as enum ('birthday', 'anniversary', 'first_month',
  'document_reminder', 'preboarding_submitted_hr');
create type public.email_suppression_reason as enum ('bounced', 'complained', 'manual');
create type public.lead_form as enum ('contact', 'demo');

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.email_templates (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  source_key text check (source_key ~ '^[a-z0-9_.-]{1,64}$'),
  name text not null check (length(trim(name)) between 1 and 120 and name !~ '[\r\n]'),
  subject text not null check (length(trim(subject)) between 1 and 200 and subject !~ '[\r\n]'),
  body text not null check (length(body) between 1 and 20000),
  kind public.email_template_kind not null default 'original',
  category text check (length(category) <= 40),
  archived_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index email_templates_org_idx on public.email_templates (organization_id, archived_at, updated_at desc);
create index email_templates_created_by_idx on public.email_templates (created_by);

create table public.email_outbox (
  id uuid primary key default gen_random_uuid(),
  -- null = system mail (lead_notification)
  organization_id uuid references public.organizations (id) on delete cascade,
  kind public.email_kind not null,
  template_key text check (template_key ~ '^[a-z0-9_.-]{1,64}$'),
  template_id uuid,
  recipient_type public.email_recipient_type not null,
  recipient_id uuid,
  to_address extensions.citext
    check (to_address ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(to_address) <= 254),
  -- ids and non-sensitive values only; never tokens
  params jsonb not null default '{}'::jsonb
    check (jsonb_typeof(params) = 'object' and pg_column_size(params) <= 4096),
  link_table text check (link_table in ('invitations', 'preboarding_links')),
  link_id uuid,
  link_purpose text check (link_purpose in ('invitation', 'preboarding')),
  status public.email_status not null default 'queued',
  attempts smallint not null default 0 check (attempts between 0 and 5),
  next_attempt_at timestamptz not null default now(),
  locked_until timestamptz,
  provider_message_id text unique check (length(provider_message_id) <= 128),
  last_error_code text check (last_error_code ~ '^[a-z0-9_]{1,64}$'),
  idempotency_key text not null unique check (length(idempotency_key) between 1 and 200),
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  sent_at timestamptz,
  address_purged_at timestamptz,
  check ((link_table is null) = (link_id is null) and (link_id is null) = (link_purpose is null)),
  check ((status = 'sent') = (sent_at is not null)),
  check (organization_id is not null or kind = 'lead_notification'),
  -- composite: a mail can only point at a template of its own organization
  foreign key (organization_id, template_id) references public.email_templates (organization_id, id)
    on delete set null (template_id)
);
create index email_outbox_due_idx on public.email_outbox (next_attempt_at) where status in ('queued', 'sending');
create index email_outbox_org_created_idx on public.email_outbox (organization_id, created_at desc);
create index email_outbox_org_recipient_idx on public.email_outbox (organization_id, recipient_type, recipient_id, created_at);
create index email_outbox_purge_idx on public.email_outbox (created_at) where to_address is not null;
create index email_outbox_template_idx on public.email_outbox (organization_id, template_id);
create index email_outbox_created_by_idx on public.email_outbox (created_by);
create index email_outbox_link_idx on public.email_outbox (link_id) where link_id is not null;
create index email_outbox_org_address_idx on public.email_outbox (organization_id, to_address, created_at);

create table public.email_events (
  id bigint generated always as identity primary key,
  provider_event_id text not null unique check (length(provider_event_id) <= 128),
  outbox_id uuid references public.email_outbox (id) on delete set null,
  organization_id uuid references public.organizations (id) on delete cascade,
  type public.email_event_type not null,
  -- provider type, bounce type, provider created_at; never addresses nor subjects
  payload jsonb not null default '{}'::jsonb
    check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 2048),
  occurred_at timestamptz not null,
  received_at timestamptz not null default now()
);
create index email_events_outbox_idx on public.email_events (outbox_id);
create index email_events_org_idx on public.email_events (organization_id);
create index email_events_received_idx on public.email_events (received_at);

-- Global: a bounce belongs to the address, not to the organization.
create table public.email_suppressions (
  address extensions.citext primary key check (length(address) <= 254),
  reason public.email_suppression_reason not null,
  source_event_id bigint references public.email_events (id) on delete set null,
  created_at timestamptz not null default now()
);
create index email_suppressions_event_idx on public.email_suppressions (source_event_id);

-- No row = disabled (everything off by default).
create table public.email_automations (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  type public.email_automation_type not null,
  enabled boolean not null default false,
  template_id uuid,
  send_hour_local smallint not null default 9 check (send_hour_local between 0 and 23),
  options jsonb not null default '{}'::jsonb
    check (jsonb_typeof(options) = 'object' and pg_column_size(options) <= 1024),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (organization_id, type),
  foreign key (organization_id, template_id) references public.email_templates (organization_id, id)
    on delete set null (template_id)
);
create index email_automations_template_idx on public.email_automations (organization_id, template_id);
create index email_automations_updated_by_idx on public.email_automations (updated_by);

create table public.email_member_subscriptions (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  type text not null check (type in ('preboarding_submitted')),
  created_at timestamptz not null default now(),
  primary key (organization_id, user_id, type),
  foreign key (organization_id, user_id) references public.memberships (organization_id, user_id) on delete cascade
);
create index email_member_subscriptions_user_idx on public.email_member_subscriptions (user_id);

-- Landing leads: no organization, service role only. Retention 365 days.
create table public.public_leads (
  id uuid primary key default gen_random_uuid(),
  form public.lead_form not null,
  first_name text not null check (length(trim(first_name)) between 1 and 100),
  last_name text check (length(last_name) <= 100),
  email extensions.citext not null check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(email) <= 254),
  company text check (length(company) <= 160),
  country text check (length(country) <= 80),
  phone text check (length(phone) <= 40),
  plan text check (length(plan) <= 40),
  employees text check (length(employees) <= 40),
  message text check (length(message) <= 4000),
  extra jsonb not null default '{}'::jsonb
    check (jsonb_typeof(extra) = 'object' and pg_column_size(extra) <= 1024),
  consent_at timestamptz not null,
  ip_hash text not null check (ip_hash ~ '^[0-9a-f]{64}$'),
  created_at timestamptz not null default now()
);
create index public_leads_created_idx on public.public_leads (created_at);

-- Derived links (decision 3). Null nonce = legacy link: cannot be copied again, expires alone.
alter table public.invitations
  add column token_nonce text check (token_nonce ~ '^[A-Za-z0-9_-]{22}$'),
  add column send_count smallint not null default 0 check (send_count between 0 and 1000);
alter table public.preboarding_links
  add column token_nonce text check (token_nonce ~ '^[A-Za-z0-9_-]{22}$');

create trigger email_templates_forbid_org_change before update on public.email_templates
  for each row execute function private.forbid_org_change();
create trigger email_templates_set_updated_at before update on public.email_templates
  for each row execute function private.set_updated_at();
create trigger email_outbox_forbid_org_change before update on public.email_outbox
  for each row execute function private.forbid_org_change();
create trigger email_automations_forbid_org_change before update on public.email_automations
  for each row execute function private.forbid_org_change();
create trigger email_automations_set_updated_at before update on public.email_automations
  for each row execute function private.set_updated_at();

-- ---------------------------------------------------------------------------
-- Private helpers
-- ---------------------------------------------------------------------------
create or replace function private.email_normalize(p text)
returns text
language sql immutable set search_path = ''
as $$
  select nullif(lower(trim(p)), '');
$$;

-- Reserved / non-deliverable domains (decision 5): never sent anywhere.
create or replace function private.email_reserved(addr text)
returns boolean
language sql immutable set search_path = ''
as $$
  select coalesce(
    split_part(lower(trim(addr)), '@', 2) in ('example.com', 'example.net', 'example.org', 'localhost')
    or split_part(lower(trim(addr)), '@', 2) ~ '\.(test|invalid|example|localhost)$',
    false);
$$;

-- Daily cap per organization (decision 8). Constant until B7 makes it per plan.
create or replace function private.email_daily_cap(p_org uuid)
returns integer
language sql stable set search_path = ''
as $$
  select 500;
$$;

-- Retry delay after the n-th failed attempt: 1 min, 5 min, 30 min, 2 h, 12 h.
create or replace function private.email_backoff(attempts smallint)
returns interval
language sql immutable set search_path = ''
as $$
  select case
    when attempts <= 1 then interval '1 minute'
    when attempts = 2 then interval '5 minutes'
    when attempts = 3 then interval '30 minutes'
    when attempts = 4 then interval '2 hours'
    else interval '12 hours'
  end;
$$;

-- Enqueues one mail. Idempotent on p_idempotency_key (returns the existing id). Suppressed or
-- reserved addresses are stored with their final status so the history shows them. With
-- p_enforce_quota, the per-organization (500/day UTC) and per-recipient (20/day) caps raise
-- `email_quota_exceeded` (P0001).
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

-- For automatic sends (automations, HR notice on preboarding): over the cap the row is kept as
-- `suppressed` / `quota`, and a malformed address is skipped (null), instead of failing the
-- business change (a public preboarding submission must never roll back because of a mail).
create or replace function private.email_enqueue_auto(
  p_org uuid,
  p_kind public.email_kind,
  p_template_key text,
  p_template_id uuid,
  p_recipient_type public.email_recipient_type,
  p_recipient_id uuid,
  p_to text,
  p_params jsonb,
  p_idempotency_key text
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_to text := private.email_normalize(p_to);
begin
  if v_to is not null and (v_to !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_to) > 254) then
    return null;
  end if;
  begin
    v_id := private.email_enqueue(p_org, p_kind, p_template_key, p_template_id, p_recipient_type,
      p_recipient_id, p_to, p_params, null, null, null, p_idempotency_key, true);
  exception when sqlstate 'P0001' then
    insert into public.email_outbox (organization_id, kind, template_key, template_id, recipient_type,
      recipient_id, to_address, params, status, last_error_code, idempotency_key)
    values (p_org, p_kind, p_template_key, p_template_id, p_recipient_type, p_recipient_id,
      private.email_normalize(p_to), coalesce(p_params, '{}'::jsonb), 'suppressed', 'quota', p_idempotency_key)
    on conflict (idempotency_key) do nothing
    returning id into v_id;
  when sqlstate '23514' or sqlstate '22001' or sqlstate '22023' or sqlstate '22P02' then
    v_id := null;
  end;
  return v_id;
end;
$$;

-- Work address of an employee, or the personal one when asked / when there is no work address.
create or replace function private.employee_mail(p_org uuid, p_employee uuid, p_personal_first boolean)
returns text
language sql stable security definer set search_path = ''
as $$
  select case when p_personal_first then coalesce(p.personal_email, e.work_email)
              else coalesce(e.work_email, p.personal_email) end::text
  from public.employees e
  left join public.employee_personal p on p.organization_id = e.organization_id and p.employee_id = e.id
  where e.organization_id = p_org and e.id = p_employee;
$$;

-- ---------------------------------------------------------------------------
-- Invitations (decision 3 + 4): created and enqueued in one transaction
-- ---------------------------------------------------------------------------
create or replace function public.create_invitation(
  p_org uuid,
  p_email text,
  p_role public.member_role,
  p_permissions jsonb,
  p_token_hash text,
  p_token_nonce text,
  p_expires_at timestamptz,
  p_send boolean default true,
  p_ip inet default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_caller public.member_role;
  v_email text := private.email_normalize(p_email);
  v_perms jsonb;
  v_id uuid;
  v_outbox uuid;
  v_send boolean := coalesce(p_send, true);
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select m.role into v_caller from public.memberships m
  where m.organization_id = p_org and m.user_id = v_uid and m.status = 'active';
  if p_role is null then
    raise exception 'role required' using errcode = '22023';
  end if;
  -- canGrantRole: owner only by owners, never above the caller's own rank.
  if p_role = 'owner' and v_caller <> 'owner' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v_email is null or v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' or length(v_email) > 254 then
    raise exception 'invalid email' using errcode = '22023';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$'
     or p_token_nonce is null or p_token_nonce !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'invalid token' using errcode = '22023';
  end if;
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '30 days' then
    raise exception 'invalid expiry' using errcode = '22023';
  end if;
  if p_role in ('leader', 'member') then
    v_perms := coalesce(p_permissions, '{}'::jsonb);
    if not private.valid_permission_matrix(v_perms) then
      raise exception 'invalid permissions' using errcode = '22023';
    end if;
    -- 'none' entries carry no information.
    select coalesce(jsonb_object_agg(j.key, j.value), '{}'::jsonb) into v_perms
    from jsonb_each(v_perms) j where j.value #>> '{}' <> 'none';
  else
    v_perms := '{}'::jsonb;
  end if;

  insert into public.invitations (organization_id, email, role, invited_by, token_hash, token_nonce,
    expires_at, module_permissions, send_count)
  values (p_org, v_email, p_role, v_uid, p_token_hash, p_token_nonce, p_expires_at, v_perms,
    case when v_send then 1 else 0 end)
  returning id into v_id;

  if v_send then
    v_outbox := private.email_enqueue(p_org, 'invitation', 'invitation', null, 'invitee', v_id, v_email,
      jsonb_build_object('invitationId', v_id, 'role', p_role), 'invitations', v_id, 'invitation',
      'invitation:' || v_id || ':1', true);
  end if;

  perform private.write_audit(p_org, 'invitation.created', 'invitation', v_id::text,
    jsonb_build_object('email', v_email, 'role', p_role, 'permissions', v_perms, 'sent', v_send), p_ip);
  return jsonb_build_object('id', v_id, 'outboxId', v_outbox);
end;
$$;

create or replace function public.resend_invitation(p_org uuid, p_invitation uuid, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.invitations;
  v_outbox uuid;
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into v from public.invitations i
  where i.id = p_invitation and i.organization_id = p_org
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.accepted_at is not null or v.revoked_at is not null or v.expires_at <= now() then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  -- Only owners re-send an owner invitation (same rule as creating it).
  if v.role = 'owner' and not private.has_role(p_org, array['owner']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if v.token_nonce is null then
    raise exception 'link_not_derivable' using errcode = 'P0001';
  end if;
  if not private.rate_limit_hit('inv_resend:' || v.id, 3, 86400) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;

  update public.invitations set send_count = send_count + 1, updated_at = now()
  where id = v.id;
  v_outbox := private.email_enqueue(p_org, 'invitation', 'invitation', null, 'invitee', v.id, v.email::text,
    jsonb_build_object('invitationId', v.id, 'role', v.role), 'invitations', v.id, 'invitation',
    'invitation:' || v.id || ':' || (v.send_count + 1), true);

  perform private.write_audit(p_org, 'invitation.resent', 'invitation', v.id::text,
    jsonb_build_object('sendCount', v.send_count + 1), p_ip);
  return v_outbox;
end;
$$;

-- ---------------------------------------------------------------------------
-- Preboarding links (B3) with derived tokens
-- ---------------------------------------------------------------------------
-- Shared body of issue_preboarding_link (B3, unchanged signature) and the derived variant.
create or replace function private.issue_preboarding_link_core(
  p_org uuid,
  p_employee uuid,
  p_token_hash text,
  p_token_nonce text,
  p_expires_at timestamptz,
  p_ip inet,
  p_collect_sensitive boolean
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_sensitive boolean := coalesce(p_collect_sensitive, false);
begin
  perform private.require_access(p_org, array['onboarding', 'payroll']::public.app_module[], 'edit');
  if v_sensitive then
    perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  end if;
  perform private.lock_employee(p_org, p_employee);
  if p_expires_at is null or p_expires_at <= now() or p_expires_at > now() + interval '30 days' then
    raise exception 'invalid expiry' using errcode = '22023';
  end if;

  insert into public.preboarding_links
    (organization_id, employee_id, token_hash, token_nonce, expires_at, collect_sensitive, created_by, created_at)
  values (p_org, p_employee, p_token_hash, p_token_nonce, p_expires_at, v_sensitive, (select auth.uid()),
    clock_timestamp())
  returning id into v_id;

  update public.preboarding_links set revoked_at = now()
  where id in (
    select pl.id from public.preboarding_links pl
    where pl.organization_id = p_org and pl.employee_id = p_employee
      and pl.revoked_at is null and pl.expires_at > now()
    order by pl.created_at desc, pl.id
    offset 5
  );

  perform private.write_audit(p_org, 'preboarding_link.issued', 'employee', p_employee::text,
    jsonb_build_object('linkId', v_id, 'expiresAt', p_expires_at, 'collectSensitive', v_sensitive,
      'derived', p_token_nonce is not null), p_ip);
  return v_id;
end;
$$;

create or replace function public.issue_preboarding_link(
  p_org uuid,
  p_employee uuid,
  p_token_hash text,
  p_expires_at timestamptz,
  p_ip inet default null,
  p_collect_sensitive boolean default false
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['onboarding', 'payroll']::public.app_module[], 'edit');
  return private.issue_preboarding_link_core(p_org, p_employee, p_token_hash, null, p_expires_at, p_ip,
    p_collect_sensitive);
end;
$$;

create or replace function public.issue_preboarding_link_derived(
  p_org uuid,
  p_employee uuid,
  p_token_hash text,
  p_token_nonce text,
  p_expires_at timestamptz,
  p_send boolean default false,
  p_ip inet default null,
  p_collect_sensitive boolean default false
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_outbox uuid;
  v_to text;
begin
  perform private.require_access(p_org, array['onboarding', 'payroll']::public.app_module[], 'edit');
  if p_token_nonce is null or p_token_nonce !~ '^[A-Za-z0-9_-]{22}$' then
    raise exception 'invalid nonce' using errcode = '22023';
  end if;
  v_id := private.issue_preboarding_link_core(p_org, p_employee, p_token_hash, p_token_nonce, p_expires_at,
    p_ip, p_collect_sensitive);
  if coalesce(p_send, false) then
    select p.personal_email::text into v_to from public.employee_personal p
    where p.organization_id = p_org and p.employee_id = p_employee;
    if v_to is null then
      raise exception 'no_personal_email' using errcode = 'P0001';
    end if;
    v_outbox := private.email_enqueue(p_org, 'preboarding_link', 'preboarding_link', null, 'employee',
      p_employee, v_to, jsonb_build_object('employeeId', p_employee, 'linkId', v_id), 'preboarding_links',
      v_id, 'preboarding', 'preboarding:' || v_id || ':1', true);
  end if;
  return jsonb_build_object('linkId', v_id, 'outboxId', v_outbox);
end;
$$;

create or replace function public.send_preboarding_link(p_org uuid, p_link uuid, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.preboarding_links;
  v_to text;
  v_n integer;
  v_outbox uuid;
begin
  perform private.require_access(p_org, array['onboarding', 'payroll']::public.app_module[], 'edit');
  select * into v from public.preboarding_links pl
  where pl.id = p_link and pl.organization_id = p_org
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.revoked_at is not null or v.completed_at is not null or v.expires_at <= now() or v.token_nonce is null then
    raise exception 'link_invalid' using errcode = 'P0001';
  end if;
  select p.personal_email::text into v_to from public.employee_personal p
  where p.organization_id = p_org and p.employee_id = v.employee_id;
  if v_to is null then
    raise exception 'no_personal_email' using errcode = 'P0001';
  end if;
  if not private.rate_limit_hit('pb_send:' || v.id, 3, 86400) then
    raise exception 'rate_limited' using errcode = 'P0001';
  end if;
  select count(*) + 1 into v_n from public.email_outbox o where o.link_table = 'preboarding_links' and o.link_id = v.id;
  v_outbox := private.email_enqueue(p_org, 'preboarding_link', 'preboarding_link', null, 'employee',
    v.employee_id, v_to, jsonb_build_object('employeeId', v.employee_id, 'linkId', v.id), 'preboarding_links',
    v.id, 'preboarding', 'preboarding:' || v.id || ':' || v_n, true);
  perform private.write_audit(p_org, 'preboarding_link.sent', 'employee', v.employee_id::text,
    jsonb_build_object('linkId', v.id), p_ip);
  return v_outbox;
end;
$$;

-- ---------------------------------------------------------------------------
-- Document reminder (B3, same signature) now also enqueues the mail
-- ---------------------------------------------------------------------------
create or replace function public.remind_document(p_org uuid, p_recipient uuid, p_ip inet default null)
returns timestamptz
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.document_recipients;
  v_now timestamptz := now();
  v_to text;
begin
  perform private.require_access(p_org, array['documents']::public.app_module[], 'edit');
  v := private.lock_document_recipient(p_org, p_recipient);
  if v.status <> 'pending' then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.document_recipients set reminded_at = v_now where id = p_recipient;
  v_to := private.employee_mail(p_org, v.employee_id, false);
  if v_to is not null then
    perform private.email_enqueue(p_org, 'document_reminder', 'document_reminder', null, 'employee',
      v.employee_id, v_to, jsonb_build_object('documentId', v.document_id, 'recipientId', v.id),
      null, null, null, 'doc_reminder:' || v.id || ':' || floor(extract(epoch from v_now))::bigint, true);
  end if;
  perform private.write_audit(p_org, 'document.reminded', 'document_recipient', p_recipient::text,
    jsonb_build_object('documentId', v.document_id, 'mailed', v_to is not null), p_ip);
  return v_now;
end;
$$;

-- ---------------------------------------------------------------------------
-- Templates (decision 11) and sending them to people of the organization (decision 6)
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
     or exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('name', 'subject', 'body', 'category')) then
    raise exception 'invalid fields' using errcode = '22023';
  end if;
  insert into public.email_templates (organization_id, name, subject, body, category, kind, created_by)
  values (p_org, p_fields ->> 'name', p_fields ->> 'subject', p_fields ->> 'body',
    nullif(trim(p_fields ->> 'category'), ''), 'original', (select auth.uid()))
  returning id into v_id;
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
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_fields is null or jsonb_typeof(p_fields) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('name', 'subject', 'body', 'category')) then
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
    category = case when p_fields ? 'category' then nullif(trim(p_fields ->> 'category'), '') else category end,
    kind = case when kind = 'huma' then 'copy'::public.email_template_kind else kind end
  where id = v.id;
  perform private.write_audit(p_org, 'email_template.updated', 'email_template', v.id::text,
    jsonb_build_object('fields', (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(p_fields) k)),
    p_ip);
end;
$$;

create or replace function public.archive_email_template(p_org uuid, p_template uuid, p_archived boolean, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.email_templates;
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_archived is null then
    raise exception 'archived required' using errcode = '22023';
  end if;
  select * into v from public.email_templates t where t.id = p_template and t.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.email_templates set archived_at = case when p_archived then coalesce(archived_at, now()) end
  where id = v.id;
  perform private.write_audit(p_org, case when p_archived then 'email_template.archived' else 'email_template.restored' end,
    'email_template', v.id::text, '{}'::jsonb, p_ip);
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
     or exists (select 1 from jsonb_object_keys(p_fields) k where k not in ('name', 'subject', 'body', 'category')) then
    raise exception 'invalid fields' using errcode = '22023';
  end if;
  insert into public.email_templates (organization_id, source_key, name, subject, body, category, kind, created_by)
  values (p_org, p_source_key, p_fields ->> 'name', p_fields ->> 'subject', p_fields ->> 'body',
    nullif(trim(p_fields ->> 'category'), ''),
    case when p_source_key ~ '^huma[._]' then 'huma' else 'original' end::public.email_template_kind,
    (select auth.uid()))
  returning id into v_id;
  perform private.write_audit(p_org, 'email_template.copied', 'email_template', v_id::text,
    jsonb_build_object('sourceKey', p_source_key), p_ip);
  return v_id;
end;
$$;

-- p_recipients: [{"type": "employee"|"member", "id": uuid, "usePersonal"?: bool}], 1 to 50.
-- Never addresses: every id is resolved inside p_org; an id of another org raises 42501.
create or replace function public.send_email_template(
  p_org uuid,
  p_template uuid,
  p_recipients jsonb,
  p_params jsonb default '{}'::jsonb,
  p_ip inet default null
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_tpl public.email_templates;
  v_params jsonb := coalesce(p_params, '{}'::jsonb);
  v_batch uuid := gen_random_uuid();
  v_rec jsonb;
  v_type text;
  v_rid uuid;
  v_to text;
  v_count integer := 0;
  v_seen text[] := '{}'::text[];
begin
  perform private.require_access(p_org, array['templates']::public.app_module[], 'edit');
  if p_recipients is null or jsonb_typeof(p_recipients) <> 'array'
     or jsonb_array_length(p_recipients) not between 1 and 50 then
    raise exception 'invalid recipients' using errcode = '22023';
  end if;
  if jsonb_typeof(v_params) <> 'object' or pg_column_size(v_params) > 1024
     or exists (select 1 from jsonb_each(v_params) j
                where j.key not in ('eventDate', 'eventTitle', 'surveyId') or jsonb_typeof(j.value) <> 'string') then
    raise exception 'invalid params' using errcode = '22023';
  end if;
  select * into v_tpl from public.email_templates t
  where t.id = p_template and t.organization_id = p_org and t.archived_at is null;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  for v_rec in select value from jsonb_array_elements(p_recipients) loop
    if jsonb_typeof(v_rec) <> 'object'
       or exists (select 1 from jsonb_object_keys(v_rec) k where k not in ('type', 'id', 'usePersonal')) then
      raise exception 'invalid recipients' using errcode = '22023';
    end if;
    v_type := v_rec ->> 'type';
    if v_type not in ('employee', 'member') or not private.is_uuid(v_rec ->> 'id') then
      raise exception 'invalid recipients' using errcode = '22023';
    end if;
    v_rid := (v_rec ->> 'id')::uuid;
    if (v_type || ':' || v_rid) = any (v_seen) then
      continue;
    end if;
    v_seen := v_seen || (v_type || ':' || v_rid);
    if v_type = 'employee' then
      if not exists (select 1 from public.employees e
                     where e.organization_id = p_org and e.id = v_rid and e.stage <> 'exited') then
        raise exception 'forbidden' using errcode = '42501';
      end if;
      v_to := private.employee_mail(p_org, v_rid, coalesce((v_rec ->> 'usePersonal')::boolean, false));
    else
      select u.email::text into v_to
      from public.memberships m join auth.users u on u.id = m.user_id
      where m.organization_id = p_org and m.user_id = v_rid and m.status = 'active';
      if not found then
        raise exception 'forbidden' using errcode = '42501';
      end if;
    end if;
    perform private.email_enqueue(p_org, 'template', v_tpl.source_key, v_tpl.id,
      v_type::public.email_recipient_type, v_rid, v_to, v_params || jsonb_build_object('templateId', v_tpl.id),
      null, null, null, 'template:' || v_batch || ':' || v_type || ':' || v_rid, true);
    v_count := v_count + 1;
  end loop;

  perform private.write_audit(p_org, 'email_template.sent', 'email_template', v_tpl.id::text,
    jsonb_build_object('batch', v_batch, 'recipients', v_count), p_ip);
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Screens: history, automations, subscriptions
-- ---------------------------------------------------------------------------
create or replace function public.list_email_outbox(p_org uuid, p_limit integer default 50, p_before timestamptz default null)
returns table (
  id uuid,
  kind public.email_kind,
  template_key text,
  template_name text,
  recipient_type public.email_recipient_type,
  recipient_id uuid,
  recipient_name text,
  to_address text,
  status public.email_status,
  attempts smallint,
  last_error_code text,
  created_at timestamptz,
  sent_at timestamptz,
  suppressed boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query
  select o.id, o.kind, o.template_key, t.name, o.recipient_type, o.recipient_id,
    case o.recipient_type
      when 'employee' then (select e.full_name from public.employees e
                            where e.organization_id = o.organization_id and e.id = o.recipient_id)
      when 'member' then (select nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), '')
                          from public.profiles p where p.user_id = o.recipient_id)
      else null
    end,
    o.to_address::text, o.status, o.attempts, o.last_error_code, o.created_at, o.sent_at,
    exists (select 1 from public.email_suppressions s where s.address = o.to_address)
  from public.email_outbox o
  left join public.email_templates t on t.organization_id = o.organization_id and t.id = o.template_id
  where o.organization_id = p_org and (p_before is null or o.created_at < p_before)
  order by o.created_at desc, o.id
  limit least(greatest(coalesce(p_limit, 50), 1), 200);
end;
$$;

create or replace function public.save_email_automation(
  p_org uuid,
  p_type public.email_automation_type,
  p_patch jsonb,
  p_ip inet default null
)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_template uuid;
  v_days integer;
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_type is null or p_patch is null or jsonb_typeof(p_patch) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_patch) k
                where k not in ('enabled', 'templateId', 'sendHourLocal', 'options')) then
    raise exception 'invalid patch' using errcode = '22023';
  end if;
  if p_patch ? 'enabled' and jsonb_typeof(p_patch -> 'enabled') <> 'boolean' then
    raise exception 'invalid patch' using errcode = '22023';
  end if;
  if p_patch ? 'sendHourLocal' and (jsonb_typeof(p_patch -> 'sendHourLocal') <> 'number'
     or (p_patch ->> 'sendHourLocal')::numeric not in (select generate_series(0, 23))) then
    raise exception 'invalid patch' using errcode = '22023';
  end if;
  if p_patch ? 'templateId' and jsonb_typeof(p_patch -> 'templateId') <> 'null' then
    if not private.is_uuid(p_patch ->> 'templateId') then
      raise exception 'invalid patch' using errcode = '22023';
    end if;
    v_template := (p_patch ->> 'templateId')::uuid;
    if not exists (select 1 from public.email_templates t
                   where t.organization_id = p_org and t.id = v_template and t.archived_at is null) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
  end if;
  if p_patch ? 'options' then
    if jsonb_typeof(p_patch -> 'options') <> 'object'
       or exists (select 1 from jsonb_object_keys(p_patch -> 'options') k where k <> 'days')
       or (p_patch -> 'options' ? 'days' and p_type <> 'document_reminder') then
      raise exception 'invalid patch' using errcode = '22023';
    end if;
    if p_patch -> 'options' ? 'days' then
      if jsonb_typeof(p_patch -> 'options' -> 'days') <> 'number' then
        raise exception 'invalid patch' using errcode = '22023';
      end if;
      v_days := (p_patch -> 'options' ->> 'days')::numeric;
      if v_days::numeric <> (p_patch -> 'options' ->> 'days')::numeric or v_days not between 1 and 30 then
        raise exception 'invalid patch' using errcode = '22023';
      end if;
    end if;
  end if;

  perform 1 from public.email_automations a where a.organization_id = p_org and a.type = p_type for update;
  if not found then
    insert into public.email_automations (organization_id, type, enabled, template_id, send_hour_local, options, updated_by)
    values (p_org, p_type, coalesce((p_patch ->> 'enabled')::boolean, false), v_template,
      coalesce((p_patch ->> 'sendHourLocal')::smallint, 9), coalesce(p_patch -> 'options', '{}'::jsonb),
      (select auth.uid()));
  else
    update public.email_automations set
      enabled = case when p_patch ? 'enabled' then (p_patch ->> 'enabled')::boolean else enabled end,
      template_id = case when p_patch ? 'templateId' then v_template else template_id end,
      send_hour_local = case when p_patch ? 'sendHourLocal' then (p_patch ->> 'sendHourLocal')::smallint else send_hour_local end,
      options = case when p_patch ? 'options' then p_patch -> 'options' else options end,
      updated_by = (select auth.uid())
    where organization_id = p_org and type = p_type;
  end if;
  perform private.write_audit(p_org, 'email_automation.saved', 'email_automation', p_type::text,
    p_patch, p_ip);
end;
$$;

-- Own opt-in to "mail me when a preboarding arrives" (requires onboarding:view).
create or replace function public.set_email_subscription(p_org uuid, p_type text, p_enabled boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'view');
  if p_type is null or p_type not in ('preboarding_submitted') or p_enabled is null then
    raise exception 'invalid subscription' using errcode = '22023';
  end if;
  if p_enabled then
    insert into public.email_member_subscriptions (organization_id, user_id, type)
    values (p_org, v_uid, p_type)
    on conflict do nothing;
  else
    delete from public.email_member_subscriptions s
    where s.organization_id = p_org and s.user_id = v_uid and s.type = p_type;
  end if;
  perform private.write_audit(p_org, 'email_subscription.' || case when p_enabled then 'enabled' else 'disabled' end,
    'membership', v_uid::text, jsonb_build_object('type', p_type), null);
end;
$$;

-- ---------------------------------------------------------------------------
-- preboarding_submit (B3, same signature): also mails subscribed HR members
-- ---------------------------------------------------------------------------
create or replace function public.preboarding_submit(p_token_hash text, p_personal jsonb, p_sensitive jsonb, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_link public.preboarding_links;
  v_status text;
  v_ok boolean;
  v_ip_ok boolean;
  v_tok_ok boolean;
  v_sub public.preboarding_submissions;
  v_personal jsonb := coalesce(p_personal, '{}'::jsonb);
  v_sensitive jsonb := coalesce(p_sensitive, '{}'::jsonb);
  v_personal_allowed text[] := array['personal_email', 'phone', 'nationality', 'residence_country', 'has_children',
    'children_count', 'native_language', 'secondary_languages', 'has_university', 'career'];
  v_sensitive_allowed text[] := array['document_type', 'document_number', 'cuil', 'emergency_contacts'];
  v_fields text[];
  v_name text;
  v_constraint text;
  v_member record;
begin
  v_ok := private.pb_invalid_ok(p_ip);
  v_ip_ok := private.rate_limit_hit(private.pb_ip_bucket('submit', p_ip), 20, 3600);
  if not (v_ok and v_ip_ok) then
    return jsonb_build_object('status', 'rate_limited');
  end if;

  if p_token_hash ~ '^[0-9a-f]{64}$' then
    select * into v_link from public.preboarding_links pl where pl.token_hash = p_token_hash for update;
  end if;
  if v_link.id is not null then
    v_tok_ok := private.rate_limit_hit('pb:submit:tok:' || v_link.token_hash, 10, 3600);
    if not v_tok_ok then
      return jsonb_build_object('status', 'rate_limited');
    end if;
  end if;
  v_status := private.pb_link_status(v_link);
  if v_status = 'invalid' then
    perform private.pb_count_invalid(p_ip);
  end if;
  if v_status <> 'ok' then
    return jsonb_build_object('status', v_status);
  end if;
  select * into v_sub from public.preboarding_submissions s where s.link_id = v_link.id for update;
  if not found then
    return jsonb_build_object('status', 'consent_required');
  end if;

  begin
    if jsonb_typeof(v_personal) <> 'object' or jsonb_typeof(v_sensitive) <> 'object' then
      raise exception 'patches must be objects' using errcode = '22023';
    end if;
    if v_sensitive <> '{}'::jsonb and not v_link.collect_sensitive then
      raise exception 'sensitive data not collected by this link' using errcode = '22023';
    end if;
    select coalesce(array_agg(k order by k), '{}') into v_fields
    from (
      select jsonb_object_keys(private.patch_to_columns(v_personal, v_personal_allowed)) k
      union
      select jsonb_object_keys(private.patch_to_columns(v_sensitive, v_sensitive_allowed))
    ) f;
    if cardinality(v_fields) = 0 and v_sub.files_submitted = 0 then
      raise exception 'nothing to submit' using errcode = '22023';
    end if;

    if v_personal <> '{}'::jsonb then
      perform private.apply_personal_patch(v_link.organization_id, v_link.employee_id, v_personal,
        v_personal_allowed, null, 'preboarding');
    end if;
    if v_sensitive <> '{}'::jsonb then
      perform private.apply_sensitive_patch(v_link.organization_id, v_link.employee_id, v_sensitive,
        v_sensitive_allowed, null, 'preboarding');
    end if;

    update public.preboarding_submissions set submitted_at = now(), submit_ip = p_ip, fields_submitted = v_fields
    where id = v_sub.id;
    update public.preboarding_links set completed_at = now() where id = v_link.id;
    update public.preboarding_links set revoked_at = now()
    where organization_id = v_link.organization_id and employee_id = v_link.employee_id
      and id <> v_link.id and revoked_at is null and completed_at is null and expires_at > now();

    select e.full_name into v_name from public.employees e
    where e.organization_id = v_link.organization_id and e.id = v_link.employee_id;
    insert into public.org_notifications (organization_id, kind, module, employee_id, params)
    values (v_link.organization_id, 'preboarding_submitted', 'onboarding', v_link.employee_id,
      jsonb_build_object('employeeName', v_name, 'files', v_sub.files_submitted, 'fields', cardinality(v_fields)));

    -- B4: mail to subscribed active members who still hold onboarding:view, if the org enabled it.
    if exists (select 1 from public.email_automations a
               where a.organization_id = v_link.organization_id and a.type = 'preboarding_submitted_hr'
                 and a.enabled) then
      for v_member in
        select s.user_id, u.email::text as email
        from public.email_member_subscriptions s
        join public.memberships m on m.organization_id = s.organization_id and m.user_id = s.user_id
        join auth.users u on u.id = s.user_id
        where s.organization_id = v_link.organization_id and s.type = 'preboarding_submitted'
          and m.status = 'active'
          and (m.role in ('owner', 'admin') or exists (
            select 1 from public.module_permissions p
            where p.membership_id = m.id and p.module = 'onboarding' and p.access >= 'view'))
      loop
        perform private.email_enqueue_auto(v_link.organization_id, 'preboarding_submitted',
          'preboarding_submitted', null, 'member', v_member.user_id, v_member.email,
          jsonb_build_object('employeeId', v_link.employee_id, 'submissionId', v_sub.id),
          'pb_submitted:' || v_sub.id || ':' || v_member.user_id);
      end loop;
    end if;

    perform private.write_audit(v_link.organization_id, 'preboarding.submitted', 'employee',
      v_link.employee_id::text, jsonb_build_object('linkId', v_link.id, 'fields', to_jsonb(v_fields),
        'files', v_sub.files_submitted), p_ip);
  exception
    when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      if v_constraint = 'employee_sensitive_org_document_key' then
        return jsonb_build_object('status', 'duplicate_document');
      end if;
      return jsonb_build_object('status', 'invalid');
    when sqlstate '22000' or sqlstate '22001' or sqlstate '22003' or sqlstate '22007' or sqlstate '22008'
      or sqlstate '22023' or sqlstate '22P02' or sqlstate '23502' or sqlstate '23514' or sqlstate '2202E' then
      return jsonb_build_object('status', 'invalid');
  end;
  return jsonb_build_object('status', 'ok');
end;
$$;

-- ---------------------------------------------------------------------------
-- Service role only: public endpoints and the sending worker
-- ---------------------------------------------------------------------------
-- Public wrapper of private.rate_limit_hit (the Data API does not expose `private`). Buckets
-- must start with "pub:" so they never collide with internal ones.
create or replace function public.consume_rate_limit(p_bucket text, p_max integer, p_window_seconds integer)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_bucket is null or p_bucket !~ '^pub:' or length(p_bucket) > 200
     or p_max is null or p_max < 1 or p_window_seconds is null or p_window_seconds not between 1 and 86400 then
    raise exception 'invalid rate limit' using errcode = '22023';
  end if;
  return private.rate_limit_hit(p_bucket, p_max, p_window_seconds);
end;
$$;

-- p_fields: firstName, lastName, email, company, country, phone, plan, employees, message,
-- consent (must be true). p_extra (demo): {"day": "yyyy-mm-dd", "slot": "morning"|"afternoon"}.
create or replace function public.submit_public_lead(
  p_form public.lead_form,
  p_fields jsonb,
  p_extra jsonb,
  p_ip_hash text,
  p_notify_to text
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_extra jsonb := coalesce(p_extra, '{}'::jsonb);
begin
  if p_form is null or p_fields is null or jsonb_typeof(p_fields) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_fields) k
                where k not in ('firstName', 'lastName', 'email', 'company', 'country', 'phone', 'plan',
                                'employees', 'message', 'consent'))
     or p_fields -> 'consent' is distinct from 'true'::jsonb then
    raise exception 'invalid lead' using errcode = '22023';
  end if;
  if jsonb_typeof(v_extra) <> 'object'
     or exists (select 1 from jsonb_object_keys(v_extra) k where k not in ('day', 'slot'))
     or (v_extra ? 'slot' and v_extra ->> 'slot' not in ('morning', 'afternoon'))
     or (v_extra ? 'day' and coalesce(v_extra ->> 'day', '') !~ '^\d{4}-\d{2}-\d{2}$') then
    raise exception 'invalid lead' using errcode = '22023';
  end if;
  insert into public.public_leads (form, first_name, last_name, email, company, country, phone, plan, employees,
    message, extra, consent_at, ip_hash)
  values (p_form, p_fields ->> 'firstName', nullif(p_fields ->> 'lastName', ''),
    private.email_normalize(p_fields ->> 'email'), nullif(p_fields ->> 'company', ''),
    nullif(p_fields ->> 'country', ''), nullif(p_fields ->> 'phone', ''), nullif(p_fields ->> 'plan', ''),
    nullif(p_fields ->> 'employees', ''), nullif(p_fields ->> 'message', ''), v_extra, now(), p_ip_hash)
  returning id into v_id;
  if private.email_normalize(p_notify_to) is not null then
    perform private.email_enqueue(null, 'lead_notification', 'lead_notification', null, 'system', null,
      p_notify_to, jsonb_build_object('leadId', v_id), null, null, null, 'lead:' || v_id, false);
  end if;
  return v_id;
end;
$$;

-- Takes up to p_limit due rows (queued and due, or `sending` with an expired lease) and leases
-- them. Rows whose address got suppressed meanwhile are marked and not returned; an expired
-- lease on the last attempt ends as failed / lease_expired.
create or replace function public.email_claim_batch(p_limit integer default 20, p_lease_seconds integer default 120)
returns setof public.email_outbox
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(c.id), '{}') into v_ids from (
    select o.id from public.email_outbox o
    where (o.status = 'queued' and o.next_attempt_at <= now())
       or (o.status = 'sending' and o.locked_until < now())
    order by o.next_attempt_at, o.id
    limit least(greatest(coalesce(p_limit, 20), 1), 100)
    for update skip locked
  ) c;
  return query select * from private.email_lease(v_ids, coalesce(p_lease_seconds, 120));
end;
$$;

create or replace function public.email_claim(p_id uuid, p_lease_seconds integer default 60)
returns setof public.email_outbox
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select coalesce(array_agg(c.id), '{}') into v_ids from (
    select o.id from public.email_outbox o
    where o.id = p_id
      and ((o.status = 'queued' and o.next_attempt_at <= now())
           or (o.status = 'sending' and o.locked_until < now()))
    for update skip locked
  ) c;
  return query select * from private.email_lease(v_ids, coalesce(p_lease_seconds, 60));
end;
$$;

-- Leases already-locked rows (called by the two claim functions).
create or replace function private.email_lease(p_ids uuid[], p_lease_seconds integer)
returns setof public.email_outbox
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_lease_seconds is null or p_lease_seconds not between 5 and 900 then
    raise exception 'invalid lease' using errcode = '22023';
  end if;
  update public.email_outbox o set status = 'suppressed', last_error_code = 'suppressed_address', locked_until = null
  where o.id = any (p_ids)
    and exists (select 1 from public.email_suppressions s where s.address = o.to_address);
  update public.email_outbox o set status = 'failed', last_error_code = 'lease_expired', locked_until = null
  where o.id = any (p_ids) and o.status = 'sending' and o.attempts >= 5;
  return query
  update public.email_outbox o
  set status = 'sending', attempts = o.attempts + 1,
      locked_until = now() + make_interval(secs => p_lease_seconds)
  where o.id = any (p_ids) and o.status in ('queued', 'sending') and o.attempts < 5
  returning o.*;
end;
$$;

-- Everything the renderer needs, read on the server. `link` is null when the row has no link or
-- the link is no longer usable (revoked, expired, accepted / completed, or legacy without nonce).
create or replace function public.email_render_context(p_id uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  o public.email_outbox;
  v_org jsonb;
  v_locale text := 'es';
  v_recipient jsonb := '{}'::jsonb;
  v_vars jsonb := '{}'::jsonb;
  v_template jsonb;
  v_link jsonb;
  v_org_name text;
  v_lead jsonb;
begin
  select * into o from public.email_outbox x where x.id = p_id;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  if o.organization_id is not null then
    select jsonb_build_object('id', g.id, 'displayName', coalesce(g.display_name, g.name), 'logoPath', g.logo_path,
             'replyTo', g.reply_to_email, 'timezone', g.timezone, 'locale', g.default_locale),
           coalesce(g.display_name, g.name), g.default_locale
      into v_org, v_org_name, v_locale
    from public.organizations g where g.id = o.organization_id;
  end if;

  if o.recipient_type = 'employee' and o.recipient_id is not null then
    select jsonb_build_object('firstName', e.first_name, 'locale', v_locale),
           jsonb_build_object('nombre', e.first_name, 'apellido', e.last_name, 'puesto', e.position,
             'area', d.name, 'ubicacion', nullif(concat_ws(', ', nullif(l.city, ''), l.country), ''),
             'fecha_ingreso', to_char(e.hire_date, 'YYYY-MM-DD'))
      into v_recipient, v_vars
    from public.employees e
    left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
    left join public.locations l on l.organization_id = e.organization_id and l.id = e.location_id
    where e.organization_id = o.organization_id and e.id = o.recipient_id;
  elsif o.recipient_type = 'member' and o.recipient_id is not null then
    select jsonb_build_object('firstName', p.first_name, 'locale', coalesce(p.locale, v_locale)),
           jsonb_build_object('nombre', p.first_name, 'apellido', p.last_name)
      into v_recipient, v_vars
    from public.profiles p where p.user_id = o.recipient_id;
  else
    v_recipient := jsonb_build_object('firstName', null, 'locale', v_locale);
  end if;
  v_recipient := coalesce(v_recipient, jsonb_build_object('firstName', null, 'locale', v_locale));
  v_vars := coalesce(v_vars, '{}'::jsonb) || jsonb_build_object('empresa', v_org_name);

  -- System mails: the names they print, read here (params hold ids only).
  if o.kind = 'document_reminder' and private.is_uuid(o.params ->> 'documentId') then
    v_vars := v_vars || coalesce((select jsonb_build_object('documento', d.name) from public.documents d
      where d.organization_id = o.organization_id and d.id = (o.params ->> 'documentId')::uuid), '{}'::jsonb);
  elsif o.kind = 'preboarding_submitted' and private.is_uuid(o.params ->> 'employeeId') then
    v_vars := v_vars || coalesce((select jsonb_build_object('nombre_ingresante', e.first_name,
        'apellido_ingresante', e.last_name) from public.employees e
      where e.organization_id = o.organization_id and e.id = (o.params ->> 'employeeId')::uuid), '{}'::jsonb);
  elsif o.kind = 'lead_notification' and private.is_uuid(o.params ->> 'leadId') then
    select jsonb_build_object('form', l.form, 'first_name', l.first_name, 'last_name', l.last_name,
             'email', l.email, 'company', l.company, 'country', l.country, 'phone', l.phone, 'plan', l.plan,
             'employees', l.employees, 'message', l.message, 'extra', l.extra, 'created_at', l.created_at)
      into v_lead
    from public.public_leads l where l.id = (o.params ->> 'leadId')::uuid;
  end if;

  if o.template_id is not null and o.kind in ('template', 'automation') then
    select jsonb_build_object('id', t.id, 'subject', t.subject, 'body', t.body)
      into v_template
    from public.email_templates t where t.organization_id = o.organization_id and t.id = o.template_id;
  end if;

  if o.link_table = 'invitations' then
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', i.token_nonce, 'expiresAt', i.expires_at)
      into v_link
    from public.invitations i
    where i.id = o.link_id and i.organization_id = o.organization_id and i.token_nonce is not null
      and i.revoked_at is null and i.accepted_at is null and i.expires_at > now();
  elsif o.link_table = 'preboarding_links' then
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', pl.token_nonce, 'expiresAt', pl.expires_at)
      into v_link
    from public.preboarding_links pl
    where pl.id = o.link_id and pl.organization_id = o.organization_id and pl.token_nonce is not null
      and pl.revoked_at is null and pl.completed_at is null and pl.expires_at > now();
  end if;

  return jsonb_build_object(
    'id', o.id, 'kind', o.kind, 'templateKey', o.template_key, 'params', o.params,
    'toAddress', o.to_address, 'idempotencyKey', o.idempotency_key, 'status', o.status,
    'attempts', o.attempts, 'org', v_org, 'recipient', v_recipient, 'variables', v_vars,
    'template', v_template, 'hasLink', o.link_table is not null, 'link', v_link, 'lead', v_lead);
end;
$$;

create or replace function public.email_mark_sent(p_id uuid, p_provider_message_id text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_provider_message_id is not null and length(p_provider_message_id) > 128 then
    raise exception 'invalid message id' using errcode = '22023';
  end if;
  update public.email_outbox set status = 'sent', sent_at = now(), locked_until = null,
    provider_message_id = p_provider_message_id, last_error_code = null
  where id = p_id and status = 'sending';
end;
$$;

create or replace function public.email_mark_failed(p_id uuid, p_error_code text, p_permanent boolean)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_code text := coalesce(p_error_code, 'unknown');
begin
  if v_code !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'invalid error code' using errcode = '22023';
  end if;
  update public.email_outbox o set
    status = case when coalesce(p_permanent, false) or o.attempts >= 5 then 'failed' else 'queued' end::public.email_status,
    next_attempt_at = case when coalesce(p_permanent, false) or o.attempts >= 5 then o.next_attempt_at
                           else now() + private.email_backoff(o.attempts) end,
    locked_until = null,
    last_error_code = v_code
  where o.id = p_id and o.status = 'sending';
end;
$$;

-- Staging allowlist, demo addresses (decided by the worker).
create or replace function public.email_mark_suppressed(p_id uuid, p_status public.email_status, p_reason text)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
begin
  if p_status is null or p_status not in ('suppressed', 'suppressed_env')
     or p_reason is null or p_reason !~ '^[a-z0-9_]{1,64}$' then
    raise exception 'invalid suppression' using errcode = '22023';
  end if;
  update public.email_outbox set status = p_status, last_error_code = p_reason, locked_until = null
  where id = p_id and status in ('queued', 'sending');
end;
$$;

-- Provider webhook (after the signature check). Idempotent on provider_event_id: false = duplicate.
create or replace function public.email_record_event(
  p_provider_event_id text,
  p_provider_message_id text,
  p_type public.email_event_type,
  p_payload jsonb,
  p_occurred_at timestamptz,
  p_hard_bounce boolean
)
returns boolean
language plpgsql volatile security definer set search_path = ''
as $$
declare
  o public.email_outbox;
  v_event bigint;
begin
  if p_provider_event_id is null or p_type is null then
    raise exception 'invalid event' using errcode = '22023';
  end if;
  if p_provider_message_id is not null then
    select * into o from public.email_outbox x where x.provider_message_id = p_provider_message_id;
  end if;
  insert into public.email_events (provider_event_id, outbox_id, organization_id, type, payload, occurred_at)
  values (p_provider_event_id, o.id, o.organization_id, p_type, coalesce(p_payload, '{}'::jsonb),
    coalesce(p_occurred_at, now()))
  on conflict (provider_event_id) do nothing
  returning id into v_event;
  if v_event is null then
    return false;
  end if;
  if o.to_address is not null and (p_type = 'complained' or (p_type = 'bounced' and coalesce(p_hard_bounce, false))) then
    insert into public.email_suppressions (address, reason, source_event_id)
    values (private.email_normalize(o.to_address::text),
      case when p_type = 'complained' then 'complained' else 'bounced' end::public.email_suppression_reason, v_event)
    on conflict (address) do nothing;
  end if;
  return true;
end;
$$;

-- Same-day date for a month/day anniversary: Feb 29 falls on Feb 28 in non-leap years.
create or replace function private.email_same_day(p_date date, p_today date)
returns boolean
language sql immutable set search_path = ''
as $$
  select p_date is not null and (
    (extract(month from p_date) = extract(month from p_today) and extract(day from p_date) = extract(day from p_today))
    or (extract(month from p_date) = 2 and extract(day from p_date) = 29
        and extract(month from p_today) = 2 and extract(day from p_today) = 28
        and extract(day from (make_date(extract(year from p_today)::int, 3, 1) - 1)) = 28)
  );
$$;

-- Hourly-local automations (T6 calls it every 15 minutes; the date-keyed idempotency key makes
-- repeated runs within the same local hour a no-op). Returns how many new rows were enqueued.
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
        where dr.organization_id = a.organization_id and dr.status = 'pending' and e.stage <> 'exited'
          and dr.sent_on <= v_today - v_days
          and (dr.reminded_at is null or dr.reminded_at < v_now - make_interval(days => v_days))
      loop
        v_key := 'auto:document_reminder:' || r.id || ':' || v_today;
        continue when exists (select 1 from public.email_outbox o where o.idempotency_key = v_key);
        update public.document_recipients set reminded_at = v_now where id = r.id;
        perform private.email_enqueue_auto(a.organization_id, 'document_reminder', 'document_reminder', null,
          'employee', r.employee_id, private.employee_mail(a.organization_id, r.employee_id, false),
          jsonb_build_object('documentId', r.document_id, 'recipientId', r.id, 'automatic', true), v_key);
        v_count := v_count + 1;
      end loop;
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

-- Retention (decision 13): addresses after 90 days, events after 180, leads after 365.
create or replace function public.email_purge(p_now timestamptz default now())
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_now timestamptz := coalesce(p_now, now());
  v_addresses integer;
  v_events integer;
  v_leads integer;
begin
  update public.email_outbox set to_address = null, address_purged_at = v_now
  where to_address is not null and created_at < v_now - interval '90 days';
  get diagnostics v_addresses = row_count;
  delete from public.email_events where received_at < v_now - interval '180 days';
  get diagnostics v_events = row_count;
  delete from public.public_leads where created_at < v_now - interval '365 days';
  get diagnostics v_leads = row_count;
  return jsonb_build_object('addresses', v_addresses, 'events', v_events, 'leads', v_leads);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------
revoke all on public.email_outbox, public.email_events, public.email_suppressions, public.email_templates,
  public.email_automations, public.email_member_subscriptions, public.public_leads
  from public, anon, authenticated, service_role;
revoke all on sequence public.email_events_id_seq from public, anon, authenticated, service_role;
grant select on public.email_templates, public.email_automations, public.email_member_subscriptions
  to authenticated;

revoke all on function
  private.email_normalize(text),
  private.email_reserved(text),
  private.email_daily_cap(uuid),
  private.email_backoff(smallint),
  private.email_enqueue(uuid, public.email_kind, text, uuid, public.email_recipient_type, uuid, text, jsonb, text,
    uuid, text, text, boolean),
  private.email_enqueue_auto(uuid, public.email_kind, text, uuid, public.email_recipient_type, uuid, text, jsonb, text),
  private.employee_mail(uuid, uuid, boolean),
  private.issue_preboarding_link_core(uuid, uuid, text, text, timestamptz, inet, boolean),
  private.email_lease(uuid[], integer),
  private.email_same_day(date, date)
  from public, anon, authenticated, service_role;

revoke all on function
  public.create_invitation(uuid, text, public.member_role, jsonb, text, text, timestamptz, boolean, inet),
  public.resend_invitation(uuid, uuid, inet),
  public.issue_preboarding_link_derived(uuid, uuid, text, text, timestamptz, boolean, inet, boolean),
  public.send_preboarding_link(uuid, uuid, inet),
  public.send_email_template(uuid, uuid, jsonb, jsonb, inet),
  public.create_email_template(uuid, jsonb, inet),
  public.update_email_template(uuid, uuid, jsonb, inet),
  public.archive_email_template(uuid, uuid, boolean, inet),
  public.copy_email_template(uuid, text, jsonb, inet),
  public.list_email_outbox(uuid, integer, timestamptz),
  public.save_email_automation(uuid, public.email_automation_type, jsonb, inet),
  public.set_email_subscription(uuid, text, boolean)
  from public, anon, service_role;
grant execute on function
  public.create_invitation(uuid, text, public.member_role, jsonb, text, text, timestamptz, boolean, inet),
  public.resend_invitation(uuid, uuid, inet),
  public.issue_preboarding_link_derived(uuid, uuid, text, text, timestamptz, boolean, inet, boolean),
  public.send_preboarding_link(uuid, uuid, inet),
  public.send_email_template(uuid, uuid, jsonb, jsonb, inet),
  public.create_email_template(uuid, jsonb, inet),
  public.update_email_template(uuid, uuid, jsonb, inet),
  public.archive_email_template(uuid, uuid, boolean, inet),
  public.copy_email_template(uuid, text, jsonb, inet),
  public.list_email_outbox(uuid, integer, timestamptz),
  public.save_email_automation(uuid, public.email_automation_type, jsonb, inet),
  public.set_email_subscription(uuid, text, boolean)
  to authenticated;

revoke all on function
  public.consume_rate_limit(text, integer, integer),
  public.submit_public_lead(public.lead_form, jsonb, jsonb, text, text),
  public.email_claim_batch(integer, integer),
  public.email_claim(uuid, integer),
  public.email_render_context(uuid),
  public.email_mark_sent(uuid, text),
  public.email_mark_failed(uuid, text, boolean),
  public.email_mark_suppressed(uuid, public.email_status, text),
  public.email_record_event(text, text, public.email_event_type, jsonb, timestamptz, boolean),
  public.email_run_automations(timestamptz),
  public.email_purge(timestamptz)
  from public, anon, authenticated;
grant execute on function
  public.consume_rate_limit(text, integer, integer),
  public.submit_public_lead(public.lead_form, jsonb, jsonb, text, text),
  public.email_claim_batch(integer, integer),
  public.email_claim(uuid, integer),
  public.email_render_context(uuid),
  public.email_mark_sent(uuid, text),
  public.email_mark_failed(uuid, text, boolean),
  public.email_mark_suppressed(uuid, public.email_status, text),
  public.email_record_event(text, text, public.email_event_type, jsonb, timestamptz, boolean),
  public.email_run_automations(timestamptz),
  public.email_purge(timestamptz)
  to service_role;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.email_outbox enable row level security;
alter table public.email_outbox force row level security;
alter table public.email_events enable row level security;
alter table public.email_events force row level security;
alter table public.email_suppressions enable row level security;
alter table public.email_suppressions force row level security;
alter table public.email_templates enable row level security;
alter table public.email_templates force row level security;
alter table public.email_automations enable row level security;
alter table public.email_automations force row level security;
alter table public.email_member_subscriptions enable row level security;
alter table public.email_member_subscriptions force row level security;
alter table public.public_leads enable row level security;
alter table public.public_leads force row level security;

-- email_outbox, email_events, email_suppressions, public_leads: no policy (RPCs only).
create policy email_templates_select on public.email_templates for select to authenticated
  using ((select private.can_access(organization_id, 'templates', 'view')));
create policy email_automations_select on public.email_automations for select to authenticated
  using ((select private.has_role(organization_id, array['owner', 'admin']::public.member_role[])));
create policy email_member_subscriptions_select on public.email_member_subscriptions for select to authenticated
  using (
    user_id = (select auth.uid()) and (select private.is_member(organization_id))
    or (select private.has_role(organization_id, array['owner', 'admin']::public.member_role[]))
  );

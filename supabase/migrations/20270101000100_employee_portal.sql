-- B14 part A: employee portal (docs/B14-DESIGN.md, decisions 1 to 6 and 31).
--
-- An employee signs in with a Supabase Auth user linked to their record by employee_accounts,
-- WITHOUT a membership: no existing policy lets them read anything (every policy requires a
-- membership), and everything the portal shows goes through security definer RPCs bound to
-- auth.uid() -> employee_accounts -> employee_id (private.current_employee).
--
-- Redefines public.email_render_context (last body: 20261222000100_buddy.sql) and the two
-- email_outbox link checks (last: 20261222000100_buddy.sql). No later migration in develop
-- touches them (ordering rule, docs/plan/README.md).

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create type public.employee_account_origin as enum ('portal_invitation', 'member_link');

create table public.employee_accounts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  user_id uuid not null references auth.users (id) on delete cascade,
  origin public.employee_account_origin not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  revoked_at timestamptz,
  revoked_by uuid references auth.users (id) on delete set null,
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create unique index employee_accounts_live_employee_key on public.employee_accounts (organization_id, employee_id)
  where revoked_at is null;
create unique index employee_accounts_live_user_key on public.employee_accounts (organization_id, user_id)
  where revoked_at is null;
create index employee_accounts_user_idx on public.employee_accounts (user_id);
create index employee_accounts_created_by_idx on public.employee_accounts (created_by);
create index employee_accounts_revoked_by_idx on public.employee_accounts (revoked_by);

create table public.portal_invitations (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  employee_id uuid not null,
  email extensions.citext not null check (email ~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' and length(email) <= 254),
  token_nonce text not null check (token_nonce ~ '^[A-Za-z0-9_-]{22}$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  accepted_at timestamptz,
  accepted_user_id uuid references auth.users (id) on delete set null,
  revoked_at timestamptz,
  send_count smallint not null default 1 check (send_count between 1 and 5),
  invited_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id),
  check (expires_at <= created_at + interval '30 days'),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade
);
create unique index portal_invitations_pending_key on public.portal_invitations (organization_id, employee_id)
  where accepted_at is null and revoked_at is null;
create index portal_invitations_invited_by_idx on public.portal_invitations (invited_by);
create index portal_invitations_accepted_user_idx on public.portal_invitations (accepted_user_id);

create trigger portal_invitations_updated_at before update on public.portal_invitations
  for each row execute function private.set_updated_at();

-- Rows never move between organizations.
create or replace function private.portal_same_org()
returns trigger
language plpgsql set search_path = ''
as $$
begin
  if new.organization_id <> old.organization_id then
    raise exception 'organization cannot change' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger employee_accounts_same_org before update on public.employee_accounts
  for each row execute function private.portal_same_org();
create trigger portal_invitations_same_org before update on public.portal_invitations
  for each row execute function private.portal_same_org();

-- Outbox: the portal invitation link travels like the other derived links.
alter table public.email_outbox drop constraint email_outbox_link_table_check;
alter table public.email_outbox add constraint email_outbox_link_table_check
  check (link_table in ('invitations', 'preboarding_links', 'survey_invitations', 'signature_links',
    'onboarding_buddy_links', 'portal_invitations'));
alter table public.email_outbox drop constraint email_outbox_link_purpose_check;
alter table public.email_outbox add constraint email_outbox_link_purpose_check
  check (link_purpose in ('invitation', 'preboarding', 'survey', 'signature', 'buddy_kit', 'portal_invite'));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- The employee linked to auth.uid() in p_org: live account, record not exited, and not an
-- offboarding whose exit date already passed (decision 5).
create or replace function private.current_employee(p_org uuid)
returns uuid
language sql stable security definer set search_path = ''
as $$
  select a.employee_id
  from public.employee_accounts a
  join public.employees e on e.organization_id = a.organization_id and e.id = a.employee_id
  where p_org is not null and a.organization_id = p_org and a.user_id = (select auth.uid())
    and a.revoked_at is null and e.stage <> 'exited'
    and (e.exit_date is null or e.exit_date >= private.org_today(p_org))
  limit 1;
$$;

-- Audit for RPCs a portal account can call (decision 31). Same insert as write_audit, but the
-- caller may be a portal account without membership. service_role / direct sessions pass.
create or replace function private.write_portal_audit(
  p_org uuid,
  p_action text,
  p_target_type text default null,
  p_target_id text default null,
  p_metadata jsonb default '{}'::jsonb,
  p_ip inet default null
)
returns bigint
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_actor uuid := null;
  v_id bigint;
begin
  if (select auth.role()) is distinct from 'service_role'
     and ((select auth.role()) is not null or (select auth.uid()) is not null) then
    v_actor := (select auth.uid());
    if v_actor is null or p_org is null
       or (private.current_employee(p_org) is null and not private.is_member(p_org)) then
      raise exception 'not allowed to audit in organization' using errcode = '42501';
    end if;
  end if;
  insert into public.audit_log (organization_id, actor_user_id, action, target_type, target_id, metadata, ip)
  values (p_org, v_actor, p_action, p_target_type, p_target_id, coalesce(p_metadata, '{}'::jsonb), p_ip)
  returning id into v_id;
  return v_id;
end;
$$;

-- Decision 5: leaving the company revokes live accounts and pending invitations at once.
create or replace function private.employees_portal_on_exit()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  r record;
begin
  if new.stage = 'exited' and old.stage is distinct from 'exited' then
    for r in
      update public.employee_accounts a set revoked_at = now(), revoked_by = (select auth.uid())
      where a.organization_id = new.organization_id and a.employee_id = new.id and a.revoked_at is null
      returning a.id
    loop
      perform private.write_audit(new.organization_id, 'employee_account.revoked', 'employee_account', r.id::text,
        jsonb_build_object('employeeId', new.id, 'reason', 'exited'), null);
    end loop;
    update public.portal_invitations i set revoked_at = now()
    where i.organization_id = new.organization_id and i.employee_id = new.id
      and i.accepted_at is null and i.revoked_at is null;
  end if;
  return new;
end;
$$;
create trigger employees_portal_on_exit after update of stage on public.employees
  for each row execute function private.employees_portal_on_exit();

-- Remaining invitations that fit in today's org cap, keeping a reserve of 100 for automatic
-- mails (decision 2). Suppressed rows (sandbox, quota) do not count, like email_enqueue.
create or replace function private.portal_invite_capacity(p_org uuid)
returns integer
language sql stable security definer set search_path = ''
as $$
  select greatest(0, private.email_daily_cap(p_org) - 100 - (
    select count(*)::integer from public.email_outbox o
    where o.organization_id = p_org
      and o.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
      and o.status in ('queued', 'sending', 'sent', 'failed')));
$$;

-- ---------------------------------------------------------------------------
-- Portal reads (portal account or linked member)
-- ---------------------------------------------------------------------------
create or replace function public.portal_accounts()
returns table (
  account_id uuid,
  organization_id uuid,
  organization_name text,
  organization_timezone text,
  logo_path text,
  employee_id uuid,
  first_name text
)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.organization_id, coalesce(g.display_name, g.name), g.timezone, g.logo_path, a.employee_id,
         e.first_name
  from public.employee_accounts a
  join public.organizations g on g.id = a.organization_id
  join public.employees e on e.organization_id = a.organization_id and e.id = a.employee_id
  where a.user_id = (select auth.uid()) and a.revoked_at is null and e.stage <> 'exited'
    and (e.exit_date is null or e.exit_date >= private.org_today(a.organization_id))
  order by a.created_at, a.id;
$$;

create or replace function public.portal_me(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
  v jsonb;
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select jsonb_build_object(
      'employeeId', e.id, 'firstName', e.first_name, 'lastName', e.last_name, 'position', e.position,
      'department', d.name, 'hireDate', e.hire_date, 'stage', e.stage,
      'managerName', nullif(trim(coalesce(m.first_name, '') || ' ' || coalesce(m.last_name, '')), ''),
      'hasReports', exists (select 1 from public.employees r where r.organization_id = e.organization_id
                              and r.manager_id = e.id and r.stage <> 'exited'),
      'organization', jsonb_build_object('id', g.id, 'name', coalesce(g.display_name, g.name),
                        'timezone', g.timezone, 'locale', g.default_locale, 'logoPath', g.logo_path))
    into v
  from public.employees e
  join public.organizations g on g.id = e.organization_id
  left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
  left join public.employees m on m.organization_id = e.organization_id and m.id = e.manager_id
  where e.organization_id = p_org and e.id = v_emp;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- HR: invitations and accounts (records:edit / records:view)
-- ---------------------------------------------------------------------------
-- p_items: [{employeeId, email, tokenHash, tokenNonce}] (1 to 200). All or nothing.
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

create or replace function public.list_portal_access(p_org uuid, p_employee uuid default null)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'view');
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'employeeId', e.id,
      'account', (select jsonb_build_object('id', a.id, 'origin', a.origin, 'createdAt', a.created_at)
                  from public.employee_accounts a
                  where a.organization_id = e.organization_id and a.employee_id = e.id and a.revoked_at is null
                  limit 1),
      'lastRevokedAt', (select max(a.revoked_at) from public.employee_accounts a
                        where a.organization_id = e.organization_id and a.employee_id = e.id),
      'invitation', (select jsonb_build_object('id', i.id, 'email', i.email, 'expiresAt', i.expires_at,
                              'sendCount', i.send_count, 'createdAt', i.created_at,
                              'status', case when i.accepted_at is not null then 'accepted'
                                             when i.revoked_at is not null then 'revoked'
                                             when i.expires_at <= now() then 'expired'
                                             else 'pending' end)
                     from public.portal_invitations i
                     where i.organization_id = e.organization_id and i.employee_id = e.id
                     order by i.created_at desc limit 1)
    ) order by e.id)
    from public.employees e
    where e.organization_id = p_org and (p_employee is null or e.id = p_employee)
      and (exists (select 1 from public.employee_accounts a where a.organization_id = e.organization_id and a.employee_id = e.id)
           or exists (select 1 from public.portal_invitations i where i.organization_id = e.organization_id and i.employee_id = e.id))
  ), '[]'::jsonb);
end;
$$;

create or replace function public.resend_portal_invitation(p_org uuid, p_invitation uuid, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.portal_invitations;
  v_outbox uuid;
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  select * into v from public.portal_invitations i
  where i.id = p_invitation and i.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.accepted_at is not null or v.revoked_at is not null or v.expires_at <= now() then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  if v.send_count >= 5 then
    raise exception 'too_many_sends' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.employees e where e.organization_id = p_org and e.id = v.employee_id
             and e.stage = 'exited') then
    raise exception 'employee_exited' using errcode = 'P0001';
  end if;
  update public.portal_invitations set send_count = send_count + 1 where id = v.id;
  v_outbox := private.email_enqueue(p_org, 'portal_invitation', 'portal_invitation', null, 'employee', v.employee_id,
    v.email::text, jsonb_build_object('invitationId', v.id), 'portal_invitations', v.id, 'portal_invite',
    'portal:invite:' || v.id || ':' || (v.send_count + 1), true);
  perform private.write_audit(p_org, 'portal_invitation.resent', 'portal_invitation', v.id::text,
    jsonb_build_object('employeeId', v.employee_id, 'sendCount', v.send_count + 1), p_ip);
  return v_outbox;
end;
$$;

create or replace function public.revoke_portal_invitation(p_org uuid, p_invitation uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.portal_invitations;
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  select * into v from public.portal_invitations i
  where i.id = p_invitation and i.organization_id = p_org for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v.accepted_at is not null or v.revoked_at is not null then
    raise exception 'invalid_transition' using errcode = 'P0001';
  end if;
  update public.portal_invitations set revoked_at = now() where id = v.id;
  perform private.write_audit(p_org, 'portal_invitation.revoked', 'portal_invitation', v.id::text,
    jsonb_build_object('employeeId', v.employee_id), p_ip);
end;
$$;

create or replace function public.revoke_employee_account(p_org uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  update public.employee_accounts a set revoked_at = now(), revoked_by = (select auth.uid())
  where a.organization_id = p_org and a.employee_id = p_employee and a.revoked_at is null
  returning a.id into v_id;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'employee_account.revoked', 'employee_account', v_id::text,
    jsonb_build_object('employeeId', p_employee, 'reason', 'hr'), p_ip);
end;
$$;

-- records:edit: the two addresses of a record the invitation may use (decision 2).
create or replace function public.portal_invite_addresses(p_org uuid, p_employee uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v jsonb;
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  select jsonb_build_object('work', e.work_email, 'personal', p.personal_email, 'stage', e.stage)
    into v
  from public.employees e
  left join public.employee_personal p on p.organization_id = e.organization_id and p.employee_id = e.id
  where e.organization_id = p_org and e.id = p_employee;
  if v is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return v;
end;
$$;

-- records:edit: candidates of the bulk invitation (not exited, no live account, with an address;
-- default address: work, else personal) and how many invitations fit in today's quota.
create or replace function public.portal_invite_candidates(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['records']::public.app_module[], 'edit');
  return jsonb_build_object(
    'available', private.portal_invite_capacity(p_org),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object('employeeId', e.id, 'name', e.full_name,
               'email', coalesce(e.work_email::text, p.personal_email::text),
               'pending', exists (select 1 from public.portal_invitations i where i.organization_id = e.organization_id
                                   and i.employee_id = e.id and i.accepted_at is null and i.revoked_at is null
                                   and i.expires_at > now()))
             order by e.full_name)
      from public.employees e
      left join public.employee_personal p on p.organization_id = e.organization_id and p.employee_id = e.id
      where e.organization_id = p_org and e.stage <> 'exited'
        and coalesce(e.work_email::text, p.personal_email::text) is not null
        and not exists (select 1 from public.employee_accounts a where a.organization_id = e.organization_id
                        and a.employee_id = e.id and a.revoked_at is null)), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin: members who are also employees (decision 3; owner/admin)
-- ---------------------------------------------------------------------------
create or replace function public.link_member_employee(p_org uuid, p_membership uuid, p_employee uuid,
  p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid;
  v_emp public.employees;
  v_id uuid;
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select m.user_id into v_user from public.memberships m
  where m.id = p_membership and m.organization_id = p_org and m.status = 'active';
  if v_user is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_emp := private.lock_employee(p_org, p_employee);
  if v_emp.stage = 'exited' then
    raise exception 'employee_exited' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.employee_accounts a where a.organization_id = p_org and a.revoked_at is null
             and (a.employee_id = p_employee or a.user_id = v_user)) then
    raise exception 'account_exists' using errcode = 'P0001';
  end if;
  insert into public.employee_accounts (organization_id, employee_id, user_id, origin, created_by)
  values (p_org, p_employee, v_user, 'member_link', (select auth.uid()))
  returning id into v_id;
  -- A pending portal invitation for the record is no longer needed.
  update public.portal_invitations i set revoked_at = now()
  where i.organization_id = p_org and i.employee_id = p_employee and i.accepted_at is null and i.revoked_at is null;
  perform private.write_audit(p_org, 'employee_account.linked', 'employee_account', v_id::text,
    jsonb_build_object('employeeId', p_employee, 'membershipId', p_membership), p_ip);
  return v_id;
end;
$$;

create or replace function public.unlink_member_employee(p_org uuid, p_membership uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_user uuid;
  v_id uuid;
  v_emp uuid;
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select m.user_id into v_user from public.memberships m where m.id = p_membership and m.organization_id = p_org;
  if v_user is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.employee_accounts a set revoked_at = now(), revoked_by = (select auth.uid())
  where a.organization_id = p_org and a.user_id = v_user and a.revoked_at is null
  returning a.id, a.employee_id into v_id, v_emp;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'employee_account.unlinked', 'employee_account', v_id::text,
    jsonb_build_object('employeeId', v_emp, 'membershipId', p_membership), p_ip);
end;
$$;

-- Owner/admin: live member links of the organization (for the members list).
create or replace function public.list_member_employee_links(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object('membershipId', m.id, 'employeeId', a.employee_id,
             'employeeName', e.full_name, 'accountId', a.id, 'origin', a.origin) order by e.full_name)
    from public.employee_accounts a
    join public.memberships m on m.organization_id = a.organization_id and m.user_id = a.user_id
    join public.employees e on e.organization_id = a.organization_id and e.id = a.employee_id
    where a.organization_id = p_org and a.revoked_at is null
  ), '[]'::jsonb);
end;
$$;

-- ---------------------------------------------------------------------------
-- Public acceptance (/auth/accept-portal): service_role only, after the server hashes the token
-- ---------------------------------------------------------------------------
-- Decision 2 at use time: the invited address must still be one of the record's addresses (if
-- HR corrects or replaces it, a pending invitation to the old address stops working).
create or replace function private.portal_email_in_record(p_org uuid, p_employee uuid, p_email text)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.employees e
    left join public.employee_personal p on p.organization_id = e.organization_id and p.employee_id = e.id
    where e.organization_id = p_org and e.id = p_employee and p_email is not null
      and (lower(p_email) = lower(coalesce(e.work_email::text, ''))
           or lower(p_email) = lower(coalesce(p.personal_email::text, ''))));
$$;

create or replace function private.portal_invitation_live(p_token_hash text)
returns public.portal_invitations
language sql stable security definer set search_path = ''
as $$
  select i.* from public.portal_invitations i
  join public.employees e on e.organization_id = i.organization_id and e.id = i.employee_id
  where p_token_hash ~ '^[0-9a-f]{64}$' and i.token_hash = p_token_hash
    and i.accepted_at is null and i.revoked_at is null and i.expires_at > now() and e.stage <> 'exited'
    and private.portal_email_in_record(i.organization_id, i.employee_id, i.email::text);
$$;

create or replace function public.portal_invitation_preview(p_token_hash text, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.portal_invitations;
begin
  if not private.rate_limit_hit(private.pb_ip_bucket('portal_preview', p_ip), 60, 600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  v := private.portal_invitation_live(p_token_hash);
  if v.id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if not private.rate_limit_hit('portal:preview:tok:' || v.token_hash, 60, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  return jsonb_build_object('status', 'ok', 'email', v.email,
    'orgName', (select coalesce(g.display_name, g.name) from public.organizations g where g.id = v.organization_id),
    'organizationId', v.organization_id,
    'firstName', (select e.first_name from public.employees e where e.organization_id = v.organization_id and e.id = v.employee_id),
    'lastName', (select e.last_name from public.employees e where e.organization_id = v.organization_id and e.id = v.employee_id));
end;
$$;

create or replace function public.portal_invitation_accept(p_token_hash text, p_user_id uuid, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.portal_invitations;
  v_user_email text;
  v_id uuid;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' or p_user_id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  select i.* into v from public.portal_invitations i where i.token_hash = p_token_hash for update;
  if v.id is null or v.accepted_at is not null or v.revoked_at is not null or v.expires_at <= now()
     or exists (select 1 from public.employees e where e.organization_id = v.organization_id
                and e.id = v.employee_id and e.stage = 'exited')
     or not private.portal_email_in_record(v.organization_id, v.employee_id, v.email::text) then
    return jsonb_build_object('status', 'invalid');
  end if;
  select u.email into v_user_email from auth.users u where u.id = p_user_id;
  if v_user_email is null or lower(v_user_email) <> lower(v.email::text) then
    return jsonb_build_object('status', 'invalid');
  end if;
  if exists (select 1 from public.employee_accounts a where a.organization_id = v.organization_id
             and a.user_id = p_user_id and a.revoked_at is null) then
    return jsonb_build_object('status', 'already_linked');
  end if;
  if exists (select 1 from public.employee_accounts a where a.organization_id = v.organization_id
             and a.employee_id = v.employee_id and a.revoked_at is null) then
    return jsonb_build_object('status', 'invalid');
  end if;
  insert into public.employee_accounts (organization_id, employee_id, user_id, origin, created_by)
  values (v.organization_id, v.employee_id, p_user_id, 'portal_invitation', p_user_id)
  returning id into v_id;
  update public.portal_invitations set accepted_at = now(), accepted_user_id = p_user_id where id = v.id;
  perform private.write_audit(v.organization_id, 'portal_invitation.accepted', 'portal_invitation', v.id::text,
    jsonb_build_object('employeeId', v.employee_id, 'accountId', v_id), p_ip, p_user_id);
  return jsonb_build_object('status', 'ok', 'organizationId', v.organization_id, 'accountId', v_id);
end;
$$;

-- Users with no membership (active or suspended: a suspension is reversible and the membership
-- would cascade with the user) and no live account anywhere, whose last account was revoked
-- before the cut (decision 5: purge after 90 days). service_role only.
create or replace function public.portal_orphan_users(p_revoked_before timestamptz, p_limit integer default 20)
returns setof uuid
language sql stable security definer set search_path = ''
as $$
  select a.user_id
  from public.employee_accounts a
  group by a.user_id
  having bool_and(a.revoked_at is not null) and max(a.revoked_at) < p_revoked_before
    and not exists (select 1 from public.memberships m where m.user_id = a.user_id)
  order by max(a.revoked_at)
  limit least(greatest(coalesce(p_limit, 20), 1), 100);
$$;

-- ---------------------------------------------------------------------------
-- email_render_context: same body as 20261222000100_buddy.sql plus the portal invitation branch.
-- ---------------------------------------------------------------------------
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
  v_survey jsonb;
  v_sig jsonb;
  v_otp jsonb;
  sl public.signature_links;
  sr public.document_recipients;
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
  elsif o.link_table = 'survey_invitations' then
    -- B5: usable only while the invitation is pending and the campaign is open.
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', si.token_nonce, 'expiresAt', si.expires_at)
      into v_link
    from public.survey_invitations si
    join public.survey_campaigns c on c.organization_id = si.organization_id and c.id = si.campaign_id
    where si.id = o.link_id and si.organization_id = o.organization_id
      and si.revoked_at is null and not si.responded and si.expires_at > now() and c.status = 'open';
  elsif o.link_table = 'signature_links' then
    -- B6: the link only while it can still be used for what the mail says.
    select * into sl from public.signature_links x where x.id = o.link_id and x.organization_id = o.organization_id;
    if sl.id is not null then
      select * into sr from public.document_recipients x where x.organization_id = sl.organization_id and x.id = sl.recipient_id;
    end if;
    if sl.id is not null and sr.id is not null and sl.revoked_at is null then
      if o.kind in ('signature_request', 'signature_reminder') and sr.status = 'pending' and sl.expires_at > now() then
        v_link := jsonb_build_object('purpose', o.link_purpose, 'nonce', sl.token_nonce, 'expiresAt', sl.expires_at);
      elsif o.kind = 'signature_otp' and sr.status = 'pending' and sl.expires_at > now()
            and sl.otp_nonce is not null and sl.otp_expires_at > now()
            and (o.params ->> 'n') = sl.otp_sent_count::text then
        -- Only the code that is still the live one; an older request is never mailed.
        v_link := jsonb_build_object('purpose', o.link_purpose, 'nonce', sl.token_nonce, 'expiresAt', sl.expires_at);
        v_otp := jsonb_build_object('nonce', sl.otp_nonce, 'expiresAt', sl.otp_expires_at);
      elsif o.kind = 'signature_receipt' and sr.status = 'signed' and sr.signed_at > now() - interval '30 days' then
        v_link := jsonb_build_object('purpose', o.link_purpose, 'nonce', sl.token_nonce, 'expiresAt',
          sr.signed_at + interval '30 days');
      end if;
      select jsonb_build_object('documentName', d.name, 'dueDate', d.due_date, 'expiresAt', sl.expires_at,
               'documentSha256', sl.document_sha256, 'signedAt', sr.signed_at, 'message', d.message)
        into v_sig
      from public.documents d where d.organization_id = sr.organization_id and d.id = sr.document_id;
      o.params := o.params || coalesce(v_sig, '{}'::jsonb);
    end if;
  elsif o.link_table = 'onboarding_buddy_links' then
    -- B13: the kit link only while the assignment is live and the link has not expired.
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', l.token_nonce, 'expiresAt', l.expires_at)
      into v_link
    from public.onboarding_buddy_links l
    join public.onboarding_buddies b on b.organization_id = l.organization_id and b.id = l.buddy_id
    join public.employees be on be.organization_id = b.organization_id and be.id = b.buddy_employee_id
    where l.id = o.link_id and l.organization_id = o.organization_id and b.ended_at is null and l.expires_at > now()
      and be.stage <> 'exited';
  elsif o.link_table = 'portal_invitations' then
    -- B14: the portal invitation only while it is pending, not expired and the record not exited.
    select jsonb_build_object('purpose', o.link_purpose, 'nonce', pi.token_nonce, 'expiresAt', pi.expires_at)
      into v_link
    from public.portal_invitations pi
    join public.employees pe on pe.organization_id = pi.organization_id and pe.id = pi.employee_id
    where pi.id = o.link_id and pi.organization_id = o.organization_id and pi.accepted_at is null
      and pi.revoked_at is null and pi.expires_at > now() and pe.stage <> 'exited';
  end if;

  -- B13: buddy mails print the new hire, the leader, the buddy's pending steps and the kit.
  if o.kind in ('buddy_assigned', 'buddy_reminder') and private.is_uuid(o.params ->> 'buddyId') then
    o.params := o.params || coalesce(private.buddy_mail_context(o.organization_id, (o.params ->> 'buddyId')::uuid,
      o.kind = 'buddy_assigned'), '{}'::jsonb);
  end if;

  -- B5: survey mails print the campaign name and closing date, read from the campaign.
  if o.kind in ('survey_invitation', 'survey_reminder') and private.is_uuid(o.params ->> 'campaignId') then
    select jsonb_build_object('campaignName', c.name, 'closesAt', c.closes_at)
      into v_survey
    from public.survey_campaigns c
    where c.organization_id = o.organization_id and c.id = (o.params ->> 'campaignId')::uuid;
    o.params := o.params || coalesce(v_survey, '{}'::jsonb);
  end if;

  return jsonb_build_object(
    'id', o.id, 'kind', o.kind, 'templateKey', o.template_key, 'params', o.params,
    'toAddress', o.to_address, 'idempotencyKey', o.idempotency_key, 'status', o.status,
    'attempts', o.attempts, 'org', v_org, 'recipient', v_recipient, 'variables', v_vars,
    'template', v_template, 'hasLink', o.link_table is not null, 'link', v_link, 'lead', v_lead,
    'otp', v_otp);
end;
$$;

-- ---------------------------------------------------------------------------
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.employee_accounts, public.portal_invitations from public, anon, authenticated, service_role;
grant select on public.employee_accounts to authenticated, service_role;
-- portal_invitations: authenticated reads every column except the token ones; service_role all
-- (admin:export-org omits them).
grant select (id, organization_id, employee_id, email, expires_at, accepted_at, accepted_user_id, revoked_at,
  send_count, invited_by, created_at, updated_at) on public.portal_invitations to authenticated;
grant select on public.portal_invitations to service_role;

alter table public.employee_accounts enable row level security;
alter table public.employee_accounts force row level security;
alter table public.portal_invitations enable row level security;
alter table public.portal_invitations force row level security;

create policy employee_accounts_select on public.employee_accounts for select to authenticated
  using (user_id = (select auth.uid())
         or (select private.has_role(organization_id, array['owner', 'admin']::public.member_role[]))
         or (select private.can_access(organization_id, 'records', 'view')));
create policy portal_invitations_select on public.portal_invitations for select to authenticated
  using ((select private.can_access(organization_id, 'records', 'view')));

revoke all on function
  private.portal_same_org(),
  private.current_employee(uuid),
  private.write_portal_audit(uuid, text, text, text, jsonb, inet),
  private.employees_portal_on_exit(),
  private.portal_invite_capacity(uuid),
  private.portal_email_in_record(uuid, uuid, text),
  private.portal_invitation_live(text)
  from public, anon, authenticated, service_role;

revoke all on function
  public.portal_accounts(),
  public.portal_me(uuid),
  public.create_portal_invitations(uuid, jsonb, inet),
  public.list_portal_access(uuid, uuid),
  public.resend_portal_invitation(uuid, uuid, inet),
  public.revoke_portal_invitation(uuid, uuid, inet),
  public.revoke_employee_account(uuid, uuid, inet),
  public.link_member_employee(uuid, uuid, uuid, inet),
  public.unlink_member_employee(uuid, uuid, inet),
  public.list_member_employee_links(uuid),
  public.portal_invite_addresses(uuid, uuid),
  public.portal_invite_candidates(uuid)
  from public, anon, service_role;
grant execute on function
  public.portal_accounts(),
  public.portal_me(uuid),
  public.create_portal_invitations(uuid, jsonb, inet),
  public.list_portal_access(uuid, uuid),
  public.resend_portal_invitation(uuid, uuid, inet),
  public.revoke_portal_invitation(uuid, uuid, inet),
  public.revoke_employee_account(uuid, uuid, inet),
  public.link_member_employee(uuid, uuid, uuid, inet),
  public.unlink_member_employee(uuid, uuid, inet),
  public.list_member_employee_links(uuid),
  public.portal_invite_addresses(uuid, uuid),
  public.portal_invite_candidates(uuid)
  to authenticated;

revoke all on function
  public.portal_invitation_preview(text, inet),
  public.portal_invitation_accept(text, uuid, inet),
  public.portal_orphan_users(timestamptz, integer)
  from public, anon, authenticated;
grant execute on function
  public.portal_invitation_preview(text, inet),
  public.portal_invitation_accept(text, uuid, inet),
  public.portal_orphan_users(timestamptz, integer)
  to service_role;

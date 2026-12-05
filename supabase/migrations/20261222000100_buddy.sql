-- B13 part B: onboarding buddy (docs/plan/B13-personas.md, decisions 6 to 10).
--
-- One buddy per onboarding (an employee of the company, distinct from the new hire and from
-- the checklist's free-text owners). Assigning a buddy enqueues one mail (B4 outbox) to the
-- buddy's WORK address with the new hire, the leader, the checklist steps assigned to the buddy
-- and a link to the company's buddy kit. The kit link is derived with HMAC (B4 decision 3): the
-- database keeps only the nonce and sha256(token), in a table nobody can select (RPCs only).
-- A daily reminder (automation `onboarding_buddy_reminder`, off by default) lists the buddy's
-- pending steps that are overdue or due in the next N days.
--
-- Forced RLS with select policies only; every write goes through a security definer RPC that
-- checks the permission, reads the rows inside the organization, writes and appends audit_log in
-- the same transaction.
--
-- Replaced shared functions (latest bodies + small buddy hooks; keep in sync when merging):
--   private.register_stored_file (20261206000000), public.save_employee_checklist (20261205000000),
--   public.save_email_automation (20261211000000), public.email_render_context and
--   public.email_run_automations (20261219000100).

-- ---------------------------------------------------------------------------
-- Company files (area org_resources): <org>/org_resources/<id>
-- ---------------------------------------------------------------------------
alter table public.stored_files drop constraint stored_files_object_path_layout;
alter table public.stored_files add constraint stored_files_object_path_layout check (
  object_path = case area
    when 'employees' then organization_id::text || '/employees/' || employee_id::text || '/' || id::text
    when 'org_resources' then organization_id::text || '/org_resources/' || id::text
    else organization_id::text || '/documents/' || id::text
  end
);

-- ---------------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------------
create table public.onboarding_buddies (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  -- the new hire
  employee_id uuid not null,
  buddy_employee_id uuid not null,
  assigned_by uuid references auth.users (id) on delete set null,
  assigned_at timestamptz not null default now(),
  notified_at timestamptz,
  ended_at timestamptz,
  ended_by uuid references auth.users (id) on delete set null,
  unique (organization_id, id),
  foreign key (organization_id, employee_id) references public.employees (organization_id, id) on delete cascade,
  foreign key (organization_id, buddy_employee_id) references public.employees (organization_id, id) on delete cascade,
  constraint onboarding_buddies_not_self check (buddy_employee_id <> employee_id),
  check (ended_at is null or ended_at >= assigned_at)
);
create unique index onboarding_buddies_one_live_idx on public.onboarding_buddies (organization_id, employee_id)
  where ended_at is null;
create index onboarding_buddies_org_employee_idx on public.onboarding_buddies (organization_id, employee_id, assigned_at desc);
create index onboarding_buddies_org_buddy_idx on public.onboarding_buddies (organization_id, buddy_employee_id);
create index onboarding_buddies_assigned_by_idx on public.onboarding_buddies (assigned_by);
create index onboarding_buddies_ended_by_idx on public.onboarding_buddies (ended_by);

-- Kit link of one assignment (the mail CTA). No grants: only definer functions read it.
create table public.onboarding_buddy_links (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  buddy_id uuid not null unique,
  token_nonce text not null check (token_nonce ~ '^[A-Za-z0-9_-]{22}$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique (organization_id, id),
  foreign key (organization_id, buddy_id) references public.onboarding_buddies (organization_id, id) on delete cascade
);
create index onboarding_buddy_links_org_idx on public.onboarding_buddy_links (organization_id, buddy_id);

-- One kit per company (decision 9). Links: [{label, url}] with https only.
create table public.onboarding_buddy_kits (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  title text not null default '' check (length(title) <= 120 and title !~ '[\r\n]'),
  body text not null default '' check (length(body) <= 2000),
  links jsonb not null default '[]'::jsonb
    check (jsonb_typeof(links) = 'array' and jsonb_array_length(links) <= 20),
  updated_by uuid references auth.users (id) on delete set null,
  updated_at timestamptz not null default now()
);
create index onboarding_buddy_kits_updated_by_idx on public.onboarding_buddy_kits (updated_by);

create trigger onboarding_buddy_kits_updated_at before update on public.onboarding_buddy_kits
  for each row execute function private.set_updated_at();

-- Kit files (up to 10): stored_files rows of area org_resources.
create table public.onboarding_buddy_kit_files (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  file_id uuid not null,
  created_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  primary key (organization_id, file_id),
  foreign key (organization_id, file_id) references public.stored_files (organization_id, id) on delete cascade
);
create index onboarding_buddy_kit_files_created_by_idx on public.onboarding_buddy_kit_files (created_by);

-- Rows never move between organizations.
create or replace function private.buddy_same_org()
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
create trigger onboarding_buddies_same_org before update on public.onboarding_buddies
  for each row execute function private.buddy_same_org();
create trigger onboarding_buddy_links_same_org before update on public.onboarding_buddy_links
  for each row execute function private.buddy_same_org();
create trigger onboarding_buddy_kit_files_same_org before update on public.onboarding_buddy_kit_files
  for each row execute function private.buddy_same_org();

-- Outbox: the kit link travels like the other derived links.
alter table public.email_outbox drop constraint email_outbox_link_table_check;
alter table public.email_outbox add constraint email_outbox_link_table_check
  check (link_table in ('invitations', 'preboarding_links', 'survey_invitations', 'signature_links',
    'onboarding_buddy_links'));
alter table public.email_outbox drop constraint email_outbox_link_purpose_check;
alter table public.email_outbox add constraint email_outbox_link_purpose_check
  check (link_purpose in ('invitation', 'preboarding', 'survey', 'signature', 'buddy_kit'));

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
-- A checklist date (yyyy-mm-dd) or null; never raises (checklist state is client jsonb).
create or replace function private.buddy_safe_date(p text)
returns date
language plpgsql stable set search_path = ''
as $$
begin
  if p is null or p !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then
    return null;
  end if;
  return p::date;
exception when others then
  return null;
end;
$$;

-- Pending onboarding steps assigned to the buddy (decision 7): `assignee = "buddy"`, not done,
-- not hidden. Defensive over malformed jsonb (no casts that can raise).
create or replace function private.buddy_tasks(p_org uuid, p_employee uuid)
returns table (title text, due date)
language sql stable security definer set search_path = ''
as $$
  select left(coalesce(nullif(trim(s ->> 'title'), ''), '-'), 200), private.buddy_safe_date(s ->> 'due')
  from public.employee_checklists c
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(c.state -> 'phases') = 'array' then c.state -> 'phases' else '[]'::jsonb end) ph
  cross join lateral jsonb_array_elements(
    case when jsonb_typeof(ph -> 'steps') = 'array' then ph -> 'steps' else '[]'::jsonb end) s
  where c.organization_id = p_org and c.employee_id = p_employee and c.kind = 'onboarding'
    and jsonb_typeof(s) = 'object'
    and s -> 'assignee' = '"buddy"'::jsonb
    and s -> 'done' is distinct from 'true'::jsonb
    and not coalesce(jsonb_typeof(ph) = 'object' and jsonb_typeof(c.state -> 'hiddenPhaseIds') = 'array'
                     and c.state -> 'hiddenPhaseIds' @> jsonb_build_array(ph -> 'id'), false)
    and not coalesce(jsonb_typeof(c.state -> 'hiddenStepIds') = 'array'
                     and c.state -> 'hiddenStepIds' @> jsonb_build_array(s -> 'id'), false)
  order by 2 nulls last, 1
  limit 30;
$$;

-- Every step's `assignee`, when present, is "buddy" or null (decision 7).
create or replace function private.checklist_assignees_valid(p_state jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select not exists (
    select 1
    from jsonb_array_elements(
      case when jsonb_typeof(p_state -> 'phases') = 'array' then p_state -> 'phases' else '[]'::jsonb end) ph
    cross join lateral jsonb_array_elements(
      case when jsonb_typeof(ph -> 'steps') = 'array' then ph -> 'steps' else '[]'::jsonb end) s
    where jsonb_typeof(s) = 'object' and s ? 'assignee'
      and s -> 'assignee' not in ('"buddy"'::jsonb, 'null'::jsonb)
  );
$$;

-- What the buddy mails print (read at render time; params hold ids only).
create or replace function private.buddy_mail_context(p_org uuid, p_buddy uuid, p_with_kit boolean)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'newHire', jsonb_build_object('firstName', e.first_name, 'lastName', e.last_name, 'position', e.position,
      'area', d.name, 'hireDate', to_char(e.hire_date, 'YYYY-MM-DD')),
    'leader', m.full_name,
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('title', t.title, 'due', to_char(t.due, 'YYYY-MM-DD')))
                       from private.buddy_tasks(p_org, b.employee_id) t), '[]'::jsonb),
    'kit', case when p_with_kit then (select jsonb_build_object('title', k.title, 'body', k.body)
                                      from public.onboarding_buddy_kits k where k.organization_id = p_org) end)
  from public.onboarding_buddies b
  join public.employees e on e.organization_id = b.organization_id and e.id = b.employee_id
  left join public.departments d on d.organization_id = e.organization_id and d.id = e.department_id
  left join public.employees m on m.organization_id = e.organization_id and m.id = e.manager_id
  where b.organization_id = p_org and b.id = p_buddy;
$$;

-- ---------------------------------------------------------------------------
-- Reads (onboarding:view)
-- ---------------------------------------------------------------------------
-- Current buddies of the people in onboarding plus the employees that can be chosen.
create or replace function public.onboarding_buddy_overview(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'view');
  return jsonb_build_object(
    'buddies', coalesce((
      select jsonb_agg(jsonb_build_object('id', b.id, 'employeeId', b.employee_id,
               'buddyEmployeeId', b.buddy_employee_id, 'buddyName', be.full_name,
               'assignedAt', b.assigned_at, 'notifiedAt', b.notified_at) order by b.assigned_at)
      from public.onboarding_buddies b
      join public.employees be on be.organization_id = b.organization_id and be.id = b.buddy_employee_id
      where b.organization_id = p_org and b.ended_at is null), '[]'::jsonb),
    'candidates', coalesce((
      select jsonb_agg(jsonb_build_object('id', e.id, 'name', e.full_name, 'position', e.position,
               'hasWorkEmail', e.work_email is not null) order by e.full_name, e.id)
      from public.employees e
      where e.organization_id = p_org and e.stage in ('active', 'onboarding')), '[]'::jsonb));
end;
$$;

create or replace function public.get_onboarding_buddy_kit(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'view');
  return jsonb_build_object(
    'kit', (select jsonb_build_object('title', k.title, 'body', k.body, 'links', k.links, 'updatedAt', k.updated_at)
            from public.onboarding_buddy_kits k where k.organization_id = p_org),
    'files', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.original_name, 'mimeType', f.mime_type,
               'sizeBytes', f.size_bytes, 'scanStatus', f.scan_status) order by kf.created_at, f.id)
      from public.onboarding_buddy_kit_files kf
      join public.stored_files f on f.organization_id = kf.organization_id and f.id = kf.file_id
      where kf.organization_id = p_org), '[]'::jsonb));
end;
$$;

-- ---------------------------------------------------------------------------
-- Writes (onboarding:edit)
-- ---------------------------------------------------------------------------
-- Assigns (or replaces) the buddy of an onboarding and enqueues the mail with the kit link.
-- The server derives the token (HMAC) and passes only its nonce and sha256. Re-assigning the
-- same buddy is a no-op (no second mail). Replacing closes the previous row; the previous buddy
-- gets nothing in v1 (decision 8).
create or replace function public.assign_onboarding_buddy(
  p_org uuid,
  p_employee uuid,
  p_buddy uuid,
  p_token_hash text,
  p_token_nonce text,
  p_ip inet default null
)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_hire public.employees;
  v_buddy public.employees;
  v_current public.onboarding_buddies;
  v_id uuid;
  v_link uuid;
  v_outbox uuid;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  if p_token_nonce is null or p_token_nonce !~ '^[A-Za-z0-9_-]{22}$'
     or p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'invalid token' using errcode = '22023';
  end if;
  if p_employee is null or p_buddy is null then
    raise exception 'invalid buddy' using errcode = '22023';
  end if;
  v_hire := private.lock_employee(p_org, p_employee);
  if v_hire.stage not in ('upcoming_hire', 'onboarding') then
    raise exception 'not_onboarding' using errcode = 'P0001';
  end if;
  if p_buddy = p_employee then
    raise exception 'buddy_is_new_hire' using errcode = 'P0001';
  end if;
  select * into v_buddy from public.employees e where e.organization_id = p_org and e.id = p_buddy;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if v_buddy.stage not in ('active', 'onboarding') then
    raise exception 'buddy_inactive' using errcode = 'P0001';
  end if;
  if v_buddy.work_email is null then
    raise exception 'buddy_no_work_email' using errcode = 'P0001';
  end if;

  select * into v_current from public.onboarding_buddies b
  where b.organization_id = p_org and b.employee_id = p_employee and b.ended_at is null
  for update;
  if v_current.id is not null and v_current.buddy_employee_id = p_buddy then
    return jsonb_build_object('buddyId', v_current.id, 'outboxId', null, 'unchanged', true);
  end if;
  if v_current.id is not null then
    update public.onboarding_buddies set ended_at = now(), ended_by = (select auth.uid())
    where id = v_current.id;
  end if;

  insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id, assigned_by)
  values (p_org, p_employee, p_buddy, (select auth.uid()))
  returning id into v_id;
  insert into public.onboarding_buddy_links (organization_id, buddy_id, token_nonce, token_hash, expires_at)
  values (p_org, v_id, p_token_nonce, p_token_hash, now() + interval '30 days')
  returning id into v_link;

  v_outbox := private.email_enqueue(p_org, 'buddy_assigned', 'onboarding_buddy_assigned', null, 'employee',
    p_buddy, v_buddy.work_email::text, jsonb_build_object('buddyId', v_id, 'employeeId', p_employee),
    'onboarding_buddy_links', v_link, 'buddy_kit', 'buddy:assigned:' || v_id, true);
  update public.onboarding_buddies set notified_at = now() where id = v_id;

  perform private.add_lifecycle_event(p_org, p_employee, 'buddy_changed', private.org_today(p_org),
    v_hire.stage, v_hire.stage,
    jsonb_build_object('buddyEmployeeId', jsonb_build_object('from', v_current.buddy_employee_id, 'to', p_buddy)));
  perform private.write_audit(p_org, 'onboarding_buddy.assigned', 'onboarding_buddy', v_id::text,
    jsonb_build_object('employeeId', p_employee, 'buddyEmployeeId', p_buddy,
      'previousBuddyId', v_current.id, 'outboxId', v_outbox), p_ip);
  return jsonb_build_object('buddyId', v_id, 'outboxId', v_outbox, 'unchanged', false);
end;
$$;

create or replace function public.end_onboarding_buddy(p_org uuid, p_employee uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_hire public.employees;
  v public.onboarding_buddies;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  v_hire := private.lock_employee(p_org, p_employee);
  update public.onboarding_buddies b set ended_at = now(), ended_by = (select auth.uid())
  where b.organization_id = p_org and b.employee_id = p_employee and b.ended_at is null
  returning * into v;
  if v.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.add_lifecycle_event(p_org, p_employee, 'buddy_changed', private.org_today(p_org),
    v_hire.stage, v_hire.stage,
    jsonb_build_object('buddyEmployeeId', jsonb_build_object('from', v.buddy_employee_id, 'to', null)));
  perform private.write_audit(p_org, 'onboarding_buddy.ended', 'onboarding_buddy', v.id::text,
    jsonb_build_object('employeeId', p_employee, 'buddyEmployeeId', v.buddy_employee_id), p_ip);
end;
$$;

-- p_kit = {title, body, links: [{label, url}]}; files go through add/remove_buddy_kit_file.
create or replace function public.save_onboarding_buddy_kit(p_org uuid, p_kit jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_title text;
  v_body text;
  v_links jsonb;
  l jsonb;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  if p_kit is null or jsonb_typeof(p_kit) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_kit) k where k not in ('title', 'body', 'links')) then
    raise exception 'invalid kit' using errcode = '22023';
  end if;
  if (p_kit ? 'title' and jsonb_typeof(p_kit -> 'title') <> 'string')
     or (p_kit ? 'body' and jsonb_typeof(p_kit -> 'body') <> 'string')
     or (p_kit ? 'links' and jsonb_typeof(p_kit -> 'links') <> 'array') then
    raise exception 'invalid kit' using errcode = '22023';
  end if;
  v_title := trim(coalesce(p_kit ->> 'title', ''));
  v_body := coalesce(p_kit ->> 'body', '');
  v_links := coalesce(p_kit -> 'links', '[]'::jsonb);
  if length(v_title) > 120 or v_title ~ '[\r\n]' or length(v_body) > 2000 or jsonb_array_length(v_links) > 20 then
    raise exception 'invalid kit' using errcode = '22023';
  end if;
  for l in select * from jsonb_array_elements(v_links) loop
    if jsonb_typeof(l) <> 'object'
       or exists (select 1 from jsonb_object_keys(l) k where k not in ('label', 'url'))
       or jsonb_typeof(l -> 'label') is distinct from 'string' or jsonb_typeof(l -> 'url') is distinct from 'string'
       or length(trim(l ->> 'label')) not between 1 and 120 or (l ->> 'label') ~ '[\r\n]'
       -- https only, no spaces or control characters, bounded length
       or (l ->> 'url') !~ '^https://[^[:space:]/?#@]+[^[:space:]]*$' or length(l ->> 'url') > 2000
       or (l ->> 'url') ~ '[[:cntrl:]]' then
      raise exception 'invalid kit link' using errcode = '22023';
    end if;
  end loop;

  insert into public.onboarding_buddy_kits (organization_id, title, body, links, updated_by)
  values (p_org, v_title, v_body, v_links, (select auth.uid()))
  on conflict (organization_id) do update
    set title = excluded.title, body = excluded.body, links = excluded.links, updated_by = excluded.updated_by;
  perform private.write_audit(p_org, 'onboarding_buddy_kit.saved', 'onboarding_buddy_kit', p_org::text,
    jsonb_build_object('links', jsonb_array_length(v_links), 'hasBody', length(v_body) > 0), p_ip);
end;
$$;

-- Registers an uploaded object (area org_resources) as a kit file. Max 10 per company.
create or replace function public.add_buddy_kit_file(p_org uuid, p_file jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_file uuid;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  -- serialize concurrent uploads of the same company
  perform 1 from public.organizations g where g.id = p_org for update;
  if (select count(*) from public.onboarding_buddy_kit_files f where f.organization_id = p_org) >= 10 then
    raise exception 'kit_files_limit' using errcode = 'P0001';
  end if;
  v_file := private.register_stored_file(p_org, 'org_resources', null, p_file, 'app', array[
    'application/pdf', 'image/png', 'image/jpeg', 'image/webp',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']);
  insert into public.onboarding_buddy_kit_files (organization_id, file_id, created_by)
  values (p_org, v_file, (select auth.uid()));
  perform private.write_audit(p_org, 'onboarding_buddy_kit.file_added', 'stored_file', v_file::text,
    jsonb_build_object('fileId', v_file), p_ip);
  return v_file;
end;
$$;

-- Removes a kit file and its stored_files row; returns the object path so the server deletes
-- the storage object.
create or replace function public.remove_buddy_kit_file(p_org uuid, p_file uuid, p_ip inet default null)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_path text;
begin
  perform private.require_access(p_org, array['onboarding']::public.app_module[], 'edit');
  delete from public.onboarding_buddy_kit_files f where f.organization_id = p_org and f.file_id = p_file;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  delete from public.stored_files s
  where s.organization_id = p_org and s.id = p_file and s.area = 'org_resources'
  returning s.object_path into v_path;
  perform private.write_audit(p_org, 'onboarding_buddy_kit.file_removed', 'stored_file', p_file::text,
    jsonb_build_object('fileId', p_file), p_ip);
  return v_path;
end;
$$;

-- ---------------------------------------------------------------------------
-- Public kit page (/k/$token): service_role only, after the server hashes the token.
-- Same answer for unknown, expired and ended links; rate limited by IP and by link.
-- ---------------------------------------------------------------------------
create or replace function private.buddy_link_live(p_token_hash text)
returns public.onboarding_buddy_links
language sql stable security definer set search_path = ''
as $$
  select l.* from public.onboarding_buddy_links l
  join public.onboarding_buddies b on b.organization_id = l.organization_id and b.id = l.buddy_id
  -- a buddy who left the company loses the kit (company resources) at once
  join public.employees be on be.organization_id = b.organization_id and be.id = b.buddy_employee_id
  where p_token_hash ~ '^[0-9a-f]{64}$' and l.token_hash = p_token_hash
    and l.expires_at > now() and b.ended_at is null and be.stage <> 'exited';
$$;

create or replace function public.buddy_kit_resolve(p_token_hash text, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  l public.onboarding_buddy_links;
begin
  if not private.rate_limit_hit(private.pb_ip_bucket('kit_resolve', p_ip), 60, 600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  l := private.buddy_link_live(p_token_hash);
  if l.id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if not private.rate_limit_hit('kit:resolve:tok:' || l.token_hash, 60, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  -- Company and kit only: nothing about the new hire or the buddy.
  return jsonb_build_object('status', 'ok',
    'org', (select jsonb_build_object('displayName', coalesce(g.display_name, g.name), 'logoPath', g.logo_path,
              'locale', g.default_locale) from public.organizations g where g.id = l.organization_id),
    'kit', (select jsonb_build_object('title', k.title, 'body', k.body, 'links', k.links)
            from public.onboarding_buddy_kits k where k.organization_id = l.organization_id),
    'files', coalesce((
      select jsonb_agg(jsonb_build_object('id', f.id, 'name', f.original_name, 'mimeType', f.mime_type,
               'sizeBytes', f.size_bytes) order by kf.created_at, f.id)
      from public.onboarding_buddy_kit_files kf
      join public.stored_files f on f.organization_id = kf.organization_id and f.id = kf.file_id
      where kf.organization_id = l.organization_id and f.scan_status not in ('infected', 'pending')), '[]'::jsonb),
    'expiresAt', l.expires_at);
end;
$$;

-- Authorizes one kit file download: the file must belong to the kit of the link's company.
create or replace function public.buddy_kit_file(p_token_hash text, p_file uuid, p_ip inet)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  l public.onboarding_buddy_links;
  f public.stored_files;
begin
  if not private.rate_limit_hit(private.pb_ip_bucket('kit_file', p_ip), 60, 600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  l := private.buddy_link_live(p_token_hash);
  if l.id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  if not private.rate_limit_hit('kit:file:tok:' || l.token_hash, 100, 3600) then
    return jsonb_build_object('status', 'rate_limited');
  end if;
  select s.* into f
  from public.onboarding_buddy_kit_files kf
  join public.stored_files s on s.organization_id = kf.organization_id and s.id = kf.file_id
  where kf.organization_id = l.organization_id and kf.file_id = p_file
    and s.area = 'org_resources' and s.scan_status not in ('infected', 'pending');
  if f.id is null then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform private.write_audit(l.organization_id, 'onboarding_buddy_kit.file_downloaded', 'stored_file',
    f.id::text, jsonb_build_object('fileId', f.id, 'buddyId', l.buddy_id), p_ip);
  return jsonb_build_object('status', 'ok', 'objectPath', f.object_path, 'name', f.original_name,
    'mimeType', f.mime_type);
end;
$$;

-- ---------------------------------------------------------------------------
-- Daily reminder to the buddy (decision 10), called from email_run_automations.
-- At most one per buddy row and local day; only with pending steps overdue or due within
-- p_days; stops when the onboarding ends (stage leaves upcoming_hire/onboarding) or no buddy
-- step is pending. Work address only, re-checked at send time.
-- ---------------------------------------------------------------------------
create or replace function private.buddy_run_reminders(p_org uuid, p_days integer, p_today date)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  r record;
  v_key text;
  v_count integer := 0;
begin
  for r in
    select b.id, b.employee_id, b.buddy_employee_id, be.work_email
    from public.onboarding_buddies b
    join public.employees e on e.organization_id = b.organization_id and e.id = b.employee_id
    join public.employees be on be.organization_id = b.organization_id and be.id = b.buddy_employee_id
    where b.organization_id = p_org and b.ended_at is null
      and e.stage in ('upcoming_hire', 'onboarding')
      and be.stage in ('active', 'onboarding') and be.work_email is not null
      and exists (select 1 from private.buddy_tasks(p_org, b.employee_id) t
                  where t.due is not null and t.due <= p_today + p_days)
  loop
    v_key := 'auto:onboarding_buddy_reminder:' || r.id || ':' || p_today;
    continue when exists (select 1 from public.email_outbox o where o.idempotency_key = v_key);
    perform private.email_enqueue_auto(p_org, 'buddy_reminder', 'onboarding_buddy_reminder', null, 'employee',
      r.buddy_employee_id, r.work_email::text,
      jsonb_build_object('buddyId', r.id, 'employeeId', r.employee_id, 'days', p_days), v_key);
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ---------------------------------------------------------------------------
-- Replaced shared functions (latest body + buddy hook)
-- ---------------------------------------------------------------------------
-- Same body as 20261206000000_files_preboarding.sql plus the org_resources path.
create or replace function private.register_stored_file(
  p_org uuid,
  p_area public.file_area,
  p_employee uuid,
  p_file jsonb,
  p_via text,
  p_allowed_mimes text[]
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_id uuid;
  v_path text;
  v_mime text;
  v_size bigint;
  v_scan public.file_scan_status;
  v_obj_size text;
  v_obj_mime text;
begin
  if p_file is null or jsonb_typeof(p_file) <> 'object' then
    raise exception 'file must be an object' using errcode = '22023';
  end if;
  if exists (select 1 from jsonb_object_keys(p_file) k
             where k not in ('id', 'originalName', 'mimeType', 'sizeBytes', 'sha256', 'scanStatus', 'scanEngine')) then
    raise exception 'unknown file key' using errcode = '22023';
  end if;
  if not private.is_uuid(p_file ->> 'id') then
    raise exception 'invalid file id' using errcode = '22023';
  end if;
  v_id := (p_file ->> 'id')::uuid;
  v_mime := p_file ->> 'mimeType';
  if jsonb_typeof(p_file -> 'sizeBytes') is distinct from 'number' then
    raise exception 'invalid file size' using errcode = '22023';
  end if;
  v_size := (p_file ->> 'sizeBytes')::bigint;
  v_scan := coalesce(p_file ->> 'scanStatus', 'not_scanned')::public.file_scan_status;
  if v_scan = 'infected' then
    raise exception 'infected files are never stored' using errcode = '22023';
  end if;
  if v_mime is null or not (v_mime = any (p_allowed_mimes)) then
    raise exception 'file type not allowed here' using errcode = '22023';
  end if;

  v_path := case p_area
    when 'employees' then p_org::text || '/employees/' || p_employee::text || '/' || v_id::text
    when 'org_resources' then p_org::text || '/org_resources/' || v_id::text
    else p_org::text || '/documents/' || v_id::text
  end;
  select o.metadata ->> 'size', o.metadata ->> 'mimetype' into v_obj_size, v_obj_mime
  from storage.objects o
  where o.bucket_id = 'org-files' and o.name = v_path;
  if not found or v_obj_size is null or v_obj_size !~ '^[0-9]{1,12}$'
     or v_obj_size::bigint <> v_size or v_obj_mime is distinct from v_mime then
    raise exception 'object_mismatch' using errcode = 'P0001';
  end if;

  insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type,
    size_bytes, sha256, scan_status, scanned_at, scan_engine, uploaded_by, uploaded_via)
  values (v_id, p_org, p_area, p_employee, v_path, p_file ->> 'originalName', v_mime, v_size, p_file ->> 'sha256',
    v_scan, case when v_scan in ('clean', 'skipped') then now() end, p_file ->> 'scanEngine',
    case when p_via = 'app' then (select auth.uid()) end, p_via);
  return v_id;
end;
$$;


-- Same body as 20261205000000_people.sql plus the `assignee` validation.
create or replace function public.save_employee_checklist(
  p_org uuid,
  p_employee uuid,
  p_kind public.checklist_kind,
  p_state jsonb,
  p_expected_version integer
)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_version integer;
begin
  if p_kind is null then
    raise exception 'kind is required' using errcode = '22023';
  end if;
  perform private.require_access(p_org, array[p_kind::text::public.app_module], 'edit');
  -- B13 decision 7: a step can be assigned to the onboarding buddy (`assignee: "buddy"`).
  if not private.checklist_assignees_valid(p_state) then
    raise exception 'invalid assignee' using errcode = '22023';
  end if;
  if not exists (select 1 from public.employees e where e.id = p_employee and e.organization_id = p_org) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select c.version into v_version from public.employee_checklists c
  where c.employee_id = p_employee and c.kind = p_kind
  for update;
  if not found then
    insert into public.employee_checklists as c (organization_id, employee_id, kind, state, version, updated_by)
    values (p_org, p_employee, p_kind, p_state, 1, (select auth.uid()))
    on conflict (employee_id, kind) do nothing
    returning c.version into v_version;
    if v_version is null then
      -- A concurrent save created the row first.
      raise exception 'stale_version' using errcode = 'P0001';
    end if;
    return v_version;
  end if;

  if v_version is distinct from p_expected_version then
    raise exception 'stale_version' using errcode = 'P0001';
  end if;
  update public.employee_checklists as c
  set state = p_state, version = c.version + 1, updated_by = (select auth.uid())
  where c.employee_id = p_employee and c.kind = p_kind
  returning c.version into v_version;
  return v_version;
end;
$$;


-- Same body as 20261211000000_email.sql; `options.days` also for the buddy reminder.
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
       or (p_patch -> 'options' ? 'days' and p_type not in ('document_reminder', 'onboarding_buddy_reminder')) then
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


-- Same body as 20261219000100_signatures.sql plus the buddy branches.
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


-- Same body as 20261219000100_signatures.sql plus the buddy reminder branch.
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
        where dr.organization_id = a.organization_id and dr.status = 'pending' and e.stage <> 'exited'
          and dr.sent_on <= v_today - v_days
          and (dr.reminded_at is null or dr.reminded_at < v_now - make_interval(days => v_days))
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
-- Privileges and RLS
-- ---------------------------------------------------------------------------
revoke all on public.onboarding_buddies, public.onboarding_buddy_links, public.onboarding_buddy_kits,
  public.onboarding_buddy_kit_files from public, anon, authenticated, service_role;
grant select on public.onboarding_buddies, public.onboarding_buddy_kits, public.onboarding_buddy_kit_files
  to authenticated, service_role;

revoke all on function
  private.buddy_same_org(),
  private.buddy_safe_date(text),
  private.buddy_tasks(uuid, uuid),
  private.checklist_assignees_valid(jsonb),
  private.buddy_mail_context(uuid, uuid, boolean),
  private.buddy_link_live(text),
  private.buddy_run_reminders(uuid, integer, date)
  from public, anon, authenticated, service_role;

revoke all on function
  public.onboarding_buddy_overview(uuid),
  public.get_onboarding_buddy_kit(uuid),
  public.assign_onboarding_buddy(uuid, uuid, uuid, text, text, inet),
  public.end_onboarding_buddy(uuid, uuid, inet),
  public.save_onboarding_buddy_kit(uuid, jsonb, inet),
  public.add_buddy_kit_file(uuid, jsonb, inet),
  public.remove_buddy_kit_file(uuid, uuid, inet)
  from public, anon, service_role;
grant execute on function
  public.onboarding_buddy_overview(uuid),
  public.get_onboarding_buddy_kit(uuid),
  public.assign_onboarding_buddy(uuid, uuid, uuid, text, text, inet),
  public.end_onboarding_buddy(uuid, uuid, inet),
  public.save_onboarding_buddy_kit(uuid, jsonb, inet),
  public.add_buddy_kit_file(uuid, jsonb, inet),
  public.remove_buddy_kit_file(uuid, uuid, inet)
  to authenticated;

revoke all on function
  public.buddy_kit_resolve(text, inet),
  public.buddy_kit_file(text, uuid, inet)
  from public, anon, authenticated;
grant execute on function
  public.buddy_kit_resolve(text, inet),
  public.buddy_kit_file(text, uuid, inet)
  to service_role;

alter table public.onboarding_buddies enable row level security;
alter table public.onboarding_buddies force row level security;
alter table public.onboarding_buddy_links enable row level security;
alter table public.onboarding_buddy_links force row level security;
alter table public.onboarding_buddy_kits enable row level security;
alter table public.onboarding_buddy_kits force row level security;
alter table public.onboarding_buddy_kit_files enable row level security;
alter table public.onboarding_buddy_kit_files force row level security;

create policy onboarding_buddies_select on public.onboarding_buddies for select to authenticated
  using ((select private.can_access(organization_id, 'onboarding', 'view')));
create policy onboarding_buddy_kits_select on public.onboarding_buddy_kits for select to authenticated
  using ((select private.can_access(organization_id, 'onboarding', 'view')));
create policy onboarding_buddy_kit_files_select on public.onboarding_buddy_kit_files for select to authenticated
  using ((select private.can_access(organization_id, 'onboarding', 'view')));
-- onboarding_buddy_links: no policy (RPCs only).

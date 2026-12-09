-- B12 review, decision (2): a rejection needs a reason code from a fixed list the company can
-- configure, plus an optional internal note. The note is free text for the team; the UI warns
-- not to write personal data or opinions about the person. Codes make rejections countable.
--
-- Built-in codes (labels translated by the app): profile_mismatch, insufficient_experience,
-- salary_out_of_range, withdrew, no_show, position_filled, other. A company may deactivate
-- built-in codes (never "other"), reorder them and add its own codes with a label.

create table public.recruiting_rejection_reasons (
  organization_id uuid not null references public.organizations (id) on delete cascade,
  code text not null check (code ~ '^[a-z][a-z0-9_]{1,39}$'),
  label text check (label is null or length(trim(label)) between 1 and 120),
  active boolean not null default true,
  position integer not null check (position between 0 and 99),
  primary key (organization_id, code),
  check (code <> 'other' or active)
);
alter table public.recruiting_rejection_reasons enable row level security;
alter table public.recruiting_rejection_reasons force row level security;
revoke all on public.recruiting_rejection_reasons from public, anon, authenticated;
grant select on public.recruiting_rejection_reasons to authenticated;
grant all on public.recruiting_rejection_reasons to service_role;
create policy recruiting_rejection_reasons_view on public.recruiting_rejection_reasons
  for select to authenticated
  using (private.recruiting_is_enabled(organization_id) and private.can_access(organization_id, 'recruiting', 'view'));

create function private.recruiting_builtin_rejection_codes()
returns text[]
language sql immutable set search_path = ''
as $$
  select array['profile_mismatch', 'insufficient_experience', 'salary_out_of_range', 'withdrew',
    'no_show', 'position_filled', 'other']
$$;
revoke all on function private.recruiting_builtin_rejection_codes() from public, anon, authenticated, service_role;

-- The company's list, or the built-in one until the company saves its own.
create function public.recruiting_rejection_reasons_for(p_org uuid)
returns table (code text, label text, active boolean, "position" integer, builtin boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if exists (select 1 from public.recruiting_rejection_reasons r where r.organization_id = p_org) then
    return query
      select r.code, r.label, r.active, r.position, r.code = any (private.recruiting_builtin_rejection_codes())
      from public.recruiting_rejection_reasons r
      where r.organization_id = p_org
      order by r.position, r.code;
  else
    return query
      select c.code, null::text, true, (c.ordinality - 1)::integer, true
      from unnest(private.recruiting_builtin_rejection_codes()) with ordinality as c(code, ordinality)
      order by c.ordinality;
  end if;
end;
$$;
revoke all on function public.recruiting_rejection_reasons_for(uuid) from public, anon, authenticated;
grant execute on function public.recruiting_rejection_reasons_for(uuid) to authenticated;

-- Owners and admins replace the whole list: [{ "code", "label"?, "active" }] in display order.
-- Built-in codes keep a null label (the app translates them) unless the company renames them.
create function public.recruiting_save_rejection_reasons(p_org uuid, p_reasons jsonb)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_item jsonb;
  v_code text;
  v_label text;
  v_position integer := 0;
  v_seen text[] := array[]::text[];
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if jsonb_typeof(p_reasons) is distinct from 'array' or jsonb_array_length(p_reasons) not between 1 and 30 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  delete from public.recruiting_rejection_reasons r where r.organization_id = p_org;
  for v_item in select value from jsonb_array_elements(p_reasons) loop
    v_code := v_item ->> 'code';
    v_label := nullif(trim(v_item ->> 'label'), '');
    if jsonb_typeof(v_item) <> 'object' or v_code is null or v_code = any (v_seen)
      or jsonb_typeof(v_item -> 'active') is distinct from 'boolean'
      or (v_label is null and not v_code = any (private.recruiting_builtin_rejection_codes())) then
      raise exception 'invalid' using errcode = '22023';
    end if;
    insert into public.recruiting_rejection_reasons (organization_id, code, label, active, position)
    values (p_org, v_code, v_label, (v_item ->> 'active')::boolean, v_position);
    v_seen := v_seen || v_code;
    v_position := v_position + 1;
  end loop;
  if not 'other' = any (v_seen) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform private.write_audit(p_org, 'recruiting.rejection_reasons.saved', 'organization', p_org::text,
    jsonb_build_object('count', v_position));
exception when check_violation then
  raise exception 'invalid' using errcode = '22023';
end;
$$;
revoke all on function public.recruiting_save_rejection_reasons(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.recruiting_save_rejection_reasons(uuid, jsonb) to authenticated;

-- History: the free-text reason becomes the internal note; rejections carry a code.
alter table public.recruiting_application_history rename column reason to note;
alter table public.recruiting_application_history
  add column reason_code text check (reason_code is null or reason_code ~ '^[a-z][a-z0-9_]{1,39}$'),
  add constraint recruiting_application_history_note_length check (note is null or length(note) <= 500),
  add constraint recruiting_application_history_reason_code_type
    check (reason_code is null or type = 'application.stage_changed');
-- Existing rejections had only free text: keep it as the note, with the code "other".
update public.recruiting_application_history h set reason_code = 'other'
from public.recruiting_stages s
where (s.organization_id, s.job_id, s.id) = (h.organization_id, h.job_id, h.to_stage_id)
  and h.type = 'application.stage_changed' and s.type = 'rejected';
create index recruiting_application_history_reason_idx
  on public.recruiting_application_history (organization_id, reason_code, occurred_at)
  where reason_code is not null;

drop function public.recruiting_transition_application(uuid, uuid, uuid, integer, text, uuid, text);

create function public.recruiting_transition_application(
  p_org uuid,
  p_job uuid,
  p_application uuid,
  p_expected_version integer,
  p_action text,
  p_to_stage uuid default null,
  p_reason_code text default null,
  p_note text default null
)
returns public.recruiting_applications
language plpgsql security definer set search_path = ''
as $$
declare
  v_job public.recruiting_jobs;
  v_app public.recruiting_applications;
  v_from public.recruiting_stages;
  v_to public.recruiting_stages;
  v_destination uuid := p_to_stage;
  v_note text := nullif(trim(p_note), '');
  v_code text := nullif(trim(p_reason_code), '');
  v_next_status public.recruiting_application_status;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;

  select j.* into v_job from public.recruiting_jobs j
  where (j.organization_id, j.id) = (p_org, p_job)
  for update;
  if not found or not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  select a.* into v_app from public.recruiting_applications a
  where (a.organization_id, a.job_id, a.id) = (p_org, p_job, p_application)
  for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if p_expected_version is null or p_expected_version <= 0 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_expected_version <> v_app.version then
    raise exception 'conflict' using errcode = '40001';
  end if;
  if p_action is null or p_action not in ('move', 'reject', 'reopen')
    or v_job.status not in ('open', 'paused') or v_app.status = 'hired'
    or length(v_note) > 500
    or (p_action = 'reopen' and v_note is null)
    or (p_action = 'reject' and (v_code is null or not exists (
      select 1 from public.recruiting_rejection_reasons_for(p_org) r where r.code = v_code and r.active)))
    or (p_action <> 'reject' and v_code is not null) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select s.* into v_from from public.recruiting_stages s
  where (s.organization_id, s.job_id, s.id) = (p_org, p_job, v_app.stage_id);

  if p_action = 'reopen' then
    if v_app.status <> 'rejected' or v_from.type <> 'rejected' then
      raise exception 'invalid' using errcode = '22023';
    end if;
    select h.from_stage_id into v_destination from public.recruiting_application_history h
    where (h.organization_id, h.job_id, h.application_id) = (p_org, p_job, p_application)
      and h.type = 'application.stage_changed' and h.to_stage_id = v_app.stage_id
      and h.application_version <= v_app.version
    order by h.application_version desc
    limit 1;
    if not found or (p_to_stage is not null and p_to_stage <> v_destination) then
      raise exception 'invalid' using errcode = '22023';
    end if;
  elsif v_app.status <> 'active' or v_from.type in ('hired', 'rejected') then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select s.* into v_to from public.recruiting_stages s
  where (s.organization_id, s.job_id, s.id) = (p_org, p_job, v_destination);
  if not found or v_to.id = v_from.id
    or (p_action = 'reject' and v_to.type <> 'rejected')
    or (p_action in ('move', 'reopen') and v_to.type in ('hired', 'rejected')) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_action = 'move' and exists (
    select 1 from public.recruiting_stages s
    where (s.organization_id, s.job_id) = (p_org, p_job)
      and s.type not in ('hired', 'rejected')
      and s.position > least(v_from.position, v_to.position)
      and s.position < greatest(v_from.position, v_to.position)
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  v_next_status := (case when p_action = 'reject' then 'rejected' else 'active' end)::public.recruiting_application_status;
  update public.recruiting_applications
  set stage_id = v_to.id, status = v_next_status, version = version + 1
  where (organization_id, job_id, id) = (p_org, p_job, p_application)
  returning * into v_app;

  insert into public.recruiting_application_history (
    organization_id, job_id, application_id, application_version, type, from_stage_id, to_stage_id,
    reason_code, note
  ) values (p_org, p_job, p_application, v_app.version, 'application.stage_changed', v_from.id, v_to.id,
    v_code, v_note);

  perform private.write_audit(
    p_org, 'recruiting.application.stage_changed', 'recruiting_application', p_application::text,
    jsonb_build_object('jobId', p_job, 'fromStageId', v_from.id, 'toStageId', v_to.id, 'version', v_app.version,
      'reasonCode', v_code)
  );
  return v_app;
end;
$$;

revoke all on function public.recruiting_transition_application(uuid, uuid, uuid, integer, text, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.recruiting_transition_application(uuid, uuid, uuid, integer, text, uuid, text, text)
  to authenticated;

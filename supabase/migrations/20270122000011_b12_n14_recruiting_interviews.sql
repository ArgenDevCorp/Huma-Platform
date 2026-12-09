-- B12 N14: one assigned interviewer per appointment and one submitted evaluation per appointment.
create table public.recruiting_application_notes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  application_id uuid not null,
  author_user_id uuid references auth.users (id) on delete set null,
  body text not null check (length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now(),
  foreign key (organization_id, job_id, application_id)
    references public.recruiting_applications (organization_id, job_id, id) on delete cascade
);
create index recruiting_application_notes_feed_idx
  on public.recruiting_application_notes (organization_id, job_id, application_id, created_at, id);

create table public.recruiting_interviews (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  job_id uuid not null,
  application_id uuid not null,
  interviewer_user_id uuid,
  starts_at timestamptz not null,
  duration_minutes integer not null check (duration_minutes between 5 and 240),
  timezone text not null,
  can_read_peer_evaluations boolean not null default false,
  version integer not null default 1 check (version > 0),
  cancelled_at timestamptz,
  unique (organization_id, job_id, application_id, id),
  foreign key (organization_id, job_id, application_id)
    references public.recruiting_applications (organization_id, job_id, id) on delete cascade,
  foreign key (organization_id, interviewer_user_id)
    references public.memberships (organization_id, user_id) on delete set null (interviewer_user_id)
);
create index recruiting_interviews_scope_idx
  on public.recruiting_interviews (organization_id, interviewer_user_id, starts_at, id);

create table public.recruiting_interview_evaluations (
  interview_id uuid primary key,
  organization_id uuid not null,
  job_id uuid not null,
  application_id uuid not null,
  author_user_id uuid references auth.users (id) on delete set null,
  score integer not null check (score between 1 and 5),
  feedback text check (length(feedback) <= 4000),
  submitted_at timestamptz not null default now(),
  foreign key (organization_id, job_id, application_id, interview_id)
    references public.recruiting_interviews (organization_id, job_id, application_id, id) on delete cascade
);
create index recruiting_interview_evaluations_scope_idx
  on public.recruiting_interview_evaluations (organization_id, job_id, application_id, interview_id);

create function private.can_read_recruiting_peer_evaluations(p_org uuid, p_job uuid, p_application uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select private.recruiting_is_enabled(p_org)
    and private.can_access(p_org, 'recruiting', 'view')
    and exists (
      select 1 from public.recruiting_interviews i
      join public.recruiting_interview_evaluations e on e.interview_id = i.id
      where (i.organization_id, i.job_id, i.application_id) = (p_org, p_job, p_application)
        and i.interviewer_user_id = (select auth.uid())
        and e.author_user_id = (select auth.uid())
        and i.cancelled_at is null and i.can_read_peer_evaluations
    );
$$;

create function private.recruiting_interview_assignment_enabled(p_org uuid, p_user uuid)
returns boolean
language sql stable security definer set search_path = ''
as $$
  select p_user = (select auth.uid())
    and private.recruiting_is_enabled(p_org) and private.can_access(p_org, 'recruiting', 'view');
$$;

revoke all on function private.can_read_recruiting_peer_evaluations(uuid, uuid, uuid),
  private.recruiting_interview_assignment_enabled(uuid, uuid)
from public, anon, authenticated;
grant execute on function private.can_read_recruiting_peer_evaluations(uuid, uuid, uuid),
  private.recruiting_interview_assignment_enabled(uuid, uuid)
to authenticated;

alter table public.recruiting_application_notes enable row level security;
alter table public.recruiting_application_notes force row level security;
alter table public.recruiting_interviews enable row level security;
alter table public.recruiting_interviews force row level security;
alter table public.recruiting_interview_evaluations enable row level security;
alter table public.recruiting_interview_evaluations force row level security;

create policy recruiting_application_notes_view on public.recruiting_application_notes for select to authenticated
  using (private.can_access_recruiting_job(organization_id, job_id, 'view'));
create policy recruiting_interviews_view on public.recruiting_interviews for select to authenticated
  using (private.can_access_recruiting_job(organization_id, job_id, 'view')
    or private.recruiting_interview_assignment_enabled(organization_id, interviewer_user_id));
create policy recruiting_interview_evaluations_view on public.recruiting_interview_evaluations
  for select to authenticated
  using (
    private.can_access_recruiting_job(organization_id, job_id, 'edit')
    or private.can_read_recruiting_peer_evaluations(organization_id, job_id, application_id)
    or (
      author_user_id = (select auth.uid())
      and exists (
        select 1 from public.recruiting_interviews i
        where i.id = recruiting_interview_evaluations.interview_id
          and i.interviewer_user_id = (select auth.uid())
      )
    )
  );

revoke all on public.recruiting_application_notes, public.recruiting_interviews, public.recruiting_interview_evaluations
from public, anon, authenticated;
grant select on public.recruiting_application_notes, public.recruiting_interviews, public.recruiting_interview_evaluations
to authenticated;
grant all on public.recruiting_application_notes, public.recruiting_interviews, public.recruiting_interview_evaluations
to service_role;

-- Lock the vacancy before an interview is changed, using the same order as other ATS writes.
create function private.lock_recruiting_interview_application(p_org uuid, p_job uuid, p_application uuid)
returns void
language plpgsql set search_path = ''
as $$
begin
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform 1 from public.recruiting_jobs j
  where (j.organization_id, j.id) = (p_org, p_job) for update;
  if not found or not coalesce(private.can_access_recruiting_job(p_org, p_job, 'view'), false) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not coalesce(private.can_access_recruiting_job(p_org, p_job, 'edit'), false) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform 1 from public.recruiting_applications a
  where (a.organization_id, a.job_id, a.id) = (p_org, p_job, p_application);
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
end;
$$;

create function public.recruiting_add_note(p_org uuid, p_job uuid, p_application uuid, p_body text)
returns public.recruiting_application_notes
language plpgsql security definer set search_path = ''
as $$
declare
  v_note public.recruiting_application_notes;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  perform private.lock_recruiting_interview_application(p_org, p_job, p_application);
  if p_body is null or length(trim(p_body)) not between 1 and 4000 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  insert into public.recruiting_application_notes (organization_id, job_id, application_id, author_user_id, body)
  values (p_org, p_job, p_application, (select auth.uid()), trim(p_body))
  returning * into v_note;
  perform private.write_audit(p_org, 'recruiting.note.added', 'recruiting_application', p_application::text,
    jsonb_build_object('noteId', v_note.id));
  return v_note;
end;
$$;

-- The appointment ID is the calendar UID seed. Calendar sequence is version minus one.
create function public.recruiting_schedule_interview(
  p_org uuid, p_job uuid, p_application uuid, p_action text,
  p_interview uuid default null, p_expected_version integer default null,
  p_interviewer uuid default null, p_starts_at timestamptz default null,
  p_duration_minutes integer default null, p_timezone text default null,
  p_can_read_peers boolean default false
)
returns public.recruiting_interviews
language plpgsql security definer set search_path = ''
as $$
declare
  v_interview public.recruiting_interviews;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  perform private.lock_recruiting_interview_application(p_org, p_job, p_application);
  if p_action is null or p_action not in ('schedule', 'reschedule', 'cancel') then
    raise exception 'invalid' using errcode = '22023';
  end if;
  if p_action <> 'schedule' then
    select i.* into v_interview from public.recruiting_interviews i
    where (i.organization_id, i.job_id, i.application_id, i.id) = (p_org, p_job, p_application, p_interview)
    for update;
    if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
    if p_expected_version is null or p_expected_version <> v_interview.version then
      raise exception 'conflict' using errcode = '40001';
    end if;
    if v_interview.cancelled_at is not null then
      raise exception 'invalid' using errcode = '22023';
    end if;
  elsif p_interview is not null or p_expected_version is not null then
    raise exception 'invalid' using errcode = '22023';
  end if;

  if p_action <> 'cancel' and (
    p_starts_at is null or not isfinite(p_starts_at)
    or p_duration_minutes is null or p_duration_minutes not between 5 and 240
    or not exists (select 1 from pg_catalog.pg_timezone_names tz where tz.name = p_timezone)
  ) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  if p_action = 'schedule' then
    if not exists (
      select 1 from public.memberships m
      where (m.organization_id, m.user_id) = (p_org, p_interviewer) and m.status = 'active'
    ) then
      raise exception 'invalid' using errcode = '22023';
    end if;
    insert into public.recruiting_interviews (
      organization_id, job_id, application_id, interviewer_user_id,
      starts_at, duration_minutes, timezone, can_read_peer_evaluations
    ) values (p_org, p_job, p_application, p_interviewer, p_starts_at, p_duration_minutes,
      p_timezone, coalesce(p_can_read_peers, false))
    returning * into v_interview;
  elsif p_action = 'reschedule' then
    update public.recruiting_interviews i
    set starts_at = p_starts_at, duration_minutes = p_duration_minutes, timezone = p_timezone,
      version = i.version + 1
    where i.id = v_interview.id
    returning i.* into v_interview;
  else
    update public.recruiting_interviews i
    set cancelled_at = now(), version = i.version + 1
    where i.id = v_interview.id
    returning i.* into v_interview;
  end if;

  perform private.write_audit(p_org, 'recruiting.interview.' || p_action,
    'recruiting_application', p_application::text,
    jsonb_build_object('interviewId', v_interview.id, 'version', v_interview.version));
  return v_interview;
end;
$$;

create function public.recruiting_submit_interview_evaluation(
  p_org uuid, p_interview uuid, p_score integer, p_feedback text default null
)
returns public.recruiting_interview_evaluations
language plpgsql security definer set search_path = ''
as $$
declare
  v_interview public.recruiting_interviews;
  v_evaluation public.recruiting_interview_evaluations;
  v_actor uuid := (select auth.uid());
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if not private.recruiting_is_enabled(p_org) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select i.* into v_interview from public.recruiting_interviews i
  where (i.organization_id, i.id, i.interviewer_user_id) = (p_org, p_interview, v_actor)
  for update;
  if not found then raise exception 'not_found' using errcode = 'P0002'; end if;
  if v_interview.cancelled_at is not null or p_score is null or p_score not between 1 and 5
    or length(p_feedback) > 4000 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  insert into public.recruiting_interview_evaluations (
    organization_id, job_id, application_id, interview_id, author_user_id, score, feedback
  ) values (p_org, v_interview.job_id, v_interview.application_id, v_interview.id, v_actor, p_score, p_feedback)
  on conflict (interview_id) do nothing
  returning * into v_evaluation;
  if not found then raise exception 'conflict' using errcode = '40001'; end if;

  perform private.write_audit(p_org, 'recruiting.evaluation.submitted',
    'recruiting_application', v_interview.application_id::text, jsonb_build_object('interviewId', v_interview.id));
  return v_evaluation;
end;
$$;

revoke all on function private.lock_recruiting_interview_application(uuid, uuid, uuid)
from public, anon, authenticated;
revoke all on function public.recruiting_add_note(uuid, uuid, uuid, text),
  public.recruiting_schedule_interview(uuid, uuid, uuid, text, uuid, integer, uuid, timestamptz, integer, text, boolean),
  public.recruiting_submit_interview_evaluation(uuid, uuid, integer, text)
from public, anon, authenticated;
grant execute on function public.recruiting_add_note(uuid, uuid, uuid, text),
  public.recruiting_schedule_interview(uuid, uuid, uuid, text, uuid, integer, uuid, timestamptz, integer, text, boolean),
  public.recruiting_submit_interview_evaluation(uuid, uuid, integer, text)
to authenticated;

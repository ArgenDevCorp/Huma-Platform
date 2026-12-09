-- B12 review: "Mis entrevistas", the interviews assigned to the caller (last 14 days and
-- upcoming). An interviewer outside the vacancy team sees the time, vacancy and name of the
-- person (what the assignment already told them) but cannot open the application: can_open says
-- whether the link works. Giving interviewers read access to their applications is deferred.

create function public.recruiting_my_interviews(p_org uuid)
returns table (
  interview_id uuid, job_id uuid, application_id uuid, job_title text, candidate_name text,
  starts_at timestamptz, duration_minutes integer, timezone text, cancelled_at timestamptz,
  evaluated boolean, can_open boolean
)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  return query
    select i.id, i.job_id, i.application_id, j.title,
      trim(concat_ws(' ', c.first_name, c.last_name)),
      i.starts_at, i.duration_minutes, i.timezone, i.cancelled_at,
      exists (select 1 from public.recruiting_interview_evaluations e where e.interview_id = i.id),
      private.can_access_recruiting_job(p_org, i.job_id, 'view')
    from public.recruiting_interviews i
    join public.recruiting_jobs j on (j.organization_id, j.id) = (i.organization_id, i.job_id)
    join public.recruiting_applications a on (a.organization_id, a.job_id, a.id) = (i.organization_id, i.job_id, i.application_id)
    join public.recruiting_candidates c on (c.organization_id, c.id) = (a.organization_id, a.candidate_id)
    where i.organization_id = p_org and i.interviewer_user_id = auth.uid()
      and i.starts_at >= now() - interval '14 days'
      and private.recruiting_is_enabled(p_org)
    order by i.cancelled_at is not null, i.starts_at, i.id
    limit 200;
end;
$$;
revoke all on function public.recruiting_my_interviews(uuid) from public, anon;
grant execute on function public.recruiting_my_interviews(uuid) to authenticated;

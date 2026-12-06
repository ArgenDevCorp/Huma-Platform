-- B19 part C: the only new security definer read of the timeline. survey_invitations has no
-- select policy (B5 anonymity model); this returns campaign and invitation date only, never
-- responded, reminders, revocation nor answers. Requires surveys:view AND records|payroll view
-- (callable directly through PostgREST; employee ids are visible to almost any module).
-- Read only: no audit_log, like the other reads. Cancelled campaigns do not appear (B5 deletes
-- their invitations); revoked invitations appear exactly like the others.

create or replace function public.employee_survey_invitations(p_org uuid, p_employee uuid)
returns table (campaign_id uuid, campaign_name text, kind public.survey_kind,
               campaign_status public.survey_status, invited_on date)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_tz text;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'view');
  perform private.require_access(p_org, array['records', 'payroll']::public.app_module[], 'view');
  if not exists (select 1 from public.employees e where e.id = p_employee and e.organization_id = p_org) then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  select o.timezone into v_tz from public.organizations o where o.id = p_org;
  return query
    select c.id, c.name, c.kind, c.status, (i.created_at at time zone coalesce(v_tz, 'UTC'))::date as invited_on
    from public.survey_invitations i
    join public.survey_campaigns c on c.id = i.campaign_id and c.organization_id = p_org
    where i.organization_id = p_org and i.employee_id = p_employee and c.status <> 'cancelled'
    order by invited_on desc, c.id;
end;
$$;

revoke all on function public.employee_survey_invitations(uuid, uuid) from public, anon;
grant execute on function public.employee_survey_invitations(uuid, uuid) to authenticated;

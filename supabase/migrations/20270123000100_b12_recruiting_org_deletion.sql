-- B12 review M2: deleting an organization with recruiting data failed. The cascade from
-- organizations reached stages, employees and memberships before the applications, history
-- and interviews that point at them (an interviewer's ON DELETE SET NULL even re-checked an
-- interview whose application was already gone).
--
-- 1. Stages are never deleted on their own (N05 only appends and renames), so the references
--    to them cascade with the vacancy.
-- 2. Before an organization row is deleted, its vacancies and candidates go first, so every
--    recruiting row is removed before the employees and memberships it references. Employee
--    references stay strict: a hired employee still cannot be deleted on its own.

alter table public.recruiting_applications
  drop constraint recruiting_applications_organization_id_job_id_stage_id_fkey,
  add constraint recruiting_applications_organization_id_job_id_stage_id_fkey
    foreign key (organization_id, job_id, stage_id)
    references public.recruiting_stages (organization_id, job_id, id) on delete cascade;

alter table public.recruiting_application_history
  drop constraint recruiting_application_histor_organization_id_job_id_from__fkey,
  add constraint recruiting_application_histor_organization_id_job_id_from__fkey
    foreign key (organization_id, job_id, from_stage_id)
    references public.recruiting_stages (organization_id, job_id, id) on delete cascade,
  drop constraint recruiting_application_histor_organization_id_job_id_to_st_fkey,
  add constraint recruiting_application_histor_organization_id_job_id_to_st_fkey
    foreign key (organization_id, job_id, to_stage_id)
    references public.recruiting_stages (organization_id, job_id, id) on delete cascade;

create function private.recruiting_purge_deleted_org()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from public.recruiting_jobs j where j.organization_id = old.id;
  delete from public.recruiting_candidates c where c.organization_id = old.id;
  return old;
end;
$$;
revoke all on function private.recruiting_purge_deleted_org() from public, anon, authenticated, service_role;

create trigger organizations_purge_recruiting
  before delete on public.organizations
  for each row execute function private.recruiting_purge_deleted_org();

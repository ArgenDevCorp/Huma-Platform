-- ATS-03: the jobs list and the posting editor showed a posting as public (Copy / Open) while the
-- careers portal did not take applications (public apply off, or paused by the abuse protection).
-- recruiting_public_links now also says whether public applications are on and until when they
-- are paused. Same signature, so the grants of 20270123001300 stay.
create or replace function public.recruiting_public_links(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  return (
    select jsonb_build_object(
      'enabled', coalesce(s.enabled, false),
      'publicCareersEnabled', coalesce(s.enabled and s.public_careers_enabled, false),
      'publicApplyEnabled',
        coalesce(s.enabled and s.public_careers_enabled and s.public_apply_enabled, false),
      'publicApplyPausedUntil',
        case when s.public_apply_paused_until > now() then s.public_apply_paused_until end,
      'orgSlug', o.slug)
    from public.organizations o
    left join private.recruiting_settings s on s.organization_id = o.id
    where o.id = p_org
  );
end;
$$;

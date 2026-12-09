create function public.recruiting_pilot_enabled(p_org uuid)
returns boolean
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  return private.recruiting_is_enabled(p_org);
end;
$$;

revoke all on function public.recruiting_pilot_enabled(uuid) from public, anon;
grant execute on function public.recruiting_pilot_enabled(uuid) to authenticated;

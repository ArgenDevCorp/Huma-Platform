-- B12 N17: internal dry-run only. An unset period disables selection for the organization.
alter table private.recruiting_settings add column retention_days integer
  check (retention_days between 1 and 3650);

create function private.recruiting_retention_preview(
  p_org uuid,
  p_as_of timestamptz,
  p_limit integer default 100,
  p_after_expires_at timestamptz default null,
  p_after_candidate uuid default null
)
returns table (
  candidate_id uuid,
  expires_at timestamptz,
  application_ids uuid[],
  cv_file_ids uuid[]
)
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_retention_days integer;
begin
  if p_org is null or p_as_of is null or not isfinite(p_as_of)
    or p_limit is null or p_limit not between 1 and 200
    or (p_after_expires_at is null) <> (p_after_candidate is null)
    or (p_after_expires_at is not null and not isfinite(p_after_expires_at)) then
    raise exception 'invalid' using errcode = '22023';
  end if;

  select s.retention_days into v_retention_days from private.recruiting_settings s
  where s.organization_id = p_org;
  if v_retention_days is null then return; end if;

  return query
    with candidates as (
      select c.id, a.ids,
        greatest(c.updated_at, a.latest_update) + make_interval(hours => v_retention_days * 24) as expiry
      from public.recruiting_candidates c
      cross join lateral (
        select array_agg(app.id order by app.id) as ids, max(app.updated_at) as latest_update,
          bool_or(app.status = 'active') as has_active
        from public.recruiting_applications app
        where (app.organization_id, app.candidate_id) = (p_org, c.id)
      ) a
      where c.organization_id = p_org and not coalesce(a.has_active, false)
    ),
    batch as (
      select c.id, c.expiry, c.ids from candidates c
      where c.expiry <= p_as_of
        and (p_after_expires_at is null or (c.expiry, c.id) > (p_after_expires_at, p_after_candidate))
      order by c.expiry, c.id
      limit p_limit
    )
    select b.id, b.expiry, coalesce(b.ids, array[]::uuid[]), array(
      select f.file_id from private.recruiting_application_files f
      where f.organization_id = p_org and f.application_id = any(b.ids)
      order by f.file_id
    )
    from batch b
    order by b.expiry, b.id;
end;
$$;

revoke all on function private.recruiting_retention_preview(uuid, timestamptz, integer, timestamptz, uuid)
  from public, anon, authenticated;
grant execute on function private.recruiting_retention_preview(uuid, timestamptz, integer, timestamptz, uuid)
  to service_role;

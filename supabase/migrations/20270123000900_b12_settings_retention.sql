-- B12 review: company settings of Selección (owner/admin), retention purge and the optional
-- rejection mail.
--
-- The pilot switch (`enabled`) stays service-managed while the module is in pilot: the settings
-- screen shows it but does not change it. Everything else is the company's choice.

alter table private.recruiting_settings
  add column rejection_mail_enabled boolean not null default false;

-- Retention: candidates with no active application and no hire are deleted this many days
-- after their last change. Unset means the default below (never "keep forever").
create function private.recruiting_default_retention_days()
returns integer
language sql immutable set search_path = ''
as $$ select 365 $$;

create function private.recruiting_require_settings_admin(p_org uuid)
returns void
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if not private.has_role(p_org, array['owner', 'admin']::public.member_role[]) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
end;
$$;
revoke all on function private.recruiting_require_settings_admin(uuid) from public, anon, authenticated;

create function public.recruiting_settings_view(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  return (
    select jsonb_build_object(
      'enabled', coalesce(s.enabled, false),
      'publicCareersEnabled', coalesce(s.public_careers_enabled, false),
      'publicApplyEnabled', coalesce(s.public_apply_enabled, false),
      'rejectionMailEnabled', coalesce(s.rejection_mail_enabled, false),
      'retentionDays', s.retention_days,
      'defaultRetentionDays', private.recruiting_default_retention_days(),
      'orgSlug', o.slug)
    from public.organizations o
    left join private.recruiting_settings s on s.organization_id = o.id
    where o.id = p_org
  );
end;
$$;

create function public.recruiting_save_settings(
  p_org uuid, p_public_careers boolean, p_public_apply boolean, p_rejection_mail boolean,
  p_retention_days integer
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_settings private.recruiting_settings;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  if p_public_careers is null or p_public_apply is null or p_rejection_mail is null
    or (p_public_apply and not p_public_careers)
    or (p_retention_days is not null and p_retention_days not between 30 and 3650) then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select * into v_settings from private.recruiting_settings s where s.organization_id = p_org for update;
  if not found or not v_settings.enabled then
    raise exception 'not_enabled' using errcode = 'P0001';
  end if;
  update private.recruiting_settings s
     set public_careers_enabled = p_public_careers, public_apply_enabled = p_public_apply,
         rejection_mail_enabled = p_rejection_mail, retention_days = p_retention_days
   where s.organization_id = p_org;
  perform private.write_audit(p_org, 'recruiting.settings.save', 'organization', p_org::text,
    jsonb_build_object('publicCareers', p_public_careers, 'publicApply', p_public_apply,
      'rejectionMail', p_rejection_mail, 'retentionDays', p_retention_days));
  return public.recruiting_settings_view(p_org);
end;
$$;

revoke all on function public.recruiting_settings_view(uuid),
  public.recruiting_save_settings(uuid, boolean, boolean, boolean, integer) from public, anon;
grant execute on function public.recruiting_settings_view(uuid),
  public.recruiting_save_settings(uuid, boolean, boolean, boolean, integer) to authenticated;

-- Preview with the default period, and never a hired person (their data lives on in Personas).
create or replace function private.recruiting_retention_preview(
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

  select coalesce(s.retention_days, private.recruiting_default_retention_days()) into v_retention_days
  from private.recruiting_settings s where s.organization_id = p_org;
  if v_retention_days is null then return; end if;

  return query
    with candidates as (
      select c.id, a.ids,
        greatest(c.updated_at, a.latest_update) + make_interval(hours => v_retention_days * 24) as expiry
      from public.recruiting_candidates c
      cross join lateral (
        select array_agg(app.id order by app.id) as ids, max(app.updated_at) as latest_update,
          bool_or(app.status in ('active', 'hired')) as keep
        from public.recruiting_applications app
        where (app.organization_id, app.candidate_id) = (p_org, c.id)
      ) a
      where c.organization_id = p_org and not coalesce(a.keep, false)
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

-- Objects of deleted CVs wait here until Storage confirms their removal (as payslips do).
create table private.recruiting_object_trash (
  id bigint generated always as identity primary key,
  organization_id uuid not null references public.organizations (id) on delete cascade,
  object_path text not null unique,
  created_at timestamptz not null default now(),
  attempts smallint not null default 0
);
revoke all on private.recruiting_object_trash from public, anon, authenticated, service_role;

-- Deletes up to p_limit expired candidates of every organization that used Selección (pilot on
-- or off: switching it off does not keep the data forever): their applications,
-- history, notes, interviews, form answers and CV rows go with them (cascades); CV objects are
-- queued in the trash. Returns the number of candidates deleted. Audit carries counts only.
create function public.recruiting_purge_expired(p_limit integer default 100)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_org uuid;
  v_left integer := least(greatest(coalesce(p_limit, 100), 1), 200);
  v_ids uuid[];
  v_files uuid[];
  v_count integer;
  v_total integer := 0;
begin
  for v_org in select s.organization_id from private.recruiting_settings s order by 1 loop
    exit when v_left <= 0;
    select coalesce(array_agg(p.candidate_id), '{}'), coalesce(array_agg(f), '{}')
      into v_ids, v_files
      from private.recruiting_retention_preview(v_org, now(), v_left) p
      left join lateral unnest(p.cv_file_ids) f on true;
    continue when cardinality(v_ids) = 0;
    insert into private.recruiting_object_trash (organization_id, object_path)
      select v_org, sf.object_path from public.stored_files sf
      where sf.organization_id = v_org and sf.id = any (v_files)
    on conflict (object_path) do nothing;
    delete from public.recruiting_candidates c where c.organization_id = v_org and c.id = any (v_ids);
    get diagnostics v_count = row_count;
    delete from public.stored_files sf where sf.organization_id = v_org and sf.id = any (v_files);
    perform private.write_audit(v_org, 'recruiting.retention.purge', 'organization', v_org::text,
      jsonb_build_object('candidates', v_count, 'files', cardinality(v_files)));
    v_total := v_total + v_count;
    v_left := v_left - v_count;
  end loop;
  return v_total;
end;
$$;

create function public.recruiting_trash_pending(p_limit integer default 200)
returns table (id bigint, object_path text)
language sql volatile security definer set search_path = ''
as $$
  update private.recruiting_object_trash t set attempts = least(t.attempts + 1, 32000)
  where t.id in (select x.id from private.recruiting_object_trash x
                 order by x.attempts, x.created_at limit least(greatest(coalesce(p_limit, 200), 1), 200))
  returning t.id, t.object_path;
$$;

create function public.recruiting_trash_done(p_paths text[])
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_n integer;
begin
  delete from private.recruiting_object_trash t where t.object_path = any (coalesce(p_paths, '{}'));
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function public.recruiting_purge_expired(integer), public.recruiting_trash_pending(integer),
  public.recruiting_trash_done(text[]) from public, anon, authenticated;
grant execute on function public.recruiting_purge_expired(integer), public.recruiting_trash_pending(integer),
  public.recruiting_trash_done(text[]) to service_role;

-- Optional rejection mail: queued when an application becomes rejected and the company turned it
-- on. It names the company and the vacancy and never the reason or the internal note.
create function private.queue_recruiting_rejection_email()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_candidate public.recruiting_candidates;
  v_title text;
begin
  if not exists (select 1 from private.recruiting_settings s
                 where s.organization_id = new.organization_id and s.enabled and s.rejection_mail_enabled) then
    return new;
  end if;
  select c.* into v_candidate from public.recruiting_candidates c
  where (c.organization_id, c.id) = (new.organization_id, new.candidate_id);
  if v_candidate.email is null then return new; end if;
  select j.title into v_title from public.recruiting_jobs j where (j.organization_id, j.id) = (new.organization_id, new.job_id);
  begin
    perform private.email_enqueue(
      new.organization_id, 'recruiting_rejection', null, null, 'invitee', v_candidate.id, v_candidate.email,
      jsonb_build_object('applicationId', new.id, 'jobTitle', v_title),
      null, null, null, 'recruiting.rejection:' || new.id || ':' || new.version, true);
  exception when raise_exception then
    if sqlerrm <> 'email_quota_exceeded' then raise; end if;
    perform private.write_audit(new.organization_id, 'recruiting.rejection.mail_quota',
      'recruiting_application', new.id::text);
  end;
  return new;
end;
$$;
revoke all on function private.queue_recruiting_rejection_email() from public, anon, authenticated, service_role;
create trigger recruiting_applications_rejection_mail
  after update of status on public.recruiting_applications
  for each row when (new.status = 'rejected' and old.status is distinct from 'rejected')
  execute function private.queue_recruiting_rejection_email();

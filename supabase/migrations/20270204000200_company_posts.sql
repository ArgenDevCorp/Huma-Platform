-- Company news / communications for the employee portal.
--
-- HR writes posts (title + Markdown body rendered safely by the app: no raw HTML), pins them and
-- publishes or unpublishes them. Who can: owners and admins, and members with "Inicio" (home) at
-- edit level, the same module permission pattern as every other block (owners/admins pass
-- private.can_access by role). Employees read only published posts through
-- portal_company_posts (private.current_employee). Create, edit, publish, unpublish, pin and delete
-- are audited. No direct table access for authenticated or anon.

create table public.company_posts (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations (id) on delete cascade,
  title text not null check (length(trim(title)) between 1 and 160 and title !~ '[\r\n]'),
  body text not null check (length(trim(body)) between 1 and 20000),
  pinned boolean not null default false,
  published_at timestamptz,
  created_by uuid references auth.users (id) on delete set null,
  updated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (organization_id, id)
);
create index company_posts_org_published_idx on public.company_posts (organization_id, pinned desc, published_at desc)
  where published_at is not null;
create index company_posts_org_updated_idx on public.company_posts (organization_id, updated_at desc);
create index company_posts_created_by_idx on public.company_posts (created_by);
create index company_posts_updated_by_idx on public.company_posts (updated_by);

create trigger company_posts_same_org before update on public.company_posts
  for each row execute function private.portal_same_org();

alter table public.company_posts enable row level security;
alter table public.company_posts force row level security;
revoke all on public.company_posts from public, anon, authenticated, service_role;
grant select on public.company_posts to service_role;

create or replace function private.company_post_json(p public.company_posts)
returns jsonb
language sql stable set search_path = ''
as $$
  select jsonb_build_object('id', p.id, 'title', p.title, 'body', p.body, 'pinned', p.pinned,
    'publishedAt', p.published_at, 'createdAt', p.created_at, 'updatedAt', p.updated_at);
$$;

-- Every post (drafts included) for the people who manage them.
create or replace function public.list_company_posts(p_org uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['home']::public.app_module[], 'edit');
  return coalesce((
    select jsonb_agg(private.company_post_json(p) order by p.pinned desc, coalesce(p.published_at, p.updated_at) desc, p.id)
    from public.company_posts p where p.organization_id = p_org), '[]'::jsonb);
end;
$$;

-- Creates (p_id null) or edits a post. p_post: {title, body, pinned?}. Returns the post.
create or replace function public.save_company_post(p_org uuid, p_id uuid, p_post jsonb, p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_title text := trim(p_post ->> 'title');
  v_body text := p_post ->> 'body';
  v_pinned boolean;
  v_old public.company_posts;
  v_new public.company_posts;
  v_fields text[];
begin
  perform private.require_access(p_org, array['home']::public.app_module[], 'edit');
  if p_post is null or jsonb_typeof(p_post) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_post) k where k not in ('title', 'body', 'pinned'))
     or jsonb_typeof(p_post -> 'title') is distinct from 'string'
     or jsonb_typeof(p_post -> 'body') is distinct from 'string'
     or (p_post ? 'pinned' and jsonb_typeof(p_post -> 'pinned') <> 'boolean')
     or length(v_title) not between 1 and 160 or v_title ~ '[\r\n]'
     or length(trim(v_body)) not between 1 and 20000 then
    raise exception 'invalid post' using errcode = '22023';
  end if;
  if p_id is null then
    insert into public.company_posts (organization_id, title, body, pinned, created_by, updated_by)
    values (p_org, v_title, v_body, coalesce((p_post ->> 'pinned')::boolean, false), (select auth.uid()), (select auth.uid()))
    returning * into v_new;
    perform private.write_audit(p_org, 'company_post.created', 'company_post', v_new.id::text,
      jsonb_build_object('pinned', v_new.pinned), p_ip);
    return private.company_post_json(v_new);
  end if;
  select * into v_old from public.company_posts p where p.organization_id = p_org and p.id = p_id for update;
  if v_old.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  v_pinned := coalesce((p_post ->> 'pinned')::boolean, v_old.pinned);
  select coalesce(array_agg(f order by f), '{}') into v_fields
  from (values ('title', v_title is distinct from v_old.title), ('body', v_body is distinct from v_old.body),
               ('pinned', v_pinned is distinct from v_old.pinned)) x (f, changed)
  where changed;
  if cardinality(v_fields) = 0 then
    return private.company_post_json(v_old);
  end if;
  update public.company_posts p set title = v_title, body = v_body, pinned = v_pinned,
    updated_by = (select auth.uid()), updated_at = now()
  where p.id = p_id
  returning * into v_new;
  perform private.write_audit(p_org, 'company_post.updated', 'company_post', p_id::text,
    jsonb_build_object('fields', to_jsonb(v_fields)), p_ip);
  return private.company_post_json(v_new);
end;
$$;

create or replace function public.set_company_post_published(p_org uuid, p_id uuid, p_published boolean,
  p_ip inet default null)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.company_posts;
begin
  perform private.require_access(p_org, array['home']::public.app_module[], 'edit');
  if p_published is null then
    raise exception 'invalid post' using errcode = '22023';
  end if;
  select * into v from public.company_posts p where p.organization_id = p_org and p.id = p_id for update;
  if v.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if (v.published_at is not null) = p_published then
    return private.company_post_json(v);
  end if;
  update public.company_posts p
  set published_at = case when p_published then now() end, updated_by = (select auth.uid()), updated_at = now()
  where p.id = p_id
  returning * into v;
  perform private.write_audit(p_org, case when p_published then 'company_post.published' else 'company_post.unpublished' end,
    'company_post', p_id::text, '{}'::jsonb, p_ip);
  return private.company_post_json(v);
end;
$$;

create or replace function public.delete_company_post(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v public.company_posts;
begin
  perform private.require_access(p_org, array['home']::public.app_module[], 'edit');
  delete from public.company_posts p where p.organization_id = p_org and p.id = p_id returning * into v;
  if v.id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  perform private.write_audit(p_org, 'company_post.deleted', 'company_post', p_id::text,
    jsonb_build_object('wasPublished', v.published_at is not null), p_ip);
end;
$$;

-- Published posts for the employee portal (pinned first, newest first). Internal: same audience
-- as the directory, so an upcoming hire with a portal account gets none until the hire date.
create or replace function public.portal_company_posts(p_org uuid, p_limit integer default 20)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_emp uuid := private.current_employee(p_org);
begin
  if v_emp is null then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if not private.directory_viewer_listed(p_org, v_emp) then
    return '[]'::jsonb;
  end if;
  return coalesce((
    select jsonb_agg(private.company_post_json(x) - 'createdAt' - 'updatedAt' order by x.pinned desc, x.published_at desc, x.id)
    from (select * from public.company_posts p
          where p.organization_id = p_org and p.published_at is not null
          order by p.pinned desc, p.published_at desc, p.id
          limit least(greatest(coalesce(p_limit, 20), 1), 50)) x), '[]'::jsonb);
end;
$$;

revoke all on function private.company_post_json(public.company_posts) from public, anon, authenticated, service_role;
revoke all on function public.list_company_posts(uuid), public.save_company_post(uuid, uuid, jsonb, inet),
  public.set_company_post_published(uuid, uuid, boolean, inet), public.delete_company_post(uuid, uuid, inet),
  public.portal_company_posts(uuid, integer)
  from public, anon, service_role;
grant execute on function public.list_company_posts(uuid), public.save_company_post(uuid, uuid, jsonb, inet),
  public.set_company_post_published(uuid, uuid, boolean, inet), public.delete_company_post(uuid, uuid, inet),
  public.portal_company_posts(uuid, integer)
  to authenticated;

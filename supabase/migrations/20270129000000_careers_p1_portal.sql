-- Careers redesign P1, portal: per-company branding of the public portal (P1.3), typical
-- response time (P1.7) and the company contact for the candidate help (P1.9).
--
-- Everything is plain data: no HTML, no CSS. The accent colour is stored as a hex value; whether
-- it passes WCAG AA is checked by the server before saving and again on every public read (a
-- colour that fails is never applied, the portal keeps the HUMA primary). The cover image lives in
-- the public org-branding bucket (B9) with the logo's limits and types.

alter table private.recruiting_settings
  add column portal_cover_path text,
  add column portal_accent_color text,
  add column portal_welcome text,
  add column portal_about text,
  add column portal_website_url text,
  add column portal_linkedin_url text,
  add column portal_response_days smallint;

alter table private.recruiting_settings
  add constraint recruiting_settings_portal_cover_path_check check (
    portal_cover_path is null or portal_cover_path ~ (
      '^' || organization_id::text
      || '/cover-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$')),
  add constraint recruiting_settings_portal_accent_check check (
    portal_accent_color is null or portal_accent_color ~ '^#[0-9a-f]{6}$'),
  add constraint recruiting_settings_portal_welcome_check check (
    portal_welcome is null or (char_length(portal_welcome) between 1 and 140
      and portal_welcome !~ '[[:cntrl:]]')),
  add constraint recruiting_settings_portal_about_check check (
    portal_about is null or (char_length(portal_about) between 1 and 1500
      and portal_about !~ '[\x01-\x09\x0b-\x1f\x7f]')),
  add constraint recruiting_settings_portal_website_check check (
    portal_website_url is null or (char_length(portal_website_url) <= 500
      and portal_website_url ~ '^https://[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}(:[0-9]{1,5})?([/?#][^[:space:]<>"]*)?$')),
  add constraint recruiting_settings_portal_linkedin_check check (
    portal_linkedin_url is null or (char_length(portal_linkedin_url) <= 500
      and portal_linkedin_url ~ '^https://([a-z]{2,3}\.)?linkedin\.com/[^[:space:]<>"]*$')),
  add constraint recruiting_settings_portal_response_days_check check (
    portal_response_days is null or portal_response_days between 1 and 90);

-- ---------------------------------------------------------------------------------------------
-- Owners and admins: read and save the portal settings (a form of its own, apart from the
-- general Selección settings).
-- ---------------------------------------------------------------------------------------------
create function public.recruiting_portal_settings_view(p_org uuid)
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
      'orgSlug', o.slug,
      'coverPath', s.portal_cover_path,
      'accentColor', s.portal_accent_color,
      'welcome', s.portal_welcome,
      'about', s.portal_about,
      'websiteUrl', s.portal_website_url,
      'linkedinUrl', s.portal_linkedin_url,
      'responseDays', s.portal_response_days,
      'contactEmail', o.reply_to_email)
    from public.organizations o
    left join private.recruiting_settings s on s.organization_id = o.id
    where o.id = p_org
  );
end;
$$;
revoke all on function public.recruiting_portal_settings_view(uuid) from public, anon, service_role;
grant execute on function public.recruiting_portal_settings_view(uuid) to authenticated;

create function public.recruiting_save_portal_settings(
  p_org uuid, p_accent_color text, p_welcome text, p_about text, p_website_url text,
  p_linkedin_url text, p_response_days integer
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_settings private.recruiting_settings;
  v_welcome text := nullif(btrim(p_welcome), '');
  v_about text := nullif(btrim(p_about), '');
  v_website text := nullif(btrim(p_website_url), '');
  v_linkedin text := nullif(btrim(p_linkedin_url), '');
  v_accent text := lower(nullif(btrim(p_accent_color), ''));
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  select * into v_settings from private.recruiting_settings s where s.organization_id = p_org for update;
  if not found or not v_settings.enabled then
    raise exception 'not_enabled' using errcode = 'P0001';
  end if;
  begin
    update private.recruiting_settings s
       set portal_accent_color = v_accent, portal_welcome = v_welcome, portal_about = v_about,
           portal_website_url = v_website, portal_linkedin_url = v_linkedin,
           portal_response_days = p_response_days
     where s.organization_id = p_org;
  exception when check_violation then
    raise exception 'invalid' using errcode = '22023';
  end;
  -- Which fields are set, never their text (the audit log is not a copy of the page).
  perform private.write_audit(p_org, 'recruiting.portal.save', 'organization', p_org::text,
    jsonb_build_object('accentColor', v_accent, 'welcome', v_welcome is not null,
      'about', v_about is not null, 'websiteUrl', v_website is not null,
      'linkedinUrl', v_linkedin is not null, 'responseDays', p_response_days));
  return public.recruiting_portal_settings_view(p_org);
end;
$$;
revoke all on function public.recruiting_save_portal_settings(uuid, text, text, text, text, text, integer)
  from public, anon, service_role;
grant execute on function public.recruiting_save_portal_settings(uuid, text, text, text, text, text, integer)
  to authenticated;

-- Binds a cover already uploaded by the server to org-branding (null removes it). Same checks as
-- public.set_organization_logo. Returns the previous path, which the server deletes.
create function public.recruiting_set_portal_cover(p_org uuid, p_object_path text)
returns text
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_ext text;
  v_size text;
  v_mime text;
  v_expected text;
  v_settings private.recruiting_settings;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  if p_object_path is not null then
    if p_object_path !~ ('^' || p_org::text
        || '/cover-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(png|jpg|webp)$') then
      raise exception 'invalid cover path' using errcode = '22023';
    end if;
    v_ext := substring(p_object_path from '\.([a-z]+)$');
    select o.metadata ->> 'size', o.metadata ->> 'mimetype' into v_size, v_mime
    from storage.objects o
    where o.bucket_id = 'org-branding' and o.name = p_object_path;
    if not found then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if v_size is null or v_size !~ '^[0-9]{1,12}$' or v_size::bigint > 524288 or v_size::bigint = 0 then
      raise exception 'invalid cover size' using errcode = '22023';
    end if;
    v_expected := case v_ext when 'png' then 'image/png' when 'webp' then 'image/webp' else 'image/jpeg' end;
    if v_mime is distinct from v_expected then
      raise exception 'invalid cover type' using errcode = '22023';
    end if;
  end if;
  select * into v_settings from private.recruiting_settings s where s.organization_id = p_org for update;
  if not found or not v_settings.enabled then
    raise exception 'not_enabled' using errcode = 'P0001';
  end if;
  if v_settings.portal_cover_path is not distinct from p_object_path then
    return null;
  end if;
  update private.recruiting_settings s set portal_cover_path = p_object_path where s.organization_id = p_org;
  perform private.write_audit(p_org,
    case when p_object_path is null then 'recruiting.portal.cover_removed' else 'recruiting.portal.cover_updated' end,
    'organization', p_org::text);
  return v_settings.portal_cover_path;
end;
$$;
revoke all on function public.recruiting_set_portal_cover(uuid, text) from public, anon, service_role;
grant execute on function public.recruiting_set_portal_cover(uuid, text) to authenticated;

-- ---------------------------------------------------------------------------------------------
-- Public profile of an enabled portal: name, logo and now the branding, the typical response time
-- and the company's reply-to address (candidate help, P1.9). Null when the company is unknown or
-- its portal is off: the same answer for both.
-- ---------------------------------------------------------------------------------------------
create or replace function public.recruiting_public_portal_profile(p_org_slug text)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object('name', o.name, 'logoPath', o.logo_path,
    'coverPath', s.portal_cover_path, 'accentColor', s.portal_accent_color,
    'welcome', s.portal_welcome, 'about', s.portal_about, 'websiteUrl', s.portal_website_url,
    'linkedinUrl', s.portal_linkedin_url, 'responseDays', s.portal_response_days,
    'contactEmail', o.reply_to_email)
  from public.organizations o
  join private.recruiting_settings s on s.organization_id = o.id
  where o.slug = p_org_slug and s.enabled and s.public_careers_enabled;
$$;

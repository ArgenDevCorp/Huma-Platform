-- Careers redesign P1, portal: branding settings (P1.3), response time (P1.7) and the public
-- profile with the company contact (P1.9). Owners and admins only; plain values validated by the
-- database; the same null for an unknown company and a disabled portal.
begin;
create extension if not exists pgtap with schema extensions;
select plan(30);

insert into public.organizations (id, name, slug, reply_to_email) values
  ('10000000-0000-4000-8000-0000000cc001', 'Portal QA', 'careers-portal', 'rrhh@portal.example'),
  ('10000000-0000-4000-8000-0000000cc002', 'Portal Off QA', 'careers-portal-off', 'rrhh@off.example');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000cc001', 'portal-owner@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000cc002', 'portal-member@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000cc001', '10000000-0000-4000-8000-0000000cc001',
   '20000000-0000-4000-8000-0000000cc001', 'owner'),
  ('30000000-0000-4000-8000-0000000cc002', '10000000-0000-4000-8000-0000000cc001',
   '20000000-0000-4000-8000-0000000cc002', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000cc002', 'recruiting', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled,
  portal_welcome) values
  ('10000000-0000-4000-8000-0000000cc001', true, true, true, null),
  ('10000000-0000-4000-8000-0000000cc002', true, false, false, 'Hola');
insert into storage.objects (bucket_id, name, metadata) values
  ('org-branding', '10000000-0000-4000-8000-0000000cc001/cover-10000000-0000-4000-8000-0000000cc0aa.png',
   '{"size":"2048","mimetype":"image/png"}'),
  ('org-branding', '10000000-0000-4000-8000-0000000cc001/cover-10000000-0000-4000-8000-0000000cc0bb.webp',
   '{"size":"2048","mimetype":"image/png"}'),
  ('org-branding', '10000000-0000-4000-8000-0000000cc001/cover-10000000-0000-4000-8000-0000000cc0cc.jpg',
   '{"size":"900000","mimetype":"image/jpeg"}');

-- Grants -------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.recruiting_save_portal_settings(uuid,text,text,text,text,text,integer)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.recruiting_set_portal_cover(uuid,text)', 'EXECUTE')
  and not has_function_privilege('anon', 'public.recruiting_portal_settings_view(uuid)', 'EXECUTE'),
  'anonymous callers cannot read or change the portal settings');
select ok(not has_function_privilege('anon', 'public.recruiting_public_portal_profile(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.recruiting_public_portal_profile(text)', 'EXECUTE'),
  'the public profile stays server-only after being replaced');

-- A member with Selección access but not owner or admin --------------------------------------
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cc002","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_portal_settings_view('10000000-0000-4000-8000-0000000cc001')$$,
  '42501', null, 'a member cannot read the portal settings');
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  '#3a1747', 'Hola', null, null, null, null)$$, '42501', null, 'nor save them');
select throws_ok($$select public.recruiting_set_portal_cover('10000000-0000-4000-8000-0000000cc001', null)$$,
  '42501', null, 'nor change the cover');
reset role;

-- Owner ----------------------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cc001","role":"authenticated"}';
set local role authenticated;
select is(public.recruiting_portal_settings_view('10000000-0000-4000-8000-0000000cc001') ->> 'contactEmail',
  'rrhh@portal.example', 'the owner reads the settings with the reply-to address');
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  'red', null, null, null, null, null)$$, '22023', 'invalid', 'a colour that is not hex is refused');
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  null, repeat('a', 141), null, null, null, null)$$, '22023', 'invalid', 'a welcome line over 140 characters is refused');
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  null, E'Hola\nmundo', null, null, null, null)$$, '22023', 'invalid', 'the welcome line is a single line');
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  null, null, repeat('a', 1501), null, null, null)$$, '22023', 'invalid', 'Sobre nosotros over 1500 characters is refused');
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  null, null, null, 'http://acme.example', null, null)$$, '22023', 'invalid', 'the website must be https');
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  null, null, null, 'javascript:alert(1)', null, null)$$, '22023', 'invalid', 'a script URL is refused');
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  null, null, null, null, 'https://evil.example/linkedin.com/acme', null)$$, '22023', 'invalid',
  'the LinkedIn link must be on linkedin.com');
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  null, null, null, null, null, 91)$$, '22023', 'invalid', 'a response time over 90 days is refused');
select lives_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  '#3A1747', '  Sumate al equipo  ', E'Somos una empresa.\nCrecemos.', 'https://acme.example/careers?x=1',
  'https://www.linkedin.com/company/acme', 14)$$, 'valid values are saved');
select is(public.recruiting_portal_settings_view('10000000-0000-4000-8000-0000000cc001')
  - 'enabled' - 'publicCareersEnabled' - 'orgSlug' - 'contactEmail' - 'coverPath',
  '{"accentColor":"#3a1747","welcome":"Sumate al equipo","about":"Somos una empresa.\nCrecemos.",
    "websiteUrl":"https://acme.example/careers?x=1","linkedinUrl":"https://www.linkedin.com/company/acme",
    "responseDays":14}'::jsonb, 'trimmed, lower-case colour, read back as saved');
select lives_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  '#3a1747', 'Sumate al equipo', '   ', '', null, 14)$$, 'blank values clear the field');
select is(public.recruiting_portal_settings_view('10000000-0000-4000-8000-0000000cc001') ->> 'about', null,
  'a blank Sobre nosotros is stored as nothing');

-- Cover ------------------------------------------------------------------------------------------
select throws_ok($$select public.recruiting_set_portal_cover('10000000-0000-4000-8000-0000000cc001',
  '10000000-0000-4000-8000-0000000cc002/cover-10000000-0000-4000-8000-0000000cc0aa.png')$$,
  '22023', 'invalid cover path', 'a cover of another company is refused');
select throws_ok($$select public.recruiting_set_portal_cover('10000000-0000-4000-8000-0000000cc001',
  '10000000-0000-4000-8000-0000000cc001/logo-10000000-0000-4000-8000-0000000cc0aa.png')$$,
  '22023', 'invalid cover path', 'a logo path is not a cover');
select throws_ok($$select public.recruiting_set_portal_cover('10000000-0000-4000-8000-0000000cc001',
  '10000000-0000-4000-8000-0000000cc001/cover-10000000-0000-4000-8000-0000000cc0bb.webp')$$,
  '22023', 'invalid cover type', 'the stored type must match the extension');
select throws_ok($$select public.recruiting_set_portal_cover('10000000-0000-4000-8000-0000000cc001',
  '10000000-0000-4000-8000-0000000cc001/cover-10000000-0000-4000-8000-0000000cc0cc.jpg')$$,
  '22023', 'invalid cover size', 'the logo size limit applies');
select is(public.recruiting_set_portal_cover('10000000-0000-4000-8000-0000000cc001',
  '10000000-0000-4000-8000-0000000cc001/cover-10000000-0000-4000-8000-0000000cc0aa.png'), null,
  'a first cover has no previous one');
select is(public.recruiting_set_portal_cover('10000000-0000-4000-8000-0000000cc001', null),
  '10000000-0000-4000-8000-0000000cc001/cover-10000000-0000-4000-8000-0000000cc0aa.png',
  'removing it returns the old path for the server to delete');
reset role;

select is((select count(*)::integer from public.audit_log a
  where a.organization_id = '10000000-0000-4000-8000-0000000cc001'
    and a.action in ('recruiting.portal.save', 'recruiting.portal.cover_updated', 'recruiting.portal.cover_removed')),
  4, 'every change is audited');
select ok(not exists (select 1 from public.audit_log a
  where a.organization_id = '10000000-0000-4000-8000-0000000cc001' and a.action = 'recruiting.portal.save'
    and a.metadata::text like '%Sumate%'), 'the audit records which fields are set, not their text');

-- Public profile -------------------------------------------------------------------------------
update private.recruiting_settings set portal_cover_path =
  '10000000-0000-4000-8000-0000000cc001/cover-10000000-0000-4000-8000-0000000cc0aa.png'
  where organization_id = '10000000-0000-4000-8000-0000000cc001';
set local role service_role;
select is(public.recruiting_public_portal_profile('careers-portal'),
  '{"name":"Portal QA","logoPath":null,
    "coverPath":"10000000-0000-4000-8000-0000000cc001/cover-10000000-0000-4000-8000-0000000cc0aa.png",
    "accentColor":"#3a1747","welcome":"Sumate al equipo","about":null,"websiteUrl":null,"linkedinUrl":null,
    "responseDays":14,"contactEmail":"rrhh@portal.example"}'::jsonb,
  'an enabled portal gives its branding, response time and contact');
select is(public.recruiting_public_portal_profile('careers-portal-off'), null,
  'a disabled portal answers null (its branding does not leak)');
select is(public.recruiting_public_portal_profile('careers-portal-nobody'), null,
  'the same as an unknown company');
reset role;

-- Disabled pilot -------------------------------------------------------------------------------
update private.recruiting_settings set enabled = false where organization_id = '10000000-0000-4000-8000-0000000cc001';
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cc001","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_save_portal_settings('10000000-0000-4000-8000-0000000cc001',
  null, null, null, null, null, null)$$, null, null, 'nothing is saved while Selección is off');
reset role;

select * from finish();
rollback;

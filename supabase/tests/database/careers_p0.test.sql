-- Careers redesign P0: logo, area, city and country on the public listing; portal profile with
-- the same answer for unknown and disabled companies; origin (?source=) from capture to the
-- application; vacancy and company on the confirmation screen before confirming.
begin;
create extension if not exists pgtap with schema extensions;
select plan(32);

insert into public.organizations (id, name, slug, logo_path) values
  ('10000000-0000-4000-8000-0000000ca001', 'Careers P0 QA', 'careers-p0',
   '10000000-0000-4000-8000-0000000ca001/logo-10000000-0000-4000-8000-0000000ca0ff.png'),
  ('10000000-0000-4000-8000-0000000ca002', 'Careers Off QA', 'careers-p0-off', null),
  ('10000000-0000-4000-8000-0000000ca003', 'Careers Empty QA', 'careers-p0-empty', null);
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled) values
  ('10000000-0000-4000-8000-0000000ca001', true, true, true),
  ('10000000-0000-4000-8000-0000000ca002', true, false, false),
  ('10000000-0000-4000-8000-0000000ca003', true, true, false);
insert into public.departments (id, organization_id, name) values
  ('81000000-0000-4000-8000-0000000ca001', '10000000-0000-4000-8000-0000000ca001', 'Tecnología');
insert into public.locations (id, organization_id, country, city) values
  ('82000000-0000-4000-8000-0000000ca001', '10000000-0000-4000-8000-0000000ca001', 'Argentina', 'Córdoba');
insert into public.recruiting_jobs (id, organization_id, title, status, department_id, location_id) values
  ('40000000-0000-4000-8000-0000000ca001', '10000000-0000-4000-8000-0000000ca001', 'Dev', 'open',
   '81000000-0000-4000-8000-0000000ca001', '82000000-0000-4000-8000-0000000ca001'),
  ('40000000-0000-4000-8000-0000000ca002', '10000000-0000-4000-8000-0000000ca001', 'Hidden', 'paused', null, null),
  ('40000000-0000-4000-8000-0000000ca003', '10000000-0000-4000-8000-0000000ca002', 'Off', 'open', null, null);
insert into public.recruiting_stages (organization_id, job_id, name, type, position) values
  ('10000000-0000-4000-8000-0000000ca001', '40000000-0000-4000-8000-0000000ca001', 'Recibida', 'applied', 0);
insert into public.recruiting_job_postings (id, organization_id, job_id, slug, title, description, published, published_at) values
  ('41000000-0000-4000-8000-0000000ca001', '10000000-0000-4000-8000-0000000ca001', '40000000-0000-4000-8000-0000000ca001',
   'dev', 'Desarrolladora', 'Texto', true, now() - interval '1 day'),
  ('41000000-0000-4000-8000-0000000ca002', '10000000-0000-4000-8000-0000000ca001', '40000000-0000-4000-8000-0000000ca002',
   'hidden', 'Oculta', 'Texto', true, now() - interval '1 day'),
  ('41000000-0000-4000-8000-0000000ca003', '10000000-0000-4000-8000-0000000ca002', '40000000-0000-4000-8000-0000000ca003',
   'off', 'Apagada', 'Texto', true, now() - interval '1 day');
insert into private.recruiting_public_forms (posting_id, questions_version, privacy_version, privacy_notice) values
  ('41000000-0000-4000-8000-0000000ca001', 1, 1, 'Aviso sintético');

-- Listing ------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.recruiting_public_postings(text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.recruiting_public_postings(text,text)', 'EXECUTE'),
  'the listing stays server-only after being recreated');
set local role service_role;
select is((select count(*)::integer from public.recruiting_public_postings('careers-p0')), 1,
  'a paused vacancy is still not listed');
select is((select department from public.recruiting_public_postings('careers-p0')), 'Tecnología',
  'the card gets the area name');
select is((select array[city, country, location] from public.recruiting_public_postings('careers-p0', 'dev')),
  array['Córdoba', 'Argentina', 'Córdoba, Argentina'], 'city and country come apart and together');
select is((select org_logo_path from public.recruiting_public_postings('careers-p0')),
  '10000000-0000-4000-8000-0000000ca001/logo-10000000-0000-4000-8000-0000000ca0ff.png', 'the logo path is listed');
select is((select count(*)::integer from public.recruiting_public_postings('careers-p0', 'hidden')), 0,
  'a hidden posting leaks nothing');
select is((select count(*)::integer from public.recruiting_public_postings('careers-p0-off')), 0,
  'a disabled portal lists nothing');
select is((select count(*)::integer from public.recruiting_public_postings('careers-p0-nobody')), 0,
  'an unknown company lists nothing');
reset role;

-- Portal profile ------------------------------------------------------------------------------
select ok(not has_function_privilege('anon', 'public.recruiting_public_portal_profile(text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.recruiting_public_portal_profile(text)', 'EXECUTE'),
  'the portal profile is server-only');
select is(to_regprocedure('public.recruiting_public_portal_enabled(text)'), null,
  'the name-only function is gone');
set local role service_role;
select is(public.recruiting_public_portal_profile('careers-p0-empty') - 'contactEmail' - 'coverPath'
  - 'accentColor' - 'welcome' - 'about' - 'websiteUrl' - 'linkedinUrl' - 'responseDays',
  '{"name":"Careers Empty QA","logoPath":null}'::jsonb, 'an enabled portal without postings gives its name');
select is(public.recruiting_public_portal_profile('careers-p0') ->> 'logoPath',
  '10000000-0000-4000-8000-0000000ca001/logo-10000000-0000-4000-8000-0000000ca0ff.png', 'and its logo');
select is(public.recruiting_public_portal_profile('careers-p0-off'), null, 'a disabled portal answers null');
select is(public.recruiting_public_portal_profile('careers-p0-nobody'), null, 'the same as an unknown company');
reset role;

-- Origin --------------------------------------------------------------------------------------
select ok(not has_function_privilege('anon',
  'public.recruiting_capture_public_application_with_mail(text,text,uuid,text,text,text,text,integer,integer,boolean,jsonb,text,text,jsonb)', 'EXECUTE'),
  'capture with origin (and P1.6 contact) is server-only');
select is((select count(*)::integer from pg_proc
  where proname = 'recruiting_capture_public_application_with_mail' and pronamespace = 'public'::regnamespace), 1,
  'no overload is left behind');
select is(public.recruiting_capture_public_application_with_mail('careers-p0', 'dev',
  '50000000-0000-4000-8000-0000000ca001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  1, 1, true, '{}', repeat('a', 22), 'linkedin'), '{"status":"check_email"}'::jsonb, 'capture with an origin');
select is((select source from private.recruiting_public_captures where request_id = '50000000-0000-4000-8000-0000000ca001'),
  'linkedin', 'the origin is kept with the capture');
select is(public.recruiting_capture_public_application_with_mail('careers-p0', 'dev',
  '50000000-0000-4000-8000-0000000ca001', repeat('b', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  1, 1, true, '{}', repeat('b', 22), 'whatsapp'), '{"status":"check_email"}'::jsonb,
  'a retry with another origin is not a conflict');
select is((select source from private.recruiting_public_captures where request_id = '50000000-0000-4000-8000-0000000ca001'),
  'linkedin', 'and the first origin wins');
select is(public.recruiting_capture_public_application_with_mail('careers-p0', 'dev',
  '50000000-0000-4000-8000-0000000ca002', repeat('c', 64), 'Bea', 'Sintética', 'bea@example.invalid',
  1, 1, true, '{}', repeat('c', 22), 'evil<script>'), '{"status":"check_email"}'::jsonb,
  'an origin outside the list does not block the application');
select is((select source from private.recruiting_public_captures where request_id = '50000000-0000-4000-8000-0000000ca002'),
  null, 'and is dropped');

-- Confirmation screen -------------------------------------------------------------------------
select is(public.recruiting_inspect_public_application(repeat('a', 64)),
  '{"status":"ready","jobTitle":"Desarrolladora","organizationName":"Careers P0 QA","orgSlug":"careers-p0","logoPath":"10000000-0000-4000-8000-0000000ca001/logo-10000000-0000-4000-8000-0000000ca0ff.png"}'::jsonb,
  'a live link shows the vacancy and the company before confirming');
select is(public.recruiting_inspect_public_application(repeat('f', 64)), '{"status":"link_unavailable"}'::jsonb,
  'an unknown link answers as before');
select is(public.recruiting_confirm_public_application(repeat('a', 64)) ->> 'orgSlug', 'careers-p0',
  'the receipt links back to the portal');
select is((select a.source from public.recruiting_applications a
  join public.recruiting_candidates c on c.id = a.candidate_id where c.email = 'ada@example.invalid'),
  'careers:linkedin', 'the application records the portal and the origin');

-- An application that already existed keeps its own source.
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email) values
  ('60000000-0000-4000-8000-0000000ca001', '10000000-0000-4000-8000-0000000ca001', 'Cid', 'Sintético',
   'cid@example.invalid');
insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id, source)
select '10000000-0000-4000-8000-0000000ca001', '40000000-0000-4000-8000-0000000ca001',
  '60000000-0000-4000-8000-0000000ca001', s.id, 'referral'
from public.recruiting_stages s where s.job_id = '40000000-0000-4000-8000-0000000ca001';
set local role service_role;
select is(public.recruiting_capture_public_application_with_mail('careers-p0', 'dev',
  '50000000-0000-4000-8000-0000000ca003', repeat('d', 64), 'Cid', 'Sintético', 'cid@example.invalid',
  1, 1, true, '{}', repeat('d', 22), 'linkedin'), '{"status":"check_email"}'::jsonb,
  'a known candidate can apply again with an origin');
select is(public.recruiting_confirm_public_application(repeat('d', 64)) ->> 'status', 'confirmed',
  'and confirm');
reset role;
select is((select array_agg(a.source) from public.recruiting_applications a
  where a.candidate_id = '60000000-0000-4000-8000-0000000ca001'), array['referral'],
  'the existing application keeps its source and no second one is created');

-- A posting that no longer takes applications shows nothing before confirming.
update public.recruiting_job_postings set published = false, title = 'Borrador interno'
  where id = '41000000-0000-4000-8000-0000000ca001';
set local role service_role;
select is(public.recruiting_inspect_public_application(repeat('c', 64)), '{"status":"ready"}'::jsonb,
  'an unpublished posting shows neither its draft title nor the company');
select is(public.recruiting_confirm_public_application(repeat('c', 64)), '{"status":"job_closed"}'::jsonb,
  'and confirming says it is closed');
reset role;
update public.recruiting_job_postings set published = true, title = 'Desarrolladora'
  where id = '41000000-0000-4000-8000-0000000ca001';
update private.recruiting_settings set public_careers_enabled = false
  where organization_id = '10000000-0000-4000-8000-0000000ca001';
set local role service_role;
select is(public.recruiting_inspect_public_application(repeat('c', 64)), '{"status":"ready"}'::jsonb,
  'a portal turned off shows neither the vacancy nor the company');
reset role;

select * from finish();
rollback;

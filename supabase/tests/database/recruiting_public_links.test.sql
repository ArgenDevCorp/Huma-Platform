-- ATS-03: recruiting_public_links says whether the careers portal takes applications (public
-- apply on, not paused), so a posting is not shown as fully public when nobody can apply.
begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-4000-8000-0000000ef001', 'Links QA', 'links-qa', 'UTC');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000ef001', 'links-viewer@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000ef001', '10000000-0000-4000-8000-0000000ef001', '20000000-0000-4000-8000-0000000ef001', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000ef001', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled)
values ('10000000-0000-4000-8000-0000000ef001', true, true, true);

create temp table links_out (step text primary key, value jsonb);
grant all on links_out to authenticated;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ef001","role":"authenticated"}';
set local role authenticated;
insert into links_out values ('on', public.recruiting_public_links('10000000-0000-4000-8000-0000000ef001'));
reset role;

update private.recruiting_settings set public_apply_paused_until = now() + interval '2 hours'
  where organization_id = '10000000-0000-4000-8000-0000000ef001';
set local role authenticated;
insert into links_out values ('paused', public.recruiting_public_links('10000000-0000-4000-8000-0000000ef001'));
reset role;

update private.recruiting_settings set public_apply_paused_until = now() - interval '1 second'
  where organization_id = '10000000-0000-4000-8000-0000000ef001';
set local role authenticated;
insert into links_out values ('pause_over', public.recruiting_public_links('10000000-0000-4000-8000-0000000ef001'));
reset role;

update private.recruiting_settings set public_apply_enabled = false
  where organization_id = '10000000-0000-4000-8000-0000000ef001';
set local role authenticated;
insert into links_out values ('apply_off', public.recruiting_public_links('10000000-0000-4000-8000-0000000ef001'));
reset role;

update private.recruiting_settings set public_apply_enabled = true, public_careers_enabled = false
  where organization_id = '10000000-0000-4000-8000-0000000ef001';
set local role authenticated;
insert into links_out values ('portal_off', public.recruiting_public_links('10000000-0000-4000-8000-0000000ef001'));
reset role;

select is((select value -> 'publicApplyEnabled' from links_out where step = 'on'), 'true'::jsonb,
  'a viewer of Selección sees that public applications are on');
select is((select value -> 'publicApplyPausedUntil' from links_out where step = 'on'), 'null'::jsonb,
  'no pause while none is set');
select is((select value ->> 'orgSlug' from links_out where step = 'on'), 'links-qa',
  'the company slug is still returned');
select isnt((select value -> 'publicApplyPausedUntil' from links_out where step = 'paused'), 'null'::jsonb,
  'an abuse pause in force is returned with its end');
select is((select value -> 'publicApplyPausedUntil' from links_out where step = 'pause_over'), 'null'::jsonb,
  'a pause already over is not returned');
select is((select value -> 'publicApplyEnabled' from links_out where step = 'apply_off'), 'false'::jsonb,
  'public applications turned off are reported');
select is((select value -> 'publicApplyEnabled' from links_out where step = 'portal_off'), 'false'::jsonb,
  'with the careers portal off nobody can apply either');
select is((select value -> 'publicCareersEnabled' from links_out where step = 'apply_off'), 'true'::jsonb,
  'turning applications off keeps the portal (and the posting) visible');

select * from finish();
rollback;

-- B12 review: company settings of Selección (owner/admin only) and the optional rejection mail.
begin;
create extension if not exists pgtap with schema extensions;
select plan(11);

insert into public.organizations (id, name, slug) values
  ('10000000-0000-4000-8000-0000000c0901', 'Settings QA', 'b12-settings');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000c0901', 'settings-owner@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000c0902', 'settings-recruiter@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000c0901', '10000000-0000-4000-8000-0000000c0901', '20000000-0000-4000-8000-0000000c0901', 'owner'),
  ('30000000-0000-4000-8000-0000000c0902', '10000000-0000-4000-8000-0000000c0901', '20000000-0000-4000-8000-0000000c0902', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000c0902', 'recruiting', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c0901","role":"authenticated"}';
set local role authenticated;
select is(public.recruiting_settings_view('10000000-0000-4000-8000-0000000c0901') ->> 'enabled', 'false',
  'the owner sees the pilot switch off');
select throws_ok($$select public.recruiting_save_settings('10000000-0000-4000-8000-0000000c0901', true, true, false, null)$$,
  'P0001', 'not_enabled', 'settings wait for the pilot to be enabled');
reset role;
insert into private.recruiting_settings (organization_id, enabled) values ('10000000-0000-4000-8000-0000000c0901', true);
set local role authenticated;
select throws_ok($$select public.recruiting_save_settings('10000000-0000-4000-8000-0000000c0901', false, true, false, null)$$,
  '22023', 'invalid', 'applying needs the careers portal');
select throws_ok($$select public.recruiting_save_settings('10000000-0000-4000-8000-0000000c0901', true, true, false, 7)$$,
  '22023', 'invalid', 'retention has a 30-day floor');
select is(public.recruiting_save_settings('10000000-0000-4000-8000-0000000c0901', true, true, true, 180) -> 'retentionDays',
  '180'::jsonb, 'the owner saves the settings');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c0902","role":"authenticated"}';
select throws_ok($$select public.recruiting_settings_view('10000000-0000-4000-8000-0000000c0901')$$,
  '42501', null, 'a recruiter does not see company settings');
select throws_ok($$select public.recruiting_save_settings('10000000-0000-4000-8000-0000000c0901', false, false, false, null)$$,
  '42501', null, 'nor change them');
reset role;

-- Rejection mail.
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-4000-8000-0000000c0901', '10000000-0000-4000-8000-0000000c0901', 'Analista', 'open');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-4000-8000-0000000c0901', '10000000-0000-4000-8000-0000000c0901', '40000000-0000-4000-8000-0000000c0901', 'Applied', 'applied', 0),
  ('50000000-0000-4000-8000-0000000c0902', '10000000-0000-4000-8000-0000000c0901', '40000000-0000-4000-8000-0000000c0901', 'Rejected', 'rejected', 1);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email) values
  ('60000000-0000-4000-8000-0000000c0901', '10000000-0000-4000-8000-0000000c0901', 'Ada', 'One', 'ada-reject@qa.huma-test.ar'),
  ('60000000-0000-4000-8000-0000000c0902', '10000000-0000-4000-8000-0000000c0901', 'Bo', 'Two', 'bo-reject@qa.huma-test.ar');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id) values
  ('70000000-0000-4000-8000-0000000c0901', '10000000-0000-4000-8000-0000000c0901', '40000000-0000-4000-8000-0000000c0901',
   '60000000-0000-4000-8000-0000000c0901', '50000000-0000-4000-8000-0000000c0901'),
  ('70000000-0000-4000-8000-0000000c0902', '10000000-0000-4000-8000-0000000c0901', '40000000-0000-4000-8000-0000000c0901',
   '60000000-0000-4000-8000-0000000c0902', '50000000-0000-4000-8000-0000000c0901');

-- Queued by the rejection command (review round 3), not by a status trigger.
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c0901","role":"authenticated"}';
set local role authenticated;
select public.recruiting_transition_application('10000000-0000-4000-8000-0000000c0901', '40000000-0000-4000-8000-0000000c0901',
  '70000000-0000-4000-8000-0000000c0901', 1, 'reject', '50000000-0000-4000-8000-0000000c0902', 'profile_mismatch');
reset role;
select is((select count(*) from public.email_outbox where kind = 'recruiting_rejection'
  and organization_id = '10000000-0000-4000-8000-0000000c0901'), 1::bigint, 'a rejection queues one mail when enabled');
select is((select params - 'applicationId' - 'version' from public.email_outbox where kind = 'recruiting_rejection'
  and organization_id = '10000000-0000-4000-8000-0000000c0901'), '{"jobTitle":"Analista"}'::jsonb,
  'the mail carries the vacancy and never a reason or note');

update private.recruiting_settings set rejection_mail_enabled = false
where organization_id = '10000000-0000-4000-8000-0000000c0901';
set local role authenticated;
select public.recruiting_transition_application('10000000-0000-4000-8000-0000000c0901', '40000000-0000-4000-8000-0000000c0901',
  '70000000-0000-4000-8000-0000000c0902', 1, 'reject', '50000000-0000-4000-8000-0000000c0902', 'profile_mismatch');
reset role;
select is((select count(*) from public.email_outbox where kind = 'recruiting_rejection'
  and organization_id = '10000000-0000-4000-8000-0000000c0901'), 1::bigint, 'nothing is queued when it is off');
select is((select count(*) from private.recruiting_settings where organization_id = '10000000-0000-4000-8000-0000000c0901'
  and public_apply_enabled and public_careers_enabled and retention_days = 180), 1::bigint, 'saved values persist');

select * from finish();
rollback;

-- ATS gaps: vacancy location (sede), posting expiry and interview mail settings.
begin;
create extension if not exists pgtap with schema extensions;
select plan(28);

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-4000-8000-0000000ca001', 'Gaps QA', 'ats-gaps', 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-4000-8000-0000000ca002', 'Other QA', 'ats-gaps-other', 'UTC'),
  ('10000000-0000-4000-8000-0000000ca003', 'Pilot off QA', 'ats-gaps-off', 'UTC');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000ca001', 'gaps-owner@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000ca002', 'gaps-recruiter@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000ca003', 'gaps-plain@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000ca001', '10000000-0000-4000-8000-0000000ca001', '20000000-0000-4000-8000-0000000ca001', 'owner'),
  ('30000000-0000-4000-8000-0000000ca002', '10000000-0000-4000-8000-0000000ca001', '20000000-0000-4000-8000-0000000ca002', 'member'),
  ('30000000-0000-4000-8000-0000000ca003', '10000000-0000-4000-8000-0000000ca001', '20000000-0000-4000-8000-0000000ca003', 'member'),
  ('30000000-0000-4000-8000-0000000ca004', '10000000-0000-4000-8000-0000000ca003', '20000000-0000-4000-8000-0000000ca001', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000ca002', 'recruiting', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;
delete from public.module_permissions where membership_id = '30000000-0000-4000-8000-0000000ca003';
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled) values
  ('10000000-0000-4000-8000-0000000ca001', true, true, true),
  ('10000000-0000-4000-8000-0000000ca003', false, false, false);
insert into public.locations (id, organization_id, country, city) values
  ('80000000-0000-4000-8000-0000000ca001', '10000000-0000-4000-8000-0000000ca001', 'Argentina', 'Córdoba'),
  ('80000000-0000-4000-8000-0000000ca002', '10000000-0000-4000-8000-0000000ca002', 'Argentina', 'Rosario');
insert into public.locations (id, organization_id, country, city, archived_at) values
  ('80000000-0000-4000-8000-0000000ca003', '10000000-0000-4000-8000-0000000ca001', 'Argentina', 'Mendoza', now());

-- Location ----------------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ca002","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_locations('10000000-0000-4000-8000-0000000ca001')), 2::bigint,
  'a recruiter without the people module lists the company locations');
select throws_ok($$select public.recruiting_locations('10000000-0000-4000-8000-0000000ca002')$$,
  '42501', null, 'but not another company''s');
select throws_ok($$select public.recruiting_create_job('10000000-0000-4000-8000-0000000ca001', 'Analista', 1, 'Applied',
  null, '80000000-0000-4000-8000-0000000ca002')$$, '22023', 'invalid', 'a location of another company is rejected on create');
create temp table job_ids (id uuid) on commit drop;
grant all on job_ids to authenticated;
insert into job_ids select (public.recruiting_create_job('10000000-0000-4000-8000-0000000ca001', 'Analista', 1, 'Applied',
  null, '80000000-0000-4000-8000-0000000ca001')).id;
select is((select location_id from public.recruiting_jobs where id = (select id from job_ids)),
  '80000000-0000-4000-8000-0000000ca001'::uuid, 'create stores the location');
select throws_ok($$select public.recruiting_update_job('10000000-0000-4000-8000-0000000ca001', (select id from job_ids), 1,
  'Analista', null, 1, '80000000-0000-4000-8000-0000000ca002')$$, '22023', 'invalid',
  'a location of another company is rejected on update');
select is((select archived from public.recruiting_locations('10000000-0000-4000-8000-0000000ca001')
  where id = '80000000-0000-4000-8000-0000000ca003'), true, 'the list flags archived locations');
select throws_ok($$select public.recruiting_create_job('10000000-0000-4000-8000-0000000ca001', 'Analista', 1, 'Applied',
  null, '80000000-0000-4000-8000-0000000ca003')$$, '22023', 'invalid', 'an archived location is rejected on create');
select throws_ok($$select public.recruiting_update_job('10000000-0000-4000-8000-0000000ca001', (select id from job_ids), 1,
  'Analista', null, 1, '80000000-0000-4000-8000-0000000ca003')$$, '22023', 'invalid',
  'an archived location is rejected on update unless the vacancy already has it');
select throws_ok($$select public.recruiting_update_job('10000000-0000-4000-8000-0000000ca001', (select id from job_ids), 1,
  'Analista', null, 1, '80000000-0000-4000-8000-00000000dead')$$, '22023', 'invalid', 'an unknown location is rejected');
select is((public.recruiting_update_job('10000000-0000-4000-8000-0000000ca001', (select id from job_ids), 1,
  'Analista', null, 1, null)).location_id, null, 'update clears the location');
select is((public.recruiting_update_job('10000000-0000-4000-8000-0000000ca001', (select id from job_ids), 2,
  'Analista', null, 1, '80000000-0000-4000-8000-0000000ca001')).location_id,
  '80000000-0000-4000-8000-0000000ca001'::uuid, 'update sets the location');
reset role;
update public.locations set archived_at = now() where id = '80000000-0000-4000-8000-0000000ca001';
set local role authenticated;
select is((public.recruiting_update_job('10000000-0000-4000-8000-0000000ca001', (select id from job_ids), 3,
  'Analista', null, 1, '80000000-0000-4000-8000-0000000ca001')).location_id,
  '80000000-0000-4000-8000-0000000ca001'::uuid, 'a vacancy keeps its location after it is archived');
reset role;
select is((select metadata ->> 'locationId' from public.audit_log where target_id = (select id::text from job_ids)
  and action = 'recruiting.job.updated' order by created_at desc, id desc limit 1),
  '80000000-0000-4000-8000-0000000ca001', 'the audit records the location');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ca003","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_locations('10000000-0000-4000-8000-0000000ca001')$$,
  '42501', null, 'a member without Selección cannot list locations through it');
reset role;

-- Expiry --------------------------------------------------------------------------------------
update public.recruiting_jobs set status = 'open' where id = (select id from job_ids);
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ca002","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000ca001', (select id from job_ids), 0,
  'analista', 'Analista', 'Desc', true, now() - interval '1 day')$$, '22023', 'invalid',
  'publishing with a past closing date is rejected');
select is((public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000ca001', (select id from job_ids), 0,
  'analista', 'Analista', 'Desc', true, now() + interval '2 days')).closes_at is not null, true,
  'publishing stores the closing date');
reset role;
select is((select location || '|' || org_timezone from public.recruiting_public_postings('ats-gaps', 'analista')),
  'Córdoba, Argentina|America/Argentina/Buenos_Aires', 'the public posting carries the location and the time zone');
select is(private.recruiting_posting_accepts_public_apply(
  (select id from public.recruiting_job_postings where job_id = (select id from job_ids))), true,
  'an open posting accepts applications');
select is((select metadata ? 'closesAt' from public.audit_log where target_id = (select id::text from job_ids)
  and action = 'recruiting.posting.saved' limit 1), true, 'the audit records the closing date');
update public.recruiting_job_postings set closes_at = now() - interval '1 minute'
  where job_id = (select id from job_ids);
select is((select count(*) from public.recruiting_public_postings('ats-gaps')), 0::bigint,
  'an expired posting leaves the portal');
select is(private.recruiting_posting_accepts_public_apply(
  (select id from public.recruiting_job_postings where job_id = (select id from job_ids))), false,
  'and stops accepting applications');

-- Interview mail ------------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ca002","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_save_interview_mail('10000000-0000-4000-8000-0000000ca001', true,
  'no-reply@mail.localhost')$$, '42501', null, 'a recruiter cannot turn interview mails on');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ca001","role":"authenticated"}';
select throws_ok($$select public.recruiting_save_interview_mail('10000000-0000-4000-8000-0000000ca002', true,
  'no-reply@mail.localhost')$$, '42501', null, 'nor an owner of another company');
select throws_ok($$select public.recruiting_save_interview_mail('10000000-0000-4000-8000-0000000ca003', true,
  'no-reply@mail.localhost')$$, 'P0001', 'not_enabled', 'it waits for the pilot');
select throws_ok($$select public.recruiting_save_interview_mail('10000000-0000-4000-8000-0000000ca001', true,
  'rrhh@acme.com')$$, '22023', 'invalid', 'the organizer is always a no-reply sender');
select is(public.recruiting_save_interview_mail('10000000-0000-4000-8000-0000000ca001', true,
  'no-reply@mail.localhost') ->> 'interviewMailOrganizer', 'no-reply@mail.localhost', 'the owner turns them on');
select is(public.recruiting_save_interview_mail('10000000-0000-4000-8000-0000000ca001', false, null)
  ->> 'interviewMailOrganizer', null, 'and off');
reset role;
select is((select count(*) from public.audit_log where organization_id = '10000000-0000-4000-8000-0000000ca001'
  and action = 'recruiting.settings.interview_mail'), 2::bigint, 'each change is audited');

select * from finish();
rollback;

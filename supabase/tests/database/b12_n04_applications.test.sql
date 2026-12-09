begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into public.organizations (id, name, slug)
values ('10000000-0000-0000-0000-0000000b0401', 'North', 'b12-n04-north'), ('10000000-0000-0000-0000-0000000b0402', 'South', 'b12-n04-south');

insert into auth.users (id, email, aud, role)
values ('20000000-0000-0000-0000-0000000b0401', 'n04-north@example.invalid', 'authenticated', 'authenticated');

insert into public.memberships (id, organization_id, user_id, role)
values ('30000000-0000-0000-0000-0000000b0401', '10000000-0000-0000-0000-0000000b0401', '20000000-0000-0000-0000-0000000b0401', 'member');

insert into public.module_permissions (membership_id, module, access)
values ('30000000-0000-0000-0000-0000000b0401', 'recruiting', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;

insert into private.recruiting_settings (organization_id, enabled)
values ('10000000-0000-0000-0000-0000000b0401', true), ('10000000-0000-0000-0000-0000000b0402', true);

insert into public.recruiting_jobs (id, organization_id, title)
values ('40000000-0000-0000-0000-0000000b0401', '10000000-0000-0000-0000-0000000b0401', 'Visible North job'),
       ('40000000-0000-0000-0000-0000000b0402', '10000000-0000-0000-0000-0000000b0401', 'Hidden North job'),
       ('40000000-0000-0000-0000-0000000b0403', '10000000-0000-0000-0000-0000000b0402', 'South job');

insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
values ('10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0401', '20000000-0000-0000-0000-0000000b0401', 'recruiter', 'edit');

insert into public.recruiting_stages (id, organization_id, job_id, name, type, position)
values ('50000000-0000-0000-0000-0000000b0401', '10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0401', 'Applied', 'applied', 0),
       ('50000000-0000-0000-0000-0000000b0402', '10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0402', 'Applied', 'applied', 0),
       ('50000000-0000-0000-0000-0000000b0403', '10000000-0000-0000-0000-0000000b0402', '40000000-0000-0000-0000-0000000b0403', 'Applied', 'applied', 0);

insert into public.recruiting_candidates (id, organization_id, first_name, last_name)
values ('60000000-0000-0000-0000-0000000b0401', '10000000-0000-0000-0000-0000000b0401', 'Shared', 'North'),
       ('60000000-0000-0000-0000-0000000b0402', '10000000-0000-0000-0000-0000000b0401', 'Hidden', 'North'),
       ('60000000-0000-0000-0000-0000000b0403', '10000000-0000-0000-0000-0000000b0402', 'Candidate', 'South');

insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id, source)
values ('70000000-0000-0000-0000-0000000b0401', '10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0401', '60000000-0000-0000-0000-0000000b0401', '50000000-0000-0000-0000-0000000b0401', 'manual'),
       ('70000000-0000-0000-0000-0000000b0402', '10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0402', '60000000-0000-0000-0000-0000000b0401', '50000000-0000-0000-0000-0000000b0402', 'referral'),
       ('70000000-0000-0000-0000-0000000b0403', '10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0402', '60000000-0000-0000-0000-0000000b0402', '50000000-0000-0000-0000-0000000b0402', 'manual'),
       ('70000000-0000-0000-0000-0000000b0404', '10000000-0000-0000-0000-0000000b0402', '40000000-0000-0000-0000-0000000b0403', '60000000-0000-0000-0000-0000000b0403', '50000000-0000-0000-0000-0000000b0403', 'manual');

select is((select array_agg(source order by id) from public.recruiting_applications where candidate_id = '60000000-0000-0000-0000-0000000b0401'),
  array['manual', 'referral'], 'one candidate can apply to two jobs with independent sources');

select throws_ok($$insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id)
  values ('10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0401', '60000000-0000-0000-0000-0000000b0401', '50000000-0000-0000-0000-0000000b0401')$$,
  '23505', null, 'candidate/job pair is unique');
select throws_ok($$insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id)
  values ('10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0401', '60000000-0000-0000-0000-0000000b0402', '50000000-0000-0000-0000-0000000b0402')$$,
  '23503', null, 'application stage must belong to the job');
select throws_ok($$insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id)
  values ('10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0401', '60000000-0000-0000-0000-0000000b0403', '50000000-0000-0000-0000-0000000b0401')$$,
  '23503', null, 'application cannot reference a candidate in another organization');
select throws_ok($$insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id)
  values ('10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0403', '60000000-0000-0000-0000-0000000b0401', '50000000-0000-0000-0000-0000000b0403')$$,
  '23503', null, 'application cannot reference a job in another organization');
select throws_ok($$update public.recruiting_applications set version = 0 where id = '70000000-0000-0000-0000-0000000b0401'$$,
  '23514', null, 'application version is positive');

insert into public.recruiting_application_history (organization_id, job_id, application_id, application_version, type, to_stage_id)
select organization_id, job_id, id, version, 'application.created', stage_id
from public.recruiting_applications;

select throws_ok($$insert into public.recruiting_application_history
  (organization_id, job_id, application_id, application_version, type, to_stage_id)
  values ('10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0401', '70000000-0000-0000-0000-0000000b0402', 2, 'application.created', '50000000-0000-0000-0000-0000000b0401')$$,
  '23503', null, 'history cannot assign a hidden job application to a visible job');
select throws_ok($$insert into public.recruiting_application_history
  (organization_id, job_id, application_id, application_version, type, to_stage_id)
  values ('10000000-0000-0000-0000-0000000b0401', '40000000-0000-0000-0000-0000000b0401', '70000000-0000-0000-0000-0000000b0401', 2, 'application.created', '50000000-0000-0000-0000-0000000b0402')$$,
  '23503', null, 'history cannot reference a stage of another job');

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b0401","role":"authenticated"}';
set local role authenticated;
select is((select array_agg(id::text) from public.recruiting_applications), array['70000000-0000-0000-0000-0000000b0401'],
  'only the scoped application is visible even when it shares a candidate');
select is((select array_agg(id::text) from public.recruiting_candidates), array['60000000-0000-0000-0000-0000000b0401'],
  'a candidate needs at least one visible application');
select is((select array_agg(application_id::text) from public.recruiting_application_history), array['70000000-0000-0000-0000-0000000b0401'],
  'history reveals only the scoped application');
select throws_ok($$update public.recruiting_candidates set first_name = 'Changed'$$,
  '42501', null, 'even a recruiter with edit cannot write directly');
reset role;

delete from public.recruiting_job_team where job_id = '40000000-0000-0000-0000-0000000b0401';
set local role authenticated;
select is((select count(*) from public.recruiting_applications), 0::bigint, 'scope revocation hides applications');
select is((select count(*) from public.recruiting_candidates), 0::bigint, 'scope revocation also hides candidate');
select is((select count(*) from public.recruiting_application_history), 0::bigint, 'scope revocation hides history');
reset role;

select * from finish();
rollback;

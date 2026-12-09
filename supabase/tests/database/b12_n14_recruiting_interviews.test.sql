begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

insert into public.organizations (id, name, slug) values ('10000000-0000-0000-0000-0000000b1401', 'B12 interviews', 'b12-interviews');
insert into auth.users (id, email, aud, role)
values ('20000000-0000-0000-0000-0000000b1401', 'n14-recruiter@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b1402', 'n14-interviewer@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b1403', 'n14-peer@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b1404', 'n14-outsider@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role)
values ('30000000-0000-0000-0000-0000000b1401', '10000000-0000-0000-0000-0000000b1401', '20000000-0000-0000-0000-0000000b1401', 'member'),
       ('30000000-0000-0000-0000-0000000b1402', '10000000-0000-0000-0000-0000000b1401', '20000000-0000-0000-0000-0000000b1402', 'member'),
       ('30000000-0000-0000-0000-0000000b1403', '10000000-0000-0000-0000-0000000b1401', '20000000-0000-0000-0000-0000000b1403', 'member'),
       ('30000000-0000-0000-0000-0000000b1404', '10000000-0000-0000-0000-0000000b1401', '20000000-0000-0000-0000-0000000b1404', 'member');
insert into public.module_permissions (membership_id, module, access)
values ('30000000-0000-0000-0000-0000000b1401', 'recruiting', 'edit'), ('30000000-0000-0000-0000-0000000b1402', 'recruiting', 'view'),
       ('30000000-0000-0000-0000-0000000b1403', 'recruiting', 'view'), ('30000000-0000-0000-0000-0000000b1404', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled) values ('10000000-0000-0000-0000-0000000b1401', true);
insert into public.recruiting_jobs (id, organization_id, title, status) values ('40000000-0000-0000-0000-0000000b1401', '10000000-0000-0000-0000-0000000b1401', 'North', 'open');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
values ('10000000-0000-0000-0000-0000000b1401', '40000000-0000-0000-0000-0000000b1401', '20000000-0000-0000-0000-0000000b1401', 'recruiter', 'edit');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position)
values ('50000000-0000-0000-0000-0000000b1401', '10000000-0000-0000-0000-0000000b1401', '40000000-0000-0000-0000-0000000b1401', 'Applied', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name)
values ('60000000-0000-0000-0000-0000000b1401', '10000000-0000-0000-0000-0000000b1401', 'Jamie', 'North');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id)
values ('70000000-0000-0000-0000-0000000b1401', '10000000-0000-0000-0000-0000000b1401', '40000000-0000-0000-0000-0000000b1401', '60000000-0000-0000-0000-0000000b1401', '50000000-0000-0000-0000-0000000b1401');

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1401","role":"authenticated"}';
set local role authenticated;
select is((public.recruiting_add_note('10000000-0000-0000-0000-0000000b1401', '40000000-0000-0000-0000-0000000b1401', '70000000-0000-0000-0000-0000000b1401', 'private synthetic note')).body,
  'private synthetic note', 'vacancy editor can add a note');
select throws_ok($$select public.recruiting_schedule_interview('10000000-0000-0000-0000-0000000b1401', '40000000-0000-0000-0000-0000000b1401', '70000000-0000-0000-0000-0000000b1401', 'schedule',
  null, null, '20000000-0000-0000-0000-0000000b1402', '2030-01-12T10:00:00-03:00', 30, 'Europe/Unknown')$$,
  '22023', 'invalid', 'appointment needs a real timezone');
do $$
begin
  perform set_config('test.n14_interview', (public.recruiting_schedule_interview('10000000-0000-0000-0000-0000000b1401', '40000000-0000-0000-0000-0000000b1401', '70000000-0000-0000-0000-0000000b1401', 'schedule',
    null, null, '20000000-0000-0000-0000-0000000b1402', '2030-01-12T10:00:00-03:00', 30, 'America/Argentina/Buenos_Aires', true)).id::text, true);
  perform set_config('test.n14_peer', (public.recruiting_schedule_interview('10000000-0000-0000-0000-0000000b1401', '40000000-0000-0000-0000-0000000b1401', '70000000-0000-0000-0000-0000000b1401', 'schedule',
    null, null, '20000000-0000-0000-0000-0000000b1403', '2030-01-12T11:00:00-03:00', 30, 'America/Argentina/Buenos_Aires')).id::text, true);
end;
$$;
select is((public.recruiting_schedule_interview('10000000-0000-0000-0000-0000000b1401', '40000000-0000-0000-0000-0000000b1401', '70000000-0000-0000-0000-0000000b1401', 'reschedule',
  current_setting('test.n14_interview')::uuid, 1, null, '2030-01-12T11:00:00-03:00', 30,
  'America/Argentina/Buenos_Aires')).id, current_setting('test.n14_interview')::uuid, 'reschedule preserves the UID seed');
select is((select starts_at from public.recruiting_interviews where id = current_setting('test.n14_interview')::uuid),
  '2030-01-12T14:00:00Z'::timestamptz, 'reschedule stores the intended instant');
select is((select version from public.recruiting_interviews where id = current_setting('test.n14_interview')::uuid),
  2, 'reschedule advances calendar sequence');

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1404","role":"authenticated"}';
select is((select count(*) from public.recruiting_interviews), 0::bigint, 'unassigned interviewer sees no appointment');
select throws_ok($$select public.recruiting_submit_interview_evaluation('10000000-0000-0000-0000-0000000b1401', current_setting('test.n14_interview')::uuid, 4)$$,
  'P0002', 'not_found', 'unassigned interviewer cannot submit an evaluation');
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1403","role":"authenticated"}';
select is((public.recruiting_submit_interview_evaluation('10000000-0000-0000-0000-0000000b1401', current_setting('test.n14_peer')::uuid, 4)).score,
  4, 'peer records their own evaluation');
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1402","role":"authenticated"}';
select is((select count(*) from public.recruiting_interviews), 1::bigint, 'interviewer can read own appointment only');
select is((select count(*) from public.recruiting_application_notes), 0::bigint, 'assignment does not expose notes');
select is((select count(*) from public.recruiting_interview_evaluations), 0::bigint, 'other feedback hidden before submission');
select is((public.recruiting_submit_interview_evaluation('10000000-0000-0000-0000-0000000b1401', current_setting('test.n14_interview')::uuid,
  5, 'private synthetic review')).score, 5, 'assigned interviewer submits their own score');
select is((select count(*) from public.recruiting_interview_evaluations), 2::bigint,
  'submitted interviewer with explicit peer permission sees both');
select throws_ok($$update public.recruiting_interview_evaluations set score = 1 where interview_id = current_setting('test.n14_peer')::uuid$$,
  '42501', null, 'cannot edit peer evaluation directly');

reset role;
select ok(not exists (
  select 1 from public.audit_log l where l.organization_id = '10000000-0000-0000-0000-0000000b1401' and l.action like 'recruiting.%'
    and l.metadata::text like '%private synthetic%'
), 'audit feed excludes notes and reviews');

select * from finish();
rollback;

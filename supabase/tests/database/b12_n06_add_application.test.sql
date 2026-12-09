begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into public.organizations (id, name, slug)
values ('10000000-0000-0000-0000-0000000b0601', 'North', 'b12-n06-north'), ('10000000-0000-0000-0000-0000000b0602', 'South', 'b12-n06-south');
insert into auth.users (id, email, aud, role)
values ('20000000-0000-0000-0000-0000000b0601', 'n06-editor@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b0602', 'n06-reader@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role)
values ('30000000-0000-0000-0000-0000000b0601', '10000000-0000-0000-0000-0000000b0601', '20000000-0000-0000-0000-0000000b0601', 'member'),
       ('30000000-0000-0000-0000-0000000b0602', '10000000-0000-0000-0000-0000000b0601', '20000000-0000-0000-0000-0000000b0602', 'member');
insert into public.module_permissions (membership_id, module, access)
values ('30000000-0000-0000-0000-0000000b0601', 'recruiting', 'edit'), ('30000000-0000-0000-0000-0000000b0602', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled)
values ('10000000-0000-0000-0000-0000000b0601', true), ('10000000-0000-0000-0000-0000000b0602', true);
insert into public.recruiting_jobs (id, organization_id, title, status, capacity)
values ('40000000-0000-0000-0000-0000000b0601', '10000000-0000-0000-0000-0000000b0601', 'Open', 'open', 2),
       ('40000000-0000-0000-0000-0000000b0602', '10000000-0000-0000-0000-0000000b0601', 'Other Open', 'open', 1),
       ('40000000-0000-0000-0000-0000000b0603', '10000000-0000-0000-0000-0000000b0601', 'Hidden', 'open', 1),
       ('40000000-0000-0000-0000-0000000b0604', '10000000-0000-0000-0000-0000000b0602', 'South', 'open', 1);
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
values ('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '20000000-0000-0000-0000-0000000b0601', 'recruiter', 'edit'),
       ('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0602', '20000000-0000-0000-0000-0000000b0601', 'recruiter', 'edit'),
       ('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '20000000-0000-0000-0000-0000000b0602', 'hiring_manager', 'view');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position)
values ('50000000-0000-0000-0000-0000000b0601', '10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', 'Screening', 'screening', 0),
       ('50000000-0000-0000-0000-0000000b0602', '10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', 'Applied', 'applied', 1),
       ('50000000-0000-0000-0000-0000000b0603', '10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0602', 'Applied', 'applied', 0),
       ('50000000-0000-0000-0000-0000000b0604', '10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0603', 'Applied', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email)
values ('60000000-0000-0000-0000-0000000b0601', '10000000-0000-0000-0000-0000000b0601', 'Hidden', 'North', 'hidden@example.invalid'),
       ('60000000-0000-0000-0000-0000000b0602', '10000000-0000-0000-0000-0000000b0602', 'Unrelated', 'South', 'jamie@example.invalid');
insert into public.recruiting_applications (organization_id, job_id, candidate_id, stage_id)
values ('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0603', '60000000-0000-0000-0000-0000000b0601', '50000000-0000-0000-0000-0000000b0604');

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b0602","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '70000000-0000-0000-0000-0000000b0601', 'Jamie', 'North', 'jamie@example.invalid')$$,
  '42501', 'forbidden', 'read-only actor cannot add');

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b0601","role":"authenticated"}';
select throws_ok($$select public.recruiting_add_application('10000000-0000-0000-0000-0000000b0602', '40000000-0000-0000-0000-0000000b0604', '70000000-0000-0000-0000-0000000b0601', 'Jamie', 'North', 'jamie@example.invalid')$$,
  '42501', 'forbidden', 'foreign organization is denied before vacancy lookup');
select throws_ok($$select public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0603', '70000000-0000-0000-0000-0000000b0601', 'Jamie', 'North', 'jamie@example.invalid')$$,
  'P0002', 'not_found', 'job edit requires assigned vacancy scope');
-- Review L1: an address known only to a vacancy out of scope creates a separate candidate
-- instead of answering "conflict" (which disclosed the other application).
select is((public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '70000000-0000-0000-0000-0000000b0609', 'Jamie', 'North', 'hidden@example.invalid')).status::text,
  'active', 'a restricted email match is not disclosed');
reset role;
delete from public.recruiting_candidates c where c.email = 'hidden@example.invalid'
  and not exists (select 1 from public.recruiting_applications a where a.candidate_id = c.id and a.job_id <> '40000000-0000-0000-0000-0000000b0601');
set local role authenticated;
select throws_ok($$select public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '70000000-0000-0000-0000-0000000b0601', 'Jamie', 'North', 'bad email')$$,
  '22023', 'invalid', 'rejects malformed email');

select is((public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '70000000-0000-0000-0000-0000000b0601', ' Jamie ', ' North ', ' JAMIE@EXAMPLE.INVALID ', ' referral ')).stage_id,
  '50000000-0000-0000-0000-0000000b0602'::uuid, 'selects the applied stage despite reordering');
select is((select email from public.recruiting_candidates), 'jamie@example.invalid', 'normalizes email within the organization');
select is((select source from public.recruiting_applications), 'referral', 'source belongs to the application');
select is((select count(*) from public.recruiting_application_history
  where type = 'application.created' and application_version = 1), 1::bigint, 'history is inserted with the application');
select is((public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '70000000-0000-0000-0000-0000000b0601', 'Jamie', 'North', 'jamie@example.invalid')).id, (select id from public.recruiting_applications),
  'same request returns the existing application');
select is((public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '70000000-0000-0000-0000-0000000b0602', 'Changed', 'Name', 'jamie@example.invalid')).id, (select id from public.recruiting_applications),
  'another request for the same candidate and job returns the existing application');
select is((public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0602', '70000000-0000-0000-0000-0000000b0603', 'Changed', 'Name', 'jamie@example.invalid')).candidate_id,
  (select id from public.recruiting_candidates where email = 'jamie@example.invalid'),
  'a visible candidate can be reused in another vacancy');
select is((select first_name from public.recruiting_candidates), 'Jamie', 'reusing a candidate preserves existing identity');
select ok((public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '70000000-0000-0000-0000-0000000b0604', 'No', 'Email', null)).id is not null, 'applicant can be added without an email');
select is((public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '70000000-0000-0000-0000-0000000b0604', 'No', 'Email', null)).id,
  (select a.id from public.recruiting_applications a join public.recruiting_candidates c on c.id = a.candidate_id
    where c.email is null), 'request key deduplicates even without email');

reset role;
update public.recruiting_applications set status = 'hired' where job_id = '40000000-0000-0000-0000-0000000b0602';
update public.recruiting_jobs set status = 'closed' where id = '40000000-0000-0000-0000-0000000b0601';
set local role authenticated;
select throws_ok($$select public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0602', '70000000-0000-0000-0000-0000000b0605', 'New', 'Person', null)$$,
  'P0001', 'capacity_reached', 'cannot add to a filled vacancy');
select throws_ok($$select public.recruiting_add_application('10000000-0000-0000-0000-0000000b0601', '40000000-0000-0000-0000-0000000b0601', '70000000-0000-0000-0000-0000000b0606', 'New', 'Person', null)$$,
  '22023', 'invalid', 'cannot add to a closed vacancy');

select * from finish();
rollback;

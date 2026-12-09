-- B12 review: access and deletion requests by email (owners and admins), across every candidate
-- row with that address, with CV objects queued for Storage and an audit without the address.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into public.organizations (id, name, slug) values
  ('10000000-0000-4000-8000-0000000c1001', 'Subject QA', 'b12-subject');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000c1001', 'subject-owner@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000c1002', 'subject-recruiter@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000c1001', '10000000-0000-4000-8000-0000000c1001', '20000000-0000-4000-8000-0000000c1001', 'owner'),
  ('30000000-0000-4000-8000-0000000c1002', '10000000-0000-4000-8000-0000000c1001', '20000000-0000-4000-8000-0000000c1002', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000c1002', 'recruiting', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled) values ('10000000-0000-4000-8000-0000000c1001', true);
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-4000-8000-0000000c1001', '10000000-0000-4000-8000-0000000c1001', 'Visible', 'open'),
  ('40000000-0000-4000-8000-0000000c1002', '10000000-0000-4000-8000-0000000c1001', 'Confidential', 'open');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-4000-8000-0000000c1001', '10000000-0000-4000-8000-0000000c1001', '40000000-0000-4000-8000-0000000c1001', 'Applied', 'applied', 0),
  ('50000000-0000-4000-8000-0000000c1002', '10000000-0000-4000-8000-0000000c1001', '40000000-0000-4000-8000-0000000c1002', 'Applied', 'applied', 0);
-- Two rows for one address (L1) and someone else.
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email) values
  ('60000000-0000-4000-8000-0000000c1001', '10000000-0000-4000-8000-0000000c1001', 'Ada', 'One', 'ada@qa.huma-test.ar'),
  ('60000000-0000-4000-8000-0000000c1002', '10000000-0000-4000-8000-0000000c1001', 'Ada', 'Again', 'ada@qa.huma-test.ar'),
  ('60000000-0000-4000-8000-0000000c1003', '10000000-0000-4000-8000-0000000c1001', 'Bo', 'Other', 'bo@qa.huma-test.ar');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id) values
  ('70000000-0000-4000-8000-0000000c1001', '10000000-0000-4000-8000-0000000c1001', '40000000-0000-4000-8000-0000000c1001', '60000000-0000-4000-8000-0000000c1001', '50000000-0000-4000-8000-0000000c1001'),
  ('70000000-0000-4000-8000-0000000c1002', '10000000-0000-4000-8000-0000000c1001', '40000000-0000-4000-8000-0000000c1002', '60000000-0000-4000-8000-0000000c1002', '50000000-0000-4000-8000-0000000c1002'),
  ('70000000-0000-4000-8000-0000000c1003', '10000000-0000-4000-8000-0000000c1001', '40000000-0000-4000-8000-0000000c1001', '60000000-0000-4000-8000-0000000c1003', '50000000-0000-4000-8000-0000000c1001');
insert into public.recruiting_application_notes (organization_id, job_id, application_id, body) values
  ('10000000-0000-4000-8000-0000000c1001', '40000000-0000-4000-8000-0000000c1002', '70000000-0000-4000-8000-0000000c1002', 'Synthetic note');
insert into public.stored_files (id, organization_id, area, object_path, original_name, mime_type, size_bytes, sha256, uploaded_via)
values ('80000000-0000-4000-8000-0000000c1001', '10000000-0000-4000-8000-0000000c1001', 'recruiting',
  '10000000-0000-4000-8000-0000000c1001/recruiting/80000000-0000-4000-8000-0000000c1001', 'cv.pdf', 'application/pdf', 10, repeat('a', 64), 'app');
insert into private.recruiting_application_files (organization_id, job_id, application_id, file_id) values
  ('10000000-0000-4000-8000-0000000c1001', '40000000-0000-4000-8000-0000000c1002', '70000000-0000-4000-8000-0000000c1002', '80000000-0000-4000-8000-0000000c1001');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1002","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_subject_export('10000000-0000-4000-8000-0000000c1001', 'ada@qa.huma-test.ar')$$,
  '42501', null, 'a recruiter cannot answer data requests');
select throws_ok($$select public.recruiting_subject_delete('10000000-0000-4000-8000-0000000c1001', 'ada@qa.huma-test.ar')$$,
  '42501', null, 'nor delete');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1001","role":"authenticated"}';
select is(jsonb_array_length(public.recruiting_subject_export('10000000-0000-4000-8000-0000000c1001', ' ADA@qa.huma-test.ar ') -> 'candidates'),
  2, 'the export covers every row of the address, confidential vacancies included');
select is(public.recruiting_subject_export('10000000-0000-4000-8000-0000000c1001', 'ada@qa.huma-test.ar')
  #>> '{candidates,1,applications,0,notes,0,text}', 'Synthetic note', 'with notes');
select throws_ok($$select public.recruiting_subject_export('10000000-0000-4000-8000-0000000c1001', 'nope')$$,
  '22023', 'invalid', 'an address is required');
select is(public.recruiting_subject_delete('10000000-0000-4000-8000-0000000c1001', 'ada@qa.huma-test.ar'),
  '{"candidates":2,"files":1,"pendingApplications":0}'::jsonb, 'deletion reports counts');
reset role;
select is((select array_agg(first_name) from public.recruiting_candidates where organization_id = '10000000-0000-4000-8000-0000000c1001'),
  array['Bo'], 'only other people remain');
select is((select count(*) from public.stored_files where id = '80000000-0000-4000-8000-0000000c1001'), 0::bigint, 'the CV row is gone');
select is((select count(*) from private.recruiting_object_trash where organization_id = '10000000-0000-4000-8000-0000000c1001'),
  1::bigint, 'the CV object waits for Storage');
select is((select count(*) from public.audit_log where organization_id = '10000000-0000-4000-8000-0000000c1001'
  and action like 'recruiting.subject.%' and metadata::text like '%ada@%'), 0::bigint, 'the audit never stores the address');

select * from finish();
rollback;

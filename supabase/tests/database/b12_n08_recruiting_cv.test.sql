begin;
create extension if not exists pgtap with schema extensions;
select plan(15);

set local test.cv_org = '10000000-0000-4000-8000-0000000b1801';
set local test.cv_actor = '20000000-0000-4000-8000-0000000b1801';
set local test.cv_job = '30000000-0000-4000-8000-0000000b1801';
set local test.cv_other_job = '30000000-0000-4000-8000-0000000b1802';
set local test.cv_application = '50000000-0000-4000-8000-0000000b1801';
set local test.cv_other_application = '50000000-0000-4000-8000-0000000b1802';
set local test.cv_file = '60000000-0000-4000-8000-0000000b1801';
set local test.cv_replacement = '60000000-0000-4000-8000-0000000b1802';

insert into public.organizations (id, name, slug)
values (current_setting('test.cv_org')::uuid, 'N08 North', 'n08-north');
insert into auth.users (id, email, aud, role)
values (current_setting('test.cv_actor')::uuid, 'n08@example.invalid', 'authenticated', 'authenticated');
-- A member with recruiting edit: owners and admins see every vacancy (b12_owner_admin_access).
insert into public.memberships (organization_id, user_id, role)
values (current_setting('test.cv_org')::uuid, current_setting('test.cv_actor')::uuid, 'member');
insert into public.module_permissions (membership_id, module, access)
select m.id, 'recruiting', 'edit' from public.memberships m
where m.user_id = current_setting('test.cv_actor')::uuid
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled)
values (current_setting('test.cv_org')::uuid, true);
insert into public.recruiting_jobs (id, organization_id, title)
values
  (current_setting('test.cv_job')::uuid, current_setting('test.cv_org')::uuid, 'Assigned'),
  (current_setting('test.cv_other_job')::uuid, current_setting('test.cv_org')::uuid, 'Unassigned');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
values (current_setting('test.cv_org')::uuid, current_setting('test.cv_job')::uuid,
  current_setting('test.cv_actor')::uuid, 'recruiter', 'edit');
insert into public.recruiting_candidates (id, organization_id, first_name, last_name)
values ('40000000-0000-4000-8000-0000000b1801', current_setting('test.cv_org')::uuid, 'Synthetic', 'CV');
insert into public.recruiting_stages (organization_id, job_id, name, type, position)
select organization_id, id, 'Applied', 'applied', 0 from public.recruiting_jobs
where id in (current_setting('test.cv_job')::uuid, current_setting('test.cv_other_job')::uuid);
insert into public.recruiting_applications (id, organization_id, job_id, stage_id, candidate_id)
select case when job_id = current_setting('test.cv_job')::uuid then current_setting('test.cv_application')::uuid
       else current_setting('test.cv_other_application')::uuid end,
  organization_id, job_id, id, '40000000-0000-4000-8000-0000000b1801'
from public.recruiting_stages
where job_id in (current_setting('test.cv_job')::uuid, current_setting('test.cv_other_job')::uuid);
insert into storage.objects (bucket_id, name, metadata)
select 'org-files', current_setting('test.cv_org') || '/recruiting/' || file,
  '{"size":100,"mimetype":"application/pdf"}'::jsonb
from unnest(array[current_setting('test.cv_file'), current_setting('test.cv_replacement')]) file;

select set_config('test.cv_pending_metadata', jsonb_build_object(
  'id', current_setting('test.cv_file'), 'originalName', 'candidate.pdf', 'mimeType', 'application/pdf',
  'sizeBytes', 100, 'sha256', repeat('a', 64), 'scanStatus', 'pending'
)::text, true);
select set_config('test.cv_clean_metadata', jsonb_build_object(
  'id', current_setting('test.cv_replacement'), 'originalName', 'replacement.pdf', 'mimeType', 'application/pdf',
  'sizeBytes', 100, 'sha256', repeat('b', 64), 'scanStatus', 'clean'
)::text, true);

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b1801","role":"authenticated"}';
set local role authenticated;
select lives_ok($$select public.authorize_recruiting_cv_upload(current_setting('test.cv_org')::uuid,
  current_setting('test.cv_job')::uuid, current_setting('test.cv_application')::uuid)$$, 'assigned editor can preflight');
select throws_ok($$select public.register_recruiting_cv(current_setting('test.cv_job')::uuid,
  current_setting('test.cv_application')::uuid, current_setting('test.cv_actor')::uuid,
  current_setting('test.cv_clean_metadata')::jsonb)$$, '42501', null, 'browser cannot register a scan verdict');
reset role;

set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select throws_ok($$select public.register_recruiting_cv(current_setting('test.cv_other_job')::uuid,
  current_setting('test.cv_other_application')::uuid, current_setting('test.cv_actor')::uuid,
  current_setting('test.cv_clean_metadata')::jsonb)$$, '42501', 'forbidden', 'service rechecks the actor job scope');
select is((select scan_status::text from public.register_recruiting_cv(current_setting('test.cv_job')::uuid,
  current_setting('test.cv_application')::uuid, current_setting('test.cv_actor')::uuid,
  current_setting('test.cv_pending_metadata')::jsonb)), 'pending', 'registers the quarantined PDF');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b1801","role":"authenticated"}';
set local role authenticated;
select is((select scan_status::text from public.get_recruiting_cv(current_setting('test.cv_org')::uuid,
  current_setting('test.cv_job')::uuid, current_setting('test.cv_application')::uuid)), 'pending', 'candidate status is visible');
select is((select count(*) from public.stored_files where area = 'recruiting'), 0::bigint,
  'no direct registry access even for the organization owner');
select throws_ok($$select public.authorize_recruiting_cv_download(current_setting('test.cv_org')::uuid,
  current_setting('test.cv_job')::uuid, current_setting('test.cv_application')::uuid)$$,
  'P0001', 'file_not_ready', 'pending blocks download');
select throws_ok($$select public.authorize_recruiting_cv_download(current_setting('test.cv_org')::uuid,
  current_setting('test.cv_job')::uuid, current_setting('test.cv_other_application')::uuid)$$,
  'P0002', 'not_found', 'application must belong to the supplied vacancy');
select throws_ok($$select public.authorize_recruiting_cv_download(current_setting('test.cv_org')::uuid,
  current_setting('test.cv_other_job')::uuid, current_setting('test.cv_other_application')::uuid)$$,
  'P0002', 'not_found', 'unassigned vacancy application is undisclosed');
reset role;

set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select ok(public.record_file_scan(current_setting('test.cv_file')::uuid, 'infected', 'n08-test'),
  'existing scanner can reject a pending CV');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b1801","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.authorize_recruiting_cv_download(current_setting('test.cv_org')::uuid,
  current_setting('test.cv_job')::uuid, current_setting('test.cv_application')::uuid)$$,
  'P0001', 'file_not_ready', 'infected blocks download');
reset role;

update public.stored_files set scan_status = 'not_scanned' where id = current_setting('test.cv_file')::uuid;
set local role authenticated;
select is((select download_name from public.authorize_recruiting_cv_download(current_setting('test.cv_org')::uuid,
  current_setting('test.cv_job')::uuid, current_setting('test.cv_application')::uuid)) is not null, true,
  'not_scanned downloads like every other file when no scanner is configured');
reset role;

update public.stored_files set scan_status = 'skipped' where id = current_setting('test.cv_file')::uuid;
set local role authenticated;
select is((select download_name from public.authorize_recruiting_cv_download(current_setting('test.cv_org')::uuid,
  current_setting('test.cv_job')::uuid, current_setting('test.cv_application')::uuid)) is not null, true,
  'skipped downloads too');
reset role;

set local request.jwt.claims = '{"role":"service_role"}';
set local role service_role;
select is((select scan_status::text from public.register_recruiting_cv(current_setting('test.cv_job')::uuid,
  current_setting('test.cv_application')::uuid, current_setting('test.cv_actor')::uuid,
  current_setting('test.cv_clean_metadata')::jsonb)), 'clean', 'registers a clean replacement');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b1801","role":"authenticated"}';
set local role authenticated;
select is((select object_path from public.authorize_recruiting_cv_download(current_setting('test.cv_org')::uuid,
  current_setting('test.cv_job')::uuid, current_setting('test.cv_application')::uuid)),
  current_setting('test.cv_org') || '/recruiting/' || current_setting('test.cv_replacement'),
  'only the current clean replacement is authorized');
reset role;

select * from finish();
rollback;

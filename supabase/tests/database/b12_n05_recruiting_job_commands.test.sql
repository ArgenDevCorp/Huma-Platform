begin;
create extension if not exists pgtap with schema extensions;
select plan(21);

insert into public.organizations (id, name, slug)
values ('10000000-0000-0000-0000-0000000b1501', 'North', 'n05-north'),
       ('10000000-0000-0000-0000-0000000b1502', 'South', 'n05-south');
insert into auth.users (id, email, aud, role)
values ('20000000-0000-0000-0000-0000000b1501', 'n05-editor@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b1502', 'n05-reader@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b1503', 'n05-foreign@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role, status)
values ('30000000-0000-0000-0000-0000000b1501', '10000000-0000-0000-0000-0000000b1501', '20000000-0000-0000-0000-0000000b1501', 'member', 'active'),
       ('30000000-0000-0000-0000-0000000b1502', '10000000-0000-0000-0000-0000000b1501', '20000000-0000-0000-0000-0000000b1502', 'member', 'active'),
       ('30000000-0000-0000-0000-0000000b1503', '10000000-0000-0000-0000-0000000b1502', '20000000-0000-0000-0000-0000000b1503', 'member', 'active');
insert into public.module_permissions (membership_id, module, access)
values ('30000000-0000-0000-0000-0000000b1501', 'recruiting', 'edit'),
       ('30000000-0000-0000-0000-0000000b1502', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;

set local test.n05_org = '10000000-0000-0000-0000-0000000b1501';
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1501","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_create_job(current_setting('test.n05_org')::uuid,
  'Vacancy', 1, 'Applied')$$, '42501', 'forbidden', 'disabled pilot blocks creation');
reset role;
insert into private.recruiting_settings (organization_id, enabled)
values (current_setting('test.n05_org')::uuid, true);

set local role authenticated;
do $$
declare
  v_job public.recruiting_jobs;
begin
  v_job := public.recruiting_create_job(current_setting('test.n05_org')::uuid, 'Vacancy', 1, 'Applied');
  perform set_config('test.n05_job', v_job.id::text, true);
end;
$$;
select is((select status::text from public.recruiting_jobs), 'draft', 'creates a draft vacancy');
select is((select access::text from public.recruiting_job_team), 'edit', 'creator gets vacancy edit scope');
select is((select type::text from public.recruiting_stages), 'applied', 'creates an applied stage');
select is((public.recruiting_update_job(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 1, 'Updated', null, 2)).capacity, 2, 'updates draft details');
select throws_ok($$select public.recruiting_set_job_status(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 1, 'open')$$, '40001', 'conflict', 'stale write conflicts');
select throws_ok($$select public.recruiting_set_job_team_member(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 2, '20000000-0000-0000-0000-0000000b1503', 'recruiter', 'view')$$,
  '22023', 'invalid', 'rejects a foreign team assignment');
select is((public.recruiting_set_job_team_member(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 2, '20000000-0000-0000-0000-0000000b1502', 'hiring_manager', 'view')).version,
  3, 'adds a scoped reader');

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1502","role":"authenticated"}';
select throws_ok($$select public.recruiting_set_job_status(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 3, 'open')$$, '42501', 'forbidden', 'reader cannot open');
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1503","role":"authenticated"}';
select throws_ok($$select public.recruiting_set_job_status(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 3, 'open')$$, '42501', 'forbidden', 'foreign organization is denied before the job lookup');
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1501","role":"authenticated"}';

select is((public.recruiting_save_stage(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 3, null, 'Interview', 'interview')).version, 4, 'appends a stage');
do $$
begin
  perform set_config('test.n05_applied', (select id::text from public.recruiting_stages where type = 'applied'), true);
  perform set_config('test.n05_interview', (select id::text from public.recruiting_stages where type = 'interview'), true);
end;
$$;
reset role;

insert into public.recruiting_candidates (id, organization_id, first_name, last_name)
values ('40000000-0000-0000-0000-0000000b1501', current_setting('test.n05_org')::uuid, 'Synthetic', 'Candidate');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id)
values ('50000000-0000-0000-0000-0000000b1501', current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, '40000000-0000-0000-0000-0000000b1501', current_setting('test.n05_applied')::uuid);
insert into public.recruiting_application_history (organization_id, job_id, application_id, application_version, type, to_stage_id)
values (current_setting('test.n05_org')::uuid, current_setting('test.n05_job')::uuid,
  '50000000-0000-0000-0000-0000000b1501', 1, 'application.created', current_setting('test.n05_applied')::uuid);

set local role authenticated;
select throws_ok($$select public.recruiting_save_stage(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 4, current_setting('test.n05_applied')::uuid, 'Interview', 'interview')$$,
  '22023', 'invalid', 'a referenced stage keeps its type');
select throws_ok($$select public.recruiting_reorder_stages(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 4, array[current_setting('test.n05_applied')::uuid,
  current_setting('test.n05_applied')::uuid])$$, '22023', 'invalid', 'rejects duplicate stage IDs');
select is((public.recruiting_reorder_stages(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 4, array[current_setting('test.n05_interview')::uuid,
  current_setting('test.n05_applied')::uuid])).version, 5, 'reorders existing IDs');
select is((select array_agg(id order by position) from public.recruiting_stages),
  array[current_setting('test.n05_interview')::uuid, current_setting('test.n05_applied')::uuid],
  'stores the new total stage order');
select is((select to_stage_id from public.recruiting_application_history), current_setting('test.n05_applied')::uuid,
  'reorder preserves history reference');
select is((public.recruiting_set_job_status(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 5, 'open')).status::text, 'open', 'opens vacancy operationally');
select is((public.recruiting_set_job_status(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 6, 'paused')).status::text, 'paused', 'pauses an open vacancy');
select is((public.recruiting_set_job_status(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 7, 'closed')).status::text, 'closed', 'closes a paused vacancy');
select throws_ok($$select public.recruiting_set_job_status(current_setting('test.n05_org')::uuid,
  current_setting('test.n05_job')::uuid, 8, 'open')$$, '22023', 'invalid', 'closed stays terminal');
reset role;
select is((select count(*) from public.audit_log
  where organization_id = current_setting('test.n05_org')::uuid
    and target_id = current_setting('test.n05_job')
    and actor_user_id = '20000000-0000-0000-0000-0000000b1501'), 8::bigint, 'audits each successful job command');

select * from finish();
rollback;

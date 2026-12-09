-- B12 review M2: an organization with recruiting data (moved and hired applications, history,
-- interviews, notes, a posting with its public form and capture) is deleted whole; another
-- organization keeps its rows.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000e0a01', 'b12-del-owner@example.invalid', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('1e000000-0000-0000-0000-000000000001', 'B12 Del', 'b12-del-one'),
  ('1e000000-0000-0000-0000-000000000002', 'B12 Keep', 'b12-del-two');
insert into public.memberships (organization_id, user_id, role) values
  ('1e000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000e0a01', 'owner');
insert into public.departments (id, organization_id, name) values
  ('4f000000-0000-0000-0000-000000000001', '1e000000-0000-0000-0000-000000000001', 'Ops'),
  ('4f000000-0000-0000-0000-000000000002', '1e000000-0000-0000-0000-000000000002', 'Ops');
insert into public.employees (id, organization_id, first_name, last_name, department_id, hire_date, stage) values
  ('5e000000-0000-0000-0000-000000000001', '1e000000-0000-0000-0000-000000000001', 'Ana', 'Hired',
   '4f000000-0000-0000-0000-000000000001', '2024-01-01', 'active'),
  ('5e000000-0000-0000-0000-000000000002', '1e000000-0000-0000-0000-000000000002', 'Ana', 'Keep',
   '4f000000-0000-0000-0000-000000000002', '2024-01-01', 'active');
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled)
values ('1e000000-0000-0000-0000-000000000001', true, true, true),
       ('1e000000-0000-0000-0000-000000000002', true, false, false);

-- Two identical vacancies, one per organization.
insert into public.recruiting_jobs (id, organization_id, title, status, owner_user_id) values
  ('4e000000-0000-0000-0000-000000000001', '1e000000-0000-0000-0000-000000000001', 'Job', 'open',
   '00000000-0000-0000-0000-0000000e0a01'),
  ('4e000000-0000-0000-0000-000000000002', '1e000000-0000-0000-0000-000000000002', 'Job', 'open', null);
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access) values
  ('1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-0000000e0a01', 'recruiter', 'edit');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('5f000000-0000-0000-0000-000000000001', '1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001', 'Applied', 'applied', 0),
  ('5f000000-0000-0000-0000-000000000002', '1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001', 'Screen', 'screening', 1),
  ('5f000000-0000-0000-0000-000000000003', '1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001', 'Hired', 'hired', 2),
  ('5f000000-0000-0000-0000-000000000004', '1e000000-0000-0000-0000-000000000002', '4e000000-0000-0000-0000-000000000002', 'Applied', 'applied', 0),
  ('5f000000-0000-0000-0000-000000000005', '1e000000-0000-0000-0000-000000000002', '4e000000-0000-0000-0000-000000000002', 'Hired', 'hired', 1);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email) values
  ('6e000000-0000-0000-0000-000000000001', '1e000000-0000-0000-0000-000000000001', 'Moved', 'One', 'moved@example.invalid'),
  ('6e000000-0000-0000-0000-000000000002', '1e000000-0000-0000-0000-000000000001', 'Hired', 'One', null),
  ('6e000000-0000-0000-0000-000000000003', '1e000000-0000-0000-0000-000000000002', 'Hired', 'Two', null);
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id, status, version, employee_id) values
  ('7e000000-0000-0000-0000-000000000001', '1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001',
   '6e000000-0000-0000-0000-000000000001', '5f000000-0000-0000-0000-000000000002', 'active', 2, null),
  ('7e000000-0000-0000-0000-000000000002', '1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001',
   '6e000000-0000-0000-0000-000000000002', '5f000000-0000-0000-0000-000000000003', 'hired', 2, '5e000000-0000-0000-0000-000000000001'),
  ('7e000000-0000-0000-0000-000000000003', '1e000000-0000-0000-0000-000000000002', '4e000000-0000-0000-0000-000000000002',
   '6e000000-0000-0000-0000-000000000003', '5f000000-0000-0000-0000-000000000005', 'hired', 2, '5e000000-0000-0000-0000-000000000002');
insert into public.recruiting_application_history
  (organization_id, job_id, application_id, application_version, type, from_stage_id, to_stage_id, employee_id) values
  ('1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001', '7e000000-0000-0000-0000-000000000001', 1,
   'application.created', null, '5f000000-0000-0000-0000-000000000001', null),
  ('1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001', '7e000000-0000-0000-0000-000000000001', 2,
   'application.stage_changed', '5f000000-0000-0000-0000-000000000001', '5f000000-0000-0000-0000-000000000002', null),
  ('1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001', '7e000000-0000-0000-0000-000000000002', 2,
   'hire.confirmed', '5f000000-0000-0000-0000-000000000001', '5f000000-0000-0000-0000-000000000003', '5e000000-0000-0000-0000-000000000001'),
  ('1e000000-0000-0000-0000-000000000002', '4e000000-0000-0000-0000-000000000002', '7e000000-0000-0000-0000-000000000003', 2,
   'hire.confirmed', '5f000000-0000-0000-0000-000000000004', '5f000000-0000-0000-0000-000000000005', '5e000000-0000-0000-0000-000000000002');
insert into public.recruiting_application_notes (organization_id, job_id, application_id, author_user_id, body) values
  ('1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001', '7e000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-0000000e0a01', 'Note');
insert into public.recruiting_interviews (organization_id, job_id, application_id, interviewer_user_id, starts_at, duration_minutes, timezone)
values ('1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001', '7e000000-0000-0000-0000-000000000001',
   '00000000-0000-0000-0000-0000000e0a01', now() + interval '1 day', 30, 'America/Argentina/Buenos_Aires');
insert into public.recruiting_job_postings (id, organization_id, job_id, slug, title, description, published, published_at)
values ('8e000000-0000-0000-0000-000000000001', '1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001',
   'job', 'Job', 'Description', true, now());
insert into private.recruiting_public_forms (posting_id, questions_version, privacy_version, privacy_notice)
values ('8e000000-0000-0000-0000-000000000001', 1, 1, 'Aviso');
insert into private.recruiting_public_captures (posting_id, organization_id, job_id, request_id, fingerprint, token_hash,
  first_name, last_name, email, answers, questions_version, privacy_version)
values ('8e000000-0000-0000-0000-000000000001', '1e000000-0000-0000-0000-000000000001', '4e000000-0000-0000-0000-000000000001',
   gen_random_uuid(), extensions.digest('x', 'sha256'), repeat('a', 64), 'Pending', 'Capture', 'pending@example.invalid', '{}', 1, 1);

select lives_ok(
  $$select public.delete_organization('1e000000-0000-0000-0000-000000000001', 'b12-del-one', 'pgtap', 'test', 0)$$,
  'an organization with recruiting data can be deleted'
);
select lives_ok($$set constraints all immediate$$, 'no deferred reference survives the deletion');
select is(
  (select count(*) from public.recruiting_applications where organization_id = '1e000000-0000-0000-0000-000000000001'),
  0::bigint, 'its applications are gone'
);
select is(
  (select count(*) from public.recruiting_application_history where organization_id = '1e000000-0000-0000-0000-000000000002'),
  1::bigint, 'the other organization keeps its hiring history'
);


select * from finish();
rollback;

-- B12 review: public form editor (versions only move when a part changes) and the team sees the
-- answers with the labels of the version that was answered.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into public.organizations (id, name, slug) values
  ('10000000-0000-4000-8000-0000000c0601', 'Form QA', 'form-qa');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000c0601', 'form-editor@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000c0602', 'form-viewer@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000c0601', '10000000-0000-4000-8000-0000000c0601', '20000000-0000-4000-8000-0000000c0601', 'member'),
  ('30000000-0000-4000-8000-0000000c0602', '10000000-0000-4000-8000-0000000c0601', '20000000-0000-4000-8000-0000000c0602', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000c0601', 'recruiting', 'edit'),
  ('30000000-0000-4000-8000-0000000c0602', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled) values
  ('10000000-0000-4000-8000-0000000c0601', true, true, true);
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-4000-8000-0000000c0601', '10000000-0000-4000-8000-0000000c0601', 'Form Job', 'open');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access) values
  ('10000000-0000-4000-8000-0000000c0601', '40000000-0000-4000-8000-0000000c0601', '20000000-0000-4000-8000-0000000c0601', 'recruiter', 'edit'),
  ('10000000-0000-4000-8000-0000000c0601', '40000000-0000-4000-8000-0000000c0601', '20000000-0000-4000-8000-0000000c0602', 'hiring_manager', 'view');
insert into public.recruiting_stages (organization_id, job_id, name, type, position) values
  ('10000000-0000-4000-8000-0000000c0601', '40000000-0000-4000-8000-0000000c0601', 'Applied', 'applied', 0);

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c0601","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_save_public_form('10000000-0000-4000-8000-0000000c0601',
  '40000000-0000-4000-8000-0000000c0601', 0, 0, '[]', 'Aviso')$$, 'P0001', 'posting_required',
  'a posting is needed before its form');
reset role;
insert into public.recruiting_job_postings (id, organization_id, job_id, slug, title, description, published, published_at) values
  ('41000000-0000-4000-8000-0000000c0601', '10000000-0000-4000-8000-0000000c0601', '40000000-0000-4000-8000-0000000c0601',
   'form-job', 'Form Job', 'Detail', true, now());
set local role authenticated;

select is(public.recruiting_public_form('10000000-0000-4000-8000-0000000c0601', '40000000-0000-4000-8000-0000000c0601'),
  null::jsonb, 'no form yet');
select throws_ok($$select public.recruiting_save_public_form('10000000-0000-4000-8000-0000000c0601',
  '40000000-0000-4000-8000-0000000c0601', 0, 0,
  '[{"id":"Bad Id","label":"x","type":"short_text"}]', 'Aviso')$$, '22023', 'invalid', 'question ids are validated');
select throws_ok($$select public.recruiting_save_public_form('10000000-0000-4000-8000-0000000c0601',
  '40000000-0000-4000-8000-0000000c0601', 0, 0,
  '[{"id":"pick","label":"x","type":"single_choice"}]', 'Aviso')$$, '22023', 'invalid', 'choices need options');
select is(public.recruiting_save_public_form('10000000-0000-4000-8000-0000000c0601',
  '40000000-0000-4000-8000-0000000c0601', 0, 0,
  '[{"id":"years","label":"Años de experiencia","type":"short_text","required":true}]', 'Aviso v1') ->> 'questionsVersion',
  '1', 'first save creates version 1');
select is(public.recruiting_save_public_form('10000000-0000-4000-8000-0000000c0601',
  '40000000-0000-4000-8000-0000000c0601', 1, 1,
  '[{"id":"years","label":"Años de experiencia","type":"short_text","required":true}]', 'Aviso v2') -> 'privacyVersion',
  '2'::jsonb, 'changing only the notice moves only the privacy version');
select is(public.recruiting_public_form('10000000-0000-4000-8000-0000000c0601', '40000000-0000-4000-8000-0000000c0601') -> 'questionsVersion',
  '1'::jsonb, 'questions keep their version');
select throws_ok($$select public.recruiting_save_public_form('10000000-0000-4000-8000-0000000c0601',
  '40000000-0000-4000-8000-0000000c0601', 1, 1, '[]', 'Aviso v2')$$, '40001', 'conflict', 'stale versions conflict');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c0602","role":"authenticated"}';
select throws_ok($$select public.recruiting_save_public_form('10000000-0000-4000-8000-0000000c0601',
  '40000000-0000-4000-8000-0000000c0601', 1, 2, '[]', 'Aviso v3')$$, '42501', null, 'viewers cannot edit the form');
reset role;

-- A person applies through the public form, then the question is renamed.
select is(public.recruiting_capture_public_application('form-qa', 'form-job', '50000000-0000-4000-8000-0000000c0601',
  repeat('c', 64), 'Ada', 'Synthetic', 'ada-form@qa.huma-test.ar', 1, 2, true, '{"years":"5"}') ->> 'status',
  'check_email', 'capture accepted');
select is(public.recruiting_confirm_public_application(repeat('c', 64)) ->> 'status', 'confirmed', 'confirmed');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c0601","role":"authenticated"}';
set local role authenticated;
select is(public.recruiting_save_public_form('10000000-0000-4000-8000-0000000c0601',
  '40000000-0000-4000-8000-0000000c0601', 1, 2,
  '[{"id":"years","label":"Renamed","type":"short_text"}]', 'Aviso v2') ->> 'questionsVersion',
  '2', 'renaming the question moves the questions version');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c0602","role":"authenticated"}';
select is(public.recruiting_application_intake('10000000-0000-4000-8000-0000000c0601', '40000000-0000-4000-8000-0000000c0601',
  (select id from public.recruiting_applications where job_id = '40000000-0000-4000-8000-0000000c0601')) -> 'answers' -> 0,
  '{"id":"years","label":"Años de experiencia","type":"short_text","value":"5"}'::jsonb,
  'viewers see the answer with the label the person read');
reset role;

set local request.jwt.claims = '{"role":"service_role"}';
insert into public.organizations (id, name, slug) values ('10000000-0000-4000-8000-0000000c0602', 'Other', 'form-qa-other');
insert into public.memberships (organization_id, user_id, role) values
  ('10000000-0000-4000-8000-0000000c0602', '20000000-0000-4000-8000-0000000c0602', 'owner');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c0602","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_application_intake('10000000-0000-4000-8000-0000000c0602',
  '40000000-0000-4000-8000-0000000c0601', '40000000-0000-4000-8000-0000000c0601')$$, 'P0002', 'not_found',
  'a vacancy of another organization is not found through one''s own');
reset role;

select * from finish();
rollback;

-- Selección backlog: discard a draft (ATS-04), edit a published posting of a paused vacancy
-- (ATS-08), stage placement and deletion (ATS-09), the company default privacy notice (ATS-13)
-- and the public-apply pause on the careers page.
begin;
create extension if not exists pgtap with schema extensions;
select plan(51);

insert into public.organizations (id, name, slug) values
  ('10000000-0000-4000-8000-0000000ab001', 'Backlog Seleccion', 'backlog-seleccion'),
  ('10000000-0000-4000-8000-0000000ab002', 'Backlog Apagada', 'backlog-apagada');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000ab001', 'bs-owner@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000ab002', 'bs-editor@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000ab003', 'bs-viewer@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000ab001', '10000000-0000-4000-8000-0000000ab001',
   '20000000-0000-4000-8000-0000000ab001', 'owner'),
  ('30000000-0000-4000-8000-0000000ab002', '10000000-0000-4000-8000-0000000ab001',
   '20000000-0000-4000-8000-0000000ab002', 'member'),
  ('30000000-0000-4000-8000-0000000ab003', '10000000-0000-4000-8000-0000000ab001',
   '20000000-0000-4000-8000-0000000ab003', 'member'),
  ('30000000-0000-4000-8000-0000000ab004', '10000000-0000-4000-8000-0000000ab002',
   '20000000-0000-4000-8000-0000000ab001', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000ab002', 'recruiting', 'edit'),
  ('30000000-0000-4000-8000-0000000ab003', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled) values
  ('10000000-0000-4000-8000-0000000ab001', true, true, true),
  ('10000000-0000-4000-8000-0000000ab002', false, false, false);

-- Jobs: a draft to discard, a draft with an application (data that the app cannot produce), an
-- open job with the suggested circuit, a paused job with a published posting, a paused job
-- without one, an old job with only "Recibida", and an open job with a public form.
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-4000-8000-0000000ab001', '10000000-0000-4000-8000-0000000ab001', 'Borrador', 'draft'),
  ('40000000-0000-4000-8000-0000000ab002', '10000000-0000-4000-8000-0000000ab001', 'Borrador usado', 'draft'),
  ('40000000-0000-4000-8000-0000000ab003', '10000000-0000-4000-8000-0000000ab001', 'Circuito', 'open'),
  ('40000000-0000-4000-8000-0000000ab004', '10000000-0000-4000-8000-0000000ab001', 'Pausada publicada', 'paused'),
  ('40000000-0000-4000-8000-0000000ab005', '10000000-0000-4000-8000-0000000ab001', 'Pausada sin aviso', 'paused'),
  ('40000000-0000-4000-8000-0000000ab006', '10000000-0000-4000-8000-0000000ab001', 'Vieja', 'open'),
  ('40000000-0000-4000-8000-0000000ab007', '10000000-0000-4000-8000-0000000ab001', 'Con formulario', 'open');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
select '10000000-0000-4000-8000-0000000ab001', j.id, u.id, 'recruiter', u.access::public.access_level
from public.recruiting_jobs j
cross join (values ('20000000-0000-4000-8000-0000000ab002'::uuid, 'edit'),
                   ('20000000-0000-4000-8000-0000000ab003'::uuid, 'view')) as u(id, access)
where j.organization_id = '10000000-0000-4000-8000-0000000ab001';
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-4000-8000-0000000ab020', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab002', 'Recibida', 'applied', 0),
  ('50000000-0000-4000-8000-0000000ab030', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab003', 'Recibida', 'applied', 0),
  ('50000000-0000-4000-8000-0000000ab031', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab003', 'Preselección', 'screening', 1),
  ('50000000-0000-4000-8000-0000000ab032', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab003', 'Oferta', 'offer', 2),
  ('50000000-0000-4000-8000-0000000ab033', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab003', 'Contratada', 'hired', 3),
  ('50000000-0000-4000-8000-0000000ab034', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab003', 'Descartada', 'rejected', 4),
  ('50000000-0000-4000-8000-0000000ab035', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab003', 'Entrevista vieja', 'interview', 5),
  ('50000000-0000-4000-8000-0000000ab060', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab006', 'Recibida', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name) values
  ('60000000-0000-4000-8000-0000000ab001', '10000000-0000-4000-8000-0000000ab001', 'Synthetic', 'Candidate');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id) values
  ('70000000-0000-4000-8000-0000000ab002', '10000000-0000-4000-8000-0000000ab001',
   '40000000-0000-4000-8000-0000000ab002', '60000000-0000-4000-8000-0000000ab001', '50000000-0000-4000-8000-0000000ab020'),
  ('70000000-0000-4000-8000-0000000ab003', '10000000-0000-4000-8000-0000000ab001',
   '40000000-0000-4000-8000-0000000ab003', '60000000-0000-4000-8000-0000000ab001', '50000000-0000-4000-8000-0000000ab031');
-- History mentions "Oferta" although nobody is in it any more.
insert into public.recruiting_application_history (organization_id, job_id, application_id, application_version, type,
  from_stage_id, to_stage_id) values
  ('10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab003', '70000000-0000-4000-8000-0000000ab003', 2,
   'application.stage_changed', '50000000-0000-4000-8000-0000000ab032', '50000000-0000-4000-8000-0000000ab031');
insert into public.recruiting_job_postings (id, organization_id, job_id, slug, title, description, published, published_at) values
  ('80000000-0000-4000-8000-0000000ab004', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab004',
   'pausada', 'Pausada', 'Texto viejo', true, now() - interval '2 days'),
  ('80000000-0000-4000-8000-0000000ab007', '10000000-0000-4000-8000-0000000ab001', '40000000-0000-4000-8000-0000000ab007',
   'con-formulario', 'Con formulario', 'Texto', true, now() - interval '1 day');
insert into private.recruiting_public_forms (posting_id, questions_version, privacy_version, privacy_notice, questions)
values ('80000000-0000-4000-8000-0000000ab007', 1, 1, 'Aviso de la vacante', '[]'::jsonb);

-- ATS-04: discard a draft ------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab003","role":"authenticated"}';
select throws_ok($$select public.recruiting_set_job_status('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab001', 1, 'closed')$$, '42501', 'forbidden', 'a reader cannot discard a draft');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab002","role":"authenticated"}';
select is((public.recruiting_set_job_status('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab001', 1, 'closed')).status::text, 'closed', 'an editor discards a draft (draft -> closed)');
select throws_ok($$select public.recruiting_set_job_status('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab002', 1, 'closed')$$, '22023', 'invalid', 'a draft with applications is not discarded');
select throws_ok($$select public.recruiting_set_job_status('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab001', 2, 'open')$$, '22023', 'invalid', 'a discarded draft does not reopen');
reset role;
select is((select (actor_user_id, metadata) from public.audit_log
    where action = 'recruiting.job.status_changed' and target_id = '40000000-0000-4000-8000-0000000ab001'),
  ('20000000-0000-4000-8000-0000000ab002'::uuid, '{"from":"draft","to":"closed"}'::jsonb),
  'discarding is audited with its actor and the transition');
select is((select status::text from public.recruiting_jobs where id = '40000000-0000-4000-8000-0000000ab002'), 'draft',
  'the refused draft is untouched');

-- ATS-09: stage placement ------------------------------------------------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab002","role":"authenticated"}';
select is((public.recruiting_save_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 1, null, 'Prueba técnica', 'interview')).version, 2,
  'an editor adds a stage');
select is((select array_agg(type::text order by position) from public.recruiting_stages
    where job_id = '40000000-0000-4000-8000-0000000ab003'),
  array['applied', 'screening', 'offer', 'interview', 'hired', 'rejected', 'interview'],
  'the new stage goes right before the first final stage');
select is((select array_agg(position order by position) from public.recruiting_stages
    where job_id = '40000000-0000-4000-8000-0000000ab003'),
  array[0, 1, 2, 3, 4, 5, 6], 'positions stay unique and contiguous');
select throws_ok($$select public.recruiting_save_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 2, null, 'Otra contratada', 'hired')$$, '22023', 'invalid',
  'a second hired stage is refused');
select throws_ok($$select public.recruiting_save_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 2, null, 'Otra descartada', 'rejected')$$, '22023', 'invalid',
  'a second rejected stage is refused');
select is((public.recruiting_save_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab006', 1, null, 'Descartada', 'rejected')).version, 2,
  'a job without a rejected stage can add one');
select is((public.recruiting_save_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab006', 2, null, 'Entrevista', 'interview')).version, 3,
  'and then a regular stage');
select is((select array_agg(type::text order by position) from public.recruiting_stages
    where job_id = '40000000-0000-4000-8000-0000000ab006'),
  array['applied', 'interview', 'rejected'], 'the final stage added at the end stays last');

-- ATS-09: stage deletion -------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab003","role":"authenticated"}';
select throws_ok($$select public.recruiting_delete_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 2, '50000000-0000-4000-8000-0000000ab035')$$, '42501', 'forbidden',
  'a reader cannot delete a stage');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab002","role":"authenticated"}';
select throws_ok($$select public.recruiting_delete_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 1, '50000000-0000-4000-8000-0000000ab035')$$, '40001', 'conflict',
  'deleting checks the vacancy version');
select throws_ok($$select public.recruiting_delete_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 2, '50000000-0000-4000-8000-0000000ab031')$$, 'P0001', 'stage_in_use',
  'a stage with an application is not deleted');
select throws_ok($$select public.recruiting_delete_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 2, '50000000-0000-4000-8000-0000000ab032')$$, 'P0001', 'stage_in_use',
  'a stage the history mentions is not deleted');
select throws_ok($$select public.recruiting_delete_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 2, '50000000-0000-4000-8000-0000000ab030')$$, '22023', 'invalid',
  '"Recibida" cannot be deleted');
select throws_ok($$select public.recruiting_delete_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 2, '50000000-0000-4000-8000-0000000ab034')$$, '22023', 'invalid',
  'the only rejected stage cannot be deleted');
select throws_ok($$select public.recruiting_delete_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 2, '50000000-0000-4000-8000-0000000ab060')$$, 'P0002', 'not_found',
  'a stage of another vacancy is not found');
select is((public.recruiting_delete_stage('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab003', 2, '50000000-0000-4000-8000-0000000ab035')).version, 3,
  'an unused stage is deleted');
reset role;
select is((select count(*)::int from public.recruiting_stages where id = '50000000-0000-4000-8000-0000000ab035'), 0,
  'the stage is gone');
select is((select count(*)::int from public.recruiting_applications where job_id = '40000000-0000-4000-8000-0000000ab003')
    + (select count(*)::int from public.recruiting_application_history where job_id = '40000000-0000-4000-8000-0000000ab003'),
  2, 'applications and history are intact after the refused deletions');
select is((select (actor_user_id, metadata) from public.audit_log
    where action = 'recruiting.job.stage_deleted' and target_id = '40000000-0000-4000-8000-0000000ab003'),
  ('20000000-0000-4000-8000-0000000ab002'::uuid,
   '{"stageId":"50000000-0000-4000-8000-0000000ab035","type":"interview"}'::jsonb),
  'the deletion is audited with the stage and its type');
select is((select count(*)::int from public.audit_log where action = 'recruiting.job.stage_deleted'), 1,
  'refused deletions leave no audit row');

-- ATS-08: a published posting of a paused vacancy stays editable ----------------------------------
set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab002","role":"authenticated"}';
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab005', 0, 'sin-aviso', 'Sin aviso', 'Texto', true)$$, '22023', 'invalid',
  'a paused vacancy cannot publish a new posting');
select is((public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab005', 0, 'sin-aviso', 'Sin aviso', 'Texto', false)).published, false,
  'it can still save it unpublished');
select is((public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab004', 1, 'pausada', 'Pausada', 'Texto nuevo', true)).description, 'Texto nuevo',
  'a published posting of a paused vacancy saves its content and stays published');
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab004', 2, 'pausada', 'Pausada', 'Texto', true, now() - interval '1 hour')$$,
  '22023', 'invalid', 'a past closing date is still refused');
reset role;
select is((select (published, published_at < now() - interval '1 day') from public.recruiting_job_postings
    where id = '80000000-0000-4000-8000-0000000ab004'), (true, true), 'publication date is kept');
select is((select metadata ->> 'published' from public.audit_log where action = 'recruiting.posting.saved'
    and target_id = '40000000-0000-4000-8000-0000000ab004'), 'true', 'the save is audited');
set local role authenticated;
select is((public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab004', 2, 'pausada', 'Pausada', 'Texto nuevo', false)).published, false,
  'it can be withdrawn while paused');
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab004', 3, 'pausada', 'Pausada', 'Texto nuevo', true)$$, '22023', 'invalid',
  'once withdrawn it needs the vacancy open again');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab003","role":"authenticated"}';
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000ab001',
  '40000000-0000-4000-8000-0000000ab004', 3, 'pausada', 'Pausada', 'Texto', false)$$, '42501', 'forbidden',
  'a reader cannot save the posting');

-- ATS-13: default privacy notice -----------------------------------------------------------------
select throws_ok($$select public.recruiting_default_privacy_notice('10000000-0000-4000-8000-0000000ab001')$$,
  '42501', 'forbidden', 'a reader does not get the default notice');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab002","role":"authenticated"}';
select is(public.recruiting_default_privacy_notice('10000000-0000-4000-8000-0000000ab001'), null,
  'there is no default notice until the company writes one');
select throws_ok($$select public.recruiting_save_default_privacy_notice('10000000-0000-4000-8000-0000000ab001', 'Texto')$$,
  '42501', 'forbidden', 'only owners and admins save the default notice');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab001","role":"authenticated"}';
select is(public.recruiting_save_default_privacy_notice('10000000-0000-4000-8000-0000000ab001',
  '  Tratamos tus datos para este proceso.  '), 'Tratamos tus datos para este proceso.', 'the owner saves it trimmed');
select throws_ok($$select public.recruiting_save_default_privacy_notice('10000000-0000-4000-8000-0000000ab001',
  repeat('x', 20001))$$, '22023', 'invalid', 'more than 20000 characters is refused');
select throws_ok($$select public.recruiting_save_default_privacy_notice('10000000-0000-4000-8000-0000000ab002', 'Texto')$$,
  'P0001', 'not_enabled', 'not with the pilot off');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab002","role":"authenticated"}';
select is(public.recruiting_default_privacy_notice('10000000-0000-4000-8000-0000000ab001'),
  'Tratamos tus datos para este proceso.', 'whoever edits vacancies reads it to prefill a new form');
reset role;
select is((select (actor_user_id, metadata) from public.audit_log
    where action = 'recruiting.settings.default_privacy_notice'),
  ('20000000-0000-4000-8000-0000000ab001'::uuid, '{"set":true,"length":37}'::jsonb),
  'the audit says it is set and its length, never the text');
set local role authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000ab001","role":"authenticated"}';
select is(public.recruiting_save_default_privacy_notice('10000000-0000-4000-8000-0000000ab001', '   '), null,
  'a blank notice clears it');
reset role;
select is((select default_privacy_notice from private.recruiting_settings
    where organization_id = '10000000-0000-4000-8000-0000000ab001'), null, 'and it is stored as null');

-- Pause on the careers page --------------------------------------------------------------------
select is(public.recruiting_public_apply_definition('backlog-seleccion', 'con-formulario') ->> 'privacyNotice',
  'Aviso de la vacante', 'without a pause the definition has the form');
update private.recruiting_settings set public_apply_paused_until = now() + interval '1 hour'
  where organization_id = '10000000-0000-4000-8000-0000000ab001';
select is(public.recruiting_public_apply_definition('backlog-seleccion', 'con-formulario'), '{"paused":true}'::jsonb,
  'during a pause it only says the applications are paused');
select ok(private.recruiting_posting_accepts_public_apply('80000000-0000-4000-8000-0000000ab007'),
  'applications already sent can still be confirmed during the pause');
update private.recruiting_settings set public_apply_enabled = false
  where organization_id = '10000000-0000-4000-8000-0000000ab001';
select is(public.recruiting_public_apply_definition('backlog-seleccion', 'con-formulario'), null,
  'public apply off answers nothing, paused or not');
update private.recruiting_settings set public_apply_enabled = true, public_apply_paused_until = now() - interval '1 second'
  where organization_id = '10000000-0000-4000-8000-0000000ab001';
select is(public.recruiting_public_apply_definition('backlog-seleccion', 'con-formulario') ->> 'privacyNotice',
  'Aviso de la vacante', 'the form is back when the pause ends');
select ok(not has_function_privilege('anon', 'public.recruiting_delete_stage(uuid,uuid,integer,uuid)', 'execute')
  and not has_function_privilege('anon', 'public.recruiting_save_default_privacy_notice(uuid,text)', 'execute')
  and not has_function_privilege('anon', 'public.recruiting_default_privacy_notice(uuid)', 'execute'),
  'anonymous callers cannot run the new commands');

select * from finish();
rollback;

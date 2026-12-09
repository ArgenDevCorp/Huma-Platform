-- B12 review, round 3: regressions for the findings of the two pilot reviews.
begin;
create extension if not exists pgtap with schema extensions;
select plan(41);

insert into public.organizations (id, name, slug) values
  ('10000000-0000-4000-8000-0000000c1201', 'Round3 QA', 'b12-round3');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000c1201', 'ceo-private@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000c1202', 'recruiter-a@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000c1203', 'other-recruiter@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000c1201', '10000000-0000-4000-8000-0000000c1201', '20000000-0000-4000-8000-0000000c1201', 'owner'),
  ('30000000-0000-4000-8000-0000000c1202', '10000000-0000-4000-8000-0000000c1201', '20000000-0000-4000-8000-0000000c1202', 'member'),
  ('30000000-0000-4000-8000-0000000c1203', '10000000-0000-4000-8000-0000000c1201', '20000000-0000-4000-8000-0000000c1203', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000c1202', 'recruiting', 'edit'),
  ('30000000-0000-4000-8000-0000000c1203', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled,
  rejection_mail_enabled)
values ('10000000-0000-4000-8000-0000000c1201', true, true, true, true);
insert into public.recruiting_jobs (id, organization_id, title, status, owner_user_id) values
  ('40000000-0000-4000-8000-0000000c1201', '10000000-0000-4000-8000-0000000c1201', 'Job A', 'open', '20000000-0000-4000-8000-0000000c1201'),
  ('40000000-0000-4000-8000-0000000c1202', '10000000-0000-4000-8000-0000000c1201', 'Job B', 'open', '20000000-0000-4000-8000-0000000c1201'),
  ('40000000-0000-4000-8000-0000000c1203', '10000000-0000-4000-8000-0000000c1201', 'Confidential', 'draft', '20000000-0000-4000-8000-0000000c1201');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access) values
  ('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201', '20000000-0000-4000-8000-0000000c1202', 'recruiter', 'edit');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-4000-8000-0000000c1201', '10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201', 'Applied', 'applied', 0),
  ('50000000-0000-4000-8000-0000000c1202', '10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201', 'Rejected', 'rejected', 1),
  ('50000000-0000-4000-8000-0000000c1203', '10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1202', 'Applied', 'applied', 0);

-- (medium) Names without a profile name: no account email for members.
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1202","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_job_people('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201')
  where display_name like '%@%' and user_id <> '20000000-0000-4000-8000-0000000c1202'), 0::bigint,
  'a recruiter sees no other member''s account email');
select is((select display_name from public.recruiting_job_people('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201')
  where user_id = '20000000-0000-4000-8000-0000000c1201'), 'Miembro 20000000', 'a nameless member gets a neutral label');
select is((select display_name from public.recruiting_job_people('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201')
  where user_id = '20000000-0000-4000-8000-0000000c1202'), 'recruiter-a@example.invalid', 'the caller still sees their own address');
select is((select owner_name from public.recruiting_job_summaries('10000000-0000-4000-8000-0000000c1201',
  array['40000000-0000-4000-8000-0000000c1201']::uuid[])), null, 'the owner''s email is not the owner name for a recruiter');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1201","role":"authenticated"}';
select is((select display_name from public.recruiting_job_people('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201')
  where user_id = '20000000-0000-4000-8000-0000000c1203'), 'other-recruiter@example.invalid', 'owners and admins still see emails');
select is((select owner_name from public.recruiting_job_summaries('10000000-0000-4000-8000-0000000c1201',
  array['40000000-0000-4000-8000-0000000c1201']::uuid[])), 'ceo-private@example.invalid', 'and the owner name falls back to it for them');
reset role;

-- (low) Slugs of hidden drafts are not observable.
insert into public.recruiting_job_postings (organization_id, job_id, slug, title, description) values
  ('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1203', 'ceo-succession', 'Hidden', 'Hidden draft');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1202","role":"authenticated"}';
set local role authenticated;
select is((public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201', 0,
  'ceo-succession', 'Job A', 'Synthetic', false)).slug, 'ceo-succession', 'a draft slug used by a hidden vacancy saves like any other');
select is((public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201', 1,
  'job-a', 'Job A', 'Synthetic', true)).published, true, 'publishing with a free slug works');
reset role;
update public.recruiting_jobs set status = 'open' where id = '40000000-0000-4000-8000-0000000c1203';
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1201","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1203', 1,
  'job-a', 'Hidden', 'Hidden draft', true)$$, '23505', 'slug_taken', 'two published postings never share a slug, with no detail');
reset role;
-- Public lookup by slug takes the published posting when a draft shares it.
insert into public.recruiting_job_postings (organization_id, job_id, slug, title, description) values
  ('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1202', 'job-a', 'Job B draft', 'Draft');
insert into private.recruiting_public_forms (posting_id, questions_version, privacy_version, privacy_notice, questions)
select p.id, 1, 1, 'Synthetic privacy notice', '[{"id":"q1","label":"Years of experience?","required":false,"type":"short_text"}]'
from public.recruiting_job_postings p where p.job_id = '40000000-0000-4000-8000-0000000c1201';
insert into private.recruiting_public_form_versions (posting_id, questions_version, privacy_version, questions, privacy_notice)
select p.id, 1, 1, '[{"id":"q1","label":"Years of experience?","required":false,"type":"short_text"}]', 'Synthetic privacy notice'
from public.recruiting_job_postings p where p.job_id = '40000000-0000-4000-8000-0000000c1201'
on conflict do nothing;
select is(public.recruiting_capture_public_application('b12-round3', 'job-a', '51000000-0000-4000-8000-0000000c1201', repeat('c', 64),
  'Real', 'Name', 'person@qa.huma-test.ar', 1, 1, true, '{"q1":"Three"}') ->> 'status', 'check_email',
  'the capture finds the published posting despite a draft with the same slug');

-- (low) A public confirmation does not attach a row created for another vacancy.
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email) values
  ('60000000-0000-4000-8000-0000000c1201', '10000000-0000-4000-8000-0000000c1201', 'Chosen-by', 'RecruiterB', 'person@qa.huma-test.ar');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id) values
  ('70000000-0000-4000-8000-0000000c1201', '10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1202',
   '60000000-0000-4000-8000-0000000c1201', '50000000-0000-4000-8000-0000000c1203');
select is(public.recruiting_confirm_public_application(repeat('c', 64)) ->> 'status', 'confirmed', 'the application is confirmed');
select is((select c.first_name || ' ' || c.last_name from public.recruiting_applications a
  join public.recruiting_candidates c on c.id = a.candidate_id
  where a.job_id = '40000000-0000-4000-8000-0000000c1201' and c.email = 'person@qa.huma-test.ar'), 'Real Name',
  'it gets its own candidate row with the name the person typed');
select is((select count(*) from public.recruiting_candidates where email = 'person@qa.huma-test.ar'), 2::bigint,
  'the other vacancy''s row is left alone');

-- (low) The access export pairs answers with questions and includes the accepted notice.
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1201","role":"authenticated"}';
set local role authenticated;
select is((select a -> 'formAnswers' from jsonb_array_elements(
    public.recruiting_subject_export('10000000-0000-4000-8000-0000000c1201', 'person@qa.huma-test.ar') -> 'candidates') c,
    jsonb_array_elements(c -> 'applications') a where a ->> 'vacancy' = 'Job A'),
  '[{"question":"Years of experience?","answer":"Three"}]'::jsonb, 'answers come with their question');
select is((select a #>> '{privacyNoticeAccepted,text}' from jsonb_array_elements(
    public.recruiting_subject_export('10000000-0000-4000-8000-0000000c1201', 'person@qa.huma-test.ar') -> 'candidates') c,
    jsonb_array_elements(c -> 'applications') a where a ->> 'vacancy' = 'Job A'),
  'Synthetic privacy notice', 'with the privacy notice text accepted');
reset role;

-- (low) Rejection reasons: direct reads are not granted (they failed on a helper before).
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1202","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select count(*) from public.recruiting_rejection_reasons$$, '42501',
  'permission denied for table recruiting_rejection_reasons', 'the table is read only through its RPC');
select ok(exists (select 1 from public.recruiting_rejection_reasons_for('10000000-0000-4000-8000-0000000c1201')),
  'the RPC still answers');

-- (low) Rejection mail: not for "withdrew" nor "no_show"; queued with the version otherwise.
do $$ begin
  perform set_config('test.a1', (public.recruiting_add_application('10000000-0000-4000-8000-0000000c1201',
    '40000000-0000-4000-8000-0000000c1201', gen_random_uuid(), 'Wanda', 'Withdrew', 'wanda@qa.huma-test.ar')).id::text, true);
  perform set_config('test.a2', (public.recruiting_add_application('10000000-0000-4000-8000-0000000c1201',
    '40000000-0000-4000-8000-0000000c1201', gen_random_uuid(), 'Rita', 'Rejected', 'rita@qa.huma-test.ar')).id::text, true);
  perform set_config('test.a3', (public.recruiting_add_application('10000000-0000-4000-8000-0000000c1201',
    '40000000-0000-4000-8000-0000000c1201', gen_random_uuid(), 'Nino', 'Noshow', 'nino@qa.huma-test.ar')).id::text, true);
end $$;
select is((public.recruiting_transition_application('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201',
  current_setting('test.a1')::uuid, 1, 'reject', '50000000-0000-4000-8000-0000000c1202', 'withdrew')).status::text, 'rejected',
  'a withdrawal is recorded as a rejection');
select is((public.recruiting_transition_application('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201',
  current_setting('test.a3')::uuid, 1, 'reject', '50000000-0000-4000-8000-0000000c1202', 'no_show')).status::text, 'rejected',
  'so is a no-show');
select is((public.recruiting_transition_application('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201',
  current_setting('test.a2')::uuid, 1, 'reject', '50000000-0000-4000-8000-0000000c1202', 'profile_mismatch')).status::text, 'rejected',
  'and a real rejection');
reset role;
select is((select array_agg(to_address::text) from public.email_outbox where kind = 'recruiting_rejection'
  and organization_id = '10000000-0000-4000-8000-0000000c1201'), array['rita@qa.huma-test.ar'],
  'only the real rejection queues the mail');
select is((select params - 'applicationId' from public.email_outbox where kind = 'recruiting_rejection'
  and organization_id = '10000000-0000-4000-8000-0000000c1201'), '{"version":2,"jobTitle":"Job A"}'::jsonb,
  'it carries the version and the vacancy, never the reason');
select is((select public.email_recruiting_rejection_context(id) ->> 'kind' from public.email_outbox
  where kind = 'recruiting_rejection' and organization_id = '10000000-0000-4000-8000-0000000c1201'),
  'recruiting_rejection', 'while still rejected the worker gets the normal context');
select is((select public.email_recruiting_rejection_context(id) #>> '{params,superseded}' from public.email_outbox
  where kind = 'recruiting_rejection' and organization_id = '10000000-0000-4000-8000-0000000c1201'), null,
  'not marked superseded');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1202","role":"authenticated"}';
set local role authenticated;
select is((public.recruiting_transition_application('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201',
  current_setting('test.a2')::uuid, 2, 'reopen', null, null, 'Second look')).status::text, 'active', 'the rejection is reopened');
reset role;
select is((select public.email_recruiting_rejection_context(id) #>> '{params,superseded}' from public.email_outbox
  where kind = 'recruiting_rejection' and organization_id = '10000000-0000-4000-8000-0000000c1201'), 'true',
  'a reopened application suppresses the queued rejection mail');
select ok(not has_function_privilege('authenticated', 'public.email_recruiting_rejection_context(uuid)', 'EXECUTE'),
  'only the worker reads the rejection context');

-- (medium) A deletion request cancels and erases the person's recruiting mail.
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1202","role":"authenticated"}';
set local role authenticated;
select is((public.recruiting_transition_application('10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1201',
  current_setting('test.a2')::uuid, 3, 'reject', '50000000-0000-4000-8000-0000000c1202', 'other')).version, 4,
  'rejected again (a new mail)');
reset role;
insert into public.email_outbox (id, organization_id, kind, recipient_type, recipient_id, to_address, params, idempotency_key)
select '90000000-0000-4000-8000-0000000c1201', organization_id, 'recruiting_interview', 'invitee', candidate_id,
  'rita@qa.huma-test.ar', '{"interviewId":"x"}', 'round3-interview'
from public.recruiting_applications where id = current_setting('test.a2')::uuid;
insert into private.recruiting_interview_mail_payloads (outbox_id, payload) values
  ('90000000-0000-4000-8000-0000000c1201', '{"ics":"synthetic"}');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1201","role":"authenticated"}';
set local role authenticated;
select is(public.recruiting_subject_delete('10000000-0000-4000-8000-0000000c1201', 'rita@qa.huma-test.ar') -> 'candidates',
  '1'::jsonb, 'the deletion request runs');
reset role;
select is((select count(*) from public.email_outbox where organization_id = '10000000-0000-4000-8000-0000000c1201'
  and (to_address = 'rita@qa.huma-test.ar' or params ->> 'applicationId' = current_setting('test.a2'))), 0::bigint,
  'no outbox row keeps the address or the application');
select is((select count(*) from public.email_outbox where organization_id = '10000000-0000-4000-8000-0000000c1201'
  and kind in ('recruiting_rejection', 'recruiting_interview') and status = 'queued'), 0::bigint,
  'nothing for the person is left queued');
select is((select array_agg(distinct last_error_code) from public.email_outbox where organization_id = '10000000-0000-4000-8000-0000000c1201'
  and kind in ('recruiting_rejection', 'recruiting_interview') and address_purged_at is not null), array['subject_deleted'],
  'queued mails are suppressed as subject_deleted');
select is((select count(*) from private.recruiting_interview_mail_payloads where outbox_id = '90000000-0000-4000-8000-0000000c1201'),
  0::bigint, 'the interview payload goes with the address');

-- (low) Pilot off: owners and admins still see that there is data to answer requests about.
update private.recruiting_settings set enabled = false where organization_id = '10000000-0000-4000-8000-0000000c1201';
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1201","role":"authenticated"}';
set local role authenticated;
select is(public.recruiting_settings_view('10000000-0000-4000-8000-0000000c1201') -> 'hasData', 'true'::jsonb,
  'the settings view reports Selección data with the pilot off');
select is(jsonb_array_length(public.recruiting_subject_export('10000000-0000-4000-8000-0000000c1201', 'wanda@qa.huma-test.ar') -> 'candidates'),
  1, 'and the access request still works');
reset role;
update private.recruiting_settings set enabled = true where organization_id = '10000000-0000-4000-8000-0000000c1201';

-- (high) Retention: an application left active on a closed vacancy no longer keeps the person.
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-4000-8000-0000000c1209', '10000000-0000-4000-8000-0000000c1201', 'Filled', 'closed'),
  ('40000000-0000-4000-8000-0000000c1208', '10000000-0000-4000-8000-0000000c1201', 'Just closed', 'closed');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-4000-8000-0000000c1209', '10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1209', 'Applied', 'applied', 0),
  ('50000000-0000-4000-8000-0000000c1208', '10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1208', 'Applied', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email) values
  ('60000000-0000-4000-8000-0000000c1209', '10000000-0000-4000-8000-0000000c1201', 'Left', 'Active', null),
  ('60000000-0000-4000-8000-0000000c1208', '10000000-0000-4000-8000-0000000c1201', 'Recently', 'Closed', null),
  ('60000000-0000-4000-8000-0000000c1207', '10000000-0000-4000-8000-0000000c1201', 'Still', 'Open', null);
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id, status) values
  ('70000000-0000-4000-8000-0000000c1209', '10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1209',
   '60000000-0000-4000-8000-0000000c1209', '50000000-0000-4000-8000-0000000c1209', 'active'),
  ('70000000-0000-4000-8000-0000000c1208', '10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1208',
   '60000000-0000-4000-8000-0000000c1208', '50000000-0000-4000-8000-0000000c1208', 'active'),
  ('70000000-0000-4000-8000-0000000c1207', '10000000-0000-4000-8000-0000000c1201', '40000000-0000-4000-8000-0000000c1202',
   '60000000-0000-4000-8000-0000000c1207', '50000000-0000-4000-8000-0000000c1203', 'active');
set local session_replication_role = replica; -- age the fixture without the updated_at triggers
update public.recruiting_candidates set updated_at = now() - interval '730 days'
  where id in ('60000000-0000-4000-8000-0000000c1209', '60000000-0000-4000-8000-0000000c1208', '60000000-0000-4000-8000-0000000c1207');
update public.recruiting_applications set updated_at = now() - interval '730 days'
  where id in ('70000000-0000-4000-8000-0000000c1209', '70000000-0000-4000-8000-0000000c1208', '70000000-0000-4000-8000-0000000c1207');
update public.recruiting_jobs set updated_at = now() - interval '700 days' where id = '40000000-0000-4000-8000-0000000c1209';
set local session_replication_role = origin;
select is((select array_agg(candidate_id order by candidate_id) from private.recruiting_retention_preview(
    '10000000-0000-4000-8000-0000000c1201', now(), 200)
  where candidate_id in ('60000000-0000-4000-8000-0000000c1209', '60000000-0000-4000-8000-0000000c1208', '60000000-0000-4000-8000-0000000c1207')),
  array['60000000-0000-4000-8000-0000000c1209'::uuid],
  'only the active application on a vacancy closed long ago expires (counted from the closure)');
-- Everything else of the organization is recent: only that person goes.
set local role service_role;
select is(public.recruiting_purge_expired(200), 1, 'the purge deletes them');
reset role;
select is((select count(*) from public.recruiting_candidates where id = '60000000-0000-4000-8000-0000000c1209'), 0::bigint,
  'the person is gone');
select is((select metadata from public.audit_log where organization_id = '10000000-0000-4000-8000-0000000c1201'
  and action = 'recruiting.retention.purge'), '{"files": 0, "candidates": 1}'::jsonb,
  'the audit counts no file for a candidate without a CV');

-- (low) The purge checks again under lock: a candidate kept by then is not deleted.
select ok(private.recruiting_candidate_kept('10000000-0000-4000-8000-0000000c1201', '60000000-0000-4000-8000-0000000c1207'),
  'an active application on an open vacancy keeps the person');
select ok(not private.recruiting_candidate_kept('10000000-0000-4000-8000-0000000c1201', '60000000-0000-4000-8000-0000000c1208'),
  'one on a closed vacancy does not (its period runs from the closure)');

select * from finish();
rollback;

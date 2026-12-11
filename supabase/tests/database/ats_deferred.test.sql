-- ATS deferred items: empty portal, public-apply abuse pause, closed-vacancy summaries, days in
-- stage, area and owner of the vacancy, and the suggested pipeline created with it.
begin;
create extension if not exists pgtap with schema extensions;
select plan(57);

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-4000-8000-0000000cd001', 'Deferred QA', 'ats-deferred', 'UTC'),
  ('10000000-0000-4000-8000-0000000cd002', 'Other QA', 'ats-deferred-other', 'UTC'),
  ('10000000-0000-4000-8000-0000000cd003', 'Portal off QA', 'ats-deferred-off', 'UTC'),
  ('10000000-0000-4000-8000-0000000cd004', 'Address QA', 'ats-deferred-address', 'UTC');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000cd001', 'deferred-owner@qa.huma-test.ar', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000cd002', 'deferred-recruiter@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000cd003', 'deferred-viewer@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000cd004', 'deferred-plain@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000cd001', '10000000-0000-4000-8000-0000000cd001', '20000000-0000-4000-8000-0000000cd001', 'owner'),
  ('30000000-0000-4000-8000-0000000cd002', '10000000-0000-4000-8000-0000000cd001', '20000000-0000-4000-8000-0000000cd002', 'member'),
  ('30000000-0000-4000-8000-0000000cd003', '10000000-0000-4000-8000-0000000cd001', '20000000-0000-4000-8000-0000000cd003', 'member'),
  ('30000000-0000-4000-8000-0000000cd004', '10000000-0000-4000-8000-0000000cd001', '20000000-0000-4000-8000-0000000cd004', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000cd002', 'recruiting', 'edit'),
  ('30000000-0000-4000-8000-0000000cd003', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
delete from public.module_permissions where membership_id = '30000000-0000-4000-8000-0000000cd004';
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled) values
  ('10000000-0000-4000-8000-0000000cd001', true, true, true),
  ('10000000-0000-4000-8000-0000000cd002', true, true, true),
  ('10000000-0000-4000-8000-0000000cd003', true, false, false),
  ('10000000-0000-4000-8000-0000000cd004', true, true, true);
insert into public.departments (id, organization_id, name) values
  ('81000000-0000-4000-8000-0000000cd001', '10000000-0000-4000-8000-0000000cd001', 'Tecnología'),
  ('81000000-0000-4000-8000-0000000cd002', '10000000-0000-4000-8000-0000000cd002', 'Ventas');
insert into public.departments (id, organization_id, name, archived_at) values
  ('81000000-0000-4000-8000-0000000cd003', '10000000-0000-4000-8000-0000000cd001', 'Archivo', now());

-- a. Portal enabled ----------------------------------------------------------------------------
select is(public.recruiting_public_portal_profile('ats-deferred') ->> 'name', 'Deferred QA',
  'an enabled portal without postings is reported with the company name');
select is(public.recruiting_public_portal_profile('ats-deferred-off'), null, 'a disabled portal is not');
select is(public.recruiting_public_portal_profile('nobody-here'), null, 'nor an unknown company');
select is(has_function_privilege('anon', 'public.recruiting_public_portal_profile(text)', 'execute'), false,
  'anonymous callers cannot ask directly');
select is(has_function_privilege('authenticated', 'public.recruiting_public_portal_profile(text)', 'execute'), false,
  'nor signed-in members');

-- g. Suggested pipeline with the vacancy ---------------------------------------------------------
create temp table job_ids (name text primary key, id uuid) on commit drop;
grant all on job_ids to authenticated;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cd002","role":"authenticated"}';
set local role authenticated;
insert into job_ids select 'main', (public.recruiting_create_job('10000000-0000-4000-8000-0000000cd001', 'Analista', 2,
  'Recibida', null, null, '81000000-0000-4000-8000-0000000cd001',
  '[{"name":"Preselección","type":"screening"},{"name":"Entrevista","type":"interview"},
    {"name":"Oferta","type":"offer"},{"name":"Contratada","type":"hired"},{"name":"Descartada","type":"rejected"}]')).id;
select is((select string_agg(type::text, ',' order by position) from public.recruiting_stages
  where job_id = (select id from job_ids where name = 'main')),
  'applied,screening,interview,offer,hired,rejected', 'the suggested stages are created in order');
select is((select department_id from public.recruiting_jobs where id = (select id from job_ids where name = 'main')),
  '81000000-0000-4000-8000-0000000cd001'::uuid, 'create stores the area');
select throws_ok($$select public.recruiting_create_job('10000000-0000-4000-8000-0000000cd001', 'X', 1, 'Recibida',
  null, null, null, '[{"name":"Otra","type":"applied"}]')$$, '22023', 'invalid', 'a second applied stage is rejected');
select throws_ok($$select public.recruiting_create_job('10000000-0000-4000-8000-0000000cd001', 'X', 1, 'Recibida',
  null, null, null, '[{"name":"  ","type":"screening"}]')$$, '22023', 'invalid', 'a blank stage name is rejected');
select throws_ok($$select public.recruiting_create_job('10000000-0000-4000-8000-0000000cd001', 'X', 1, 'Recibida',
  null, null, null, (select jsonb_agg(jsonb_build_object('name', 'S' || g, 'type', 'screening'))
  from generate_series(1, 11) g))$$, '22023', 'invalid', 'more than ten stages are rejected');
select throws_ok($$select public.recruiting_create_job('10000000-0000-4000-8000-0000000cd001', 'X', 1, 'Recibida',
  null, null, '81000000-0000-4000-8000-0000000cd003')$$, '22023', 'invalid', 'an archived area is rejected on create');
select throws_ok($$select public.recruiting_create_job('10000000-0000-4000-8000-0000000cd001', 'X', 1, 'Recibida',
  null, null, '81000000-0000-4000-8000-0000000cd002')$$, '22023', 'invalid', 'an area of another company is rejected');
reset role;
select is((select count(*) from public.recruiting_jobs where organization_id = '10000000-0000-4000-8000-0000000cd001'),
  1::bigint, 'a rejected create leaves nothing behind');
select is((select (metadata ->> 'stages')::integer from public.audit_log
  where target_id = (select id::text from job_ids where name = 'main') and action = 'recruiting.job.created'),
  6, 'one audit row records the stages');
select is((select count(*) from public.audit_log where target_id = (select id::text from job_ids where name = 'main')),
  1::bigint, 'and no per-stage rows');

-- f. Area and owner ------------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cd002","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_departments('10000000-0000-4000-8000-0000000cd001')), 2::bigint,
  'a recruiter lists the company areas (archived ones flagged)');
select throws_ok($$select public.recruiting_departments('10000000-0000-4000-8000-0000000cd002')$$, '42501', null,
  'but not another company''s');
select throws_ok($$select public.recruiting_update_job('10000000-0000-4000-8000-0000000cd001',
  (select id from job_ids where name = 'main'), 1, 'Analista', null, 2, null, '81000000-0000-4000-8000-0000000cd003')$$,
  '22023', 'invalid', 'an archived area is rejected on update');
select throws_ok($$select public.recruiting_update_job('10000000-0000-4000-8000-0000000cd001',
  (select id from job_ids where name = 'main'), 1, 'Analista', null, 2, null, null,
  '20000000-0000-4000-8000-0000000cd004')$$, '22023', 'invalid', 'an owner without Selección is rejected');
select throws_ok($$select public.recruiting_update_job('10000000-0000-4000-8000-0000000cd001',
  (select id from job_ids where name = 'main'), 1, 'Analista', null, 2, null, null,
  '20000000-0000-4000-8000-0000000cd003')$$, '22023', 'invalid',
  'an owner who cannot see the vacancy (not on the team) is rejected');
select throws_ok($$select public.recruiting_update_job('10000000-0000-4000-8000-0000000cd001',
  (select id from job_ids where name = 'main'), 1, 'Analista', null, 2, null, null,
  '20000000-0000-4000-8000-00000000dead')$$, '22023', 'invalid', 'an unknown owner is rejected');
select is((public.recruiting_update_job('10000000-0000-4000-8000-0000000cd001',
  (select id from job_ids where name = 'main'), 1, 'Analista', null, 2, null, null,
  '20000000-0000-4000-8000-0000000cd001')).owner_user_id, '20000000-0000-4000-8000-0000000cd001'::uuid,
  'a company owner can be the hiring owner');
select is((public.recruiting_update_job('10000000-0000-4000-8000-0000000cd001',
  (select id from job_ids where name = 'main'), 2, 'Analista', null, 2, null, null, null)).owner_user_id,
  '20000000-0000-4000-8000-0000000cd001'::uuid, 'an omitted owner keeps the current one');
reset role;
select is((select department_id from public.recruiting_jobs where id = (select id from job_ids where name = 'main')),
  null, 'a null area clears it');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access) values
  ('10000000-0000-4000-8000-0000000cd001', (select id from job_ids where name = 'main'),
   '20000000-0000-4000-8000-0000000cd003', 'hiring_manager', 'view');
update public.recruiting_jobs set department_id = '81000000-0000-4000-8000-0000000cd003'
  where id = (select id from job_ids where name = 'main');
set local role authenticated;
select is((public.recruiting_update_job('10000000-0000-4000-8000-0000000cd001',
  (select id from job_ids where name = 'main'), 3, 'Analista', null, 2, null, '81000000-0000-4000-8000-0000000cd003',
  '20000000-0000-4000-8000-0000000cd003')).owner_user_id, '20000000-0000-4000-8000-0000000cd003'::uuid,
  'a team member can be the owner, and the vacancy keeps an area archived later');
reset role;
select is((select metadata ->> 'ownerUserId' from public.audit_log
  where target_id = (select id::text from job_ids where name = 'main') and action = 'recruiting.job.updated'
  order by id desc limit 1), '20000000-0000-4000-8000-0000000cd003', 'the audit records the owner');

-- e. Days in the current stage --------------------------------------------------------------------
update public.recruiting_jobs set status = 'open' where id = (select id from job_ids where name = 'main');
insert into public.recruiting_candidates (id, organization_id, first_name, last_name) values
  ('50000000-0000-4000-8000-0000000cd001', '10000000-0000-4000-8000-0000000cd001', 'Ada', 'Uno'),
  ('50000000-0000-4000-8000-0000000cd002', '10000000-0000-4000-8000-0000000cd001', 'Bea', 'Dos');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id, stage_entered_at) values
  ('60000000-0000-4000-8000-0000000cd001', '10000000-0000-4000-8000-0000000cd001', (select id from job_ids where name = 'main'),
   '50000000-0000-4000-8000-0000000cd001',
   (select id from public.recruiting_stages where job_id = (select id from job_ids where name = 'main') and type = 'applied'),
   now() - interval '3 days'),
  ('60000000-0000-4000-8000-0000000cd002', '10000000-0000-4000-8000-0000000cd001', (select id from job_ids where name = 'main'),
   '50000000-0000-4000-8000-0000000cd002',
   (select id from public.recruiting_stages where job_id = (select id from job_ids where name = 'main') and type = 'applied'),
   now() - interval '3 days');
update public.recruiting_applications set source = 'Referido', stage_entered_at = now()
  where id = '60000000-0000-4000-8000-0000000cd001';
select is((select stage_entered_at < now() - interval '2 days' from public.recruiting_applications
  where id = '60000000-0000-4000-8000-0000000cd001'), true,
  'an update that does not move the application keeps the date');
update public.recruiting_applications
  set stage_id = (select id from public.recruiting_stages where job_id = (select id from job_ids where name = 'main') and type = 'screening')
  where id = '60000000-0000-4000-8000-0000000cd001';
select is((select stage_entered_at from public.recruiting_applications where id = '60000000-0000-4000-8000-0000000cd001'),
  now(), 'a move resets the date');

-- c. Closed vacancies ------------------------------------------------------------------------------
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cd002","role":"authenticated"}';
set local role authenticated;
select is((select array[active, new_applications, unresolved] from public.recruiting_job_summaries(
  '10000000-0000-4000-8000-0000000cd001', array[(select id from job_ids where name = 'main')])),
  array[2, 1, 0], 'an open vacancy counts active and new applications');
reset role;
update public.recruiting_jobs set status = 'closed' where id = (select id from job_ids where name = 'main');
set local role authenticated;
select is((select array[active, new_applications, unresolved] from public.recruiting_job_summaries(
  '10000000-0000-4000-8000-0000000cd001', array[(select id from job_ids where name = 'main')])),
  array[0, 0, 2], 'a closed vacancy counts them as unresolved, not active');
reset role;
update public.recruiting_jobs set status = 'archived' where id = (select id from job_ids where name = 'main');
set local role authenticated;
select is((select unresolved from public.recruiting_job_summaries(
  '10000000-0000-4000-8000-0000000cd001', array[(select id from job_ids where name = 'main')])),
  2, 'an archived one too');
reset role;
select is((select count(*) from public.recruiting_applications where job_id = (select id from job_ids where name = 'main')
  and status = 'active'), 2::bigint, 'the applications themselves are untouched');

-- b. Public-apply abuse pause ---------------------------------------------------------------------
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-4000-8000-0000000cd001', '10000000-0000-4000-8000-0000000cd001', 'Pública', 'open'),
  ('40000000-0000-4000-8000-0000000cd004', '10000000-0000-4000-8000-0000000cd004', 'Pública', 'open');
insert into public.recruiting_stages (organization_id, job_id, name, type, position) values
  ('10000000-0000-4000-8000-0000000cd001', '40000000-0000-4000-8000-0000000cd001', 'Applied', 'applied', 0),
  ('10000000-0000-4000-8000-0000000cd004', '40000000-0000-4000-8000-0000000cd004', 'Applied', 'applied', 0);
insert into public.recruiting_job_postings (id, organization_id, job_id, slug, title, description, published, published_at) values
  ('41000000-0000-4000-8000-0000000cd001', '10000000-0000-4000-8000-0000000cd001', '40000000-0000-4000-8000-0000000cd001',
   'publica', 'Pública', 'Detalle', true, now()),
  ('41000000-0000-4000-8000-0000000cd004', '10000000-0000-4000-8000-0000000cd004', '40000000-0000-4000-8000-0000000cd004',
   'publica', 'Pública', 'Detalle', true, now());
insert into private.recruiting_public_forms (posting_id, questions_version, privacy_version, privacy_notice) values
  ('41000000-0000-4000-8000-0000000cd001', 1, 1, 'Synthetic privacy notice'),
  ('41000000-0000-4000-8000-0000000cd004', 1, 1, 'Synthetic privacy notice');

-- One address reaching its own cap never pauses the company.
select is(
  (select array_agg(public.recruiting_capture_public_application_with_mail('ats-deferred-address', 'publica',
     gen_random_uuid(), lpad(to_hex(g), 64, 'd'), 'Ada', 'Uno', 'same@qa.huma-test.ar', 1, 1, true, '{}',
     lpad(to_hex(g), 22, 'd')) ->> 'status' order by g)
   from generate_series(1, 6) g),
  array['check_email', 'check_email', 'check_email', 'check_email', 'check_email', 'rate_limited'],
  'the sixth mail to one address is refused');
select is((select public_apply_paused_until from private.recruiting_settings
  where organization_id = '10000000-0000-4000-8000-0000000cd004'), null, 'the address cap does not pause the company');

-- The daily company cap pauses until 00:00 UTC (when the cap resets), once per UTC day.
-- (Called by the server with the service role: no signed-in member of this company.)
-- Between 00:00 and 01:00 UTC every mail of the day is also inside the rolling hour, so the
-- rolling threshold (checked first) would trip instead. This block is about the daily cap only:
-- lift the rolling threshold for it (inside this rolled-back transaction) and put it back after.
create or replace function private.recruiting_apply_abuse_policy()
returns table (window_seconds integer, threshold integer, pause_seconds integer)
language sql immutable set search_path = ''
as $$ select 3600, 1000000, 6 * 3600 $$;
set local request.jwt.claims = '{"role":"service_role"}';
insert into public.email_outbox (organization_id, kind, recipient_type, to_address, status, sent_at, idempotency_key, created_at)
select '10000000-0000-4000-8000-0000000cd004', 'recruiting_apply_verification', 'invitee',
  'cap' || g || '@qa.huma-test.ar', 'sent', now(), 'ats-deferred-cap-' || g,
  date_trunc('day', now() at time zone 'utc') at time zone 'utc'
from generate_series(1, 300) g;
select is(public.recruiting_capture_public_application_with_mail('ats-deferred-address', 'publica',
  gen_random_uuid(), repeat('c', 64), 'Cora', 'Dos', 'cora@qa.huma-test.ar', 1, 1, true, '{}', repeat('c', 22)) ->> 'status',
  'rate_limited', 'the daily company cap refuses');
select is((select (public_apply_paused_until, public_apply_pause_reason) from private.recruiting_settings
  where organization_id = '10000000-0000-4000-8000-0000000cd004'),
  (date_trunc('day', now() at time zone 'utc') at time zone 'utc' + interval '1 day', 'daily_cap'::text),
  'and pauses until 00:00 UTC, not into the next day');
select is((select metadata ->> 'reason' from public.audit_log
  where organization_id = '10000000-0000-4000-8000-0000000cd004' and action = 'recruiting.public_apply.paused'),
  'daily_cap', 'with its reason audited');
update private.recruiting_settings set public_apply_paused_until = now() - interval '1 second'
  where organization_id = '10000000-0000-4000-8000-0000000cd004';
select is(public.recruiting_capture_public_application_with_mail('ats-deferred-address', 'publica',
  gen_random_uuid(), repeat('b', 64), 'Beto', 'Dos', 'beto@qa.huma-test.ar', 1, 1, true, '{}', repeat('b', 22)) ->> 'status',
  'rate_limited', 'if that pause ends early the cap still refuses');
select is((select public_apply_paused_until < now() from private.recruiting_settings
  where organization_id = '10000000-0000-4000-8000-0000000cd004'), true, 'without pausing again');
select is((select count(*) from public.audit_log
  where organization_id = '10000000-0000-4000-8000-0000000cd004' and action = 'recruiting.public_apply.paused'),
  1::bigint, 'nor auditing (or alerting) twice the same day');
-- Back to the real policy (same body as 20270125000100_ats_deferred.sql) for the rolling block.
create or replace function private.recruiting_apply_abuse_policy()
returns table (window_seconds integer, threshold integer, pause_seconds integer)
language sql immutable set search_path = ''
as $$ select 3600, 150, 6 * 3600 $$;
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cd002","role":"authenticated"}';

-- Many senders: the rolling threshold (150 an hour) trips the pause.
insert into public.email_outbox (organization_id, kind, recipient_type, to_address, status, sent_at, idempotency_key, created_at)
select '10000000-0000-4000-8000-0000000cd001', 'recruiting_apply_verification', 'invitee',
  'flood' || g || '@qa.huma-test.ar', 'sent', now(), 'ats-deferred-flood-' || g, now() - interval '10 minutes'
from generate_series(1, 150) g;
select is(public.recruiting_capture_public_application_with_mail('ats-deferred', 'publica', gen_random_uuid(),
  repeat('e', 64), 'Eva', 'Tres', 'eva@qa.huma-test.ar', 1, 1, true, '{}', repeat('e', 22)),
  '{"status":"rate_limited","retryAfter":60}'::jsonb, 'the capture past the threshold looks like any rate limit');
select ok((select public_apply_paused_until > now() + interval '5 hours' from private.recruiting_settings
  where organization_id = '10000000-0000-4000-8000-0000000cd001'), 'and pauses public applications for hours');
select is((select metadata ->> 'reason' from public.audit_log
  where organization_id = '10000000-0000-4000-8000-0000000cd001' and action = 'recruiting.public_apply.paused'),
  'rolling', 'the pause is audited with its reason');
select is((select module::text from public.org_notifications
  where organization_id = '10000000-0000-4000-8000-0000000cd001' and kind = 'recruiting_apply_paused'),
  'admin', 'owners and admins get an in-app notification');
select is((select to_address::text from public.email_outbox
  where organization_id = '10000000-0000-4000-8000-0000000cd001' and kind = 'recruiting_apply_paused'),
  'deferred-owner@qa.huma-test.ar', 'and a mail (members are not alerted)');
select is((select count(*) from private.recruiting_public_captures
  where organization_id = '10000000-0000-4000-8000-0000000cd001'), 0::bigint, 'the refused capture is not kept');
select is(public.recruiting_capture_public_application_with_mail('ats-deferred', 'publica', gen_random_uuid(),
  repeat('f', 64), 'Flor', 'Cuatro', 'flor@qa.huma-test.ar', 1, 1, true, '{}', repeat('f', 22)) ->> 'status',
  'rate_limited', 'while paused every capture is refused');
select is((select count(*) from public.audit_log
  where organization_id = '10000000-0000-4000-8000-0000000cd001' and action = 'recruiting.public_apply.paused'),
  1::bigint, 'without tripping (or alerting) again');

-- Owners resume it; earlier mails no longer count toward the threshold.
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cd002","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_resume_public_apply('10000000-0000-4000-8000-0000000cd001')$$,
  '42501', null, 'a recruiter cannot resume public applications');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cd001","role":"authenticated"}';
select is(public.recruiting_settings_view('10000000-0000-4000-8000-0000000cd001') ->> 'publicApplyPausedUntil' is not null,
  true, 'the settings show the pause');
select is(public.recruiting_settings_view('10000000-0000-4000-8000-0000000cd001') ->> 'publicApplyPauseReason',
  'rolling', 'and its reason');
select is(public.recruiting_resume_public_apply('10000000-0000-4000-8000-0000000cd001') -> 'publicApplyPausedUntil',
  'null'::jsonb, 'the owner resumes them');
reset role;
select is((select count(*) from public.audit_log
  where organization_id = '10000000-0000-4000-8000-0000000cd001' and action = 'recruiting.public_apply.resumed'),
  1::bigint, 'the resume is audited');
select is(public.recruiting_capture_public_application_with_mail('ats-deferred', 'publica', gen_random_uuid(),
  repeat('9', 64), 'Gala', 'Cinco', 'gala@qa.huma-test.ar', 1, 1, true, '{}', repeat('g', 22)) ->> 'status',
  'check_email', 'after the resume applications flow again');

-- After a resume the daily cap still refuses, but it does not pause or alert again that day.
insert into public.email_outbox (organization_id, kind, recipient_type, to_address, status, sent_at, idempotency_key, created_at)
select '10000000-0000-4000-8000-0000000cd001', 'recruiting_apply_verification', 'invitee',
  'day' || g || '@qa.huma-test.ar', 'sent', now(), 'ats-deferred-day-' || g,
  date_trunc('day', now() at time zone 'utc') at time zone 'utc'
from generate_series(1, 300) g;
select is(public.recruiting_capture_public_application_with_mail('ats-deferred', 'publica', gen_random_uuid(),
  repeat('8', 64), 'Hugo', 'Seis', 'hugo@qa.huma-test.ar', 1, 1, true, '{}', repeat('h', 22)) ->> 'status',
  'rate_limited', 'the daily cap still refuses after the resume');
select is((select public_apply_paused_until from private.recruiting_settings
  where organization_id = '10000000-0000-4000-8000-0000000cd001'), null, 'without a new pause');
select is((select count(*) from public.email_outbox
  where organization_id = '10000000-0000-4000-8000-0000000cd001' and kind = 'recruiting_apply_paused'),
  1::bigint, 'nor a new alert');

select * from finish();
rollback;

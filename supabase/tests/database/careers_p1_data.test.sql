-- Careers redesign P1 data model: posting facts (P1.1), Requisitos and Beneficios (P1.4), salary
-- published only on request (P1.5) and contact fields per form (P1.6), from the editor to the
-- public listing, the API representation, the capture, the intake, the access export and deletion.
begin;
create extension if not exists pgtap with schema extensions;
select plan(63);

insert into public.organizations (id, name, slug) values
  ('10000000-0000-4000-8000-0000000cb001', 'Careers P1 QA', 'careers-p1'),
  ('10000000-0000-4000-8000-0000000cb002', 'Careers P1 Off', 'careers-p1-off');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000cb001', 'p1-owner@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000cb002', 'p1-viewer@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000cb001', '10000000-0000-4000-8000-0000000cb001',
   '20000000-0000-4000-8000-0000000cb001', 'owner'),
  ('30000000-0000-4000-8000-0000000cb002', '10000000-0000-4000-8000-0000000cb001',
   '20000000-0000-4000-8000-0000000cb002', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000cb002', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled) values
  ('10000000-0000-4000-8000-0000000cb001', true, true, true),
  ('10000000-0000-4000-8000-0000000cb002', true, false, false);
insert into public.locations (id, organization_id, country, city) values
  ('82000000-0000-4000-8000-0000000cb001', '10000000-0000-4000-8000-0000000cb001', 'Argentina', 'Rosario');
insert into public.recruiting_jobs (id, organization_id, title, status, location_id) values
  ('40000000-0000-4000-8000-0000000cb001', '10000000-0000-4000-8000-0000000cb001', 'Analista', 'open',
   '82000000-0000-4000-8000-0000000cb001'),
  ('40000000-0000-4000-8000-0000000cb002', '10000000-0000-4000-8000-0000000cb001', 'Sin aviso', 'open', null),
  ('40000000-0000-4000-8000-0000000cb003', '10000000-0000-4000-8000-0000000cb002', 'Apagada', 'open', null);
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access) values
  ('10000000-0000-4000-8000-0000000cb001', '40000000-0000-4000-8000-0000000cb001',
   '20000000-0000-4000-8000-0000000cb002', 'hiring_manager', 'view');
insert into public.recruiting_stages (organization_id, job_id, name, type, position) values
  ('10000000-0000-4000-8000-0000000cb001', '40000000-0000-4000-8000-0000000cb001', 'Recibida', 'applied', 0);
insert into public.recruiting_job_postings (id, organization_id, job_id, slug, title, description, published,
  published_at, work_mode, salary_min, salary_currency, salary_period, salary_published) values
  ('41000000-0000-4000-8000-0000000cb003', '10000000-0000-4000-8000-0000000cb002', '40000000-0000-4000-8000-0000000cb003',
   'apagada', 'Apagada', 'Texto', true, now() - interval '1 day', 'remote', 100, 'ARS', 'month', true);

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cb001","role":"authenticated"}';
set local role authenticated;

-- Editor (P1.1, P1.4, P1.5) ------------------------------------------------------------------
select is(to_regprocedure('public.recruiting_save_job_posting(uuid,uuid,integer,text,text,text,boolean,timestamptz)'),
  null, 'the eight-argument command is gone (no overload)');
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', 0, 'analista', 'Analista', 'Texto', true, null, 'office')$$,
  '22023', 'invalid', 'an unknown work mode is refused');
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', 0, 'analista', 'Analista', 'Texto', true, null,
  p_salary_min => 500, p_salary_max => 400, p_salary_currency => 'ARS', p_salary_period => 'month')$$,
  '22023', 'invalid', 'a range whose top is below its bottom is refused');
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', 0, 'analista', 'Analista', 'Texto', true, null,
  p_salary_min => 500)$$, '22023', 'invalid', 'an amount without currency and period is refused');
select throws_ok($$select public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', 0, 'analista', 'Analista', 'Texto', true, null,
  p_salary_published => true)$$, '22023', 'invalid', 'publishing a salary needs one');
select is((public.recruiting_save_job_posting('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', 0, 'analista', 'Analista', 'Texto', true, null,
  'hybrid', 'full_time', 'semi_senior', '  - SQL
  - Excel  ', '', 900000, 1200000, 'ARS', 'month', false)).version, 1, 'the editor saves facts, sections and salary');
reset role;
select is((select array[work_mode, employment_type, seniority, requirements, coalesce(benefits, '(null)'),
    salary_min::text, salary_max::text, salary_currency, salary_period, salary_published::text]
  from public.recruiting_job_postings where job_id = '40000000-0000-4000-8000-0000000cb001'),
  array['hybrid', 'full_time', 'semi_senior', '- SQL
  - Excel', '(null)', '900000.00', '1200000.00', 'ARS', 'month', 'false'],
  'trimmed sections, empty Beneficios is null, salary not published by default');
select is((select metadata from public.audit_log where organization_id = '10000000-0000-4000-8000-0000000cb001'
    and action = 'recruiting.posting.saved' order by id desc limit 1) - 'closesAt',
  '{"published":true,"version":1,"workMode":"hybrid","employmentType":"full_time","seniority":"semi_senior","hasSalary":true,"salaryPublished":false}'::jsonb,
  'the audit says which facts are set, without amounts');
select throws_ok($$insert into public.recruiting_job_postings (organization_id, job_id, slug, title, description,
  salary_max) values ('10000000-0000-4000-8000-0000000cb001', '40000000-0000-4000-8000-0000000cb002', 'x', 'x', 'x', 10)$$,
  '23514', null, 'the table refuses a salary without its parts');

-- An unpublished salary is for who can edit the posting, not for the whole team ----------------
select ok(not has_column_privilege('authenticated', 'public.recruiting_job_postings', 'salary_min', 'SELECT')
  and not has_column_privilege('authenticated', 'public.recruiting_job_postings', 'salary_max', 'SELECT')
  and not has_column_privilege('authenticated', 'public.recruiting_job_postings', 'salary_currency', 'SELECT')
  and not has_column_privilege('authenticated', 'public.recruiting_job_postings', 'salary_period', 'SELECT')
  and not has_column_privilege('authenticated', 'public.recruiting_job_postings', 'salary_published', 'SELECT')
  and has_column_privilege('authenticated', 'public.recruiting_job_postings', 'benefits', 'SELECT'),
  'the team reads the posting columns except the salary');
set local role authenticated;
select is((select salary_min::text from public.recruiting_job_posting_for_edit('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001')), '900000.00', 'the editor reads the salary through the edit read');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cb002","role":"authenticated"}';
select is((select title from public.recruiting_job_postings where job_id = '40000000-0000-4000-8000-0000000cb001'),
  'Analista', 'a view-only team member still reads the posting');
select throws_ok($$select salary_min from public.recruiting_job_postings$$, '42501', null,
  'but not its salary columns');
select throws_ok($$select * from public.recruiting_job_posting_for_edit('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001')$$, '42501', null, 'and the edit read refuses them');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000cb001","role":"authenticated"}';
reset role;
select ok(not has_function_privilege('anon', 'public.recruiting_job_posting_for_edit(uuid,uuid)', 'EXECUTE'),
  'anon cannot call the edit read');

-- Public listing ------------------------------------------------------------------------------
set local role service_role;
select is((select array[work_mode, employment_type, seniority] from public.recruiting_public_postings('careers-p1')),
  array['hybrid', 'full_time', 'semi_senior'], 'cards get the facts');
select is((select array[requirements, benefits, salary_min::text, salary_currency]
  from public.recruiting_public_postings('careers-p1')), array[null, null, null, null]::text[],
  'the list carries no sections and no salary');
select is((select requirements from public.recruiting_public_postings('careers-p1', 'analista')), '- SQL
  - Excel', 'the posting gets Requisitos');
select is((select array[salary_min::text, salary_max::text, salary_currency, salary_period]
  from public.recruiting_public_postings('careers-p1', 'analista')), array[null, null, null, null]::text[],
  'an unpublished salary is absent from the posting');
reset role;
update public.recruiting_job_postings set salary_published = true where job_id = '40000000-0000-4000-8000-0000000cb001';
set local role service_role;
select is((select array[salary_min::text, salary_max::text, salary_currency, salary_period]
  from public.recruiting_public_postings('careers-p1', 'analista')), array['900000.00', '1200000.00', 'ARS', 'month'],
  'a published salary shows on the posting');
select is((select salary_min from public.recruiting_public_postings('careers-p1')), null,
  'but still not on the list');
select is((select count(*)::integer from public.recruiting_public_postings('careers-p1-off', 'apagada')), 0,
  'a disabled portal shows nothing, salary included');
select is((select count(*)::integer from public.recruiting_public_postings('careers-p1-nobody', 'apagada')), 0,
  'the same as an unknown company');
reset role;
update public.recruiting_job_postings set published = false where job_id = '40000000-0000-4000-8000-0000000cb001';
set local role service_role;
select is((select count(*)::integer from public.recruiting_public_postings('careers-p1', 'analista')), 0,
  'an unpublished posting leaks no facts');
reset role;
update public.recruiting_job_postings set published = true where job_id = '40000000-0000-4000-8000-0000000cb001';
select ok(not has_function_privilege('anon', 'public.recruiting_public_postings(text,text)', 'EXECUTE')
  and not has_function_privilege('authenticated', 'public.recruiting_public_postings(text,text)', 'EXECUTE'),
  'the listing stays server-only');

-- API v1 representation -----------------------------------------------------------------------
select is((select private.recruiting_api_job_json(j) - array['id', 'created_at', 'updated_at', 'version']
  from public.recruiting_jobs j where j.id = '40000000-0000-4000-8000-0000000cb001')
  - array['title', 'description', 'status', 'capacity', 'department', 'location'],
  '{"work_mode":"hybrid","employment_type":"full_time","seniority":"semi_senior"}'::jsonb,
  'API v1 jobs carry the facts and never the salary');
select is((select private.recruiting_api_job_json(j) -> 'work_mode' from public.recruiting_jobs j
  where j.id = '40000000-0000-4000-8000-0000000cb002'), 'null'::jsonb, 'null without a posting');

-- Contact fields of the form (P1.6) -----------------------------------------------------------
set local role authenticated;
select throws_ok($$select public.recruiting_save_public_form('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', 0, 0, '[]', 'Aviso', '{"dni":"optional"}')$$,
  '22023', 'invalid', 'unknown contact fields are refused');
select throws_ok($$select public.recruiting_save_public_form('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', 0, 0, '[]', 'Aviso', '{"phone":"hidden"}')$$,
  '22023', 'invalid', 'hidden is said by leaving the field out');
select is(public.recruiting_save_public_form('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', 0, 0, '[]', 'Aviso') -> 'contactFields',
  '{}'::jsonb, 'a form without contact fields');
select is(public.recruiting_save_public_form('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', 1, 1, '[]', 'Aviso',
  '{"phone":"required","linkedin":"optional","portfolio":"optional"}') -> 'questionsVersion',
  '2'::jsonb, 'changing only the contact fields moves the questions version');
reset role;
select is((select contact_fields from private.recruiting_public_form_versions
  where posting_id = (select id from public.recruiting_job_postings where job_id = '40000000-0000-4000-8000-0000000cb001')
    and questions_version = 2),
  '{"phone":"required","linkedin":"optional","portfolio":"optional"}'::jsonb, 'and is kept in the version snapshot');
select is((select contact_fields from private.recruiting_public_form_versions
  where posting_id = (select id from public.recruiting_job_postings where job_id = '40000000-0000-4000-8000-0000000cb001')
    and questions_version = 1), '{}'::jsonb, 'the previous version keeps its own');
set local role service_role;
select is(public.recruiting_public_apply_definition('careers-p1', 'analista') -> 'contactFields',
  '{"phone":"required","linkedin":"optional","portfolio":"optional"}'::jsonb, 'the public form gets them');

-- Capture --------------------------------------------------------------------------------------
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  1, 1, true, '{}', repeat('a', 22), null, '{"phone":"+54 3415550000"}') ->> 'status',
  'form_changed', 'an old form version answers form_changed');
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22)), '{"status":"invalid","fields":{"phone":"required"}}'::jsonb,
  'a required phone is a field error');
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22), null, '{"phone":"   "}'), '{"status":"invalid","fields":{"phone":"required"}}'::jsonb,
  'blank is missing');
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22), null,
  '{"phone":"3415550000","linkedin":"http://linkedin.com/in/ada","portfolio":"https://user:pw@ada.example.com"}'),
  '{"status":"invalid","fields":{"phone":"invalid","linkedin":"invalid","portfolio":"invalid"}}'::jsonb,
  'phone without prefix, http and user info are refused');
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22), null,
  '{"phone":"+54 3415550000","linkedin":"https://evil.example.com/linkedin.com","portfolio":"https://ada.example.com/a b"}'),
  '{"status":"invalid","fields":{"linkedin":"invalid","portfolio":"invalid"}}'::jsonb,
  'LinkedIn must be linkedin.com and URLs carry no spaces');
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22), null,
  jsonb_build_object('phone', '+54 3415550000', 'linkedin', E'https://www.linkedin.com/in/ada\u200b',
    'portfolio', E'https://evil.example/\u202emoc.nideknil')),
  '{"status":"invalid","fields":{"linkedin":"invalid","portfolio":"invalid"}}'::jsonb,
  'invisible format characters (U+200B, U+202E) are refused after the host');
reset role;
select ok(private.recruiting_contact_value_valid('portfolio', 'https://ada.example.com/dise%C3%B1o?q=1#x')
  and private.recruiting_contact_value_valid('phone', '+33 612345678')
  and private.recruiting_contact_value_valid('phone', '+351 912345678'),
  'percent-encoded paths and prefixes outside the form list are valid');
set local role service_role;
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22), null, '{"phone":"+54 3415550000","fax":"1"}'),
  '{"status":"invalid"}'::jsonb, 'an unknown contact key is refused like an unknown answer');
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22), null, '{"phone":12}'),
  '{"status":"invalid"}'::jsonb, 'a value that is not text is refused');
reset role;
select is((select count(*)::integer from private.recruiting_public_captures
  where request_id = '50000000-0000-4000-8000-0000000cb001'), 0, 'nothing is stored before a valid attempt');
set local role service_role;
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22), 'linkedin',
  '{"phone":" +54 3415550000 ","linkedin":"https://www.linkedin.com/in/ada-sintetica","portfolio":""}'),
  '{"status":"check_email"}'::jsonb, 'a valid application with contact values');
reset role;
select is((select contact from private.recruiting_public_captures where request_id = '50000000-0000-4000-8000-0000000cb001'),
  '{"phone":"+54 3415550000","linkedin":"https://www.linkedin.com/in/ada-sintetica"}'::jsonb,
  'the capture keeps trimmed, non-empty values');
set local role service_role;
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22), null, '{"phone":"+54 3415550001"}'),
  '{"status":"request_conflict"}'::jsonb, 'a retry with another phone is a different request');
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb001', repeat('a', 64), 'Ada', 'Sintética', 'ada@example.invalid',
  2, 1, true, '{}', repeat('a', 22), null,
  '{"phone":"+54 3415550000","linkedin":"https://www.linkedin.com/in/ada-sintetica"}'),
  '{"status":"check_email"}'::jsonb, 'the same values are the same request');
select is(public.recruiting_confirm_public_application(repeat('a', 64)) ->> 'status', 'confirmed', 'confirming');
reset role;
select is((select contact from private.recruiting_public_captures where request_id = '50000000-0000-4000-8000-0000000cb001'),
  null, 'the values leave the capture on confirmation');
select is((select i.contact from private.recruiting_public_application_intake i
  join public.recruiting_applications a on a.id = i.application_id
  join public.recruiting_candidates c on c.id = a.candidate_id where c.email = 'ada@example.invalid'),
  '{"phone":"+54 3415550000","linkedin":"https://www.linkedin.com/in/ada-sintetica"}'::jsonb,
  'and are kept with the intake');
select ok(not exists (select 1 from public.audit_log
  where organization_id = '10000000-0000-4000-8000-0000000cb001' and metadata::text like '%3415550000%'),
  'the audit never holds the phone');

-- A second person without contact values: the optional ones may be left out.
set local role service_role;
select is(public.recruiting_capture_public_application_with_mail('careers-p1', 'analista',
  '50000000-0000-4000-8000-0000000cb002', repeat('b', 64), 'Bea', 'Sintética', 'bea@example.invalid',
  2, 1, true, '{}', repeat('b', 22), null, '{"phone":"+1 2025550000"}'),
  '{"status":"check_email"}'::jsonb, 'only the required field is needed');
reset role;

-- Team view, export and deletion ---------------------------------------------------------------
set local role authenticated;
select is(public.recruiting_application_intake('10000000-0000-4000-8000-0000000cb001',
  '40000000-0000-4000-8000-0000000cb001', (select a.id from public.recruiting_applications a
    join public.recruiting_candidates c on c.id = a.candidate_id where c.email = 'ada@example.invalid')) -> 'contact',
  '{"phone":"+54 3415550000","linkedin":"https://www.linkedin.com/in/ada-sintetica"}'::jsonb,
  'the team sees the contact values with the answers');
select is(public.recruiting_subject_export('10000000-0000-4000-8000-0000000cb001', 'ada@example.invalid')
    #> '{candidates,0,applications,0,contact}',
  '{"phone":"+54 3415550000","linkedin":"https://www.linkedin.com/in/ada-sintetica"}'::jsonb,
  'the access export includes them');
select is(public.recruiting_subject_export('10000000-0000-4000-8000-0000000cb001', 'bea@example.invalid')
    -> 'pendingPublicApplications', '1'::jsonb, 'an unconfirmed application is counted');
select is(public.recruiting_subject_delete('10000000-0000-4000-8000-0000000cb001', 'ada@example.invalid') -> 'candidates',
  '1'::jsonb, 'deleting the person');
select is(public.recruiting_subject_delete('10000000-0000-4000-8000-0000000cb001', 'bea@example.invalid') -> 'pendingApplications',
  '1'::jsonb, 'deleting the unconfirmed one');
reset role;
select ok(not exists (select 1 from private.recruiting_public_application_intake i
  where i.organization_id = '10000000-0000-4000-8000-0000000cb001' and i.contact is not null),
  'no intake keeps contact values after deletion');
select ok(not exists (select 1 from private.recruiting_public_captures c
  where c.organization_id = '10000000-0000-4000-8000-0000000cb001' and c.contact is not null),
  'nor does any capture');

-- Privileges -----------------------------------------------------------------------------------
select ok(not has_function_privilege('anon',
  'public.recruiting_capture_public_application(text,text,uuid,text,text,text,text,integer,integer,boolean,jsonb,jsonb)', 'EXECUTE')
  and not has_function_privilege('authenticated',
  'public.recruiting_capture_public_application(text,text,uuid,text,text,text,text,integer,integer,boolean,jsonb,jsonb)', 'EXECUTE'),
  'the capture with contact stays server-only');
select is((select count(*)::integer from pg_proc where pronamespace = 'public'::regnamespace and proname in
  ('recruiting_capture_public_application', 'recruiting_capture_public_application_with_mail',
   'recruiting_save_public_form', 'recruiting_save_job_posting')), 4, 'no overload is left behind');
select ok(not has_function_privilege('anon',
  'public.recruiting_save_public_form(uuid,uuid,integer,integer,jsonb,text,jsonb)', 'EXECUTE'),
  'the form editor is not anonymous');

select * from finish();
rollback;

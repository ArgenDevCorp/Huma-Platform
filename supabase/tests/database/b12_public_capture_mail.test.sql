begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into public.organizations (id,name,slug) values
('10000000-0000-4000-8000-0000000b2100','Capture QA','capture-mail-qa');
insert into private.recruiting_settings (organization_id,enabled,public_careers_enabled,public_apply_enabled) values
('10000000-0000-4000-8000-0000000b2100',true,true,false);
insert into public.recruiting_jobs (id,organization_id,title,status) values
('40000000-0000-4000-8000-0000000b2100','10000000-0000-4000-8000-0000000b2100','Captured Job','open');
insert into public.recruiting_stages (organization_id,job_id,name,type,position) values
('10000000-0000-4000-8000-0000000b2100','40000000-0000-4000-8000-0000000b2100','Applied','applied',0);
insert into public.recruiting_job_postings (id,organization_id,job_id,slug,title,description,published,published_at) values
('41000000-0000-4000-8000-0000000b2100','10000000-0000-4000-8000-0000000b2100','40000000-0000-4000-8000-0000000b2100','captured-job','Open Posting','Fictitious detail',true,now());
insert into private.recruiting_public_forms (posting_id,questions_version,privacy_version,privacy_notice) values
('41000000-0000-4000-8000-0000000b2100',1,1,'Synthetic privacy notice');

select is(public.recruiting_capture_public_application_with_mail('capture-mail-qa','captured-job',
  '50000000-0000-4000-8000-0000000b2100',repeat('a',64),'Ada','Synthetic','ada@example.invalid',1,1,true,'{}',repeat('a',22)),
  '{"status":"job_closed"}'::jsonb,'apply mail stays off before enablement');
update private.recruiting_settings set public_apply_enabled=true where organization_id='10000000-0000-4000-8000-0000000b2100';
select is(public.recruiting_capture_public_application_with_mail('capture-mail-qa','captured-job',
  '50000000-0000-4000-8000-0000000b2100',repeat('a',64),'Ada','Synthetic','ada@example.invalid',1,1,true,'{}',repeat('a',22)),
  '{"status":"check_email"}'::jsonb,'capture and enqueue commit together without exposing IDs');
select is(public.recruiting_capture_public_application_with_mail('capture-mail-qa','captured-job',
  '50000000-0000-4000-8000-0000000b2100',repeat('b',64),'Ada','Synthetic','ada@example.invalid',1,1,true,'{}',repeat('b',22)),
  '{"status":"check_email"}'::jsonb,'equivalent retries can use newly generated key material');
select is((select count(*) from public.email_outbox where organization_id='10000000-0000-4000-8000-0000000b2100'),
  1::bigint,'only one outbox row is created for the capture');
select set_config('test.mail_outbox', (select id::text from public.email_outbox
  where organization_id='10000000-0000-4000-8000-0000000b2100'), true);
select is(public.email_recruiting_apply_verification_context(current_setting('test.mail_outbox')::uuid)
  -> 'link' ->> 'nonce',repeat('a',22),'worker resolves only original nonce');
select ok(not has_function_privilege('anon','public.email_recruiting_apply_verification_context(uuid)','EXECUTE')
  and not has_function_privilege('authenticated','public.email_recruiting_apply_verification_context(uuid)','EXECUTE'),
  'worker nonce context is restricted to the service');
update private.recruiting_public_captures set token_issued_at = now() - interval '2 minutes'
  where organization_id='10000000-0000-4000-8000-0000000b2100';
select is(public.recruiting_rotate_public_application_token_with_mail(repeat('a',64),repeat('c',64),repeat('c',22)),
  '{"status":"check_email"}'::jsonb,'rotation queues mail without exposing the email');
select is(public.email_recruiting_apply_verification_context(current_setting('test.mail_outbox')::uuid)
  -> 'params' ->> 'superseded','true','old queued message is superseded');
select is((select count(*) from public.email_outbox where organization_id='10000000-0000-4000-8000-0000000b2100'),
  2::bigint,'one outbox row for each token revision');
select is(public.recruiting_confirm_public_application(repeat('c',64))->>'status',
  'confirmed','rotated hash still confirms the capture');
select * from finish();
rollback;

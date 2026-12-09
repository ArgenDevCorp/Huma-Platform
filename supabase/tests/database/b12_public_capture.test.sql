begin;
create extension if not exists pgtap with schema extensions;
select plan(12);

insert into public.organizations (id,name,slug) values
('10000000-0000-4000-8000-0000000b1610','Capture QA','capture-qa');
insert into private.recruiting_settings (organization_id,enabled,public_careers_enabled,public_apply_enabled) values
('10000000-0000-4000-8000-0000000b1610',true,true,false);
insert into public.recruiting_jobs (id,organization_id,title,status) values
('40000000-0000-4000-8000-0000000b1610','10000000-0000-4000-8000-0000000b1610','Captured Job','open');
insert into public.recruiting_stages (organization_id,job_id,name,type,position) values
('10000000-0000-4000-8000-0000000b1610','40000000-0000-4000-8000-0000000b1610','Applied','applied',0);
insert into public.recruiting_job_postings (id,organization_id,job_id,slug,title,description,published,published_at) values
('41000000-0000-4000-8000-0000000b1610','10000000-0000-4000-8000-0000000b1610','40000000-0000-4000-8000-0000000b1610','captured-job','Open Posting','Fictitious detail',true,now());
insert into private.recruiting_public_forms (posting_id,questions_version,privacy_version,privacy_notice) values
('41000000-0000-4000-8000-0000000b1610',1,1,'Synthetic privacy notice');

select ok(not has_function_privilege('anon','public.recruiting_confirm_public_application(text)','EXECUTE'), 'only service can confirm');
select is(public.recruiting_public_apply_definition('capture-qa','captured-job'),null::jsonb,'apply is closed by default');
update private.recruiting_settings set public_apply_enabled=true where organization_id='10000000-0000-4000-8000-0000000b1610';
select is(public.recruiting_public_apply_definition('capture-qa','captured-job')->>'privacyVersion','1','approved privacy version');
select is(public.recruiting_capture_public_application('capture-qa','captured-job','50000000-0000-4000-8000-0000000b1610',repeat('a',64),'Ada','Synthetic','ada-capture@example.com',2,1,true,'{}')->>'status','form_changed','stale question version rejected');
select is(public.recruiting_capture_public_application('capture-qa','captured-job','50000000-0000-4000-8000-0000000b1610',repeat('a',64),'Ada','Synthetic','ada-capture@example.com',1,1,true,'{}')->>'status','check_email','capture accepted');
select is((select count(*)::integer from public.recruiting_candidates where email='ada-capture@example.com'),0,'capture does not create a candidate');
select is(public.recruiting_inspect_public_application(repeat('a',64))->>'status','ready','read prepares confirmation');
select is((select count(*)::integer from public.recruiting_applications where job_id='40000000-0000-4000-8000-0000000b1610'),0,'read does not create an application');
select is(public.recruiting_capture_public_application('capture-qa','captured-job','50000000-0000-4000-8000-0000000b1610',repeat('a',64),'Changed','Synthetic','ada-capture@example.com',1,1,true,'{}')->>'status','request_conflict','idempotency detects changed content');
select is(public.recruiting_confirm_public_application(repeat('a',64))->>'status','confirmed','verified capture creates application');
select is(public.recruiting_confirm_public_application(repeat('a',64))->>'status','confirmed','repeated confirmation returns receipt');
select is((select count(*)::integer from public.recruiting_applications where job_id='40000000-0000-4000-8000-0000000b1610'),1,'one application after retries');

select * from finish();
rollback;

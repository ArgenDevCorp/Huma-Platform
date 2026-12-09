begin;
create extension if not exists pgtap with schema extensions;
select plan(8);

insert into public.organizations (id, name, slug)
values ('10000000-0000-4000-8000-0000000b1601', 'Synthetic scheduling', 'n16-interview');
insert into private.recruiting_settings (organization_id, enabled)
values ('10000000-0000-4000-8000-0000000b1601', true);
insert into public.recruiting_jobs (id, organization_id, title, status)
values ('20000000-0000-4000-8000-0000000b1601', '10000000-0000-4000-8000-0000000b1601', 'Synthetic vacancy', 'open');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position)
values ('30000000-0000-4000-8000-0000000b1601', '10000000-0000-4000-8000-0000000b1601',
  '20000000-0000-4000-8000-0000000b1601', 'Applied', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email)
values ('40000000-0000-4000-8000-0000000b1601', '10000000-0000-4000-8000-0000000b1601',
  'Synthetic', 'Candidate', 'candidate@example.invalid');
insert into public.recruiting_applications (id, organization_id, job_id, stage_id, candidate_id)
values ('50000000-0000-4000-8000-0000000b1601', '10000000-0000-4000-8000-0000000b1601',
  '20000000-0000-4000-8000-0000000b1601', '30000000-0000-4000-8000-0000000b1601',
  '40000000-0000-4000-8000-0000000b1601');

insert into public.recruiting_interviews (id, organization_id, job_id, application_id, starts_at, duration_minutes, timezone)
values ('60000000-0000-4000-8000-0000000b1600', '10000000-0000-4000-8000-0000000b1601',
  '20000000-0000-4000-8000-0000000b1601', '50000000-0000-4000-8000-0000000b1601', '2030-01-10 12:00Z', 30, 'UTC');
select is((select count(*) from public.email_outbox where organization_id = '10000000-0000-4000-8000-0000000b1601'),
  0::bigint, 'scheduling remains local until explicit opt-in');

insert into private.recruiting_interview_mail_settings (organization_id, organizer_email)
values ('10000000-0000-4000-8000-0000000b1601', 'no-reply@calendar.example.invalid');
insert into public.recruiting_interviews (id, organization_id, job_id, application_id, starts_at, duration_minutes, timezone)
values ('60000000-0000-4000-8000-0000000b1601', '10000000-0000-4000-8000-0000000b1601',
  '20000000-0000-4000-8000-0000000b1601', '50000000-0000-4000-8000-0000000b1601', '2030-01-10 12:00Z', 30, 'UTC');
update public.recruiting_interviews set starts_at = '2030-01-11 12:00Z', version = 2
where id = '60000000-0000-4000-8000-0000000b1601';
update public.recruiting_interviews set cancelled_at = '2030-01-11 11:00Z', version = 3
where id = '60000000-0000-4000-8000-0000000b1601';
update public.recruiting_interviews set version = 3 where id = '60000000-0000-4000-8000-0000000b1601';

select is((select array_agg(params ->> 'version' order by params ->> 'version')
  from public.email_outbox where organization_id = '10000000-0000-4000-8000-0000000b1601'),
  array['1','2','3'], 'one outbox row per appointment revision');
select is((select public.email_recruiting_interview_context(o.id) -> 'params' ->> 'superseded'
  from public.email_outbox o where o.idempotency_key = 'recruiting.interview:60000000-0000-4000-8000-0000000b1601:1:candidate'),
  'true', 'superseded revision is withheld');
select is((select public.email_recruiting_interview_context(o.id) -> 'params' -> 'revision' ->> 'id'
  from public.email_outbox o where o.idempotency_key = 'recruiting.interview:60000000-0000-4000-8000-0000000b1601:3:candidate'),
  '60000000-0000-4000-8000-0000000b1601', 'latest revision keeps its appointment ID');
select ok(not has_function_privilege('authenticated', 'public.email_recruiting_interview_context(uuid)', 'execute'),
  'ordinary callers cannot read delivery context');
select set_config('test.n16_outbox', (select id::text from public.email_outbox
  where idempotency_key = 'recruiting.interview:60000000-0000-4000-8000-0000000b1601:3:candidate'), true);
update public.email_outbox set status = 'sending' where id = current_setting('test.n16_outbox')::uuid;
select is(public.email_store_recruiting_interview_payload(current_setting('test.n16_outbox')::uuid, '{"payload":"first"}'),
  '{"payload":"first"}'::jsonb, 'first delivery materializes its payload');
select is(public.email_store_recruiting_interview_payload(current_setting('test.n16_outbox')::uuid, '{"payload":"second"}'),
  '{"payload":"first"}'::jsonb, 'attempts reuse the original payload');
update public.email_outbox set to_address = null where id = current_setting('test.n16_outbox')::uuid;
select is((select count(*) from private.recruiting_interview_mail_payloads
  where outbox_id = current_setting('test.n16_outbox')::uuid), 0::bigint,
  'purging the address also clears the rendered payload');

select * from finish();
rollback;

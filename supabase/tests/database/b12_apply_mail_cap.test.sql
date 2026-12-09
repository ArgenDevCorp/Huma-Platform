-- B12 review M1: verification mails of public applications neither consume nor depend on the
-- organization's main daily mail budget, and have their own caps. Addresses use a
-- non-reserved domain so the rows count (nothing is delivered: the test rolls back).
begin;
create extension if not exists pgtap with schema extensions;
select plan(6);

insert into public.organizations (id, name, slug) values
  ('10000000-0000-4000-8000-0000000b2200', 'Cap QA', 'capture-cap-qa');
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled)
values ('10000000-0000-4000-8000-0000000b2200', true, true, true);
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-4000-8000-0000000b2200', '10000000-0000-4000-8000-0000000b2200', 'Capped', 'open');
insert into public.recruiting_stages (organization_id, job_id, name, type, position) values
  ('10000000-0000-4000-8000-0000000b2200', '40000000-0000-4000-8000-0000000b2200', 'Applied', 'applied', 0);
insert into public.recruiting_job_postings (id, organization_id, job_id, slug, title, description, published, published_at)
values ('41000000-0000-4000-8000-0000000b2200', '10000000-0000-4000-8000-0000000b2200',
  '40000000-0000-4000-8000-0000000b2200', 'capped', 'Capped', 'Detail', true, now());
insert into private.recruiting_public_forms (posting_id, questions_version, privacy_version, privacy_notice)
values ('41000000-0000-4000-8000-0000000b2200', 1, 1, 'Synthetic privacy notice');

-- The company already used its whole main budget today.
insert into public.email_outbox (organization_id, kind, recipient_type, to_address, status, sent_at, idempotency_key)
select '10000000-0000-4000-8000-0000000b2200', 'invitation', 'invitee',
  'used' || g || '@qa.huma-test.ar', 'sent', now(), 'cap-test-main-' || g
from generate_series(1, 500) g;

select is(public.recruiting_capture_public_application_with_mail('capture-cap-qa', 'capped',
  gen_random_uuid(), repeat('a', 64), 'Ada', 'One', 'ada@qa.huma-test.ar', 1, 1, true, '{}', repeat('a', 22)),
  '{"status":"check_email"}'::jsonb, 'an exhausted main budget does not block verification mails');
select is(private.email_daily_cap('10000000-0000-4000-8000-0000000b2200'), 501,
  'verification mails do not consume the main budget');

-- Per address: five a day.
select is(
  (select array_agg(public.recruiting_capture_public_application_with_mail('capture-cap-qa', 'capped',
     gen_random_uuid(), lpad(to_hex(g), 64, 'b'), 'Ada', 'One', 'ada@qa.huma-test.ar', 1, 1, true, '{}',
     lpad(to_hex(g), 22, 'b')) ->> 'status' order by g)
   from generate_series(1, 5) g),
  array['check_email', 'check_email', 'check_email', 'check_email', 'rate_limited'],
  'the sixth mail to one address in a day is refused');

-- Per posting: one hundred a day.
select is(
  (select count(*) filter (where public.recruiting_capture_public_application_with_mail('capture-cap-qa', 'capped',
     gen_random_uuid(), lpad(to_hex(g), 64, 'c'), 'Many', 'People', 'p' || g || '@qa.huma-test.ar', 1, 1, true, '{}',
     lpad(to_hex(g), 22, 'c')) ->> 'status' = 'rate_limited')
   from generate_series(1, 100) g),
  5::bigint, 'the posting stops at one hundred verification mails a day');
select is(
  (select count(*) from public.email_outbox
   where organization_id = '10000000-0000-4000-8000-0000000b2200' and kind = 'recruiting_apply_verification'),
  100::bigint, 'exactly one hundred were queued');
select is(private.email_daily_cap('10000000-0000-4000-8000-0000000b2200'), 600,
  'and the main budget stays untouched');

select * from finish();
rollback;

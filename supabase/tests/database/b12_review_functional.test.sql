-- B12 review: L1 (no candidate disclosure across vacancies), closed vacancies leave the portal,
-- interviews are cancelled after a hire, mails carry company and vacancy.
begin;
create extension if not exists pgtap with schema extensions;
select plan(10);

insert into public.organizations (id, name, slug) values ('10000000-0000-0000-0000-0000000c0201', 'Func Co', 'b12-func');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-0000-0000-0000000c0201', 'fn-recruiter@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-0000-0000-0000000c0201', '10000000-0000-0000-0000-0000000c0201', '20000000-0000-0000-0000-0000000c0201', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-0000-0000-0000000c0201', 'recruiting', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled, public_careers_enabled, public_apply_enabled) values
  ('10000000-0000-0000-0000-0000000c0201', true, true, true);
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-0000-0000-0000000c0201', '10000000-0000-0000-0000-0000000c0201', 'Visible', 'open'),
  ('40000000-0000-0000-0000-0000000c0202', '10000000-0000-0000-0000-0000000c0201', 'Confidential', 'open');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access) values
  ('10000000-0000-0000-0000-0000000c0201', '40000000-0000-0000-0000-0000000c0201', '20000000-0000-0000-0000-0000000c0201', 'recruiter', 'edit');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-0000-0000-0000000c0201', '10000000-0000-0000-0000-0000000c0201', '40000000-0000-0000-0000-0000000c0201', 'Applied', 'applied', 0),
  ('50000000-0000-0000-0000-0000000c0202', '10000000-0000-0000-0000-0000000c0201', '40000000-0000-0000-0000-0000000c0202', 'Applied', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email) values
  ('60000000-0000-0000-0000-0000000c0201', '10000000-0000-0000-0000-0000000c0201', 'Secret', 'Person', 'secret@example.invalid');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id) values
  ('70000000-0000-0000-0000-0000000c0202', '10000000-0000-0000-0000-0000000c0201', '40000000-0000-0000-0000-0000000c0202',
   '60000000-0000-0000-0000-0000000c0201', '50000000-0000-0000-0000-0000000c0202');
insert into public.recruiting_job_postings (id, organization_id, job_id, slug, title, description, published, published_at)
values ('80000000-0000-0000-0000-0000000c0201', '10000000-0000-0000-0000-0000000c0201', '40000000-0000-0000-0000-0000000c0201',
  'visible', 'Visible', 'Detail', true, now());

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0201","role":"authenticated"}';
set local role authenticated;
select lives_ok($$select public.recruiting_add_application('10000000-0000-0000-0000-0000000c0201',
  '40000000-0000-0000-0000-0000000c0201', '90000000-0000-0000-0000-0000000c0201', 'Secret', 'Person',
  'secret@example.invalid')$$, 'an address known only to a confidential vacancy does not answer conflict');
reset role;
select isnt((select candidate_id from public.recruiting_applications
  where job_id = '40000000-0000-0000-0000-0000000c0201'), '60000000-0000-0000-0000-0000000c0201'::uuid,
  'and it is not linked to the confidential candidate');

set local role authenticated;
select lives_ok($$select public.recruiting_add_application('10000000-0000-0000-0000-0000000c0201',
  '40000000-0000-0000-0000-0000000c0201', '90000000-0000-0000-0000-0000000c0202', 'Secret', 'Person',
  'SECRET@example.invalid')$$, 'adding the same visible person again is idempotent');
reset role;
select is((select count(*) from public.recruiting_applications where job_id = '40000000-0000-0000-0000-0000000c0201'),
  1::bigint, 'the visible candidate is reused');

-- Two candidate rows share the address now: a public application still confirms, on the row
-- already applied to that vacancy.
insert into public.recruiting_job_postings (id, organization_id, job_id, slug, title, description, published, published_at)
values ('80000000-0000-0000-0000-0000000c0202', '10000000-0000-0000-0000-0000000c0201', '40000000-0000-0000-0000-0000000c0202',
  'confidential', 'Confidential', 'Detail', true, now());
insert into private.recruiting_public_forms (posting_id, questions_version, privacy_version, privacy_notice)
values ('80000000-0000-0000-0000-0000000c0202', 1, 1, 'Synthetic notice');
select is(public.recruiting_capture_public_application('b12-func', 'confidential', '90000000-0000-0000-0000-0000000c0209',
  repeat('d', 64), 'Secret', 'Person', 'secret@example.invalid', 1, 1, true, '{}') ->> 'status', 'check_email', 'capture accepted');
select is(public.recruiting_confirm_public_application(repeat('d', 64)) ->> 'status', 'confirmed',
  'confirmation works with two candidate rows for one address');

-- Hire cancels upcoming interviews.
insert into public.recruiting_interviews (id, organization_id, job_id, application_id, interviewer_user_id, starts_at, duration_minutes, timezone)
select 'a0000000-0000-0000-0000-0000000c0201', organization_id, job_id, id,
  '20000000-0000-0000-0000-0000000c0201', now() + interval '2 days', 30, 'America/Argentina/Buenos_Aires'
from public.recruiting_applications where job_id = '40000000-0000-0000-0000-0000000c0201';
update public.recruiting_applications set status = 'hired', version = version + 1
where job_id = '40000000-0000-0000-0000-0000000c0201';
select isnt((select cancelled_at from public.recruiting_interviews where id = 'a0000000-0000-0000-0000-0000000c0201'),
  null, 'a hire cancels the upcoming interviews');
select is((select version from public.recruiting_interviews where id = 'a0000000-0000-0000-0000-0000000c0201'),
  2, 'with a new version, so the cancellation mail is queued');

-- Closing unpublishes.
select is((select published from public.recruiting_job_postings where id = '80000000-0000-0000-0000-0000000c0201'),
  true, 'the posting is published while the vacancy is open');
update public.recruiting_jobs set status = 'closed' where id = '40000000-0000-0000-0000-0000000c0201';
select is((select published from public.recruiting_job_postings where id = '80000000-0000-0000-0000-0000000c0201'),
  false, 'closing the vacancy unpublishes it');

select * from finish();
rollback;

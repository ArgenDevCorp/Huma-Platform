-- B12 review: "Mis entrevistas" lists only the caller's interviews.
begin;
create extension if not exists pgtap with schema extensions;
select plan(4);

insert into public.organizations (id, name, slug) values ('10000000-0000-4000-8000-0000000c1101', 'Mine QA', 'b12-mine');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-4000-8000-0000000c1101', 'mine-a@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-4000-8000-0000000c1102', 'mine-b@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-4000-8000-0000000c1101', '10000000-0000-4000-8000-0000000c1101', '20000000-0000-4000-8000-0000000c1101', 'member'),
  ('30000000-0000-4000-8000-0000000c1102', '10000000-0000-4000-8000-0000000c1101', '20000000-0000-4000-8000-0000000c1102', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-4000-8000-0000000c1101', 'recruiting', 'view'),
  ('30000000-0000-4000-8000-0000000c1102', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled) values ('10000000-0000-4000-8000-0000000c1101', true);
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-4000-8000-0000000c1101', '10000000-0000-4000-8000-0000000c1101', 'Analista', 'open');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-4000-8000-0000000c1101', '10000000-0000-4000-8000-0000000c1101', '40000000-0000-4000-8000-0000000c1101', 'Applied', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name) values
  ('60000000-0000-4000-8000-0000000c1101', '10000000-0000-4000-8000-0000000c1101', 'Ada', 'Lovelace');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id) values
  ('70000000-0000-4000-8000-0000000c1101', '10000000-0000-4000-8000-0000000c1101', '40000000-0000-4000-8000-0000000c1101',
   '60000000-0000-4000-8000-0000000c1101', '50000000-0000-4000-8000-0000000c1101');
insert into public.recruiting_interviews (organization_id, job_id, application_id, interviewer_user_id, starts_at, duration_minutes, timezone)
values ('10000000-0000-4000-8000-0000000c1101', '40000000-0000-4000-8000-0000000c1101', '70000000-0000-4000-8000-0000000c1101',
  '20000000-0000-4000-8000-0000000c1101', now() + interval '1 day', 30, 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-4000-8000-0000000c1101', '40000000-0000-4000-8000-0000000c1101', '70000000-0000-4000-8000-0000000c1101',
  '20000000-0000-4000-8000-0000000c1101', now() - interval '30 days', 30, 'America/Argentina/Buenos_Aires');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1101","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_my_interviews('10000000-0000-4000-8000-0000000c1101')), 1::bigint,
  'the interviewer sees upcoming and recent interviews only');
select is((select candidate_name || ' · ' || job_title from public.recruiting_my_interviews('10000000-0000-4000-8000-0000000c1101')),
  'Ada Lovelace · Analista', 'with the person and the vacancy');
select is((select can_open from public.recruiting_my_interviews('10000000-0000-4000-8000-0000000c1101')), false,
  'outside the vacancy team the application link is off');
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000c1102","role":"authenticated"}';
select is((select count(*) from public.recruiting_my_interviews('10000000-0000-4000-8000-0000000c1101')), 0::bigint,
  'nobody sees someone else''s interviews');
reset role;

select * from finish();
rollback;

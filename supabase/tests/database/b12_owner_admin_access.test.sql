-- B12 review (HIGH): owners and admins see and manage every vacancy; members keep the team
-- scope; the team can be managed with names and only with members who can use recruiting.
begin;
create extension if not exists pgtap with schema extensions;
select plan(14);

insert into public.organizations (id, name, slug) values ('10000000-0000-0000-0000-0000000c0001', 'Access', 'b12-access');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-0000-0000-0000000c0001', 'acc-owner@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-0000-0000-0000000c0002', 'acc-admin@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-0000-0000-0000000c0003', 'acc-recruiter@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-0000-0000-0000000c0004', 'acc-viewer@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-0000-0000-0000000c0005', 'acc-none@example.invalid', 'authenticated', 'authenticated');
insert into public.profiles (user_id, first_name, last_name) values
  ('20000000-0000-0000-0000-0000000c0003', 'Rita', 'Recruiter')
on conflict (user_id) do update set first_name = excluded.first_name, last_name = excluded.last_name;
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-0000-0000-0000000c0001', '10000000-0000-0000-0000-0000000c0001', '20000000-0000-0000-0000-0000000c0001', 'owner'),
  ('30000000-0000-0000-0000-0000000c0002', '10000000-0000-0000-0000-0000000c0001', '20000000-0000-0000-0000-0000000c0002', 'admin'),
  ('30000000-0000-0000-0000-0000000c0003', '10000000-0000-0000-0000-0000000c0001', '20000000-0000-0000-0000-0000000c0003', 'member'),
  ('30000000-0000-0000-0000-0000000c0004', '10000000-0000-0000-0000-0000000c0001', '20000000-0000-0000-0000-0000000c0004', 'member'),
  ('30000000-0000-0000-0000-0000000c0005', '10000000-0000-0000-0000-0000000c0001', '20000000-0000-0000-0000-0000000c0005', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-0000-0000-0000000c0003', 'recruiting', 'edit'),
  ('30000000-0000-0000-0000-0000000c0004', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled) values ('10000000-0000-0000-0000-0000000c0001', true);

-- The recruiter creates a vacancy; only they are on its team.
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0003","role":"authenticated"}';
set local role authenticated;
do $$ begin
  perform set_config('test.job', (public.recruiting_create_job(
    '10000000-0000-0000-0000-0000000c0001', 'Analyst', 1, 'Applied')).id::text, true);
end $$;
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0001","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_jobs), 1::bigint, 'the owner sees a vacancy outside its team');
select is((select my_access::text from public.recruiting_job_summaries(
  '10000000-0000-0000-0000-0000000c0001', array[current_setting('test.job')::uuid])), 'edit',
  'the owner can edit it');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0004","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_jobs), 0::bigint, 'a member outside the team sees nothing');
select is((select count(*) from public.recruiting_job_summaries(
  '10000000-0000-0000-0000-0000000c0001', array[current_setting('test.job')::uuid])), 0::bigint,
  'nor its figures');
reset role;

-- The admin manages the team without being on it.
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0002","role":"authenticated"}';
set local role authenticated;
select is(
  (select count(*) from public.recruiting_job_people('10000000-0000-0000-0000-0000000c0001', current_setting('test.job')::uuid)
   where team_role is null),
  3::bigint, 'owner, admin and the viewer can join; a member without recruiting cannot');
select is(
  (select display_name from public.recruiting_job_people('10000000-0000-0000-0000-0000000c0001', current_setting('test.job')::uuid)
   where user_id = '20000000-0000-0000-0000-0000000c0003'),
  'Rita Recruiter', 'team members are listed by name');
select lives_ok($$select public.recruiting_set_job_team_member('10000000-0000-0000-0000-0000000c0001',
  current_setting('test.job')::uuid, 1, '20000000-0000-0000-0000-0000000c0004', 'hiring_manager', 'view')$$,
  'an admin adds an eligible member');
select throws_ok($$select public.recruiting_set_job_team_member('10000000-0000-0000-0000-0000000c0001',
  current_setting('test.job')::uuid, 2, '20000000-0000-0000-0000-0000000c0005', 'recruiter', 'view')$$,
  '22023', 'invalid', 'a member without recruiting access cannot join a team');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0004","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_jobs), 1::bigint, 'the added member now sees the vacancy');
select is((select my_access::text from public.recruiting_job_summaries(
  '10000000-0000-0000-0000-0000000c0001', array[current_setting('test.job')::uuid])), 'view',
  'with read access only');
select is(
  (select count(*) from public.recruiting_job_people('10000000-0000-0000-0000-0000000c0001', current_setting('test.job')::uuid)),
  2::bigint, 'a reader sees the team but not the candidates to join');
select throws_ok($$select public.recruiting_set_job_team_member('10000000-0000-0000-0000-0000000c0001',
  current_setting('test.job')::uuid, 2, '20000000-0000-0000-0000-0000000c0002', 'recruiter', 'view')$$,
  '42501', null, 'a reader cannot manage the team');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0005","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select * from public.recruiting_job_people('10000000-0000-0000-0000-0000000c0001', current_setting('test.job')::uuid)$$,
  '42501', 'forbidden', 'a member without recruiting cannot list the team');
reset role;

select is(private.recruiting_actor_can_access_job('10000000-0000-0000-0000-0000000c0001',
  current_setting('test.job')::uuid, '20000000-0000-0000-0000-0000000c0002', 'edit'), true,
  'an admin can upload a CV to any vacancy');

select * from finish();
rollback;

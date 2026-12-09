begin;
create extension if not exists pgtap with schema extensions;
select plan(17);

insert into public.organizations (id, name, slug)
values ('10000000-0000-0000-0000-0000000b1201', 'North', 'n03-north'),
       ('10000000-0000-0000-0000-0000000b1202', 'South', 'n03-south');

insert into auth.users (id, email, aud, role)
values ('20000000-0000-0000-0000-0000000b1201', 'n03-assigned@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b1202', 'n03-unassigned@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b1203', 'n03-foreign@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b1204', 'n03-owner@example.invalid', 'authenticated', 'authenticated');

insert into public.memberships (id, organization_id, user_id, role)
values ('30000000-0000-0000-0000-0000000b1201', '10000000-0000-0000-0000-0000000b1201', '20000000-0000-0000-0000-0000000b1201', 'member'),
       ('30000000-0000-0000-0000-0000000b1202', '10000000-0000-0000-0000-0000000b1201', '20000000-0000-0000-0000-0000000b1202', 'member'),
       ('30000000-0000-0000-0000-0000000b1203', '10000000-0000-0000-0000-0000000b1202', '20000000-0000-0000-0000-0000000b1203', 'member'),
       ('30000000-0000-0000-0000-0000000b1204', '10000000-0000-0000-0000-0000000b1201', '20000000-0000-0000-0000-0000000b1204', 'owner');

insert into public.module_permissions (membership_id, module, access)
values ('30000000-0000-0000-0000-0000000b1201', 'recruiting', 'edit'),
       ('30000000-0000-0000-0000-0000000b1202', 'recruiting', 'view'),
       ('30000000-0000-0000-0000-0000000b1203', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;

insert into public.recruiting_jobs (id, organization_id, title)
values ('40000000-0000-0000-0000-0000000b1201', '10000000-0000-0000-0000-0000000b1201', 'North role'),
       ('40000000-0000-0000-0000-0000000b1202', '10000000-0000-0000-0000-0000000b1202', 'South role'),
       ('40000000-0000-0000-0000-0000000b1203', '10000000-0000-0000-0000-0000000b1201', 'North hidden');

insert into public.recruiting_job_team (organization_id, job_id, user_id, role)
values ('10000000-0000-0000-0000-0000000b1201', '40000000-0000-0000-0000-0000000b1201',
        '20000000-0000-0000-0000-0000000b1201', 'recruiter');

insert into public.recruiting_stages (organization_id, job_id, name, type, position)
values ('10000000-0000-0000-0000-0000000b1201', '40000000-0000-0000-0000-0000000b1201', 'Applied', 'applied', 0),
       ('10000000-0000-0000-0000-0000000b1201', '40000000-0000-0000-0000-0000000b1201', 'Interview', 'interview', 1),
       ('10000000-0000-0000-0000-0000000b1202', '40000000-0000-0000-0000-0000000b1202', 'Applied', 'applied', 0);

select throws_ok(
  $$insert into public.recruiting_jobs (organization_id, title, capacity)
    values ('10000000-0000-0000-0000-0000000b1201', 'Invalid', 0)$$,
  '23514', null, 'capacity is positive');
select throws_ok(
  $$insert into public.recruiting_jobs (organization_id, title, owner_user_id)
    values ('10000000-0000-0000-0000-0000000b1201', 'Invalid', '20000000-0000-0000-0000-0000000b1203')$$,
  '23503', null, 'vacancy owner must belong to its organization');
select throws_ok(
  $$insert into public.recruiting_stages (organization_id, job_id, name, type, position)
    values ('10000000-0000-0000-0000-0000000b1201', '40000000-0000-0000-0000-0000000b1202', 'Invalid', 'applied', 0)$$,
  '23503', null, 'stage references only a same-organization job');
select throws_ok(
  $$insert into public.recruiting_stages (organization_id, job_id, name, type, position)
    values ('10000000-0000-0000-0000-0000000b1201', '40000000-0000-0000-0000-0000000b1201', 'Invalid', 'applied', 0)$$,
  '23505', null, 'stage position is unique within the job');
select throws_ok(
  $$insert into public.recruiting_job_team (organization_id, job_id, user_id, role)
    values ('10000000-0000-0000-0000-0000000b1201', '40000000-0000-0000-0000-0000000b1201',
      '20000000-0000-0000-0000-0000000b1203', 'recruiter')$$,
  '23503', null, 'team member must belong to the job organization');

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1201","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_jobs), 0::bigint, 'missing setting disables recruiting');
select throws_ok(
  $$insert into private.recruiting_settings (organization_id, enabled)
    values ('10000000-0000-0000-0000-0000000b1201', true)$$,
  '42501', null, 'authenticated user cannot enable the pilot directly');
reset role;

insert into private.recruiting_settings (organization_id, enabled)
values ('10000000-0000-0000-0000-0000000b1201', true), ('10000000-0000-0000-0000-0000000b1202', true);

set local role authenticated;
select is((select array_agg(title) from public.recruiting_jobs), array['North role'], 'reads only assigned job');
select is((select array_agg(name order by position) from public.recruiting_stages), array['Applied', 'Interview'], 'reads only stages of assigned job');
select is((select count(*) from public.recruiting_job_team), 1::bigint, 'reads team for assigned job only');
select ok(not private.can_access_recruiting_job(
  '10000000-0000-0000-0000-0000000b1201', '40000000-0000-0000-0000-0000000b1201', 'edit'
), 'module edit requires job edit as well');
select throws_ok($$update public.recruiting_jobs set title = 'Changed'$$, '42501', null, 'direct writes go through RPCs');
reset role;

update public.recruiting_job_team set access = 'edit';
set local role authenticated;
select ok(private.can_access_recruiting_job(
  '10000000-0000-0000-0000-0000000b1201', '40000000-0000-0000-0000-0000000b1201', 'edit'
), 'job edit and module edit permit an authorized command');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1202","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_jobs), 0::bigint, 'module view alone does not reveal jobs');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1204","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_jobs), 2::bigint, 'tenant owner sees every vacancy of its organization');
reset role;

update public.memberships set status = 'suspended' where id = '30000000-0000-0000-0000-0000000b1201';
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1201","role":"authenticated"}';
set local role authenticated;
select is((select count(*) from public.recruiting_jobs), 0::bigint, 'membership suspension removes access');
reset role;

delete from public.memberships where id = '30000000-0000-0000-0000-0000000b1201';
select is((select count(*) from public.recruiting_job_team), 0::bigint, 'membership removal clears vacancy scope');

select * from finish();
rollback;

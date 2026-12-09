begin;
create extension if not exists pgtap with schema extensions;
select plan(19);

insert into public.organizations (id, name, slug) values ('10000000-0000-0000-0000-0000000b1001', 'B12 N10', 'b12-n10');
insert into auth.users (id, email, aud, role)
values ('20000000-0000-0000-0000-0000000b1001', 'n10-recruiter@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b1002', 'n10-payroll@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role)
values ('30000000-0000-0000-0000-0000000b1001', '10000000-0000-0000-0000-0000000b1001', '20000000-0000-0000-0000-0000000b1001', 'member'),
       ('30000000-0000-0000-0000-0000000b1002', '10000000-0000-0000-0000-0000000b1001', '20000000-0000-0000-0000-0000000b1002', 'member');
insert into public.module_permissions (membership_id, module, access)
values ('30000000-0000-0000-0000-0000000b1001', 'recruiting', 'edit'),
       ('30000000-0000-0000-0000-0000000b1002', 'recruiting', 'edit'),
       ('30000000-0000-0000-0000-0000000b1002', 'payroll', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled) values ('10000000-0000-0000-0000-0000000b1001', true);
insert into public.recruiting_jobs (id, organization_id, title, status)
values ('40000000-0000-0000-0000-0000000b1001', '10000000-0000-0000-0000-0000000b1001', 'One opening', 'open');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
values ('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', '20000000-0000-0000-0000-0000000b1001', 'recruiter', 'edit'),
       ('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', '20000000-0000-0000-0000-0000000b1002', 'recruiter', 'edit');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position)
values ('50000000-0000-0000-0000-0000000b1001', '10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', 'Applied', 'applied', 0),
       ('50000000-0000-0000-0000-0000000b1002', '10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', 'Hired', 'hired', 1);

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1001","role":"authenticated"}';
set local role authenticated;
do $$
begin
  perform set_config('test.n10_app1', (public.recruiting_add_application(
    '10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', '60000000-0000-0000-0000-0000000b1001', 'Jamie', 'North'
  )).id::text, true);
  perform set_config('test.n10_app2', (public.recruiting_add_application(
    '10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', '60000000-0000-0000-0000-0000000b1002', 'Jordan', 'North'
  )).id::text, true);
end;
$$;
select throws_ok($$select * from public.recruiting_confirm_hire('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', current_setting('test.n10_app1')::uuid,
  1, '{"firstName":"Jamie","lastName":"North","departmentName":"Support","hireDate":"2024-05-01"}',
  '{}', null, true, null)$$, '42501', 'forbidden',
  'recruiting edit on its own cannot hire');

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b1002","role":"authenticated"}';
select throws_ok($$select * from public.recruiting_confirm_hire('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', current_setting('test.n10_app1')::uuid,
  1, '{"firstName":"Jamie","lastName":"North","departmentName":"Support","hireDate":"2024-05-01"}',
  '{}', '{"documentType":"dni"}', true, null)$$,
  '42501', 'forbidden', 'payroll alone cannot write sensitive fields');
select throws_ok($$select * from public.recruiting_confirm_hire('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', current_setting('test.n10_app1')::uuid,
  1, '{"firstName":"Jamie","lastName":"North","departmentName":"Support","hireDate":"2024-05-01"}',
  '{}', null, null, null)$$,
  '22023', 'invalid', 'starting onboarding requires an explicit boolean');
select throws_ok($$select * from public.recruiting_confirm_hire('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', current_setting('test.n10_app1')::uuid,
  2, '{"firstName":"Jamie","lastName":"North","departmentName":"Support","hireDate":"2024-05-01"}',
  '{}', null, true, null)$$,
  '40001', 'conflict', 'stale application version cannot hire');

select throws_ok($$select * from public.recruiting_confirm_hire('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', current_setting('test.n10_app1')::uuid,
  1, '{"firstName":"Jamie","lastName":"North","departmentName":"Support","hireDate":"2024-05-01"}',
  '{"personalEmail":"malformed"}', null, true, null)$$,
  '23514', null, 'failure writing personal data propagates from People');
reset role;
select is((select count(*) from public.employees where organization_id = '10000000-0000-0000-0000-0000000b1001'), 0::bigint,
  'failed People insertion reverses the new employee');
select is((select status::text from public.recruiting_applications where id = current_setting('test.n10_app1')::uuid),
  'active', 'failed hire leaves the application active');
select is((select count(*) from private.recruiting_events where organization_id = '10000000-0000-0000-0000-0000000b1001' and type = 'hire.confirmed'),
  0::bigint, 'failed hire does not emit an event');

set local role authenticated;
select is((select employee_stage::text from public.recruiting_confirm_hire('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', current_setting('test.n10_app1')::uuid,
  1, '{"firstName":"Jamie","lastName":"North","departmentName":"Support","hireDate":"2024-05-01"}',
  '{}', null, true, null)), 'onboarding',
  'hire preserves the onboarding flag');
select is((select status::text from public.recruiting_applications where id = current_setting('test.n10_app1')::uuid),
  'hired', 'successful hire marks the linked application hired');
select is((select stage_id from public.recruiting_applications where id = current_setting('test.n10_app1')::uuid),
  '50000000-0000-0000-0000-0000000b1002'::uuid, 'uses the configured hired stage');
select is((select status::text from public.recruiting_jobs where id = '40000000-0000-0000-0000-0000000b1001'),
  'closed', 'last slot closes the job');
select is((select version from public.recruiting_jobs where id = '40000000-0000-0000-0000-0000000b1001'), 2, 'job close advances version');
select is((select employee_id from public.recruiting_confirm_hire('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', current_setting('test.n10_app1')::uuid,
  1, '{"firstName":"Jamie","lastName":"North","departmentName":"Support","hireDate":"2024-05-01"}',
  '{}', null, true, null)),
  (select employee_id from public.recruiting_applications where id = current_setting('test.n10_app1')::uuid),
  'replay with old version returns the same employee');
select is((select application_version from public.recruiting_confirm_hire('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', current_setting('test.n10_app1')::uuid,
  1, '{"firstName":"Jamie","lastName":"North","departmentName":"Support","hireDate":"2024-05-01"}',
  '{}', null, true, null)), 2, 'replay keeps the application version');
select throws_ok($$select * from public.recruiting_confirm_hire('10000000-0000-0000-0000-0000000b1001', '40000000-0000-0000-0000-0000000b1001', current_setting('test.n10_app2')::uuid,
  1, '{"firstName":"Jamie","lastName":"North","departmentName":"Support","hireDate":"2024-05-01"}',
  '{}', null, true, null)$$, 'P0001', 'capacity_reached',
  'another application cannot fill the same last slot');

reset role;
select is((select count(*) from public.employees where organization_id = '10000000-0000-0000-0000-0000000b1001'), 1::bigint,
  'only one employee was created');
select is((select count(*) from private.recruiting_events
    where organization_id = '10000000-0000-0000-0000-0000000b1001' and type = 'hire.confirmed'
      and application_id = current_setting('test.n10_app1')::uuid and employee_id is not null),
  1::bigint, 'one durable hire event for the winning application');
select is((select count(*) from public.preboarding_links where organization_id = '10000000-0000-0000-0000-0000000b1001'), 0::bigint,
  'hire keeps preboarding link issuance a separate operation');

select * from finish();
rollback;

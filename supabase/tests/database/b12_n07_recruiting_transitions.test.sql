begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into public.organizations (id, name, slug)
values ('10000000-0000-0000-0000-0000000b0701', 'North', 'b12-n07-north'), ('10000000-0000-0000-0000-0000000b0702', 'South', 'b12-n07-south');
insert into auth.users (id, email, aud, role)
values ('20000000-0000-0000-0000-0000000b0701', 'n07-editor@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-0000-0000-0000000b0702', 'n07-reader@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role)
values ('30000000-0000-0000-0000-0000000b0701', '10000000-0000-0000-0000-0000000b0701', '20000000-0000-0000-0000-0000000b0701', 'member'),
       ('30000000-0000-0000-0000-0000000b0702', '10000000-0000-0000-0000-0000000b0701', '20000000-0000-0000-0000-0000000b0702', 'member');
insert into public.module_permissions (membership_id, module, access)
values ('30000000-0000-0000-0000-0000000b0701', 'recruiting', 'edit'), ('30000000-0000-0000-0000-0000000b0702', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled)
values ('10000000-0000-0000-0000-0000000b0701', true), ('10000000-0000-0000-0000-0000000b0702', true);
insert into public.recruiting_jobs (id, organization_id, title, status)
values ('40000000-0000-0000-0000-0000000b0701', '10000000-0000-0000-0000-0000000b0701', 'North Job', 'open'),
       ('40000000-0000-0000-0000-0000000b0702', '10000000-0000-0000-0000-0000000b0701', 'Other North Job', 'open'),
       ('40000000-0000-0000-0000-0000000b0703', '10000000-0000-0000-0000-0000000b0702', 'South Job', 'open');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
values ('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', '20000000-0000-0000-0000-0000000b0701', 'recruiter', 'edit'),
       ('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0702', '20000000-0000-0000-0000-0000000b0701', 'recruiter', 'edit'),
       ('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', '20000000-0000-0000-0000-0000000b0702', 'hiring_manager', 'view');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position)
values ('50000000-0000-0000-0000-0000000b0701', '10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', 'Applied', 'applied', 0),
       ('50000000-0000-0000-0000-0000000b0702', '10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', 'Rejected', 'rejected', 1),
       ('50000000-0000-0000-0000-0000000b0703', '10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', 'Screening', 'screening', 2),
       ('50000000-0000-0000-0000-0000000b0704', '10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', 'Interview', 'interview', 3),
       ('50000000-0000-0000-0000-0000000b0705', '10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', 'Hired', 'hired', 4),
       ('50000000-0000-0000-0000-0000000b0706', '10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0702', 'Screening', 'screening', 0),
       ('50000000-0000-0000-0000-0000000b0707', '10000000-0000-0000-0000-0000000b0702', '40000000-0000-0000-0000-0000000b0703', 'Screening', 'screening', 0);

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b0701","role":"authenticated"}';
set local role authenticated;
do $$
begin
  perform set_config('test.n07_application', (public.recruiting_add_application(
    '10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', '60000000-0000-0000-0000-0000000b0701', 'Jamie', 'North', 'n07-applicant@example.invalid'
  )).id::text, true);
  perform public.recruiting_add_application(
    '10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', '60000000-0000-0000-0000-0000000b0701', 'Jamie', 'North', 'n07-applicant@example.invalid'
  );
end;
$$;

select throws_ok($$select count(*) from private.recruiting_events$$,
  '42501', null, 'recruiters cannot query the event stream directly');
reset role;
select is((select count(*) from private.recruiting_events where application_id = current_setting('test.n07_application')::uuid
  and type = 'application.created' and application_version = 1 and schema_version = 1), 1::bigint,
  'manual add emits exactly one created event across a replay');

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b0702","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  1, 'move', '50000000-0000-0000-0000-0000000b0703')$$,
  '42501', 'forbidden', 'reader cannot move');
set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000b0701","role":"authenticated"}';
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0702', '40000000-0000-0000-0000-0000000b0703', current_setting('test.n07_application')::uuid,
  1, 'move', '50000000-0000-0000-0000-0000000b0707')$$,
  '42501', 'forbidden', 'foreign organization denied');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0702', current_setting('test.n07_application')::uuid,
  1, 'move', '50000000-0000-0000-0000-0000000b0706')$$,
  'P0002', 'not_found', 'visible job cannot load another job application');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  1, 'move', '50000000-0000-0000-0000-0000000b0706')$$,
  '22023', 'invalid', 'another vacancy stage is invalid');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  1, 'move', '50000000-0000-0000-0000-0000000b0704')$$,
  '22023', 'invalid', 'a jump over an active stage is invalid');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  1, 'move', '50000000-0000-0000-0000-0000000b0705')$$,
  '22023', 'invalid', 'hiring is not a generic move');
select is((public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  1, 'move', '50000000-0000-0000-0000-0000000b0703', null, 'synthetic note')).version, 2,
  'adjacent active move succeeds even with rejected stage between positions');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  1, 'move', '50000000-0000-0000-0000-0000000b0703')$$,
  '40001', 'conflict', 'same expected version cannot succeed twice');

reset role;
select is((select count(*) from public.recruiting_application_history
  where application_id = current_setting('test.n07_application')::uuid and application_version = 2), 1::bigint,
  'one accepted move persists exactly one history entry');
select is((select count(*) from private.recruiting_events
  where application_id = current_setting('test.n07_application')::uuid and application_version = 2
    and type = 'application.stage_changed' and from_stage_id = '50000000-0000-0000-0000-0000000b0701' and to_stage_id = '50000000-0000-0000-0000-0000000b0703'), 1::bigint,
  'one accepted move persists exactly one stage event');
select ok(not exists (
  select 1 from private.recruiting_events e
  where e.application_id = current_setting('test.n07_application')::uuid
    and pg_catalog.to_jsonb(e)::text like '%synthetic note%'
), 'note text remains outside the durable events');

set local role authenticated;
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  2, 'reject', '50000000-0000-0000-0000-0000000b0702', '   ')$$,
  '22023', 'invalid', 'reject requires a reason code');
select is((public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  2, 'reject', '50000000-0000-0000-0000-0000000b0702', 'other', 'Synthetic rejection')).status::text, 'rejected', 'reject uses the rejected stage');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  3, 'move', '50000000-0000-0000-0000-0000000b0703')$$,
  '22023', 'invalid', 'rejected app must be reopened');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  3, 'reopen', '50000000-0000-0000-0000-0000000b0701', null, 'Another review')$$,
  '22023', 'invalid', 'reopen cannot redirect to a different stage');
select is((public.recruiting_transition_application('10000000-0000-0000-0000-0000000b0701', '40000000-0000-0000-0000-0000000b0701', current_setting('test.n07_application')::uuid,
  3, 'reopen', null, null, 'Another review')).stage_id, '50000000-0000-0000-0000-0000000b0703'::uuid,
  'reopen restores the last active stage');
select is((select status::text from public.recruiting_applications
  where id = current_setting('test.n07_application')::uuid), 'active', 'reopened application is active');
reset role;
select is((select array_agg(application_version order by application_version) from private.recruiting_events
  where application_id = current_setting('test.n07_application')::uuid), array[1,2,3,4],
  'arrival and three transitions are the only durable events');

select * from finish();
rollback;

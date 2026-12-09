begin;
create extension if not exists pgtap with schema extensions;
select plan(20);

insert into public.organizations (id, name, slug)
values ('10000000-0000-4000-8000-0000000b2201', 'North', 'b12-a05-north'), ('10000000-0000-4000-8000-0000000b2202', 'South', 'b12-a05-south');
insert into auth.users (id, email, aud, role)
values ('20000000-0000-4000-8000-0000000b2201', 'a05-editor@example.invalid', 'authenticated', 'authenticated'),
       ('20000000-0000-4000-8000-0000000b2202', 'a05-unassigned@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role)
values ('30000000-0000-4000-8000-0000000b2201', '10000000-0000-4000-8000-0000000b2201', '20000000-0000-4000-8000-0000000b2201', 'member'),
       ('30000000-0000-4000-8000-0000000b2202', '10000000-0000-4000-8000-0000000b2201', '20000000-0000-4000-8000-0000000b2202', 'member');
insert into public.module_permissions (membership_id, module, access)
values ('30000000-0000-4000-8000-0000000b2201', 'recruiting', 'edit'), ('30000000-0000-4000-8000-0000000b2202', 'recruiting', 'view')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled, assessments_enabled)
values ('10000000-0000-4000-8000-0000000b2201', true, false), ('10000000-0000-4000-8000-0000000b2202', true, true);
insert into public.recruiting_jobs (id, organization_id, title, status) values ('40000000-0000-4000-8000-0000000b2201', '10000000-0000-4000-8000-0000000b2201', 'North role', 'open');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position)
values ('50000000-0000-4000-8000-0000000b2201', '10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', 'Applied', 'applied', 0);
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access)
values ('10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', '20000000-0000-4000-8000-0000000b2201', 'recruiter', 'edit');
insert into public.recruiting_candidates (id, organization_id, first_name, last_name)
values ('60000000-0000-4000-8000-0000000b2201', '10000000-0000-4000-8000-0000000b2201', 'Jamie', 'North');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id)
values ('70000000-0000-4000-8000-0000000b2201', '10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', '60000000-0000-4000-8000-0000000b2201', '50000000-0000-4000-8000-0000000b2201');
insert into private.recruiting_assessment_connections (id, organization_id, status)
values ('80000000-0000-4000-8000-0000000b2201', '10000000-0000-4000-8000-0000000b2201', 'active'), ('80000000-0000-4000-8000-0000000b2202', '10000000-0000-4000-8000-0000000b2202', 'active');
insert into private.recruiting_assessment_catalog (organization_id, connection_id, assessment_key, enabled)
values ('10000000-0000-4000-8000-0000000b2201', '80000000-0000-4000-8000-0000000b2201', 'assessment-demo', true),
       ('10000000-0000-4000-8000-0000000b2201', '80000000-0000-4000-8000-0000000b2201', 'assessment-extra', true),
       ('10000000-0000-4000-8000-0000000b2202', '80000000-0000-4000-8000-0000000b2202', 'assessment-demo', true);

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b2201","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_request_assessment('10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', '70000000-0000-4000-8000-0000000b2201', '80000000-0000-4000-8000-0000000b2201', 'assessment-demo')$$, 'P0002', 'not_found', 'assessment disabled by default');
reset role;
update private.recruiting_settings set assessments_enabled = true where organization_id = '10000000-0000-4000-8000-0000000b2201';
set local role authenticated;
select throws_ok($$select public.recruiting_request_assessment('10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', '70000000-0000-4000-8000-0000000b2201', '80000000-0000-4000-8000-0000000b2202', 'assessment-demo')$$, 'P0002', 'not_found', 'cannot use another tenant connection');
select throws_ok($$select public.recruiting_request_assessment('10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', '70000000-0000-4000-8000-0000000b2201', '80000000-0000-4000-8000-0000000b2201', 'unknown-key')$$, 'P0002', 'not_found', 'catalog allowlist enforced');

do $$ begin
  perform set_config('test.a05_request', public.recruiting_request_assessment('10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', '70000000-0000-4000-8000-0000000b2201', '80000000-0000-4000-8000-0000000b2201', 'assessment-demo') ->> 'id', true);
end; $$;
select is(public.recruiting_request_assessment('10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', '70000000-0000-4000-8000-0000000b2201', '80000000-0000-4000-8000-0000000b2201', 'assessment-demo') ->> 'id', current_setting('test.a05_request'), 'request key deduplicates re-entry');
select is(public.recruiting_get_assessment('10000000-0000-4000-8000-0000000b2201','40000000-0000-4000-8000-0000000b2201','70000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid) ->> 'status', 'queued', 'job editor sees queued request');
select throws_ok($$select public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid,'sent','settled', 'external-1')$$,
  '42501', null, 'recruiter cannot simulate a provider status update');
select throws_ok($$select * from private.recruiting_assessment_requests$$,
  '42501', null, 'recruiter cannot query raw provider fields');

set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b2202","role":"authenticated"}';
select throws_ok($$select public.recruiting_get_assessment('10000000-0000-4000-8000-0000000b2201','40000000-0000-4000-8000-0000000b2201','70000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid)$$, 'P0002', 'not_found', 'module view alone cannot see job request');
reset role;
update private.recruiting_assessment_connections set status = 'paused' where id = '80000000-0000-4000-8000-0000000b2201';
set local request.jwt.claims = '{"sub":"20000000-0000-4000-8000-0000000b2201","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_request_assessment('10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', '70000000-0000-4000-8000-0000000b2201', '80000000-0000-4000-8000-0000000b2201', 'assessment-extra')$$, '22023', 'invalid', 'paused connection rejects new sends');
select is(public.recruiting_request_assessment('10000000-0000-4000-8000-0000000b2201', '40000000-0000-4000-8000-0000000b2201', '70000000-0000-4000-8000-0000000b2201', '80000000-0000-4000-8000-0000000b2201', 'assessment-demo') ->> 'id', current_setting('test.a05_request'), 'paused connection still allows existing replay');
reset role;

set local role service_role;
select throws_ok($$select public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2202',current_setting('test.a05_request')::uuid,'sent','settled', 'external-1')$$,
  'P0002', 'not_found', 'other connection cannot update a known request ID');
select is(public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid,'queued','awaiting_reconciliation') ->> 'dispatch_state', 'awaiting_reconciliation',
  'timeout keeps queued request out of automatic dispatch');
select is(public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid,'queued','awaiting_reconciliation') ->> 'changed', 'false',
  'same timeout update is idempotent');
select is(public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid,'sent','settled', 'external-1') ->> 'status', 'sent',
  'reconciled provider confirms invitation once');
select throws_ok($$select public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid,'completed','settled', 'wrong-external', 'report-1')$$,
  '22023', 'invalid', 'known external identifier cannot change');
select is(public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid,'completed','settled', 'external-1', 'report-1') ->> 'changed', 'true',
  'provider completes with opaque report reference');
select is(public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid,'completed','settled', 'external-1', 'report-1') ->> 'changed', 'false',
  'duplicate completion is idempotent');
select is(public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid,'sent','settled', 'external-1') ->> 'status', 'completed',
  'late update does not reopen terminal result');
reset role;

set local role authenticated;
select ok((public.recruiting_get_assessment('10000000-0000-4000-8000-0000000b2201','40000000-0000-4000-8000-0000000b2201','70000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid) ->> 'has_report')::boolean and not (public.recruiting_get_assessment('10000000-0000-4000-8000-0000000b2201','40000000-0000-4000-8000-0000000b2201','70000000-0000-4000-8000-0000000b2201',current_setting('test.a05_request')::uuid) ? 'report_ref'),
  'result metadata does not reveal report reference');
reset role;
select is((select count(completion_event_id) from private.recruiting_assessment_requests where id = current_setting('test.a05_request')::uuid),
  1::bigint, 'one durable completion identity');

select * from finish();
rollback;

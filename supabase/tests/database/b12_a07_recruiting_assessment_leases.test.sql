begin;
create extension if not exists pgtap with schema extensions;
select plan(24);

insert into public.organizations (id, name, slug) values ('10000000-0000-4000-8000-0000000b2301', 'North', 'b12-a07-north');
insert into private.recruiting_settings (organization_id, enabled, assessments_enabled) values ('10000000-0000-4000-8000-0000000b2301', true, true);
insert into public.recruiting_jobs (id, organization_id, title, status) values ('40000000-0000-4000-8000-0000000b2301', '10000000-0000-4000-8000-0000000b2301', 'North role', 'open');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values ('50000000-0000-4000-8000-0000000b2301', '10000000-0000-4000-8000-0000000b2301', '40000000-0000-4000-8000-0000000b2301', 'Applied', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, email)
values ('60000000-0000-4000-8000-0000000b2301', '10000000-0000-4000-8000-0000000b2301', 'Synthetic', 'Candidate', 'a07-candidate@example.invalid');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id) values ('70000000-0000-4000-8000-0000000b2301', '10000000-0000-4000-8000-0000000b2301', '40000000-0000-4000-8000-0000000b2301', '60000000-0000-4000-8000-0000000b2301', '50000000-0000-4000-8000-0000000b2301');
insert into private.recruiting_assessment_connections (id, organization_id, status) values ('80000000-0000-4000-8000-0000000b2301', '10000000-0000-4000-8000-0000000b2301', 'paused');
insert into private.recruiting_assessment_catalog (organization_id, connection_id, assessment_key, enabled)
values ('10000000-0000-4000-8000-0000000b2301', '80000000-0000-4000-8000-0000000b2301', 'assessment-demo', true);
insert into private.recruiting_assessment_requests (id, organization_id, job_id, application_id, connection_id, assessment_key)
values ('90000000-0000-4000-8000-0000000b2301', '10000000-0000-4000-8000-0000000b2301', '40000000-0000-4000-8000-0000000b2301', '70000000-0000-4000-8000-0000000b2301', '80000000-0000-4000-8000-0000000b2301', 'assessment-demo');

create function pg_temp.save_a07_claim(p_name text) returns void language plpgsql as $$
declare
  v_claim record;
begin
  select * into strict v_claim from public.recruiting_claim_assessments(1, 120);
  perform set_config('test.a07_token' || p_name, v_claim.lease_token::text, true);
  perform set_config('test.a07_operation' || p_name, v_claim.operation, true);
  perform set_config('test.a07_payload' || p_name, to_jsonb(v_claim)::text, true);
end;
$$;

set local role authenticated;
select throws_ok($$select * from public.recruiting_claim_assessments()$$,
  '42501', null, 'ordinary JWT cannot claim');
select throws_ok($$select public.recruiting_settle_assessment(null, null, null, null, null)$$,
  '42501', null, 'ordinary JWT cannot settle');
reset role;
set local role service_role;
select is((select count(*) from public.recruiting_claim_assessments()), 0::bigint, 'paused connection blocks a new dispatch');
select throws_ok($$select * from public.recruiting_claim_assessments(51)$$,
  '22023', 'invalid', 'claim batch has a hard limit');
reset role;
update private.recruiting_assessment_connections set status = 'active' where id = '80000000-0000-4000-8000-0000000b2301';

set local role service_role;
select lives_ok($$select pg_temp.save_a07_claim('1')$$, 'worker claims first dispatch');
select is(current_setting('test.a07_operation1'), 'dispatch', 'fresh work is a dispatch');
select ok(not (current_setting('test.a07_payload1') like '%a07-candidate@example.invalid%'
  or current_setting('test.a07_payload1') like '%Synthetic%'), 'lease payload excludes candidate PII');
select is((select count(*) from public.recruiting_claim_assessments()), 0::bigint, 'second worker cannot claim the live lease');
select throws_ok($$select public.recruiting_settle_assessment('90000000-0000-4000-8000-0000000b2301','80000000-0000-4000-8000-0000000b2301',current_setting('test.a07_token1')::uuid,'queued','ready')$$, '22023', 'invalid',
  'dispatch worker cannot make an uncertain send ready again');
reset role;
select is((select dispatch_state from private.recruiting_assessment_requests where id = '90000000-0000-4000-8000-0000000b2301'),
  'awaiting_reconciliation', 'claim persisted reconciliation guard before external work');

update private.recruiting_assessment_requests set worker_lease_until = clock_timestamp() - interval '1 second' where id = '90000000-0000-4000-8000-0000000b2301';
update private.recruiting_assessment_connections set status = 'paused' where id = '80000000-0000-4000-8000-0000000b2301';
set local role service_role;
select ok(public.recruiting_settle_assessment('90000000-0000-4000-8000-0000000b2301','80000000-0000-4000-8000-0000000b2301',current_setting('test.a07_token1')::uuid,'sent','settled', 'fixture-external-1') is null,
  'expired worker cannot settle even before a second claim');
select lives_ok($$select pg_temp.save_a07_claim('2')$$, 'reconciliation can take over an expired lease on a paused connection');
select is(current_setting('test.a07_operation2'), 'reconcile', 'retry after lease loss reconciles and cannot dispatch again');
select ok(current_setting('test.a07_token1')::uuid <> current_setting('test.a07_token2')::uuid, 'lease takeover rotates compare-and-set token');
select ok(public.recruiting_settle_assessment('90000000-0000-4000-8000-0000000b2301','80000000-0000-4000-8000-0000000b2301',current_setting('test.a07_token1')::uuid,'sent','settled', 'fixture-external-1') is null, 'old token cannot mutate re-leased request');
select is(public.recruiting_settle_assessment('90000000-0000-4000-8000-0000000b2301','80000000-0000-4000-8000-0000000b2301',current_setting('test.a07_token2')::uuid,'queued','awaiting_reconciliation', null, null, 60) ->> 'changed', 'false',
  'unknown reconciliation releases and schedules without a status change');
select ok(public.recruiting_settle_assessment('90000000-0000-4000-8000-0000000b2301','80000000-0000-4000-8000-0000000b2301',current_setting('test.a07_token2')::uuid,'queued','awaiting_reconciliation') is null, 'settle retry with released token is a no-op');
select is((select count(*) from public.recruiting_claim_assessments()), 0::bigint, 'retry delay blocks immediate re-claim');
reset role;

update private.recruiting_assessment_requests set worker_due_at = clock_timestamp() - interval '1 second' where id = '90000000-0000-4000-8000-0000000b2301';
set local role service_role;
select lives_ok($$select pg_temp.save_a07_claim('3')$$, 'due request is claimable');
select is(public.recruiting_settle_assessment('90000000-0000-4000-8000-0000000b2301','80000000-0000-4000-8000-0000000b2301',current_setting('test.a07_token3')::uuid,'sent','settled', 'fixture-external-1') ->> 'status', 'sent', 'confirmed invite settles as sent');
reset role;

update private.recruiting_assessment_requests set worker_due_at = clock_timestamp() - interval '1 second' where id = '90000000-0000-4000-8000-0000000b2301';
set local role service_role;
select lives_ok($$select pg_temp.save_a07_claim('4')$$, 'sent state is pollable');
select is(current_setting('test.a07_operation4'), 'reconcile', 'poll of a confirmed invite cannot dispatch');
do $$begin
  perform public.recruiting_update_assessment('80000000-0000-4000-8000-0000000b2301','90000000-0000-4000-8000-0000000b2301','completed','settled','fixture-external-1','fixture-report-1');
end;$$;
select ok(public.recruiting_settle_assessment('90000000-0000-4000-8000-0000000b2301','80000000-0000-4000-8000-0000000b2301',current_setting('test.a07_token4')::uuid,'sent','settled', 'fixture-external-1') is null, 'parallel callback invalidates stale worker version');
select is((select count(*) from public.recruiting_claim_assessments()), 0::bigint, 'terminal result cannot be leased');
reset role;

select * from finish();
rollback;

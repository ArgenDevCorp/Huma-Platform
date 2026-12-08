-- B20 part A: public pulse RPCs (resolve / submit), attention reasons and the null-token rows of
-- the demo seed. resolve and submit use the real now() (expiry and rate limits), so invitations
-- here are built with dates derived from now().
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

select plan(37);

create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;
create or replace function pg_temp.n(i int) returns text language sql immutable as $$ select lpad(i::text, 22, 'N') $$;

insert into public.organizations (id, name, slug, display_name) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'pp-one-' || current_setting('test.run'), 'Acme');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Secret Area');
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 1, E'Hugo\nRaro', 'Apellidosecreto', 'hugo@pp-one.com', '40000000-0000-0000-0000-0000000000a1', current_date - 7, 'onboarding'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', 2, 'Bruno', 'Buddy', 'bruno@pp-one.com', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', 'active');
-- Bruno is Hugo's live buddy (resolve / submit re-check it, B20 security fixes).
insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b1');

create or replace function pg_temp.inv(tok text, aud public.onboarding_pulse_audience, resp uuid, nonce int,
  exp interval default interval '7 days')
returns uuid language sql as $$
  insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience, stage,
    offset_days, due_on, questions, catalog_version, token_nonce, token_hash, expires_at, created_at)
  values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', resp, aud, 'first_week', 7,
    current_date,
    case aud when 'new_hire' then
      '[{"id":"nh_setup","type":"scale","text":"a","required":true},{"id":"nh_welcome","type":"scale","text":"b","required":true},
        {"id":"nh_clarity","type":"scale","text":"c","required":true},{"id":"nh_help","type":"yes_no","text":"d","required":true},
        {"id":"nh_comment","type":"text","text":"e","required":false}]'::jsonb
    else '[{"id":"bd_contact","type":"yes_no","text":"a","required":true},{"id":"bd_adaptation","type":"scale","text":"b","required":true},
        {"id":"bd_concern","type":"yes_no","text":"c","required":true},{"id":"bd_comment","type":"text","text":"d","required":false}]'::jsonb end,
    '2027-01', case when tok is null then null else pg_temp.n(nonce) end, case when tok is null then null else pg_temp.h(tok) end,
    now() + exp, now() - interval '1 day')
  returning id
$$;

select pg_temp.inv('tok-nh', 'new_hire', '50000000-0000-0000-0000-0000000000a1', 1);
create temp table ids as select pg_temp.inv('tok-bd', 'buddy', '50000000-0000-0000-0000-0000000000b1', 2) as bd;

create temp table r_nh as select public.onboarding_pulse_resolve(pg_temp.h('tok-nh'), '10.0.0.1') as r;
select is((select r ->> 'status' from r_nh), 'open', 'a live token opens');
select is((select r -> 'org' ->> 'displayName' from r_nh), 'Acme', 'company display name');
select is((select r ->> 'respondentFirstName' from r_nh), 'Hugo Raro', 'first name cleaned (no line breaks)');
select ok((select r -> 'subjectFirstName' from r_nh) = 'null'::jsonb, 'no subject name on the new hire pulse');
select ok((select r::text from r_nh) !~ '(hugo@|Apellidosecreto|Secret Area|bruno@)', 'resolve returns no mail, last name or area');
select is((select public.onboarding_pulse_resolve(pg_temp.h('tok-bd'), '10.0.0.1') ->> 'subjectFirstName'), 'Hugo Raro',
  'the buddy pulse names the hire by first name');
select is(public.onboarding_pulse_resolve(pg_temp.h('nope'), '10.0.0.1') ->> 'status', 'invalid', 'unknown token -> invalid');
select is(public.onboarding_pulse_resolve('not-a-hash', '10.0.0.1') ->> 'status', 'invalid', 'malformed hash -> invalid');

-- expired and revoked look the same as invalid
update public.onboarding_pulse_invitations set expires_at = now() - interval '1 minute' where id = (select bd from ids);
select is(public.onboarding_pulse_resolve(pg_temp.h('tok-bd'), '10.0.0.1') ->> 'status', 'invalid', 'expired -> invalid');
update public.onboarding_pulse_invitations set expires_at = now() + interval '1 day', revoked_at = now() where id = (select bd from ids);
select is(public.onboarding_pulse_resolve(pg_temp.h('tok-bd'), '10.0.0.1') ->> 'status', 'invalid', 'revoked -> invalid');
select is(public.onboarding_pulse_submit(pg_temp.h('tok-bd'), '{"bd_contact":true,"bd_adaptation":4,"bd_concern":false}', '10.0.0.1') ->> 'status',
  'invalid', 'cannot answer a revoked link');

-- submit
select is(public.onboarding_pulse_submit(pg_temp.h('tok-nh'), '{"nh_setup":1}', '10.0.0.2') ->> 'status', 'invalid_answers',
  'missing required answers -> invalid_answers');
select is(public.onboarding_pulse_submit(pg_temp.h('tok-nh'),
  jsonb_build_object('nh_setup', 1, 'nh_welcome', 4, 'nh_clarity', 4, 'nh_help', true, 'nh_comment', repeat('x', 2001)), '10.0.0.2') ->> 'status',
  'invalid_answers', 'text over 2000 -> invalid_answers');
select is(public.onboarding_pulse_submit(pg_temp.h('tok-nh'),
  '{"nh_setup":1,"nh_welcome":4,"nh_clarity":4,"nh_help":true,"nh_comment":"  hola  "}', '10.0.0.2') ->> 'status', 'ok', 'valid answers -> ok');
select is((select answers ->> 'nh_comment' from public.onboarding_pulse_responses), 'hola', 'text answers are trimmed');
select is((select attention_reasons from public.onboarding_pulse_responses), array['help_requested', 'low_resources'],
  'attention reasons are computed on save');
select is(public.onboarding_pulse_submit(pg_temp.h('tok-nh'), '{"nh_setup":5,"nh_welcome":5,"nh_clarity":5,"nh_help":false}', '10.0.0.2') ->> 'status',
  'responded', 'answering twice -> responded');
select is(public.onboarding_pulse_resolve(pg_temp.h('tok-nh'), '10.0.0.3') ->> 'status', 'responded', 'resolve after answering -> responded');
select ok((select metadata::text !~ '(nh_setup|hola|true)' and metadata ->> 'audience' = 'new_hire'
  from public.audit_log where action = 'onboarding_pulse.submitted'), 'submit audit has ids only, never answers');

-- null tokens (demo seed rows) never open; one null without the other violates the check
update public.onboarding_pulse_invitations set token_nonce = null, token_hash = null, revoked_at = null
where id = (select bd from ids);
select is(public.onboarding_pulse_resolve(null, '10.0.0.4') ->> 'status', 'invalid', 'a null hash never matches');
select throws_ok($$ update public.onboarding_pulse_invitations set token_nonce = 'NNNNNNNNNNNNNNNNNNNNNN' where token_hash is null $$,
  '23514', null, 'nonce without hash violates the check');

-- rate limits: submit 5 per token per hour
delete from public.onboarding_pulse_invitations where id = (select bd from ids);
select pg_temp.inv('tok-rl', 'buddy', '50000000-0000-0000-0000-0000000000b1', 4);
create temp table rl as select generate_series(1, 5) i;
select is((select count(*)::int from rl where public.onboarding_pulse_submit(pg_temp.h('tok-rl'), '{}', ('10.1.0.' || i)::inet) ->> 'status' = 'invalid_answers'),
  5, 'five submits per token pass the limit');
select is(public.onboarding_pulse_submit(pg_temp.h('tok-rl'), '{}', '10.1.0.9') ->> 'status', 'rate_limited', 'the sixth per token is rate limited');
-- resolve: 60 per IP per 10 minutes
create temp table rl2 as select generate_series(1, 60) i;
select is((select count(*)::int from rl2 where public.onboarding_pulse_resolve(pg_temp.h('x' || i), '10.2.0.1') ->> 'status' = 'invalid'),
  60, '60 resolves per IP pass');
select is(public.onboarding_pulse_resolve(pg_temp.h('x'), '10.2.0.1') ->> 'status', 'rate_limited', 'the 61st per IP is rate limited');

-- attention reasons, one case per rule (decision 10)
select is(private.pulse_attention('new_hire', '{"nh_help":true}'), array['help_requested'], 'help_requested');
select is(private.pulse_attention('new_hire', '{"nh_resources":2}'), array['low_resources'], 'low_resources');
select is(private.pulse_attention('new_hire', '{"nh_belonging":1}'), array['low_belonging'], 'low_belonging');
select is(private.pulse_attention('new_hire', '{"nh_clarity":2,"nh_expectations":2}'), array['low_clarity', 'expectations_gap'], 'low_clarity and expectations_gap');
select is(private.pulse_attention('new_hire', '{"nh_leader_support":2,"nh_intent_stay":1}'), array['low_leader_support', 'low_intent_to_stay'], 'leader support and intent to stay');
select is(private.pulse_attention('new_hire', '{"nh_autonomy":2,"nh_buddy_contact":false,"nh_onboarding_overall":2}'),
  array['low_autonomy', 'no_buddy_contact', 'low_overall'], 'autonomy, buddy contact and overall');
select is(private.pulse_attention('new_hire', '{"nh_setup":3,"nh_help":false,"nh_comment":"1"}'), '{}'::text[], 'a 3 is not low and text is never read');
select is(private.pulse_attention('buddy', '{"bd_contact":false,"bd_adaptation":2,"bd_concern":true,"bd_autonomy":1}'),
  array['buddy_no_contact', 'buddy_low_adaptation', 'buddy_concern', 'buddy_low_autonomy'], 'buddy reasons');
select is(private.pulse_attention('manager', '{"mg_concern":true,"mg_autonomy":2,"mg_on_track":2}'),
  array['manager_concern', 'manager_low_autonomy', 'manager_off_track'], 'manager reasons');
select is(private.pulse_attention('new_hire', '{"nh_setup":"1","nh_help":"yes"}'), '{}'::text[], 'wrong types are ignored');

-- the public RPCs are service_role only
select ok(not has_function_privilege('authenticated', 'public.onboarding_pulse_resolve(text, inet)', 'execute')
  and not has_function_privilege('anon', 'public.onboarding_pulse_submit(text, jsonb, inet)', 'execute'),
  'authenticated and anon cannot call the public RPCs');
select ok(has_function_privilege('service_role', 'public.onboarding_pulse_resolve(text, inet)', 'execute'),
  'service_role can');

select * from finish();
rollback;

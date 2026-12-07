-- B5 public survey link (service_role only): token states, single response, answer validation,
-- frozen anonymous segment, no audit, rate limits (docs/B5-DESIGN.md 1, 2.5).
begin;
-- current_date must match private.org_today (default org timezone), whatever the UTC hour.
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;

-- Users: a1 owner org1, a2 surveys:view, a3 surveys:edit, a4 no permissions, a5 analytics:edit,
-- a6 analytics:view, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner1-' || current_setting('test.run') || '@sv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'svview-' || current_setting('test.run') || '@sv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'svedit-' || current_setting('test.run') || '@sv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'noperm-' || current_setting('test.run') || '@sv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'anedit-' || current_setting('test.run') || '@sv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', 'anview-' || current_setting('test.run') || '@sv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner2-' || current_setting('test.run') || '@sv-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'sv-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'sv-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a6', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'surveys', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'surveys', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'analytics', 'edit'),
  ('20000000-0000-0000-0000-0000000000a6', 'analytics', 'view');

-- Org1: department A (d-a1) with 6 invitable people, B (d-b1) with 1; org2: department d-c1.
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Area A'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Area B'),
  ('40000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'Area C'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Area Two');

-- e01..e06 active in A with mail; e07 active in A without mail; e08 exited in A; e09 active in B
-- with mail; e10 onboarding in A with mail but hired long ago (eligible); f01 in org2.
insert into public.employees (id, organization_id, first_name, last_name, work_email, department_id, hire_date, stage, exit_date) values
  ('50000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', 'Ana', 'Uno', 'ana-' || current_setting('test.run') || '@sv-one.com', '40000000-0000-0000-0000-0000000000a1', '2020-01-10', 'active', null),
  ('50000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', 'Beto', 'Uno', 'beto-' || current_setting('test.run') || '@sv-one.com', '40000000-0000-0000-0000-0000000000a1', '2020-01-10', 'active', null),
  ('50000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', 'Caro', 'Uno', 'caro-' || current_setting('test.run') || '@sv-one.com', '40000000-0000-0000-0000-0000000000a1', '2020-01-10', 'active', null),
  ('50000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', 'Dani', 'Uno', 'dani-' || current_setting('test.run') || '@sv-one.com', '40000000-0000-0000-0000-0000000000a1', '2020-01-10', 'active', null),
  ('50000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', 'Eva', 'Uno', 'eva-' || current_setting('test.run') || '@sv-one.com', '40000000-0000-0000-0000-0000000000a1', '2020-01-10', 'active', null),
  ('50000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', 'Fede', 'Uno', 'fede-' || current_setting('test.run') || '@sv-one.com', '40000000-0000-0000-0000-0000000000a1', '2025-06-10', 'active', null),
  ('50000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001', 'Gabi', 'Uno', null, '40000000-0000-0000-0000-0000000000a1', '2020-01-10', 'active', null),
  ('50000000-0000-0000-0000-000000000008', '10000000-0000-0000-0000-000000000001', 'Hugo', 'Uno', 'hugo-' || current_setting('test.run') || '@sv-one.com', '40000000-0000-0000-0000-0000000000a1', '2020-01-10', 'exited', '2024-01-10'),
  ('50000000-0000-0000-0000-000000000009', '10000000-0000-0000-0000-000000000001', 'Ines', 'Uno', 'ines-' || current_setting('test.run') || '@sv-one.com', '40000000-0000-0000-0000-0000000000a2', '2020-01-10', 'active', null),
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000002', 'Ana', 'Dos', 'ana-' || current_setting('test.run') || '@sv-two.com', '40000000-0000-0000-0000-0000000000b1', '2020-01-10', 'active', null);

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = act;
$$;

-- Question copy used by every campaign of the tests.
create or replace function pg_temp.qs() returns jsonb language sql as $$
  select '[{"id": "q1", "type": "scale", "text": "Q1", "dimension": "engagement", "required": true},
           {"id": "q2", "type": "nps", "text": "Q2", "dimension": "enps"},
           {"id": "q3", "type": "text", "text": "Q3"},
           {"id": "q4", "type": "yes_no", "text": "Q4", "tone": "negative"}]'::jsonb;
$$;

-- 22-char nonce and 64-hex hash derived from a short label (the real ones come from the Worker).
create or replace function pg_temp.nonce(label text) returns text language sql as $$
  select rpad(regexp_replace(label, '[^A-Za-z0-9]', '', 'g'), 22, 'x');
$$;
create or replace function pg_temp.h(label text) returns text language sql as $$
  select encode(extensions.digest(label, 'sha256'), 'hex');
$$;

-- Invites array for a list of employee suffixes (e.g. array['01','02']).
create or replace function pg_temp.invites(sfx text[], label text default 'L') returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('employeeId', ('50000000-0000-0000-0000-0000000000' || s)::uuid,
    'tokenNonce', pg_temp.nonce(label || s), 'tokenHash', pg_temp.h(label || s)))
  from unnest(sfx) s;
$$;

create or replace function pg_temp.payload(audience jsonb, name text default 'Pulse',
  opens timestamptz default null, closes timestamptz default now() + interval '10 days') returns jsonb language sql as $$
  select jsonb_strip_nulls(jsonb_build_object('name', name, 'categoryKey', 'pulse', 'questions', pg_temp.qs(),
    'audience', audience, 'opensAt', opens, 'closesAt', closes, 'reminderOffsetsDays', jsonb_build_array(3)));
$$;

-- Direct campaign row (as the test owner) for result tests.
create or replace function pg_temp.campaign(id uuid, status public.survey_status default 'closed',
  org uuid default '10000000-0000-0000-0000-000000000001') returns void language sql as $$
  insert into public.survey_campaigns (id, organization_id, name, category_key, audience, questions, status, opens_at,
    closes_at, closed_at)
  values (id, org, 'C ' || left(id::text, 8), 'pulse', '{"type": "all"}', pg_temp.qs(), status, now() - interval '5 days',
    now() + interval '5 days', case when status = 'open' then null else now() end);
$$;

-- n synthetic responses in a department (optional answers controlled by flags).
create or replace function pg_temp.responses(campaign uuid, dept text, n int, with_text boolean default true,
  with_q2 boolean default true, band public.survey_tenure_band default 'gt_3y') returns void language sql as $$
  insert into public.survey_responses (organization_id, campaign_id, submitted_on, department_id, tenure_band, answers)
  select '10000000-0000-0000-0000-000000000001', campaign, current_date,
    ('40000000-0000-0000-0000-0000000000' || dept)::uuid, band,
    jsonb_strip_nulls(jsonb_build_object('q1', 1 + (g % 5), 'q2', case when with_q2 then g % 11 end,
      'q3', case when with_text then 'comment ' || dept || '-' || g end, 'q4', g % 2 = 0))
  from generate_series(1, n) g;
$$;


select plan(30);

create or replace function pg_temp.seed_limit(bucket text, window_seconds int, hits int) returns void language sql security definer as $$
  insert into private.rate_limits (bucket, window_start, hits)
  values (bucket, to_timestamp(floor(extract(epoch from now()) / window_seconds) * window_seconds), hits);
$$;

update public.employees set hire_date = current_date - interval '2 years' where id = '50000000-0000-0000-0000-000000000006';

-- Campaigns: o1 open, k1 closed, x1 cancelled, f1 opens tomorrow.
select pg_temp.campaign('70000000-0000-0000-0000-0000000000a1', 'open');
select pg_temp.campaign('70000000-0000-0000-0000-0000000000a2', 'closed');
select pg_temp.campaign('70000000-0000-0000-0000-0000000000a3', 'cancelled');
insert into public.survey_campaigns (id, organization_id, name, category_key, audience, questions, opens_at, closes_at)
values ('70000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', 'Future', 'pulse', '{"type": "all"}',
  pg_temp.qs(), now() + interval '1 day', now() + interval '5 days');

insert into public.survey_invitations (organization_id, campaign_id, employee_id, token_nonce, token_hash, expires_at, revoked_at, responded) values
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-000000000006', pg_temp.nonce('ok'), pg_temp.h('ok'), now() + interval '5 days', null, false),
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-000000000002', pg_temp.nonce('exp'), pg_temp.h('exp'), now() - interval '1 minute', null, false),
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-000000000003', pg_temp.nonce('rev'), pg_temp.h('rev'), now() + interval '5 days', now(), false),
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-000000000001', pg_temp.nonce('closed'), pg_temp.h('closed'), now() + interval '5 days', null, false),
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-000000000001', pg_temp.nonce('canc'), pg_temp.h('canc'), now() + interval '5 days', null, false),
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a4', '50000000-0000-0000-0000-000000000001', pg_temp.nonce('fut'), pg_temp.h('fut'), now() + interval '5 days', null, false),
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-000000000004', pg_temp.nonce('rl'), pg_temp.h('rl'), now() + interval '5 days', null, false),
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-000000000005', pg_temp.nonce('bad'), pg_temp.h('bad'), now() + interval '5 days', null, false);

-- Only the secret key (service_role) runs the public functions.
select ok(not has_function_privilege('authenticated', 'public.survey_resolve(text, inet)', 'execute')
          and not has_function_privilege('anon', 'public.survey_resolve(text, inet)', 'execute')
          and not has_function_privilege('authenticated', 'public.survey_submit(text, jsonb, inet)', 'execute')
          and not has_function_privilege('anon', 'public.survey_submit(text, jsonb, inet)', 'execute'),
  'survey_resolve / survey_submit are not executable by authenticated or anon');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.survey_resolve(pg_temp.h('ok'), '10.0.0.1')$$, '42501', null, 'the owner cannot call survey_resolve');

select pg_temp.as_service();
-- resolve
select is(public.survey_resolve(pg_temp.h('nope'), '10.0.0.1') ->> 'status', 'invalid', 'unknown token is invalid');
select is(public.survey_resolve('not-a-hash', '10.0.0.1') ->> 'status', 'invalid', 'malformed token is invalid');
select is(public.survey_resolve(pg_temp.h('exp'), '10.0.0.1') ->> 'status', 'invalid', 'expired token is invalid');
select is(public.survey_resolve(pg_temp.h('rev'), '10.0.0.1') ->> 'status', 'invalid', 'revoked token is invalid');
select is(public.survey_resolve(pg_temp.h('canc'), '10.0.0.1') ->> 'status', 'invalid', 'token of a cancelled campaign is invalid');
select is(public.survey_resolve(pg_temp.h('closed'), '10.0.0.1') ->> 'status', 'closed', 'token of a closed campaign reads closed');
select is(public.survey_resolve(pg_temp.h('fut'), '10.0.0.1') ->> 'status', 'not_open', 'campaign not open yet');
select is(public.survey_resolve(pg_temp.h('ok'), '10.0.0.1') ->> 'status', 'open', 'valid token resolves open');
select is(public.survey_resolve(pg_temp.h('ok'), '10.0.0.1') -> 'questions', pg_temp.qs(), 'resolve returns the frozen questions');
select ok(public.survey_resolve(pg_temp.h('ok'), '10.0.0.1')::text !~* '(fede|employee|email|department|Area A|50000000)',
  'resolve never returns the person''s name, mail, area or ids');
select pg_temp.logout();
select ok(not exists (select 1 from private.rate_limits where bucket = 'sv:resolve:tok:' || pg_temp.h('nope'))
          and exists (select 1 from private.rate_limits where bucket = 'sv:resolve:tok:' || pg_temp.h('ok')),
  'only a real invitation creates a token bucket (random hashes do not)');

-- submit: invalid answers
select pg_temp.as_service();
select is(public.survey_submit(pg_temp.h('bad'), '{"q2": 5}', '10.0.0.2') ->> 'status', 'invalid_answers', 'missing required answer');
select is(public.survey_submit(pg_temp.h('bad'), '{"q1": 6}', '10.0.0.2') ->> 'status', 'invalid_answers', 'scale out of range');
select is(public.survey_submit(pg_temp.h('bad'), '{"q1": 3, "zz": 1}', '10.0.0.2') ->> 'status', 'invalid_answers', 'unknown question');
select is(public.survey_submit(pg_temp.h('bad'), '{"q1": 3, "q4": "yes"}', '10.0.0.2') ->> 'status', 'invalid_answers', 'yes_no must be boolean');
select is(public.survey_submit(pg_temp.h('bad'), '{"q1": 2.5}', '10.0.0.2') ->> 'status', 'invalid_answers', 'scale must be an integer');
select pg_temp.logout();
select is((select count(*)::int from public.survey_responses where campaign_id = '70000000-0000-0000-0000-0000000000a1')
          + (select count(*)::int from public.survey_invitations where token_hash = pg_temp.h('bad') and responded), 0,
  'invalid answers store nothing');

-- submit: ok, then responded
select pg_temp.as_service();
select is(public.survey_submit(pg_temp.h('ok'), '{"q1": 4, "q2": 9, "q3": "  hello  ", "q4": false}', '10.0.0.2') ->> 'status', 'ok',
  'valid answers are accepted');
select is(public.survey_submit(pg_temp.h('ok'), '{"q1": 4}', '10.0.0.2') ->> 'status', 'responded', 'an invitation responds only once');
select is(public.survey_resolve(pg_temp.h('ok'), '10.0.0.1') ->> 'status', 'responded', 'resolve reports responded');
select is(public.survey_submit(pg_temp.h('exp'), '{"q1": 4}', '10.0.0.2') ->> 'status', 'invalid', 'expired token cannot submit');
select is(public.survey_submit(pg_temp.h('closed'), '{"q1": 4}', '10.0.0.2') ->> 'status', 'closed', 'closed campaign cannot receive answers');
select is(public.survey_submit(pg_temp.h('canc'), '{"q1": 4}', '10.0.0.2') ->> 'status', 'invalid', 'cancelled campaign cannot receive answers');
select pg_temp.logout();

select is((select count(*)::int from public.survey_responses where campaign_id = '70000000-0000-0000-0000-0000000000a1'), 1,
  'exactly one response stored');
select is((select jsonb_build_object('d', department_id, 'b', tenure_band, 'on', submitted_on = private.org_today(organization_id),
             't', answers ->> 'q3')
           from public.survey_responses where campaign_id = '70000000-0000-0000-0000-0000000000a1'),
  jsonb_build_object('d', '40000000-0000-0000-0000-0000000000a1', 'b', 'y1_3', 'on', true, 't', 'hello'),
  'response stores the frozen segment (area, tenure band), the org-local day and trimmed text');
select is((select responded from public.survey_invitations where token_hash = pg_temp.h('ok')), true,
  'the invitation is marked responded');
select is(pg_temp.audits('survey.submitted') + (select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001'), 0, 'submitting is never audited');

-- Rate limits.
select pg_temp.seed_limit('sv:submit:tok:' || pg_temp.h('rl'), 3600, 5);
select pg_temp.as_service();
select is(public.survey_submit(pg_temp.h('rl'), '{"q1": 4}', '10.0.0.3') ->> 'status', 'rate_limited', 'token submit rate limit');
select pg_temp.logout();

select * from finish();
rollback;

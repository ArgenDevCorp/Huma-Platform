-- B5 survey RPCs: templates, preview and launch (audience validation), close, cancel, reminders,
-- expiry, lifecycle uniqueness and invitations, settings, goals and audit (docs/B5-DESIGN.md 2.4, 2.5, 3).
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


select plan(77);

-- ---------------------------------------------------------------- templates
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select set_config('test.tpl', public.upsert_survey_template('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'Mine', 'categoryKey', 'pulse', 'questions', pg_temp.qs()))::text, true)$$,
  'surveys:edit creates a custom template');
select is((select source::text from public.survey_templates where id = current_setting('test.tpl')::uuid), 'custom',
  'template without humaKey is custom');
select is(public.upsert_survey_template('10000000-0000-0000-0000-000000000001', current_setting('test.tpl')::uuid,
  jsonb_build_object('name', 'Mine 2', 'categoryKey', 'climate', 'questions', pg_temp.qs())),
  current_setting('test.tpl')::uuid, 'update returns the same id');
select set_config('test.huma', public.upsert_survey_template('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'Pulso', 'categoryKey', 'pulse', 'questions', pg_temp.qs(), 'humaKey', 'pulse-semanal'))::text, true);
select is(public.upsert_survey_template('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'Pulso otra vez', 'categoryKey', 'pulse', 'questions', pg_temp.qs(), 'humaKey', 'pulse-semanal')),
  current_setting('test.huma')::uuid, 'copying a HUMA template twice returns the existing copy');
select throws_ok($$select public.upsert_survey_template('10000000-0000-0000-0000-000000000001', null,
  '{"name": "Bad", "categoryKey": "pulse", "questions": [{"id": "Q 1", "type": "scale", "text": "x"}]}')$$,
  '22023', null, 'invalid question id is rejected');
select throws_ok($$select public.upsert_survey_template('10000000-0000-0000-0000-000000000001', null,
  '{"name": "Bad", "categoryKey": "pulse", "questions": [{"id": "q1", "type": "scale", "text": "x", "dimension": "Compromiso"}]}')$$,
  '22023', null, 'dimension outside the closed list is rejected');
select lives_ok($$select public.archive_survey_template('10000000-0000-0000-0000-000000000001', current_setting('test.tpl')::uuid)$$,
  'surveys:edit archives a template');
select is(pg_temp.audits('survey_template.created') + pg_temp.audits('survey_template.updated')
          + pg_temp.audits('survey_template.archived'), 4, 'template changes are audited');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.upsert_survey_template('10000000-0000-0000-0000-000000000001', null,
  jsonb_build_object('name', 'X', 'categoryKey', 'pulse', 'questions', pg_temp.qs()))$$,
  '42501', null, 'surveys:view cannot create templates');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.archive_survey_template('10000000-0000-0000-0000-000000000001', current_setting('test.tpl')::uuid)$$,
  '42501', null, 'owner of another org cannot archive');
select throws_ok($$select public.archive_survey_template('10000000-0000-0000-0000-000000000002', current_setting('test.tpl')::uuid)$$,
  'P0002', null, 'a template of another org is not found from the own org');

-- ---------------------------------------------------------------- preview / launch
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((public.survey_launch_preview('10000000-0000-0000-0000-000000000001',
  '{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}') -> 'excludedNoEmail')::int, 1,
  'preview counts the people left out for lacking a work mail');
select is(jsonb_array_length(public.survey_launch_preview('10000000-0000-0000-0000-000000000001',
  '{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}') -> 'eligible'), 6,
  'preview: 6 eligible (active, with mail, in the area)');

select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}'),
  pg_temp.invites(array['01','02','03','04','05','06']) || jsonb_build_array(jsonb_build_object('employeeId',
    '50000000-0000-0000-0000-0000000000f1', 'tokenNonce', pg_temp.nonce('x'), 'tokenHash', pg_temp.h('x')))) $$,
  '42501', null, 'launch rejects an employee of another organization');
select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}'),
  pg_temp.invites(array['01','02','03','04','05','06','08'])) $$,
  '42501', null, 'launch rejects an inactive (exited) employee');
select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}'),
  pg_temp.invites(array['01','02','03','04','05','06','07'])) $$,
  '42501', null, 'launch rejects an employee without work mail');
select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}'),
  pg_temp.invites(array['01','02','03','04','05','06','09'])) $$,
  '42501', null, 'launch rejects an employee outside the audience');
select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}'),
  pg_temp.invites(array['01','02','03','04','05'])) $$,
  'P0001', 'audience_changed', 'launch rejects an invite set that is not exactly the eligible one');
select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a2"]}'),
  pg_temp.invites(array['09'])) $$,
  'P0001', 'audience_too_small', 'launch rejects an audience of fewer than 5');
select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}', 'Bad', null, now() + interval '120 days'),
  pg_temp.invites(array['01','02','03','04','05','06'])) $$,
  '22023', null, 'launch rejects a closing date beyond 90 days');

-- Security review: the invite set (token hashes) must be staged by the Worker with the service
-- role; a member calling launch_survey directly cannot pick the tokens.
select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}'),
  pg_temp.invites(array['01','02','03','04','05','06'])) $$,
  '42501', null, 'launch rejects an invite set that was not staged by the service role');
select throws_ok($$select public.survey_stage_invites('10000000-0000-0000-0000-000000000001',
  pg_temp.invites(array['01','02','03','04','05','06']))$$,
  '42501', null, 'authenticated cannot stage invites');
select pg_temp.as_anon();
select throws_ok($$select public.survey_stage_invites('10000000-0000-0000-0000-000000000001',
  pg_temp.invites(array['01','02','03','04','05','06']))$$,
  '42501', null, 'anon cannot stage invites');
select pg_temp.as_service();
select public.survey_stage_invites('10000000-0000-0000-0000-000000000002', pg_temp.invites(array['01','02','03','04','05','06']));
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}'),
  pg_temp.invites(array['01','02','03','04','05','06'])) $$,
  '42501', null, 'launch rejects an invite set staged for another organization');
select pg_temp.as_service();
select public.survey_stage_invites('10000000-0000-0000-0000-000000000001', pg_temp.invites(array['01','02','03','04','05','06']));
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');

select lives_ok($$select set_config('test.c1', (public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}'),
  pg_temp.invites(array['01','02','03','04','05','06'])) ->> 'campaignId'), true)$$, 'launch succeeds');
select throws_ok($$select public.launch_survey('10000000-0000-0000-0000-000000000001',
  pg_temp.payload('{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a1"]}', 'Again'),
  pg_temp.invites(array['01','02','03','04','05','06'])) $$,
  '42501', null, 'a staged invite set is consumed by one launch');
select pg_temp.logout();
select is((select invited_count from public.survey_campaigns where id = current_setting('test.c1')::uuid), 6,
  'campaign counts 6 invited');
select is((select excluded_no_email from public.survey_campaigns where id = current_setting('test.c1')::uuid), 1,
  'campaign stores how many were left out without mail');
select is((select count(*)::int from public.survey_invitations where campaign_id = current_setting('test.c1')::uuid
           and expires_at = (select closes_at from public.survey_campaigns where id = current_setting('test.c1')::uuid)), 6,
  'one invitation per person, expiring when the campaign closes');
select is((select count(*)::int from public.email_outbox where kind = 'survey_invitation' and link_table = 'survey_invitations'
           and link_purpose = 'survey' and params ->> 'campaignId' = current_setting('test.c1')), 6,
  'one survey_invitation mail queued per invitation');
select is((select count(*)::int from public.email_outbox where kind = 'survey_invitation'
           and params ->> 'campaignId' = current_setting('test.c1')
           and (params ? 'token' or params::text ~ '[0-9a-f]{64}')), 0, 'no token or hash in the outbox params');
select is(pg_temp.audits('survey.launched'), 1, 'launch is audited');
select is((select metadata from public.audit_log where action = 'survey.launched'
           and organization_id = '10000000-0000-0000-0000-000000000001'), '{"invited": 6, "minGroup": 3}'::jsonb,
  'launch audit carries the count and the minimum in force (3, flag on)');

-- Render context: link while the invitation is pending, campaign name in params.
select is((public.email_render_context((select id from public.email_outbox where kind = 'survey_invitation'
  and params ->> 'campaignId' = current_setting('test.c1') order by id limit 1)) -> 'link' ->> 'purpose'), 'survey',
  'render context returns the survey link of a pending invitation');
select is((public.email_render_context((select id from public.email_outbox where kind = 'survey_invitation'
  and params ->> 'campaignId' = current_setting('test.c1') order by id limit 1)) -> 'params' ->> 'campaignName'), 'Pulse',
  'render context adds the campaign name');

-- surveys:view cannot launch, close or cancel.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.close_survey('10000000-0000-0000-0000-000000000001', current_setting('test.c1')::uuid)$$,
  '42501', null, 'surveys:view cannot close');
select is((select count(*)::int from public.list_survey_campaigns('10000000-0000-0000-0000-000000000001')), 1,
  'surveys:view lists campaigns');

-- ---------------------------------------------------------------- reminders / close / cancel
select pg_temp.as_service();
select is(public.survey_due_reminders(now() + interval '8 days'), 6, 'reminders are queued 3 days before closing');
select is(public.survey_due_reminders(now() + interval '8 days'), 0, 'a reminder is queued only once per offset');
select pg_temp.logout();
select is((select count(*)::int from public.email_outbox where kind = 'survey_reminder'
           and params ->> 'campaignId' = current_setting('test.c1')), 6, 'six reminder mails queued');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.close_survey('10000000-0000-0000-0000-000000000001', current_setting('test.c1')::uuid)$$,
  'surveys:edit closes');
select throws_ok($$select public.close_survey('10000000-0000-0000-0000-000000000001', current_setting('test.c1')::uuid)$$,
  'P0001', 'campaign_not_open', 'closing twice fails');
select throws_ok($$select public.cancel_survey('10000000-0000-0000-0000-000000000001', current_setting('test.c1')::uuid)$$,
  'P0001', 'campaign_not_open', 'a closed campaign cannot be cancelled');
select pg_temp.logout();
select is((select count(*)::int from public.survey_invitations where campaign_id = current_setting('test.c1')::uuid
           and revoked_at is null), 0, 'closing revokes the pending invitations');
select ok((public.email_render_context((select id from public.email_outbox where kind = 'survey_invitation'
  and params ->> 'campaignId' = current_setting('test.c1') order by id limit 1)) -> 'link') = 'null'::jsonb,
  'render context gives no link after closing');
select is(pg_temp.audits('survey.closed'), 1, 'close is audited');

-- Cancel: deletes responses and invitations, audited with the count.
select pg_temp.campaign('70000000-0000-0000-0000-0000000000c1', 'open');
select pg_temp.responses('70000000-0000-0000-0000-0000000000c1', 'a1', 3);
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.cancel_survey('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000c1')$$,
  'surveys:edit cancels');
select pg_temp.logout();
select is((select count(*)::int from public.survey_responses where campaign_id = '70000000-0000-0000-0000-0000000000c1'), 0,
  'cancelling deletes the responses');
select is((select metadata from public.audit_log where action = 'survey.cancelled'
           and organization_id = '10000000-0000-0000-0000-000000000001'), '{"deletedResponses": 3}'::jsonb,
  'cancel is audited with the deleted count');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.list_survey_campaigns('10000000-0000-0000-0000-000000000001')
           where id = '70000000-0000-0000-0000-0000000000c1'), 0, 'cancelled campaigns are not listed');

-- Expired campaigns close from the cron.
select pg_temp.logout();
select pg_temp.campaign('70000000-0000-0000-0000-0000000000c2', 'open');
select pg_temp.as_service();
select is(public.survey_close_expired(now() + interval '6 days'), 1, 'survey_close_expired closes the expired campaign');
select pg_temp.logout();

-- ---------------------------------------------------------------- lifecycle
insert into public.survey_campaigns (organization_id, kind, name, category_key, audience, questions, reminder_offsets_days)
values ('10000000-0000-0000-0000-000000000001', 'lifecycle_exit', 'Exit', 'lifecycle', '{"type": "lifecycle"}', pg_temp.qs(), '{}');
select throws_ok($$insert into public.survey_campaigns (organization_id, kind, name, category_key, audience, questions, reminder_offsets_days)
  values ('10000000-0000-0000-0000-000000000001', 'lifecycle_exit', 'Exit 2', 'lifecycle', '{"type": "lifecycle"}', pg_temp.qs(), '{}')$$,
  '23505', null, 'only one open lifecycle campaign per kind and organization');

-- Lifecycle: survey_lifecycle_due opens the continuous campaign from the org's HUMA copy and
-- lists who to invite; survey_issue_lifecycle_invites re-validates and queues the mail.
update public.survey_campaigns set status = 'closed', closed_at = now()
where organization_id = '10000000-0000-0000-0000-000000000001' and kind = 'lifecycle_exit';
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.survey_ensure_lifecycle_templates('[]')$$, '42501', null,
  'survey_ensure_lifecycle_templates is service_role only');
select pg_temp.as_service();
select is(public.survey_ensure_lifecycle_templates(jsonb_build_array(
  jsonb_build_object('humaKey', 'lifecycle-onboarding', 'locale', 'es', 'name', 'Primer mes', 'questions', pg_temp.qs()),
  jsonb_build_object('humaKey', 'lifecycle-exit', 'locale', 'es', 'name', 'Salida', 'questions', pg_temp.qs()),
  jsonb_build_object('humaKey', 'lifecycle-onboarding', 'locale', 'en', 'name', 'First month', 'questions', pg_temp.qs()))) >= 4,
  true, 'lifecycle template copies are created for every organization in its locale');
select is(public.survey_ensure_lifecycle_templates(jsonb_build_array(
  jsonb_build_object('humaKey', 'lifecycle-onboarding', 'locale', 'es', 'name', 'Primer mes', 'questions', pg_temp.qs()))), 0,
  'existing copies are kept');
select pg_temp.logout();
-- e06 reaches day 30 today; e01 was hired long ago.
update public.employees set hire_date = private.org_today(organization_id) - 30, stage = 'onboarding'
where id = '50000000-0000-0000-0000-000000000006';
select pg_temp.as_service();
select results_eq($$select employee_id from public.survey_lifecycle_due(now() + interval '1 minute')$$,
  $$values ('50000000-0000-0000-0000-000000000006'::uuid)$$,
  'lifecycle_due opens the onboarding campaign and lists the person at day 30');
select is((select count(*)::int from public.survey_campaigns where organization_id = '10000000-0000-0000-0000-000000000001'
           and kind = 'lifecycle_onboarding' and status = 'open'), 1, 'one continuous onboarding campaign is open');
select set_config('test.lc', (select id::text from public.survey_campaigns where organization_id = '10000000-0000-0000-0000-000000000001'
  and kind = 'lifecycle_onboarding' and status = 'open'), true);
select is(public.survey_issue_lifecycle_invites(jsonb_build_array(
  jsonb_build_object('campaignId', current_setting('test.lc'), 'employeeId', '50000000-0000-0000-0000-000000000006',
    'tokenNonce', pg_temp.nonce('lc6'), 'tokenHash', pg_temp.h('lc6')),
  jsonb_build_object('campaignId', current_setting('test.lc'), 'employeeId', '50000000-0000-0000-0000-000000000001',
    'tokenNonce', pg_temp.nonce('lc1'), 'tokenHash', pg_temp.h('lc1')))), 1,
  'issue_lifecycle_invites skips the ineligible person');
select is(public.survey_issue_lifecycle_invites(jsonb_build_array(
  jsonb_build_object('campaignId', current_setting('test.lc'), 'employeeId', '50000000-0000-0000-0000-000000000006',
    'tokenNonce', pg_temp.nonce('lc6b'), 'tokenHash', pg_temp.h('lc6b')))), 0,
  'a person is invited once per lifecycle campaign');
select is((select count(*)::int from public.survey_lifecycle_due(now() + interval '1 minute')), 0,
  'nobody left to invite');
select pg_temp.logout();
select is((select invited_count from public.survey_campaigns where id = current_setting('test.lc')::uuid), 1,
  'lifecycle campaign counts the invitation');

-- Exit: an offboarding started after the campaign opened.
update public.employees set stage = 'offboarding', exit_date = current_date + 10
where id = '50000000-0000-0000-0000-000000000009';
insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date, created_at)
values ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-000000000009', 'offboarding_started', current_date,
  now() + interval '2 minutes');
select pg_temp.as_service();
select results_eq($$select employee_id from public.survey_lifecycle_due(now() + interval '3 minutes')
                    where organization_id = '10000000-0000-0000-0000-000000000001'$$,
  $$values ('50000000-0000-0000-0000-000000000009'::uuid)$$, 'lifecycle_due lists the person whose exit started');
select is(public.survey_issue_lifecycle_invites(jsonb_build_array(jsonb_build_object(
  'campaignId', (select id from public.survey_campaigns where organization_id = '10000000-0000-0000-0000-000000000001'
                 and kind = 'lifecycle_exit' and status = 'open'),
  'employeeId', '50000000-0000-0000-0000-000000000009', 'tokenNonce', pg_temp.nonce('ex9'), 'tokenHash', pg_temp.h('ex9')))), 1,
  'exit invitation issued');
select pg_temp.logout();
select is((select count(*)::int from public.email_outbox where kind = 'survey_invitation' and recipient_id = '50000000-0000-0000-0000-000000000009'),
  1, 'exit invitation mail queued');

-- Demo seed: refuses an organization that is not the demo one.
select pg_temp.as_service();
select throws_ok($$select public.survey_seed_responses('10000000-0000-0000-0000-000000000001', current_setting('test.c1')::uuid, '[]')$$,
  '42501', null, 'survey_seed_responses refuses a non-demo organization');
select pg_temp.logout();
select ok(not has_function_privilege('authenticated', 'public.survey_seed_responses(uuid, uuid, jsonb)', 'execute'),
  'survey_seed_responses is not executable by authenticated');

-- Settings: disabling closes the running lifecycle campaign of that kind.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.save_survey_settings('10000000-0000-0000-0000-000000000001', '{"lifecycleOnboardingEnabled": false}')$$,
  '42501', null, 'surveys:view cannot change settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.save_survey_settings('10000000-0000-0000-0000-000000000001', '{"other": true}')$$,
  '22023', null, 'unknown settings keys are rejected');
select lives_ok($$select public.save_survey_settings('10000000-0000-0000-0000-000000000001', '{"lifecycleOnboardingEnabled": false}')$$,
  'surveys:edit disables the onboarding survey');
select is((select status::text from public.survey_campaigns where id = current_setting('test.lc')::uuid), 'closed',
  'disabling closes the running onboarding campaign');
select pg_temp.as_service();
select is((select count(*)::int from public.survey_lifecycle_due(now() + interval '1 minute')), 0,
  'a disabled lifecycle survey is not reopened');
select pg_temp.logout();
select is(pg_temp.audits('survey_settings.updated'), 1, 'settings change is audited');

-- Analytics goals: analytics:edit only.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.set_analytics_goals('10000000-0000-0000-0000-000000000001', '{"favorability": 80, "enps": 30, "turnover": 12, "earlyExit": 25, "onboarding": 90, "costPerExit": 6000}')$$,
  '42501', null, 'surveys:edit cannot set analytics goals');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.set_analytics_goals('10000000-0000-0000-0000-000000000001', '{"favorability": 101, "enps": 30, "turnover": 12, "earlyExit": 25, "onboarding": 90, "costPerExit": 6000}')$$,
  '22023', null, 'out-of-range goal is rejected');
select lives_ok($$select public.set_analytics_goals('10000000-0000-0000-0000-000000000001', '{"favorability": 80, "enps": -10, "turnover": 12, "earlyExit": 25, "onboarding": 90, "costPerExit": 6000}')$$,
  'analytics:edit sets goals');
select is((select favorability_target::int * 1000 + enps_target from public.analytics_goals
           where organization_id = '10000000-0000-0000-0000-000000000001'), 79990, 'goals stored (80 / -10)');
select pg_temp.logout();
select is(pg_temp.audits('analytics_goals.updated'), 1, 'goals change is audited');

select * from finish();
rollback;

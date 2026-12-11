-- B5 survey results and participation: minimum of 5 on the server for the total, every question,
-- every group (primary and secondary suppression), comments and participation (docs/B5-DESIGN.md 1, 4.3, 4.4).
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

-- Direct campaign row (as the test owner) for result tests. These rows freeze the B5 minimum of 5,
-- like the campaigns launched before the survey_privacy_v2 flag was turned on: the suppression rules
-- below are written for 5. The current minimum of 3 is covered in notes_survey_privacy.test.sql.
create or replace function pg_temp.campaign(id uuid, status public.survey_status default 'closed',
  org uuid default '10000000-0000-0000-0000-000000000001') returns void language sql as $$
  insert into public.survey_campaigns (id, organization_id, name, category_key, audience, questions, status, opens_at,
    closes_at, closed_at, min_group)
  values (id, org, 'C ' || left(id::text, 8), 'pulse', '{"type": "all"}', pg_temp.qs(), status, now() - interval '5 days',
    now() + interval '5 days', case when status = 'open' then null else now() end, 5);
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


select plan(33);

-- R1: A 7, B 6, C 3 responses (closed).
select pg_temp.campaign('70000000-0000-0000-0000-0000000000e1');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e1', 'a1', 7);
select pg_temp.responses('70000000-0000-0000-0000-0000000000e1', 'a2', 6);
select pg_temp.responses('70000000-0000-0000-0000-0000000000e1', 'a3', 3);
-- R2: tenure lt_1y 2, y1_3 2, gt_3y 8 (two small groups that add up to less than 5).
select pg_temp.campaign('70000000-0000-0000-0000-0000000000e2');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e2', 'a1', 2, true, true, 'lt_1y');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e2', 'a1', 2, true, true, 'y1_3');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e2', 'a1', 8, true, true, 'gt_3y');
-- R3: A 6 (all answer q2), B 6 (only 3 answer q2).
select pg_temp.campaign('70000000-0000-0000-0000-0000000000e3');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e3', 'a1', 6);
select pg_temp.responses('70000000-0000-0000-0000-0000000000e3', 'a2', 3);
select pg_temp.responses('70000000-0000-0000-0000-0000000000e3', 'a2', 3, true, false);
-- R4: 5 responses, only 4 with a comment.
select pg_temp.campaign('70000000-0000-0000-0000-0000000000e4');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e4', 'a1', 4);
select pg_temp.responses('70000000-0000-0000-0000-0000000000e4', 'a1', 1, false);
-- R8: A 10 (all answer q2), B 6 and C 3 with one q2 answer each (hidden groups must not be
-- recoverable as total minus visible, per question).
select pg_temp.campaign('70000000-0000-0000-0000-0000000000e8');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e8', 'a1', 10);
select pg_temp.responses('70000000-0000-0000-0000-0000000000e8', 'a2', 1);
select pg_temp.responses('70000000-0000-0000-0000-0000000000e8', 'a2', 5, true, false);
select pg_temp.responses('70000000-0000-0000-0000-0000000000e8', 'a3', 1);
select pg_temp.responses('70000000-0000-0000-0000-0000000000e8', 'a3', 2, true, false);
-- R5: 4 responses. R6: open with 10.
select pg_temp.campaign('70000000-0000-0000-0000-0000000000e5');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e5', 'a1', 4);
select pg_temp.campaign('70000000-0000-0000-0000-0000000000e6', 'open');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e6', 'a1', 10);

create or replace function pg_temp.res(c text, cut text default 'none', period text default null) returns jsonb language sql as $$
  select public.survey_results('10000000-0000-0000-0000-000000000001', ('70000000-0000-0000-0000-0000000000' || c)::uuid, cut, period);
$$;
-- Every visible group of every question, as {key, n}.
create or replace function pg_temp.visible_groups(r jsonb) returns setof jsonb language sql as $$
  select g from jsonb_array_elements(r -> 'questions') q, jsonb_array_elements(coalesce(q -> 'groups', '[]')) g
  where not coalesce((g ->> 'suppressed')::boolean, false);
$$;
-- Questions whose hidden part (total minus the visible groups) counts 1 to 4: must be none.
create or replace function pg_temp.deducible(r jsonb) returns text[] language sql as $$
  select coalesce(array_agg(q ->> 'id'), '{}') from jsonb_array_elements(r -> 'questions') q
  where q ? 'groups' and ((q #>> '{total,n}')::int - (select coalesce(sum((g ->> 'n')::int), 0)
    from jsonb_array_elements(q -> 'groups') g where not coalesce((g ->> 'suppressed')::boolean, false))) between 1 and 4;
$$;
create or replace function pg_temp.question(r jsonb, id text) returns jsonb language sql as $$
  select q from jsonb_array_elements(r -> 'questions') q where q ->> 'id' = id;
$$;

select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select pg_temp.res('e1')$$, '42501', null, 'member without surveys access cannot read results');
select throws_ok($$select public.survey_participation('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000e1')$$,
  '42501', null, 'member without surveys access cannot read participation');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select pg_temp.res('e1')$$, '42501', null, 'owner of another org cannot read results');
select throws_ok($$select public.survey_results('10000000-0000-0000-0000-000000000002', '70000000-0000-0000-0000-0000000000e1')$$,
  'P0002', null, 'a campaign of another org is not found from the own org');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select pg_temp.res('e1', 'department_x_tenure')$$, '22023', null, 'crossed cuts are not accepted');

-- Total and not closed.
select is(pg_temp.res('e5'), '{"status": "insufficient", "minGroup": 5}'::jsonb, 'fewer than 5 responses: nothing but the status');
select is(pg_temp.res('e6'), '{"status": "not_closed"}'::jsonb, 'an open campaign shows no results');
select is((pg_temp.res('e1') ->> 'n')::int, 16, 'closed campaign: total n');
select is((pg_temp.question(pg_temp.res('e1'), 'q1') #>> '{total,n}')::int, 16, 'question total n');
select is((select sum(v::int)::int from jsonb_each_text(pg_temp.question(pg_temp.res('e1'), 'q1') #> '{total,dist}') x (k, v)), 16,
  'scale distribution adds up to n');
select is((select array_agg(k order by k::int) from jsonb_object_keys(pg_temp.question(pg_temp.res('e1'), 'q2') #> '{total,dist}') k),
  array['0','1','2','3','4','5','6','7','8','9','10'], 'nps distribution has keys 0..10');
select ok(pg_temp.question(pg_temp.res('e1'), 'q2') -> 'groups' is null, 'no groups without a cut');

-- Primary + secondary suppression by area.
select is((pg_temp.res('e1', 'department') ->> 'hiddenGroups')::int, 2,
  'area C (3) hidden, and area B (next smallest) hidden too so C cannot be deduced');
select is((select count(*)::int from pg_temp.visible_groups(pg_temp.res('e1', 'department')) g where (g ->> 'n')::int < 5), 0,
  'no visible group has fewer than 5');
select is((select array_agg(distinct g ->> 'key') from pg_temp.visible_groups(pg_temp.res('e1', 'department')) g),
  array['40000000-0000-0000-0000-0000000000a1'], 'only area A is visible');
select is((select count(*)::int from jsonb_array_elements(pg_temp.question(pg_temp.res('e1', 'department'), 'q1') -> 'groups') g
           where g = '{"key": null, "suppressed": true}'::jsonb), 2, 'hidden groups carry neither id nor size');
select ok(pg_temp.res('e1', 'department')::text !~ '40000000-0000-0000-0000-0000000000a[23]',
  'hidden areas are not named anywhere in the result');

-- Hidden groups adding up to less than 5 drag the remaining one.
select is((pg_temp.res('e2', 'tenure') ->> 'hiddenGroups')::int, 3, 'two small bands (2 + 2) also hide the third one');
select is((select count(*)::int from pg_temp.visible_groups(pg_temp.res('e2', 'tenure'))), 0, 'no tenure band is visible');

-- Per question inside visible groups.
select is((select count(*)::int from jsonb_array_elements(pg_temp.question(pg_temp.res('e3', 'department'), 'q2') -> 'groups') g
           where (g ->> 'suppressed')::boolean), 2,
  'q2 answered by 3 in area B: hidden there and in area A (secondary per question)');
select is((select count(*)::int from jsonb_array_elements(pg_temp.question(pg_temp.res('e3', 'department'), 'q1') -> 'groups') g
           where not coalesce((g ->> 'suppressed')::boolean, false)), 2, 'q1 still shows both areas');

-- No question can be deduced by subtraction, in any cut of any campaign.
select is((select array_agg(c || ':' || cut || ':' || d) from unnest(array['e1','e2','e3','e8']) c,
  unnest(array['department','tenure']) cut, unnest(pg_temp.deducible(pg_temp.res(c, cut))) d), null,
  'no question has a hidden part of 1 to 4 answers (total minus visible groups)');
select is((select count(*)::int from jsonb_array_elements(pg_temp.question(pg_temp.res('e8', 'department'), 'q2') -> 'groups') g
           where not coalesce((g ->> 'suppressed')::boolean, false)), 0,
  'q2 with 2 answers in the hidden areas hides area A too (otherwise total minus A = those 2 answers)');

-- Comments.
select is(pg_temp.question(pg_temp.res('e4'), 'q3'), '{"id": "q3", "type": "text", "suppressed": true}'::jsonb,
  'comments of a question with fewer than 5 answers are not returned');
select is(jsonb_array_length(pg_temp.question(pg_temp.res('e1'), 'q3') -> 'comments'), 16, 'comments with 5 or more answers');
select is((select count(*)::int from jsonb_array_elements(pg_temp.question(pg_temp.res('e1'), 'q3') -> 'comments') c
           where jsonb_typeof(c) <> 'string'), 0, 'comments are bare strings, without attributes');
select ok(pg_temp.question(pg_temp.res('e1', 'department'), 'q3') -> 'groups' is null, 'comments are never split by group');

-- Participation.
select pg_temp.logout();
insert into public.survey_invitations (organization_id, campaign_id, employee_id, token_nonce, token_hash, expires_at, responded)
select '10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000e6', ('50000000-0000-0000-0000-00000000000' || s)::uuid,
  pg_temp.nonce('p' || s), pg_temp.h('p' || s), now() + interval '5 days', s::int <= 4
from generate_series(1, 6) s;
insert into public.survey_invitations (organization_id, campaign_id, employee_id, token_nonce, token_hash, expires_at)
values ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000e6', '50000000-0000-0000-0000-000000000009',
  pg_temp.nonce('p9'), pg_temp.h('p9'), now() + interval '5 days');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.survey_participation('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000e6') - 'groups',
  '{"minGroup": 5, "invited": 7, "responded": null, "rate": null, "cut": "none", "hiddenGroups": 0}'::jsonb,
  'fewer than 5 responded: count and rate hidden');
select is((public.survey_participation('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000e6', 'department')
           ->> 'hiddenGroups')::int, 2, 'participation by area: B (1 invited) hidden and A dragged with it');
select pg_temp.logout();
update public.survey_invitations set responded = true where token_hash = pg_temp.h('p5');
-- e10..: 5 more invited in area B, 1 responded (B visible by invited, responded must stay hidden).
insert into public.employees (id, organization_id, first_name, work_email, department_id, hire_date, stage)
select ('50000000-0000-0000-0000-0000000001' || s)::uuid, '10000000-0000-0000-0000-000000000001', 'B' || s,
  'b' || s || '-' || current_setting('test.run') || '@sv-one.com', '40000000-0000-0000-0000-0000000000a2', '2020-01-10', 'active'
from generate_series(10, 14) s;
insert into public.survey_invitations (organization_id, campaign_id, employee_id, token_nonce, token_hash, expires_at, responded)
select '10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000e6', ('50000000-0000-0000-0000-0000000001' || s)::uuid,
  pg_temp.nonce('pb' || s), pg_temp.h('pb' || s), now() + interval '5 days', s = 10
from generate_series(10, 14) s;
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((public.survey_participation('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000e6') ->> 'responded')::int, 6,
  'with 5 or more responded the count is shown');
select is((select jsonb_agg(g order by g::text) from jsonb_array_elements(public.survey_participation('10000000-0000-0000-0000-000000000001',
  '70000000-0000-0000-0000-0000000000e6', 'department') -> 'groups') g),
  jsonb_build_array(jsonb_build_object('key', '40000000-0000-0000-0000-0000000000a1', 'invited', 6, 'responded', null),
                    jsonb_build_object('key', '40000000-0000-0000-0000-0000000000a2', 'invited', 6, 'responded', null)),
  'area B responded 1: hidden, and area A responded hidden too (total minus A would give B)');

-- Lifecycle: only closed calendar quarters.
select pg_temp.logout();
insert into public.survey_campaigns (id, organization_id, kind, name, category_key, audience, questions, reminder_offsets_days)
values ('70000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-000000000001', 'lifecycle_onboarding', 'Onb', 'lifecycle',
  '{"type": "lifecycle"}', pg_temp.qs(), '{}');
select pg_temp.responses('70000000-0000-0000-0000-0000000000e7', 'a1', 5);
update public.survey_responses set submitted_on = '2025-02-10' where campaign_id = '70000000-0000-0000-0000-0000000000e7';
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(pg_temp.res('e7', 'none', '2025-Q1') ->> 'status', 'ok', 'lifecycle: a closed quarter with 5 responses');
select is(pg_temp.res('e7', 'none', to_char(current_date, 'YYYY') || '-Q' || to_char(current_date, 'Q')) ->> 'status', 'not_closed',
  'lifecycle: the running quarter is never shown');
select pg_temp.logout();

select * from finish();
rollback;

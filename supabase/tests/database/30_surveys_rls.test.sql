-- B5 surveys RLS: invitations and responses are never readable by the company (not even the
-- owner); templates, campaigns, settings and goals only inside the org and by permission
-- (docs/B5-DESIGN.md 1, 2.2).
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


select plan(23);

insert into public.survey_templates (id, organization_id, source, category_key, name, questions) values
  ('60000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'custom', 'pulse', 'T1', pg_temp.qs()),
  ('60000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'custom', 'pulse', 'T2', pg_temp.qs());
select pg_temp.campaign('70000000-0000-0000-0000-0000000000a1');
select pg_temp.campaign('70000000-0000-0000-0000-0000000000b1', 'closed', '10000000-0000-0000-0000-000000000002');
insert into public.survey_invitations (organization_id, campaign_id, employee_id, token_nonce, token_hash, expires_at) values
  ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-000000000001',
   pg_temp.nonce('r1'), pg_temp.h('r1'), now() + interval '5 days');
select pg_temp.responses('70000000-0000-0000-0000-0000000000a1', 'a1', 5);
insert into public.survey_settings (organization_id) values ('10000000-0000-0000-0000-000000000001'), ('10000000-0000-0000-0000-000000000002');
insert into public.analytics_goals (organization_id) values ('10000000-0000-0000-0000-000000000001'), ('10000000-0000-0000-0000-000000000002');

-- Catalog: the anonymous tables have no policy and no grant for authenticated / anon.
select is((select count(*)::int from pg_policies where schemaname = 'public'
           and tablename in ('survey_invitations', 'survey_responses')), 0,
  'survey_invitations and survey_responses have no policies');
select ok(not has_table_privilege('authenticated', 'public.survey_invitations', 'select')
          and not has_table_privilege('authenticated', 'public.survey_responses', 'select')
          and not has_table_privilege('anon', 'public.survey_invitations', 'select')
          and not has_table_privilege('anon', 'public.survey_responses', 'select'),
  'authenticated / anon have no select on invitations and responses');
select ok(not has_table_privilege('service_role', 'public.survey_invitations', 'select'),
  'service_role does not read invitations directly (tokens and person-campaign link stay in the database)');
select is((select count(*)::int from information_schema.columns where table_schema = 'public'
           and table_name = 'survey_responses'
           and column_name in ('employee_id', 'invitation_id', 'created_at', 'updated_at', 'submitted_at')), 0,
  'survey_responses has no employee, invitation or timestamp column');
select is((select data_type from information_schema.columns where table_schema = 'public'
           and table_name = 'survey_responses' and column_name = 'submitted_on'), 'date',
  'submitted_on is a date, not a timestamp');

-- Owner of org1: sees its templates, campaigns, settings and goals; never invitations/responses.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select count(*) from public.survey_invitations$$, '42501', null, 'owner cannot select survey_invitations');
select throws_ok($$select count(*) from public.survey_responses$$, '42501', null, 'owner cannot select survey_responses');
select is((select count(*)::int from public.survey_templates), 1, 'owner sees only its org templates');
select is((select count(*)::int from public.survey_campaigns), 1, 'owner sees only its org campaigns');
select is((select count(*)::int from public.survey_settings), 1, 'owner sees only its org survey settings');
select is((select count(*)::int from public.analytics_goals), 1, 'owner sees only its org goals');
select throws_ok($$insert into public.survey_templates (organization_id, source, category_key, name, questions)
  values ('10000000-0000-0000-0000-000000000001', 'custom', 'pulse', 'X', '[{"id":"a","type":"scale","text":"x"}]')$$,
  '42501', null, 'owner cannot insert templates directly');
select throws_ok($$update public.survey_campaigns set status = 'closed'$$, '42501', null, 'owner cannot update campaigns directly');
select throws_ok($$delete from public.survey_campaigns$$, '42501', null, 'owner cannot delete campaigns directly');

-- surveys:view member: templates and campaigns, not analytics goals.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.survey_campaigns), 1, 'surveys:view sees campaigns');
select is((select count(*)::int from public.analytics_goals), 0, 'surveys:view does not see analytics goals');
select throws_ok($$select count(*) from public.survey_responses$$, '42501', null, 'surveys:view cannot select responses');

-- No permissions: nothing.
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.survey_templates) + (select count(*)::int from public.survey_campaigns)
          + (select count(*)::int from public.survey_settings), 0, 'member without surveys access sees nothing');

-- analytics:view member: goals but no surveys.
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is((select count(*)::int from public.analytics_goals), 1, 'analytics:view sees goals');
select is((select count(*)::int from public.survey_campaigns), 0, 'analytics:view does not see campaigns');

-- Owner of org2: only its own rows (tenant isolation).
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.survey_campaigns where organization_id = '10000000-0000-0000-0000-000000000001'), 0,
  'owner of org2 does not see org1 campaigns');
select is((select count(*)::int from public.survey_templates where organization_id = '10000000-0000-0000-0000-000000000001'), 0,
  'owner of org2 does not see org1 templates');

-- anon: nothing at all.
select pg_temp.as_anon();
select throws_ok($$select count(*) from public.survey_campaigns$$, '42501', null, 'anon cannot select campaigns');
select pg_temp.logout();

select * from finish();
rollback;

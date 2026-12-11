-- Surveys behind the survey_privacy_v2 platform flag (on since 20270207000000; the test turns it
-- off to keep covering the off branch): single minimum (5 off / 3 on) frozen per
-- campaign, identified campaigns (launch, disclosure on resolve, respondent snapshot on submit,
-- mail params, individual read) refused while the flag is off. Permission denial, organization
-- scoping and audit_log.
begin;
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

-- The flag is only writable by an operator (postgres here).
create or replace function pg_temp.flag(on_ boolean) returns void language plpgsql as $$
begin
  reset role;
  update private.platform_flags set enabled = on_ where key = 'survey_privacy_v2';
end $$;

-- a1 owner, a2 surveys:view, a3 surveys:edit, a4 no permissions, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@spv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'sv-' || current_setting('test.run') || '@spv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'se-' || current_setting('test.run') || '@spv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'np-' || current_setting('test.run') || '@spv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@spv-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'spv-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'spv-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'surveys', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'surveys', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Area A'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Area B'),
  ('40000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'Area C');

-- Area A: 01..05; Area B: 11..13 (three people).
insert into public.employees (id, organization_id, first_name, last_name, work_email, position, department_id, hire_date, stage)
select ('50000000-0000-0000-0000-0000000000' || s)::uuid, '10000000-0000-0000-0000-000000000001', 'P' || s, 'Test',
  'p' || s || '-' || current_setting('test.run') || '@spv-one.com', 'Dev ' || s,
  case when s < '10' then '40000000-0000-0000-0000-0000000000a1' else '40000000-0000-0000-0000-0000000000a2' end::uuid,
  '2020-01-10', 'active'
from unnest(array['01','02','03','04','05','11','12','13']) s;

create or replace function pg_temp.qs() returns jsonb language sql as $$
  select '[{"id": "q1", "type": "scale", "text": "Q1", "dimension": "engagement", "required": true},
           {"id": "q3", "type": "text", "text": "Q3"}]'::jsonb;
$$;
create or replace function pg_temp.nonce(label text) returns text language sql as $$
  select rpad(regexp_replace(label, '[^A-Za-z0-9]', '', 'g'), 22, 'x');
$$;
create or replace function pg_temp.h(label text) returns text language sql as $$
  select encode(extensions.digest(label, 'sha256'), 'hex');
$$;
create or replace function pg_temp.invites(sfx text[], label text) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('employeeId', ('50000000-0000-0000-0000-0000000000' || s)::uuid,
    'tokenNonce', pg_temp.nonce(label || s), 'tokenHash', pg_temp.h(label || s)) order by s)
  from unnest(sfx) s;
$$;
create or replace function pg_temp.payload(dept text, extra jsonb default '{}') returns jsonb language sql as $$
  select jsonb_build_object('name', 'Pulse', 'categoryKey', 'pulse', 'questions', pg_temp.qs(),
    'audience', jsonb_build_object('type', 'departments', 'ids', jsonb_build_array('40000000-0000-0000-0000-0000000000' || dept)),
    'closesAt', now() + interval '10 days', 'reminderOffsetsDays', jsonb_build_array(3)) || extra;
$$;
-- Stages (service role) then launches as a3.
create or replace function pg_temp.launch(dept text, sfx text[], label text, extra jsonb default '{}') returns jsonb
language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.as_service();
  perform public.survey_stage_invites('10000000-0000-0000-0000-000000000001', pg_temp.invites(sfx, label));
  perform pg_temp.login('00000000-0000-0000-0000-0000000000a3');
  v := public.launch_survey('10000000-0000-0000-0000-000000000001', pg_temp.payload(dept, extra),
    pg_temp.invites(sfx, label));
  return v;
end $$;
-- Direct campaign row with a minimum, plus n responses per area.
create or replace function pg_temp.campaign(id uuid, min_ smallint) returns void language sql as $$
  insert into public.survey_campaigns (id, organization_id, name, category_key, audience, questions, status, opens_at,
    closes_at, closed_at, min_group)
  values (id, '10000000-0000-0000-0000-000000000001', 'C', 'pulse', '{"type": "all"}', pg_temp.qs(), 'closed',
    now() - interval '5 days', now() + interval '5 days', now(), min_);
$$;
create or replace function pg_temp.responses(campaign uuid, dept text, n int) returns void language sql as $$
  insert into public.survey_responses (organization_id, campaign_id, submitted_on, department_id, tenure_band, answers)
  select '10000000-0000-0000-0000-000000000001', campaign, current_date,
    ('40000000-0000-0000-0000-0000000000' || dept)::uuid, 'gt_3y', jsonb_build_object('q1', 1 + (g % 5), 'q3', 'c' || g)
  from generate_series(1, n) g;
$$;
create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

select plan(48);

-- ---------------------------------------------------------------------------------------------
-- 1. The flag ships on (20270207000000, owner decision): minimum 3 and identified surveys. The
--    off branch (5, identified refused) stays covered: an operator can still turn it off.
-- ---------------------------------------------------------------------------------------------
select is((select enabled from private.platform_flags where key = 'survey_privacy_v2'), true,
  'the survey_privacy_v2 flag ships on');
select is((select column_default from information_schema.columns
           where table_schema = 'public' and table_name = 'survey_campaigns' and column_name = 'min_group'),
  '3', 'the min_group column default matches the single minimum (3)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.survey_features('10000000-0000-0000-0000-000000000001'),
  '{"identifiedAvailable": true, "minGroup": 3}'::jsonb, 'features as shipped: minimum 3, identified');
select pg_temp.flag(false);
select ok(not has_table_privilege('authenticated', 'private.platform_flags', 'select')
          and not has_table_privilege('authenticated', 'private.platform_flags', 'update')
          and not has_table_privilege('service_role', 'private.platform_flags', 'update'),
  'nobody but the operator reads or writes the platform flags');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.survey_features('10000000-0000-0000-0000-000000000001'),
  '{"identifiedAvailable": false, "minGroup": 5}'::jsonb, 'features with the flag off: minimum 5, no identified');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.survey_features('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'features: a member without surveys access is denied');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.survey_features('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'features: the owner of another organization is denied');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((public.survey_launch_preview('10000000-0000-0000-0000-000000000001',
  '{"type": "departments", "ids": ["40000000-0000-0000-0000-0000000000a2"]}') ->> 'minGroup')::int, 5,
  'preview reports the minimum (5 with the flag off)');

-- Area B has 3 people: too small with the flag off.
select throws_ok($$select pg_temp.launch('a2', array['11','12','13'], 'B')$$, 'P0001', 'audience_too_small',
  'flag off: an audience of 3 is too small');
-- Identified is refused with the flag off.
select throws_ok($$select pg_temp.launch('a1', array['01','02','03','04','05'], 'I',
  '{"identityMode": "identified", "identityFields": ["name"]}')$$, 'P0001', 'identified_unavailable',
  'flag off: launch refuses an identified survey');
select throws_ok($$select pg_temp.launch('a1', array['01','02','03','04','05'], 'J',
  '{"identityMode": "identified", "identityFields": []}')$$, '22023', null,
  'identified without fields is invalid');
select throws_ok($$select pg_temp.launch('a1', array['01','02','03','04','05'], 'K',
  '{"identityMode": "anonymous", "identityFields": ["email"]}')$$, '22023', null,
  'unknown respondent fields are invalid');

-- Anonymous launch: frozen minimum 5, mail params without identity.
select set_config('test.c_anon', pg_temp.launch('a1', array['01','02','03','04','05'], 'A') ->> 'campaignId', true);
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select min_group::int || ':' || identity_mode || ':' || cardinality(identity_fields)
           from public.survey_campaigns where id = current_setting('test.c_anon')::uuid), '5:anonymous:0',
  'an anonymous campaign launched with the flag off freezes minimum 5');
reset role;
select is((select count(*)::int from public.email_outbox o where o.link_table = 'survey_invitations'
             and o.params ->> 'campaignId' = current_setting('test.c_anon') and (o.params ->> 'minGroup')::int = 5
             and not (o.params ? 'identityFields')), 5,
  'anonymous invitation mails carry the minimum and no identity fields');
select is((select metadata from public.audit_log where action = 'survey.launched'
           and target_id = current_setting('test.c_anon')), '{"invited": 5}'::jsonb,
  'the launch audit of an anonymous campaign at minimum 5 is unchanged');

-- ---------------------------------------------------------------------------------------------
-- 2. Results use the campaign's frozen minimum.
-- ---------------------------------------------------------------------------------------------
-- R5: minimum 5 with A 4, B 3, C 2 (9 responses): every area hidden.
select pg_temp.campaign('70000000-0000-0000-0000-0000000000f5', 5::smallint);
select pg_temp.responses('70000000-0000-0000-0000-0000000000f5', 'a1', 4);
select pg_temp.responses('70000000-0000-0000-0000-0000000000f5', 'a2', 3);
select pg_temp.responses('70000000-0000-0000-0000-0000000000f5', 'a3', 2);
-- R3: same responses at minimum 3.
select pg_temp.campaign('70000000-0000-0000-0000-0000000000f3', 3::smallint);
select pg_temp.responses('70000000-0000-0000-0000-0000000000f3', 'a1', 4);
select pg_temp.responses('70000000-0000-0000-0000-0000000000f3', 'a2', 3);
select pg_temp.responses('70000000-0000-0000-0000-0000000000f3', 'a3', 2);
-- R4: 4 responses.
select pg_temp.campaign('70000000-0000-0000-0000-0000000000f4', 5::smallint);
select pg_temp.responses('70000000-0000-0000-0000-0000000000f4', 'a1', 4);
select pg_temp.campaign('70000000-0000-0000-0000-0000000000f6', 3::smallint);
select pg_temp.responses('70000000-0000-0000-0000-0000000000f6', 'a1', 2);

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.survey_results('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000f4'),
  '{"status": "insufficient", "minGroup": 5}'::jsonb, 'minimum 5: 4 responses are insufficient');
select is((public.survey_results('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000f6')),
  '{"status": "insufficient", "minGroup": 3}'::jsonb, 'minimum 3: 2 responses are insufficient');
select is((public.survey_results('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000f5', 'department')
           ->> 'hiddenGroups')::int, 3, 'minimum 5: areas of 4, 3 and 2 are all hidden');
select is((public.survey_results('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000f5', 'department')
           #>> '{questions,0,total,n}')::int, 9, 'hidden areas still count in the company total');
select is((public.survey_results('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000f3', 'department')
           ->> 'hiddenGroups')::int, 2,
  'minimum 3: the area of 2 is hidden and, by secondary suppression, the smallest visible one (3) too');
select is((select jsonb_agg(g ->> 'key') from jsonb_array_elements(public.survey_results('10000000-0000-0000-0000-000000000001',
           '70000000-0000-0000-0000-0000000000f3', 'department') #> '{questions,0,groups}') g where g ->> 'key' is not null),
  '["40000000-0000-0000-0000-0000000000a1"]'::jsonb, 'minimum 3: only the area of 4 is shown');
select is((public.survey_results('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000f3', 'department')
           #>> '{questions,0,total,n}')::int, 9, 'minimum 3: the total still has every response');
select is(private_min, 3, 'participation reports the campaign minimum')
  from (select (public.survey_participation('10000000-0000-0000-0000-000000000001',
          '70000000-0000-0000-0000-0000000000f3') ->> 'minGroup')::int as private_min) x;

-- Pure suppression with an explicit minimum.
reset role;
select is(private.survey_suppress('[{"key":"a","n":4},{"key":"b","n":3},{"key":"c","n":2}]'::jsonb, '{}', 3),
  array['c', 'b'], 'survey_suppress(min 3): primary c, secondary b');
select is(private.survey_suppress('[{"key":"a","n":4},{"key":"b","n":3},{"key":"c","n":2}]'::jsonb),
  array['a', 'b', 'c'], 'survey_suppress keeps 5 as the default minimum');

-- Privacy terms are frozen.
select throws_ok($$update public.survey_campaigns set min_group = 3 where id = '70000000-0000-0000-0000-0000000000f5'$$,
  '42501', null, 'a campaign minimum cannot change after launch');
select throws_ok($$insert into public.survey_responses (organization_id, campaign_id, submitted_on, tenure_band, answers, respondent)
  values ('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000f5', current_date, 'gt_3y', '{}', '{"email": "x"}')$$,
  '23514', null, 'respondent data only accepts name, position and team');

-- Lifecycle campaigns take the minimum in force when they open (never a value from the caller).
insert into public.survey_campaigns (id, organization_id, kind, name, category_key, audience, questions,
  reminder_offsets_days, min_group)
values ('70000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 'lifecycle_exit', 'Exit',
  'lifecycle', '{"type": "lifecycle"}', pg_temp.qs(), '{}', 9);
select is((select min_group::int from public.survey_campaigns where id = '70000000-0000-0000-0000-0000000000e1'), 5,
  'flag off: a new lifecycle campaign opens with minimum 5');

-- ---------------------------------------------------------------------------------------------
-- 3. Flag on (operator): minimum 3 for new campaigns, identified available.
-- ---------------------------------------------------------------------------------------------
select pg_temp.flag(true);
select is((select min_group::int from public.survey_campaigns where id = '70000000-0000-0000-0000-0000000000e1'), 5,
  'flag on: an open lifecycle campaign keeps 5');
update public.survey_campaigns set status = 'closed', closed_at = now()
where id = '70000000-0000-0000-0000-0000000000e1';
select pg_temp.as_service();
select public.survey_ensure_lifecycle_templates(jsonb_build_array(
  jsonb_build_object('humaKey', 'lifecycle-onboarding', 'locale', 'es', 'name', 'Primer mes', 'questions', pg_temp.qs()),
  jsonb_build_object('humaKey', 'lifecycle-exit', 'locale', 'es', 'name', 'Salida', 'questions', pg_temp.qs()),
  jsonb_build_object('humaKey', 'lifecycle-onboarding', 'locale', 'en', 'name', 'First month', 'questions', pg_temp.qs()),
  jsonb_build_object('humaKey', 'lifecycle-exit', 'locale', 'en', 'name', 'Exit', 'questions', pg_temp.qs())));
select count(*) from public.survey_lifecycle_due(now() + interval '1 minute');
reset role;
select is((select array_agg(c.kind::text || ':' || c.min_group order by c.kind) from public.survey_campaigns c
           where c.organization_id = '10000000-0000-0000-0000-000000000001' and c.kind <> 'one_off' and c.status = 'open'),
  array['lifecycle_onboarding:3', 'lifecycle_exit:3'], 'flag on: lifecycle campaigns opened by the cron take minimum 3');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.survey_features('10000000-0000-0000-0000-000000000001'),
  '{"identifiedAvailable": true, "minGroup": 3}'::jsonb, 'features with the flag on: minimum 3, identified');
select is(public.survey_results('10000000-0000-0000-0000-000000000001', '70000000-0000-0000-0000-0000000000f4'),
  '{"status": "insufficient", "minGroup": 5}'::jsonb, 'flag on: a campaign launched at 5 keeps its minimum');
select set_config('test.c_small', pg_temp.launch('a2', array['11','12','13'], 'S') ->> 'campaignId', true);
select is((select min_group::int from public.survey_campaigns where id = current_setting('test.c_small')::uuid), 3,
  'flag on: an audience of 3 launches with minimum 3');

select set_config('test.c_id', pg_temp.launch('a1', array['01','02','03','04','05'], 'D',
  '{"identityMode": "identified", "identityFields": ["team", "name", "name"]}') ->> 'campaignId', true);
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select identity_mode || ':' || array_to_string(identity_fields, ',') from public.survey_campaigns
           where id = current_setting('test.c_id')::uuid), 'identified:name,team', 'identified fields are stored once, sorted');
reset role;
select is((select count(*)::int from public.email_outbox o where o.link_table = 'survey_invitations'
             and o.params ->> 'campaignId' = current_setting('test.c_id')
             and o.params -> 'identityFields' = '["name", "team"]'::jsonb), 5,
  'identified invitation mails carry the shared fields');

-- Disclosure and snapshot on the public link.
select pg_temp.as_service();
select is((public.survey_resolve(pg_temp.h('D01'), '203.0.113.9'::inet) -> 'campaign') - 'name' - 'closesAt',
  '{"minGroup": 3, "identityMode": "identified", "identityFields": ["name", "team"]}'::jsonb,
  'resolve tells the respondent the survey is identified and what is shared');
select is((public.survey_resolve(pg_temp.h('A01'), '203.0.113.9'::inet) #>> '{campaign,identityMode}'), 'anonymous',
  'resolve of an anonymous campaign says anonymous');
select is(public.survey_submit(pg_temp.h('D01'), '{"q1": 4}'::jsonb, '203.0.113.9'::inet) ->> 'status', 'ok',
  'an identified response is accepted');
select is(public.survey_submit(pg_temp.h('A01'), '{"q1": 4}'::jsonb, '203.0.113.9'::inet) ->> 'status', 'ok',
  'an anonymous response is accepted');
reset role;
select is((select respondent from public.survey_responses where campaign_id = current_setting('test.c_id')::uuid),
  '{"name": "P01 Test", "team": "Area A"}'::jsonb, 'the identified response keeps only the chosen fields');
select is((select count(*)::int from public.survey_responses
           where campaign_id = current_setting('test.c_anon')::uuid and respondent is not null), 0,
  'anonymous responses store nothing about the person');

-- Individual read: surveys edit, closed, audited, flag on.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format($$select public.survey_identified_responses('10000000-0000-0000-0000-000000000001', %L)$$,
  current_setting('test.c_id')), '42501', null, 'identified responses need surveys edit');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok(format($$select public.survey_identified_responses('10000000-0000-0000-0000-000000000001', %L)$$,
  current_setting('test.c_id')), '42501', null, 'identified responses: another organization is denied');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.survey_identified_responses('10000000-0000-0000-0000-000000000001', current_setting('test.c_id')::uuid)
  ->> 'status', 'not_closed', 'identified responses wait for the campaign to close');
select public.close_survey('10000000-0000-0000-0000-000000000001', current_setting('test.c_id')::uuid);
select is(public.survey_identified_responses('10000000-0000-0000-0000-000000000001', current_setting('test.c_id')::uuid)
  -> 'responses', '[{"respondent": {"name": "P01 Test", "team": "Area A"}, "answers": {"q1": 4}}]'::jsonb,
  'a closed identified campaign returns each response with its respondent fields');
select is(pg_temp.audits('survey.identified_responses_viewed'), 1, 'reading identified responses is audited');
select is(public.survey_identified_responses('10000000-0000-0000-0000-000000000001', current_setting('test.c_anon')::uuid)
  ->> 'status', 'anonymous', 'an anonymous campaign never returns individual responses');

-- Flag off again: nothing individual leaves the database.
select pg_temp.flag(false);
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$select public.survey_identified_responses('10000000-0000-0000-0000-000000000001', %L)$$,
  current_setting('test.c_id')), 'P0001', 'identified_unavailable', 'flag off: identified responses are refused');

select * from finish();
rollback;

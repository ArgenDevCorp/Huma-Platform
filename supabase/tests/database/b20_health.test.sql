-- B20 parts B and C: doneOn stamped by the server, checklist steps, materialization, the signal
-- rules, the health panel (view vs edit), digest subscription, participation and purge.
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

select plan(54);

-- a1 owner, a2 onboarding:view, a3 onboarding:edit, a4 no permission, a5 analytics:view, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@hl-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ov-' || current_setting('test.run') || '@hl-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'oe-' || current_setting('test.run') || '@hl-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'np-' || current_setting('test.run') || '@hl-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'an-' || current_setting('test.run') || '@hl-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@hl-two.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'hl-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'hl-two-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'onboarding', 'edit'),
  ('20000000-0000-0000-0000-0000000000a3', 'offboarding', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'analytics', 'view');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-000000000001', 'Eng'),
  ('40000000-0000-0000-0000-0000000000d2', '10000000-0000-0000-0000-000000000001', 'Sales'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Eng');

-- Hires relative to today (the panel uses org_today()).
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 1, 'Hugo', 'Uno', 'h1@hl-one.com', '40000000-0000-0000-0000-0000000000d1', current_date - 10, 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 2, 'Hebe', 'Dos', null, '40000000-0000-0000-0000-0000000000d2', current_date - 20, 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 3, 'Ivo', 'Activo', 'h3@hl-one.com', '40000000-0000-0000-0000-0000000000d1', current_date - 40, 'active'),
  ('50000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', 4, 'Juan', 'Viejo', 'h4@hl-one.com', '40000000-0000-0000-0000-0000000000d1', current_date - 400, 'active'),
  ('50000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', 5, 'Kira', 'Prox', 'h5@hl-one.com', '40000000-0000-0000-0000-0000000000d1', current_date + 5, 'upcoming_hire'),
  ('50000000-0000-0000-0000-0000000000b9', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'x@hl-two.com', '40000000-0000-0000-0000-0000000000b1', current_date - 10, 'onboarding');

create or replace function pg_temp.step(id bigint, done boolean, due date, area text default 'RRHH', extra jsonb default '{}')
returns jsonb language sql immutable as $$
  select jsonb_build_object('id', id, 'title', 'Paso ' || id, 'done', done, 'owner', area, 'area', area,
    'due', to_char(due, 'YYYY-MM-DD')) || extra
$$;
create or replace function pg_temp.state(steps jsonb, hidden jsonb default '[]') returns jsonb language sql immutable as $$
  select jsonb_build_object('phases', jsonb_build_array(jsonb_build_object('id', 'p1', 'title', 'F', 'steps', steps)),
    'hiddenStepIds', hidden, 'hiddenPhaseIds', '[]'::jsonb)
$$;

-- doneOn (decision 16)
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.save_employee_checklist('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'onboarding',
  pg_temp.state(jsonb_build_array(pg_temp.step(101, true, current_date - 1, 'RRHH', '{"doneOn":"2000-01-01"}'),
    pg_temp.step(102, false, current_date - 1, 'RRHH', '{"doneOn":"2000-01-01"}'),
    pg_temp.step(1765000000000, false, current_date - 9, ' IT   / Ops ', '{"assignee":"buddy"}'))), 0), 1, 'first save creates version 1');
select pg_temp.logout();
create or replace function pg_temp.step_of(emp uuid, sid bigint) returns jsonb language sql as $$
  select s from public.employee_checklists c, jsonb_array_elements(c.state -> 'phases') ph, jsonb_array_elements(ph -> 'steps') s
  where c.employee_id = emp and c.kind = 'onboarding' and (s ->> 'id')::bigint = sid
$$;
select is(pg_temp.step_of('50000000-0000-0000-0000-0000000000a1', 101) ->> 'doneOn', to_char(private.org_today('10000000-0000-0000-0000-000000000001'), 'YYYY-MM-DD'),
  'a new done step gets the company date (the client value is ignored)');
select ok(not (pg_temp.step_of('50000000-0000-0000-0000-0000000000a1', 102) ? 'doneOn'), 'a step that is not done has no doneOn (client value dropped)');
-- move 101 to another phase keeping done, mark 102 done, unmark nothing; forge 101's date
update public.employee_checklists set state = jsonb_set(state, '{phases,0,steps,0,doneOn}', '"2020-02-02"')
where employee_id = '50000000-0000-0000-0000-0000000000a1';
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.save_employee_checklist('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'onboarding',
  jsonb_build_object('phases', jsonb_build_array(
    jsonb_build_object('id', 'p1', 'title', 'F', 'steps', jsonb_build_array(pg_temp.step(102, true, current_date - 1, 'RRHH', '{"doneOn":"1999-09-09"}'),
      pg_temp.step(1765000000000, false, current_date - 9, ' IT   / Ops ', '{"assignee":"buddy"}'))),
    jsonb_build_object('id', 'p2', 'title', 'G', 'steps', jsonb_build_array(pg_temp.step(101, true, current_date - 1, 'RRHH', '{"doneOn":"1999-09-09"}')))),
    'hiddenStepIds', '[]'::jsonb, 'hiddenPhaseIds', '[]'::jsonb), 1), 2, 'second save with the version');
select pg_temp.logout();
select is(pg_temp.step_of('50000000-0000-0000-0000-0000000000a1', 101) ->> 'doneOn', '2020-02-02', 'a step that stays done keeps the stored doneOn, also across phases');
select is(pg_temp.step_of('50000000-0000-0000-0000-0000000000a1', 102) ->> 'doneOn', to_char(private.org_today('10000000-0000-0000-0000-000000000001'), 'YYYY-MM-DD'),
  'false -> true stamps the date (the forged one is ignored)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.save_employee_checklist('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'onboarding',
  pg_temp.state(jsonb_build_array(pg_temp.step(101, false, current_date - 1), pg_temp.step(102, true, current_date - 1),
    pg_temp.step(1765000000000, false, current_date - 9, ' IT   / Ops ', '{"assignee":"buddy"}'))), 2), 3, 'third save');
select pg_temp.logout();
select ok(not (pg_temp.step_of('50000000-0000-0000-0000-0000000000a1', 101) ? 'doneOn'), 'true -> false drops doneOn');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.save_employee_checklist('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'onboarding',
  pg_temp.state('[]'::jsonb), 1) $$, 'P0001', 'stale_version', 'optimistic version still enforced');
select throws_ok($$ select public.save_employee_checklist('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'onboarding',
  pg_temp.state('[{"id":1,"assignee":"leader"}]'::jsonb), 3) $$, '22023', null, 'assignee validation still enforced');
select lives_ok($$ select public.save_employee_checklist('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', 'offboarding',
  pg_temp.state(jsonb_build_array(pg_temp.step(1, true, current_date))), 0) $$, 'offboarding checklists also save');
select pg_temp.logout();
select ok(pg_temp.step_of('50000000-0000-0000-0000-0000000000a3', 1) is null
  and (select state -> 'phases' -> 0 -> 'steps' -> 0 ? 'doneOn' from public.employee_checklists where employee_id = '50000000-0000-0000-0000-0000000000a3' and kind = 'offboarding'),
  'offboarding steps get doneOn too');
select is(private.checklist_stamp_done(null, '{"phases":"x"}', current_date), '{"phases":"x"}'::jsonb, 'malformed jsonb passes through');
select is(private.checklist_stamp_done('{"phases":[1,{"steps":"no"}]}', '{"phases":[1,{"steps":[2,{"done":true}]}]}', '2026-01-02'),
  '{"phases":[1,{"steps":[2,{"done":true,"doneOn":"2026-01-02"}]}]}'::jsonb, 'odd elements are kept and do not break');

-- checklist_steps
select is((select count(*)::int from private.checklist_steps('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1')),
  3, 'three readable steps');
select is((select area from private.checklist_steps('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1') where step_id = 1765000000000),
  'IT   / Ops', 'a Date.now() id reads as bigint');
insert into public.employee_checklists (organization_id, employee_id, kind, state) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', 'onboarding',
   pg_temp.state('[{"id":"x","due":"2026-01-01"},{"id":7,"due":"2026-13-45","done":false},{"id":1.5},{"id":12345678901234567},"text",{"id":8,"due":"2026-01-01","done":false,"area":"Legales"},{"id":9,"due":"2026-01-01","done":false,"area":"  legales "},{"id":10,"due":"2026-01-01","done":false,"area":"Legales"}]'::jsonb, '[10]'::jsonb));
select is((select count(*)::int from private.checklist_steps('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2')),
  4, 'non-numeric ids, decimals, 16+ digits and non-objects are skipped');
select ok((select due is null from private.checklist_steps('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2') where step_id = 7),
  'an invalid date reads as null');

-- Materialization
select is((select count(*)::int from public.onboarding_materialize_due(now(), 50)
  where organization_id = '10000000-0000-0000-0000-000000000001'), 1, 'only the upcoming hire without a checklist is due');
select ok(not exists (select 1 from public.onboarding_materialize_due(now(), 50)
  where employee_id in ('50000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000a4')), 'active hires are never materialized');
select is(public.onboarding_materialize_checklists(jsonb_build_array(
  jsonb_build_object('organizationId', '10000000-0000-0000-0000-000000000001', 'employeeId', '50000000-0000-0000-0000-0000000000a5', 'state', pg_temp.state('[]'::jsonb)),
  jsonb_build_object('organizationId', '10000000-0000-0000-0000-000000000001', 'employeeId', '50000000-0000-0000-0000-0000000000a1', 'state', pg_temp.state('[]'::jsonb)),
  jsonb_build_object('organizationId', '10000000-0000-0000-0000-000000000002', 'employeeId', '50000000-0000-0000-0000-0000000000a5', 'state', pg_temp.state('[]'::jsonb)),
  jsonb_build_object('organizationId', '10000000-0000-0000-0000-000000000001', 'employeeId', '50000000-0000-0000-0000-0000000000a3', 'state', pg_temp.state('[]'::jsonb)),
  jsonb_build_object('organizationId', '10000000-0000-0000-0000-000000000001', 'employeeId', '50000000-0000-0000-0000-0000000000a5', 'state', '{"phases":"x"}'::jsonb))), 1,
  'inserts only the missing row; existing, other-org, active and invalid items are skipped');
select is((select version from public.employee_checklists where employee_id = '50000000-0000-0000-0000-0000000000a1' and kind = 'onboarding'), 3,
  'an existing checklist is never overwritten');
select is((select count(*)::int from public.audit_log where action = 'onboarding_checklist.materialized'), 1, 'materialization is audited');

-- Signal rules (decision 11)
insert into public.onboarding_pulse_settings (organization_id, enabled, enabled_at) values ('10000000-0000-0000-0000-000000000001', true, now());
create or replace function pg_temp.resp(emp uuid, aud public.onboarding_pulse_audience, st public.onboarding_pulse_stage, off smallint,
  ans jsonb, at timestamptz, resp_emp uuid default null)
returns void language plpgsql as $$
declare v uuid;
begin
  insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience, stage, offset_days,
    due_on, questions, catalog_version, expires_at, created_at, responded_at)
  values ('10000000-0000-0000-0000-000000000001', emp, coalesce(resp_emp, emp), aud, st, off, current_date,
    '[{"id":"nh_setup","type":"scale","text":"a"},{"id":"nh_welcome","type":"scale","text":"b"},{"id":"nh_clarity","type":"scale","text":"c"},
      {"id":"nh_resources","type":"scale","text":"d"},{"id":"nh_belonging","type":"scale","text":"e"},{"id":"nh_intent_stay","type":"scale","text":"f"}]',
    '2027-01', at + interval '14 days', at, at)
  returning id into v;
  insert into public.onboarding_pulse_responses (organization_id, invitation_id, employee_id, respondent_employee_id, audience, stage,
    offset_days, answers, attention_reasons, submitted_at)
  values ('10000000-0000-0000-0000-000000000001', v, emp, coalesce(resp_emp, emp), aud, st, off, ans, private.pulse_attention(aud, ans), at);
end $$;

-- a1 has overdue steps: 102 done, 101 not done (due yesterday), the buddy step overdue 9 days -> overdue_tasks
select is((select reasons from private.onboarding_risk('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', current_date)),
  array['overdue_tasks'], 'a step overdue 7+ days gives overdue_tasks');
select is((select level::text from private.onboarding_risk('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', current_date)),
  'watch', 'one process reason -> watch');
select is((select count(*)::int from private.onboarding_risk('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a4', current_date)),
  0, 'outside the window there is no evaluation');
select ok(not coalesce((select reasons from private.onboarding_risk('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', current_date)), '{}') @> array['overdue_tasks']
  or (select reasons from private.onboarding_risk('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', current_date)) is null,
  'overdue_tasks never counts for an active hire');
-- no_buddy only when the company used buddies in the last 12 months (buddy_offsets has its default)
select ok(not coalesce((select reasons from private.onboarding_risk('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', current_date)), '{}') @> array['no_buddy'],
  'no_buddy does not appear in a company that never assigned a buddy');
insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id, assigned_at, ended_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a5', '50000000-0000-0000-0000-0000000000a4', now() - interval '2 days', now() - interval '1 day');
-- two expired new-hire pulses for a2
insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience, stage, offset_days,
  due_on, questions, catalog_version, expires_at, created_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000a2', 'new_hire', 'first_week', 7, current_date, '[{"id":"nh_comment","type":"text","text":"x"}]', '2027-01', now() - interval '2 days', now() - interval '16 days'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000a2', 'new_hire', 'first_month', 15, current_date, '[{"id":"nh_comment","type":"text","text":"x"}]', '2027-01', now() - interval '2 days', now() - interval '16 days');
create temp table r2 as select * from private.onboarding_risk('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', current_date);
select is((select reasons from r2), array['no_buddy', 'overdue_tasks', 'pulses_unanswered'], 'no_buddy once the company uses buddies, plus overdue and unanswered');
select is((select level::text from r2), 'watch', 'three process-only reasons stay at watch');
select pg_temp.resp('50000000-0000-0000-0000-0000000000a1', 'new_hire', 'first_week', 7::smallint, '{"nh_setup":5,"nh_welcome":5,"nh_clarity":5}', now() - interval '3 days');
select pg_temp.resp('50000000-0000-0000-0000-0000000000a1', 'new_hire', 'first_month', 15::smallint, '{"nh_resources":4,"nh_belonging":4,"nh_intent_stay":1}', now() - interval '1 day');
create temp table r1 as select * from private.onboarding_risk('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', current_date);
select ok((select reasons from r1) @> array['low_intent_to_stay', 'declining_scores'], 'last response reasons and declining scores');
select is((select level::text from r1), 'at_risk', 'low_intent_to_stay -> at_risk');
select is((select level::text from private.onboarding_risk('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a5', current_date - 1)),
  null, 'before the hire date there is no evaluation');

-- Health panel: view vs edit
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
create temp table hv as select public.onboarding_health('10000000-0000-0000-0000-000000000001') as h;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
create temp table he as select public.onboarding_health('10000000-0000-0000-0000-000000000001') as h;
select pg_temp.logout();
insert into public.onboarding_risk_state (organization_id, employee_id, level, reasons, since, evaluated_on) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'at_risk', '{low_intent_to_stay}', current_date, current_date);
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
create temp table he2 as select public.onboarding_health('10000000-0000-0000-0000-000000000001') as h;
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
create temp table hv2 as select public.onboarding_health('10000000-0000-0000-0000-000000000001') as h;
select pg_temp.logout();
select ok((select h -> 'kpis' -> 'attention' = 'null'::jsonb and h -> 'autonomy' = 'null'::jsonb
  and h -> 'kpis' -> 'earlyExits' -> 'flaggedBefore' = 'null'::jsonb from hv2), 'view: attention, autonomy and flaggedBefore are null');
select ok((select bool_and(p -> 'risk' = 'null'::jsonb) from hv2, jsonb_array_elements(h -> 'people') p), 'view: risk is null for every person');
select ok((select h::text !~ 'low_intent_to_stay' from hv2), 'view: no signal reason anywhere');
select is((select (h -> 'kpis' -> 'attention' ->> 'atRisk')::int from he2), 1, 'edit: attention counts');
select is((select p -> 'risk' ->> 'level' from he2, jsonb_array_elements(h -> 'people') p where p ->> 'employeeId' = '50000000-0000-0000-0000-0000000000a1'),
  'at_risk', 'edit: the person risk is visible');
select is((select (h -> 'kpis' ->> 'hires')::int from he), 4, 'hires of the window (incl. upcoming and active, not the old one)');
select is((select (h -> 'kpis' ->> 'noWorkEmail')::int from he), 1, 'hires without a work mail');
select is((select o ->> 'count' from he, jsonb_array_elements(h -> 'overdueByArea') o where o ->> 'area' ilike 'legales'),
  '2', 'overdue by normalized area (case and spaces); hidden steps do not count');
select ok((select bool_or((o ->> 'buddy')::boolean) from he, jsonb_array_elements(h -> 'overdueByArea') o), 'buddy steps go to the Buddy group');
select ok((select h -> 'overdueByDepartment' @> '[{"name":"Sales"}]' from he), 'overdue by the hire department');
select ok(exists (select 1 from he where h -> 'timeToComplete' ? 'byDepartment' and h -> 'timeToComplete' ? 'byCohort'), 'time-to-complete sections exist');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$ select public.onboarding_health('10000000-0000-0000-0000-000000000001') $$, '42501', null, 'without permission -> 42501');

-- Digest subscription
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.set_onboarding_digest_subscription('10000000-0000-0000-0000-000000000001', true) $$, '42501', null, 'subscribing needs edit');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$ select public.set_onboarding_digest_subscription('10000000-0000-0000-0000-000000000001', true) $$, 'edit can subscribe');
select is(public.onboarding_digest_status('10000000-0000-0000-0000-000000000001'), '{"subscribed":true,"recipients":1}'::jsonb, 'status of the caller and recipients');
select pg_temp.logout();
delete from public.module_permissions where membership_id = '20000000-0000-0000-0000-0000000000a3' and module = 'onboarding';
insert into public.module_permissions (membership_id, module, access) values ('20000000-0000-0000-0000-0000000000a3', 'onboarding', 'view');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.onboarding_digest_status('10000000-0000-0000-0000-000000000001') ->> 'recipients', '0', 'a subscriber who lost edit is not counted');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$ select public.set_onboarding_digest_subscription('10000000-0000-0000-0000-000000000001', false) $$, 'unsubscribing works without edit');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$ select public.set_onboarding_digest_subscription('10000000-0000-0000-0000-000000000001', false) $$, '42501', null, 'not a member -> 42501');
select pg_temp.logout();
select is((select count(*)::int from public.audit_log where action = 'onboarding_digest.subscription_set'), 2, 'subscription changes are audited');

-- Participation: null under 5 invitations; analytics:view is enough
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is(public.onboarding_pulse_participation('10000000-0000-0000-0000-000000000001', current_date - 30, current_date), null, 'null with fewer than 5 invitations');
select pg_temp.logout();

-- Purge
insert into public.onboarding_risk_events (organization_id, employee_id, level, reasons, evaluated_on, created_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', 'watch', '{}', '2023-01-01', '2023-01-01');
select is(public.onboarding_health_purge(now()), 1, 'purge deletes signal history older than 24 months');

select * from finish();
rollback;

-- Onboarding tasks of the "Líder de área" go to the hire's direct manager: the label rule (whole
-- text, accents, "Team lead"), who sees and completes them (manager only, never the area, not a
-- department named like the label), no owner without manager, a picked person / referente still
-- win, the mail to the manager on save and when HR sets the manager later, and its render context.
begin;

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

-- o1 owner; um (manager of h1), ua (IT member), ud (member of a department named "Líder de área"),
-- um2 (manager of h2 later), all with portal accounts.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@lm-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'um-' || current_setting('test.run') || '@lm-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'ua-' || current_setting('test.run') || '@lm-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c3', 'ud-' || current_setting('test.run') || '@lm-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c4', 'um2-' || current_setting('test.run') || '@lm-one.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'lm-one-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'IT'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Líder de área'),
  ('40000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'Dirección');

insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email,
  department_id, hire_date, stage, manager_id) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Mara', 'Jefa', 'mara@lm-one.com', '40000000-0000-0000-0000-0000000000a3', '2020-01-01', 'active', null),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Ari', 'Area', 'ari@lm-one.com', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', 'active', null),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Dani', 'Depto', 'dani@lm-one.com', '40000000-0000-0000-0000-0000000000a2', '2021-01-01', 'active', null),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 4, 'Memo', 'Jefe', 'memo@lm-one.com', '40000000-0000-0000-0000-0000000000a3', '2020-01-01', 'active', null),
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 5, 'Hugo', 'Nuevo', 'hugo@lm-one.com', '40000000-0000-0000-0000-0000000000a1', '2026-03-09', 'onboarding', '50000000-0000-0000-0000-0000000000e1'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 6, 'Sole', 'Sinjefe', 'sole@lm-one.com', '40000000-0000-0000-0000-0000000000a1', '2026-03-09', 'onboarding', null);

insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000c2', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000c3', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000c4', 'portal_invitation');

-- Steps: 1 "Líder de área", 2 "  team LEAD ", 3 "Lider de area" picked for Ari, 4 "Líder de área"
-- for the referente (none), 5 "Líder de área / IT" (not the label: area IT).
create or replace function pg_temp.st(id int, area text, extra jsonb default '{}'::jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object('id', id, 'title', 'Paso ' || id, 'owner', area, 'area', area,
    'due', '2026-03-1' || id, 'done', false) || extra;
$$;
create or replace function pg_temp.state(steps jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object('phases', jsonb_build_array(jsonb_build_object('id', 'p1', 'title', 'Semana 1',
    'steps', steps)), 'hiddenStepIds', '[]'::jsonb, 'hiddenPhaseIds', '[]'::jsonb);
$$;
create or replace function pg_temp.h1_steps() returns jsonb language sql immutable as $$
  select jsonb_build_array(pg_temp.st(1, 'Líder de área'), pg_temp.st(2, '  team LEAD '),
    pg_temp.st(3, 'Lider de area', '{"person": "Ari Area", "personId": "50000000-0000-0000-0000-0000000000e2"}'),
    pg_temp.st(4, 'Líder de área', '{"assignee": "buddy"}'), pg_temp.st(5, 'Líder de área / IT'));
$$;
create or replace function pg_temp.mine() returns text[] language sql as $$
  select coalesce(array_agg(right(t ->> 'employeeId', 2) || ':' || (t ->> 'stepId') || ':' || (t ->> 'via')
    order by t ->> 'employeeId', (t ->> 'stepId')::int), '{}')
  from jsonb_array_elements(public.portal_my_onboarding_tasks('10000000-0000-0000-0000-000000000001')) t;
$$;
create or replace function pg_temp.version(hire uuid) returns int language sql security definer as $$
  select version from public.employee_checklists where employee_id = hire and kind = 'onboarding';
$$;
create or replace function pg_temp.outbox(recipient uuid) returns setof public.email_outbox language sql security definer as $$
  select * from public.email_outbox where kind = 'onboarding_task_assigned' and recipient_id = recipient order by created_at;
$$;

create or replace function pg_temp.audit_via() returns text language sql security definer as $$
  select metadata ->> 'via' from public.audit_log where organization_id = '10000000-0000-0000-0000-000000000001'
    and action = 'onboarding_task.completed';
$$;

select plan(27);

select ok(private.onboarding_is_leader_area('Líder de área') and private.onboarding_is_leader_area(' lider  de AREA ')
  and private.onboarding_is_leader_area('Team lead'), 'the leader label matches with or without accents, any case, and "Team lead"');
select ok(not private.onboarding_is_leader_area('Líder de área / IT') and not private.onboarding_is_leader_area('Líder')
  and not private.onboarding_is_leader_area(null), 'only the whole text is the label');
select ok(not has_function_privilege('authenticated', 'private.onboarding_hire_manager(uuid, uuid)', 'execute')
  and not has_function_privilege('authenticated', 'private.onboarding_task_enqueue(uuid, uuid, uuid, bigint[], text)', 'execute'),
  'the new helpers are not callable by users');
select has_trigger('public', 'employees', 'employees_onboarding_manager_changed', 'the manager-change trigger exists');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok(format($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding', %L::jsonb, 0)$$, pg_temp.state(pg_temp.h1_steps())),
  'HR saves the checklist of a hire with manager');
select lives_ok(format($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a2', 'onboarding', %L::jsonb, 0)$$,
  pg_temp.state(jsonb_build_array(pg_temp.st(1, 'Líder de área')))),
  'HR saves the checklist of a hire without manager');

-- ---------------------------------------------------------------- who sees what
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(pg_temp.mine(), array['a1:1:manager', 'a1:2:manager'], 'the direct manager sees the leader steps of their hire');
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select is(pg_temp.mine(), array['a1:3:person', 'a1:5:area'],
  'an area member does not get leader steps; a picked person and a non-label area still work');
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select is(pg_temp.mine(), array['a1:5:area'],
  'a department named like the label gets no leader step (only the "Líder de área / IT" area step, by its part)');
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select is(pg_temp.mine(), '{}'::text[], 'a hire without manager: nobody sees the leader step');

-- ---------------------------------------------------------------- completion
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 1)$$, '42501', null, 'an area member cannot complete a leader step');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 3)$$, '42501', null, 'the manager cannot complete a step picked for someone else');
select is(public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 1) ->> 'ok', 'true', 'the manager completes the leader step');
select is(pg_temp.audit_via(), 'manager', 'audited with via manager');

-- ---------------------------------------------------------------- mail
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.save_email_automation('10000000-0000-0000-0000-000000000001',
  'onboarding_task_assigned', '{"enabled": true}')$$, 'the owner turns the mail on');
select lives_ok(format($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding', %L::jsonb, %s)$$,
  pg_temp.state(pg_temp.h1_steps() || jsonb_build_array(pg_temp.st(6, 'Líder de área'))),
  pg_temp.version('50000000-0000-0000-0000-0000000000a1')), 'HR adds a new leader step');
select is((select array_agg(params::text) from pg_temp.outbox('50000000-0000-0000-0000-0000000000e1')),
  array['{"stepIds": [6], "employeeId": "50000000-0000-0000-0000-0000000000a1"}'],
  'the manager is mailed the new leader step only');

-- HR sets the manager of the hire without one (direct update: the trigger is what matters).
reset role;
update public.employees set manager_id = '50000000-0000-0000-0000-0000000000e4'
where id = '50000000-0000-0000-0000-0000000000a2';
select is((select array_agg(params::text) from pg_temp.outbox('50000000-0000-0000-0000-0000000000e4')),
  array['{"stepIds": [1], "employeeId": "50000000-0000-0000-0000-0000000000a2"}'],
  'setting the manager later mails them the pending leader steps');
update public.employees set manager_id = '50000000-0000-0000-0000-0000000000e4', last_name = 'Sinjefe'
where id = '50000000-0000-0000-0000-0000000000a2';
select is((select count(*)::int from pg_temp.outbox('50000000-0000-0000-0000-0000000000e4')), 1,
  'an update that keeps the manager mails no one again');
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select is(pg_temp.mine(), array['a2:1:manager'], 'and the new manager now sees it');

select pg_temp.as_service();
select is(public.onboarding_task_mail_context((select id from pg_temp.outbox('50000000-0000-0000-0000-0000000000e4'))) -> 'params' -> 'tasks',
  '[{"title": "Paso 1", "due": "2026-03-11"}]'::jsonb, 'the mail context renders the manager''s task');
reset role;
update public.employees set manager_id = null where id = '50000000-0000-0000-0000-0000000000a2';
select pg_temp.as_service();
select is(public.onboarding_task_mail_context((select id from pg_temp.outbox('50000000-0000-0000-0000-0000000000e4'))) -> 'params' -> 'tasks',
  '[]'::jsonb, 'once they are no longer the manager the mail has nothing pending');

-- ---------------------------------------------------------------- manager eligibility and stage
-- A manager on their way out (offboarding) no longer gets the leader steps.
reset role;
update public.employees set stage = 'offboarding', exit_date = '2027-12-31' where id = '50000000-0000-0000-0000-0000000000e1';
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(pg_temp.mine(), '{}'::text[], 'an offboarding manager does not see the leader steps');
reset role;
update public.employees set stage = 'active', exit_date = null where id = '50000000-0000-0000-0000-0000000000e1';
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(pg_temp.mine(), array['a1:1:manager', 'a1:2:manager', 'a1:6:manager'], 'back to active, they see them again');

-- The manager is set while the hire is not in onboarding: no mail until the hire enters it.
reset role;
update public.employees set stage = 'active' where id = '50000000-0000-0000-0000-0000000000a2';
update public.employees set manager_id = '50000000-0000-0000-0000-0000000000e2' where id = '50000000-0000-0000-0000-0000000000a2';
select is((select count(*)::int from pg_temp.outbox('50000000-0000-0000-0000-0000000000e2')), 0,
  'no mail while the hire is not in onboarding');
update public.employees set stage = 'onboarding' where id = '50000000-0000-0000-0000-0000000000a2';
select is((select array_agg(params::text) from pg_temp.outbox('50000000-0000-0000-0000-0000000000e2')),
  array['{"stepIds": [1], "employeeId": "50000000-0000-0000-0000-0000000000a2"}'],
  'entering onboarding with the manager set mails them the pending leader steps');

-- A hire can never be their own manager (check constraint; onboarding_task_mine also excludes it).
select throws_ok($$update public.employees set manager_id = id where id = '50000000-0000-0000-0000-0000000000a2'$$,
  '23514', null, 'a hire cannot be their own manager');

select * from finish();
rollback;

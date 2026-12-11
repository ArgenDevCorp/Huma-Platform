-- Onboarding task follow-up: "Mis pendientes" in the portal (who sees what: person, area,
-- referente; hidden / done / other org excluded), completion only by the responsible (server-side,
-- audited, idempotent), the mail on assignment (off by default, only new person assignments with
-- portal access, again on a real re-assignment) and its render context. A step with only a typed
-- person has no portal owner; a hire without a saved checklist has no tasks.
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

-- Users: o1 owner org1 (no employee), up/ua/uv/ub/uh portal accounts in org1 (person, IT member,
-- Ventas member, referente, the hire), ux portal account in org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@tk-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'up-' || current_setting('test.run') || '@tk-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'ua-' || current_setting('test.run') || '@tk-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c3', 'uv-' || current_setting('test.run') || '@tk-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c4', 'ub-' || current_setting('test.run') || '@tk-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c5', 'uh-' || current_setting('test.run') || '@tk-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000d1', 'ux-' || current_setting('test.run') || '@tk-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'tk-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'tk-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'IT'),
  ('40000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Ventas'),
  ('40000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'Ops'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'IT');

-- org1: h1 hire in onboarding (IT), h2 active (not onboarding), p1 person (IT, mail), a1 IT member
-- (mail), v1 Ventas member, b1 referente (Ops), n1 IT without work mail, h3 hire in onboarding
-- whose checklist was never saved (Ops); org2: x1 (IT). h2 has a work mail but no portal account.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email,
  department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 1, 'Hugo', 'Nuevo', 'hugo@tk-one.com', '40000000-0000-0000-0000-0000000000a1', '2026-03-09', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 2, 'Ana', 'Activa', 'ana@tk-one.com', '40000000-0000-0000-0000-0000000000a1', '2022-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 3, 'Pia', 'Persona', 'pia@tk-one.com', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 4, 'Ari', 'Area', 'ari@tk-one.com', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 5, 'Vera', 'Ventas', 'vera@tk-one.com', '40000000-0000-0000-0000-0000000000a2', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 6, 'Beto', 'Referente', 'beto@tk-one.com', '40000000-0000-0000-0000-0000000000a3', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 7, 'Nino', 'Sinmail', null, '40000000-0000-0000-0000-0000000000a1', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 8, 'Olga', 'Singuardar', 'olga@tk-one.com', '40000000-0000-0000-0000-0000000000a3', '2026-03-09', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'xavi@tk-two.com', '40000000-0000-0000-0000-0000000000b1', '2021-01-01', 'active');

insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', '00000000-0000-0000-0000-0000000000c2', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000c3', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000c4', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '00000000-0000-0000-0000-0000000000c5', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000f1', '00000000-0000-0000-0000-0000000000d1', 'portal_invitation');

insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e4');

-- Steps: 1 person Pia, 2 area IT, 3 referente, 4 areas "Ventas / IT", 5 person Pia hidden,
-- 6 person Pia done, 7 area without department, 8 person Nino (no work mail), 10 area IT with a
-- typed person and no id (older checklists).
create or replace function pg_temp.state(extra jsonb default '[]'::jsonb) returns jsonb language sql immutable as $$
  select jsonb_build_object('phases', jsonb_build_array(jsonb_build_object('id', 'p1', 'title', 'Semana 1',
    'steps', jsonb_build_array(
      jsonb_build_object('id', 1, 'title', 'Preparar notebook', 'owner', 'IT · Pia', 'area', 'IT', 'person', 'Pia Persona',
        'personId', '50000000-0000-0000-0000-0000000000e1', 'due', '2026-03-10', 'done', false),
      jsonb_build_object('id', 2, 'title', 'Cuentas', 'owner', 'IT', 'area', 'IT', 'due', '2026-03-11', 'done', false),
      jsonb_build_object('id', 3, 'title', 'Café', 'owner', 'IT', 'area', 'IT', 'assignee', 'buddy', 'due', '2026-03-12', 'done', false),
      jsonb_build_object('id', 4, 'title', 'Demo comercial', 'owner', 'Ventas / IT', 'area', 'Ventas / IT', 'due', '2026-03-13', 'done', false),
      jsonb_build_object('id', 5, 'title', 'Oculta', 'owner', 'IT', 'area', 'IT', 'personId', '50000000-0000-0000-0000-0000000000e1', 'due', '2026-03-13', 'done', false),
      jsonb_build_object('id', 6, 'title', 'Ya hecha', 'owner', 'IT', 'area', 'IT', 'personId', '50000000-0000-0000-0000-0000000000e1', 'due', '2026-03-13', 'done', true),
      jsonb_build_object('id', 7, 'title', 'Firmar', 'owner', 'RRHH', 'area', 'RRHH', 'due', '2026-03-13', 'done', false),
      jsonb_build_object('id', 8, 'title', 'Sin mail', 'owner', 'IT', 'area', 'IT', 'personId', '50000000-0000-0000-0000-0000000000e5', 'due', '2026-03-13', 'done', false),
      jsonb_build_object('id', 10, 'title', 'Escrita a mano', 'owner', 'IT · Pia Persona', 'area', 'IT', 'person', 'Pia Persona', 'due', '2026-03-13', 'done', false)
    ) || extra)),
    'hiddenStepIds', jsonb_build_array(5), 'hiddenPhaseIds', jsonb_build_array());
$$;

create or replace function pg_temp.my_steps() returns int[] language sql as $$
  select coalesce(array_agg((t ->> 'stepId')::int order by (t ->> 'stepId')::int), '{}')
  from jsonb_array_elements(public.portal_my_onboarding_tasks('10000000-0000-0000-0000-000000000001')) t;
$$;

create or replace function pg_temp.step_done(step int) returns boolean language sql security definer as $$
  select (s -> 'done') = 'true'::jsonb and jsonb_typeof(s -> 'doneOn') = 'string'
  from public.employee_checklists c, jsonb_array_elements(c.state -> 'phases') ph, jsonb_array_elements(ph -> 'steps') s
  where c.employee_id = '50000000-0000-0000-0000-0000000000a1' and c.kind = 'onboarding' and (s ->> 'id')::int = step;
$$;

create or replace function pg_temp.version() returns int language sql security definer as $$
  select version from public.employee_checklists where employee_id = '50000000-0000-0000-0000-0000000000a1' and kind = 'onboarding';
$$;

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

create or replace function pg_temp.mails(recipient uuid default null) returns int language sql security definer as $$
  select count(*)::int from public.email_outbox
  where organization_id = '10000000-0000-0000-0000-000000000001' and kind = 'onboarding_task_assigned'
    and (recipient is null or recipient_id = recipient);
$$;

create or replace function pg_temp.outbox(recipient uuid) returns public.email_outbox language sql security definer as $$
  select * from public.email_outbox where kind = 'onboarding_task_assigned' and recipient_id = recipient;
$$;

create or replace function pg_temp.audit_meta() returns jsonb language sql security definer as $$
  select metadata from public.audit_log where organization_id = '10000000-0000-0000-0000-000000000001'
    and action = 'onboarding_task.completed' order by id limit 1;
$$;

create or replace function pg_temp.state_now() returns jsonb language sql security definer as $$
  select state from public.employee_checklists where employee_id = '50000000-0000-0000-0000-0000000000a1' and kind = 'onboarding';
$$;

select plan(51);

-- ---------------------------------------------------------------- structure and privileges
select ok(has_function_privilege('authenticated', 'public.portal_my_onboarding_tasks(uuid)', 'execute')
  and has_function_privilege('authenticated', 'public.portal_complete_onboarding_task(uuid, uuid, bigint, inet)', 'execute'),
  'portal RPCs are callable by signed-in users (they check the account themselves)');
select ok(not has_function_privilege('anon', 'public.portal_my_onboarding_tasks(uuid)', 'execute')
  and not has_function_privilege('anon', 'public.portal_complete_onboarding_task(uuid, uuid, bigint, inet)', 'execute'),
  'anon cannot call the portal RPCs');
select ok(not has_function_privilege('authenticated', 'public.onboarding_task_mail_context(uuid)', 'execute')
  and has_function_privilege('service_role', 'public.onboarding_task_mail_context(uuid)', 'execute'),
  'the mail context is service_role only');
select ok(not has_function_privilege('authenticated', 'private.onboarding_task_mine(uuid, uuid, text, uuid, text, uuid)', 'execute'),
  'the responsibility helper is not callable by users');
select has_trigger('public', 'employee_checklists', 'employee_checklists_task_assigned', 'the assignment trigger exists');

-- HR saves the checklist (automation off: no mail).
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding', pg_temp.state(), 0)$$, 'HR saves the checklist');
select is(pg_temp.mails(), 0, 'automation off by default: no mail on assignment');

-- ---------------------------------------------------------------- who sees what
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(pg_temp.my_steps(), array[1, 2, 4], 'the person sees their step and their area steps (not hidden, done, referente or typed by hand)');
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select is(pg_temp.my_steps(), array[2, 4], 'an IT member sees the IT area steps, not a step picked or typed for someone else');
select is((select count(*)::int from jsonb_array_elements(public.portal_my_onboarding_tasks('10000000-0000-0000-0000-000000000001')) t
    where t ->> 'employeeId' = '50000000-0000-0000-0000-0000000000a3'), 0,
  'a hire whose checklist was never saved (still the template) has no tasks in the portal');
select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select is(pg_temp.my_steps(), array[4], 'a Ventas member sees the step of "Ventas / IT" only');
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select is(pg_temp.my_steps(), array[3], 'the live referente sees the referente step');
select pg_temp.login('00000000-0000-0000-0000-0000000000c5');
select is(pg_temp.my_steps(), '{}'::int[], 'the hire never gets the area steps of their own onboarding');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is((select t ->> 'hireName' || '|' || (t ->> 'via') from jsonb_array_elements(
    public.portal_my_onboarding_tasks('10000000-0000-0000-0000-000000000001')) t where (t ->> 'stepId')::int = 1),
  'Hugo Nuevo|person', 'each task names the hire and how it is mine');

-- ---------------------------------------------------------------- denial and org scoping
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.portal_my_onboarding_tasks('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'a member without a portal account gets no list');
select pg_temp.login('00000000-0000-0000-0000-0000000000d1');
select throws_ok($$select public.portal_my_onboarding_tasks('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'a portal account of another org cannot list org1 tasks');
select is(public.portal_my_onboarding_tasks('10000000-0000-0000-0000-000000000002'), '[]'::jsonb,
  'in their own org (also an IT area) they see nothing of org1');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 2)$$, '42501', null, 'another org cannot complete org1 tasks');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000002',
  '50000000-0000-0000-0000-0000000000a1', 2)$$, 'P0002', null, 'nor reach the org1 hire through their own org');

-- ---------------------------------------------------------------- completion
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 1)$$, '42501', null, 'an area member cannot complete a step picked for someone else');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 3)$$, '42501', null, 'nor the referente step');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 10)$$, '42501', null,
  'nor a step typed by hand for one person (it is not opened to the whole area)');
select pg_temp.login('00000000-0000-0000-0000-0000000000c5');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 2)$$, '42501', null, 'the hire cannot complete the area steps of their onboarding');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 5)$$, 'P0002', null, 'a hidden step is not found');
select throws_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a2', 1)$$, 'P0002', null, 'a person not in onboarding is not found');
select is(pg_temp.audits('onboarding_task.completed'), 0, 'refused attempts leave no audit');

select is(public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 1) ->> 'alreadyDone', 'false', 'the person completes their step');
select ok(pg_temp.step_done(1) and pg_temp.version() = 2, 'the step is done with its date and the version moved on');
select is(pg_temp.audit_meta(),
  '{"stepId": 1, "via": "person", "byEmployeeId": "50000000-0000-0000-0000-0000000000e1"}'::jsonb,
  'the completion is audited with the step and who did it');
select is(public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 1) ->> 'alreadyDone', 'true', 'completing again is a no-op');
select ok(pg_temp.audits('onboarding_task.completed') = 1 and pg_temp.version() = 2, 'and writes nothing');
select is(pg_temp.my_steps(), array[2, 4], 'a done step leaves the list');

select pg_temp.login('00000000-0000-0000-0000-0000000000c3');
select lives_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 4)$$, 'a member of one of the areas completes the shared step');
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select lives_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 3)$$, 'the referente completes the referente step');
select ok(pg_temp.step_done(3) and pg_temp.step_done(4) and pg_temp.audits('onboarding_task.completed') = 3,
  'both are done and audited');

-- ---------------------------------------------------------------- mail on assignment
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.save_email_automation('10000000-0000-0000-0000-000000000001',
  'onboarding_task_assigned', '{"enabled": true}')$$, 'the owner turns the mail on');
-- Step 2 goes to Ari (was area), new step 9 to Pia, step 1 (Pia, done) and 8 (Nino) unchanged.
select lives_ok(format($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding', %L::jsonb, %s)$$,
  jsonb_set(
    pg_temp.state_now(),
    '{phases,0,steps}',
    (select jsonb_agg(case when (s ->> 'id')::int = 2 then s || '{"personId": "50000000-0000-0000-0000-0000000000e2"}' else s end)
       || jsonb_build_array(jsonb_build_object('id', 9, 'title', 'Presentar al equipo', 'owner', 'IT', 'area', 'IT',
            'personId', '50000000-0000-0000-0000-0000000000e1', 'due', '2026-03-16', 'done', false))
     from jsonb_array_elements(pg_temp.state_now() -> 'phases' -> 0 -> 'steps') s)),
  pg_temp.version()), 'HR assigns two steps to people');
select is(pg_temp.mails(), 2, 'one mail per person newly assigned (none for unchanged or mail-less people)');
select is((pg_temp.outbox('50000000-0000-0000-0000-0000000000e1')).params,
  '{"employeeId": "50000000-0000-0000-0000-0000000000a1", "stepIds": [9]}'::jsonb, 'the mail carries ids only');
select is((pg_temp.outbox('50000000-0000-0000-0000-0000000000e2')).to_address::text, 'ari@tk-one.com', 'it goes to the work mail');
select lives_ok(format($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding',
  pg_temp.state_now(), %s)$$,
  pg_temp.version()), 'HR saves again without changes');
select is(pg_temp.mails(), 2, 'no repeated mail');

-- Render context (worker): still pending and still theirs.
select throws_ok($$select public.onboarding_task_mail_context(gen_random_uuid())$$, '42501', null,
  'users cannot read the mail context');
select pg_temp.as_service();
select is(public.onboarding_task_mail_context((pg_temp.outbox('50000000-0000-0000-0000-0000000000e1')).id) -> 'params' -> 'tasks',
  '[{"title": "Presentar al equipo", "due": "2026-03-16"}]'::jsonb, 'the context lists the pending tasks of the mail');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select lives_ok($$select public.portal_complete_onboarding_task('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 9)$$, 'Pia completes it before the mail goes');
select pg_temp.as_service();
select is(public.onboarding_task_mail_context((pg_temp.outbox('50000000-0000-0000-0000-0000000000e1')).id) -> 'params' -> 'tasks',
  '[]'::jsonb, 'a done task leaves the context (the worker then suppresses the mail)');

-- Re-assignment: step 2 goes Ari -> Pia -> Ari; each real assignment mails again.
create or replace function pg_temp.with_person(step int, person uuid) returns jsonb language sql security definer as $$
  select jsonb_set(pg_temp.state_now(), '{phases,0,steps}',
    (select jsonb_agg(case when (s ->> 'id')::int = step then s || jsonb_build_object('personId', person) else s end order by o)
     from jsonb_array_elements(pg_temp.state_now() -> 'phases' -> 0 -> 'steps') with ordinality x(s, o)));
$$;
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok(format($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding', %L::jsonb, %s)$$,
  pg_temp.with_person(2, '50000000-0000-0000-0000-0000000000e1'), pg_temp.version()), 'HR gives step 2 to Pia');
select lives_ok(format($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding', %L::jsonb, %s)$$,
  pg_temp.with_person(2, '50000000-0000-0000-0000-0000000000e2'), pg_temp.version()), 'and back to Ari');
select is(pg_temp.mails('50000000-0000-0000-0000-0000000000e1') || '/' || pg_temp.mails('50000000-0000-0000-0000-0000000000e2'),
  '2/2', 'each real assignment mails its person again (Pia for steps 9 and 2, Ari twice for step 2)');

-- People without a live portal account get no mail (it sends them to «Mis pendientes»).
select lives_ok(format($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding', %L::jsonb, %s)$$,
  pg_temp.with_person(7, '50000000-0000-0000-0000-0000000000a2'), pg_temp.version()), 'HR gives step 7 to Ana (no portal account)');
select is(pg_temp.mails('50000000-0000-0000-0000-0000000000a2'), 0, 'no mail without portal access');

select * from finish();
rollback;

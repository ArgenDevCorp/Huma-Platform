-- B13 part B: onboarding buddy. RLS, assignment rules (other org, inactive, no work mail, same as
-- the new hire), one live buddy, re-assignment mails, render context, checklist `assignee`
-- validation, daily reminder (once a day, only with pending steps, stops when onboarding ends),
-- kit (https links, files) and the public kit RPCs, and audit.
begin;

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

create or replace function pg_temp.put_object(path text, size bigint, mime text)
returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', path, jsonb_build_object('size', size, 'mimetype', mime));
$$;

create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;

-- 22 chars, base64url
create or replace function pg_temp.n(i int) returns text language sql immutable as $$
  select lpad(i::text, 22, 'N');
$$;

-- a1 owner, a2 onboarding:view, a3 onboarding:edit, a4 no permissions, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@bd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ov-' || current_setting('test.run') || '@bd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'oe-' || current_setting('test.run') || '@bd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'np-' || current_setting('test.run') || '@bd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@bd-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'bd-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'bd-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'onboarding', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');

-- org1: m1 leader, h1 new hire (onboarding, leader m1), h2 active (not onboarding), e1/e4 active
-- with work mail, e2 active without, e3 exited; org2: x1 active with mail.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, manager_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 1, 'Marta', 'Lider', 'marta@bd-one.com', 'Lead', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 2, 'Eva', 'Buddy', 'eva@bd-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 3, 'Nico', 'Sinmail', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 4, 'Ida', 'Exited', 'ida@bd-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2019-01-01', '2025-01-01', 'exited'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 5, 'Leo', 'Otro', 'leo@bd-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 6, 'Hugo', 'Nuevo', 'hugo@bd-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2026-03-09', null, 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 7, 'Ana', 'Activa', 'ana@bd-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, '2022-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'xavi@bd-two.com', 'Dev', '40000000-0000-0000-0000-0000000000b1', null, '2021-01-01', null, 'active');

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

create or replace function pg_temp.live() returns int language sql security definer as $$
  select count(*)::int from public.onboarding_buddies
  where organization_id = '10000000-0000-0000-0000-000000000001'
    and employee_id = '50000000-0000-0000-0000-0000000000a1' and ended_at is null;
$$;

create or replace function pg_temp.mails(k public.email_kind) returns int language sql security definer as $$
  select count(*)::int from public.email_outbox
  where organization_id = '10000000-0000-0000-0000-000000000001' and kind = k;
$$;

-- Checklist with one buddy step due 2026-03-11, one done buddy step, one hidden buddy step and
-- one step of HR.
create or replace function pg_temp.checklist(done boolean) returns jsonb language sql immutable as $$
  select jsonb_build_object('phases', jsonb_build_array(jsonb_build_object('id', 'day1', 'title', 'Day 1',
    'steps', jsonb_build_array(
      jsonb_build_object('id', 1, 'title', 'Coffee with the team', 'owner', 'Buddy', 'due', '2026-03-11', 'done', done, 'assignee', 'buddy'),
      jsonb_build_object('id', 2, 'title', 'Done already', 'owner', 'Buddy', 'due', '2026-03-10', 'done', true, 'assignee', 'buddy'),
      jsonb_build_object('id', 3, 'title', 'Hidden step', 'owner', 'Buddy', 'due', '2026-03-10', 'done', false, 'assignee', 'buddy'),
      jsonb_build_object('id', 4, 'title', 'HR paperwork', 'owner', 'RRHH', 'due', '2026-02-31', 'done', false)))),
    'hiddenStepIds', jsonb_build_array(3), 'hiddenPhaseIds', jsonb_build_array());
$$;

select plan(59);

-- ---------------------------------------------------------------- structure
select ok((select bool_and(relrowsecurity and relforcerowsecurity) from pg_class
  where oid in ('public.onboarding_buddies'::regclass, 'public.onboarding_buddy_links'::regclass,
                'public.onboarding_buddy_kits'::regclass, 'public.onboarding_buddy_kit_files'::regclass)),
  'the four tables have forced RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public'
  and tablename like 'onboarding\_buddy%' and cmd <> 'SELECT'), 0, 'only select policies');
select ok(not has_table_privilege('authenticated', 'public.onboarding_buddy_links', 'select'),
  'the link table (nonce and hash) is not readable by users');
select ok(not has_function_privilege('authenticated', 'public.buddy_kit_resolve(text, inet)', 'execute')
  and not has_function_privilege('anon', 'public.buddy_kit_file(text, uuid, inet)', 'execute')
  and has_function_privilege('service_role', 'public.buddy_kit_resolve(text, inet)', 'execute'),
  'public kit RPCs are service_role only');

-- ---------------------------------------------------------------- checklist assignee
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding',
  '{"phases":[{"id":"x","steps":[{"id":1,"title":"t","assignee":"boss"}]}],"hiddenStepIds":[],"hiddenPhaseIds":[]}'::jsonb, 0)$$,
  '22023', null, 'an assignee other than buddy is rejected');
select lives_ok($$select public.save_employee_checklist('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', 'onboarding', pg_temp.checklist(false), 0)$$,
  'a checklist with buddy steps is saved');

-- ---------------------------------------------------------------- assignment rules
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e1', pg_temp.h('t0'), pg_temp.n(0))$$,
  '42501', null, 'onboarding:view cannot assign');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e1', pg_temp.h('t0'), pg_temp.n(0))$$,
  '42501', null, 'the owner of another org cannot assign');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b1', pg_temp.h('t0'), pg_temp.n(0))$$,
  'P0002', null, 'a buddy of another organization is rejected');
select throws_ok($$select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e3', pg_temp.h('t0'), pg_temp.n(0))$$,
  'P0001', 'buddy_inactive', 'an exited buddy is rejected');
select throws_ok($$select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e2', pg_temp.h('t0'), pg_temp.n(0))$$,
  'P0001', 'buddy_no_work_email', 'a buddy without work mail is rejected');
select throws_ok($$select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000a1', pg_temp.h('t0'), pg_temp.n(0))$$,
  'P0001', 'buddy_is_new_hire', 'the new hire cannot be their own buddy');
select throws_ok($$select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000e1', pg_temp.h('t0'), pg_temp.n(0))$$,
  'P0001', 'not_onboarding', 'only people in upcoming_hire / onboarding get a buddy');
select throws_ok($$select public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e1', 'nothex', pg_temp.n(0))$$,
  '22023', null, 'a malformed token hash is rejected');

-- ---------------------------------------------------------------- assign
select lives_ok($$select set_config('test.r1', (public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e1', pg_temp.h('tok1'), pg_temp.n(1),
  '10.0.0.1')) ->> 'buddyId', true)$$, 'onboarding:edit assigns a buddy');
select pg_temp.logout();
select is(pg_temp.live(), 1, 'one live buddy');
select is((select count(*)::int from public.email_outbox where idempotency_key = 'buddy:assigned:' || current_setting('test.r1')
  and kind = 'buddy_assigned' and to_address = 'eva@bd-one.com' and recipient_id = '50000000-0000-0000-0000-0000000000e1'
  and link_table = 'onboarding_buddy_links' and link_purpose = 'buddy_kit' and status = 'queued'), 1,
  'the assignment mail goes to the buddy work address with the kit link');
select ok((select notified_at is not null from public.onboarding_buddies where id = current_setting('test.r1')::uuid),
  'notified_at is set');
select is((select count(*)::int from public.employment_lifecycle_events
  where employee_id = '50000000-0000-0000-0000-0000000000a1' and event_type = 'buddy_changed'), 1,
  'a lifecycle event is written');

-- render context: new hire, leader, pending buddy steps (not done, not hidden), kit link
create temp table ctx1 as select public.email_render_context(
  (select id from public.email_outbox where idempotency_key = 'buddy:assigned:' || current_setting('test.r1'))) as c;
select is((select c -> 'params' -> 'newHire' ->> 'firstName' from ctx1), 'Hugo', 'context has the new hire');
select is((select c -> 'params' ->> 'leader' from ctx1), 'Marta Lider', 'context has the leader');
select is((select c -> 'params' -> 'tasks' from ctx1),
  '[{"due": "2026-03-11", "title": "Coffee with the team"}]'::jsonb, 'context lists only the pending visible buddy steps');
select is((select c -> 'recipient' ->> 'firstName' from ctx1), 'Eva', 'the recipient is the buddy');
select is((select c -> 'link' ->> 'nonce' from ctx1), pg_temp.n(1), 'context carries the live kit link nonce');

-- same buddy again: no-op, no second mail
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e1', pg_temp.h('tok1b'), pg_temp.n(11))) ->> 'unchanged',
  'true', 're-assigning the same buddy is a no-op');
select pg_temp.logout();
select is(pg_temp.mails('buddy_assigned'), 1, 'the assignment mail is not duplicated');

-- replace: closes the previous one and mails the new buddy
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select set_config('test.r2', (public.assign_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e4', pg_temp.h('tok2'), pg_temp.n(2))) ->> 'buddyId', true)$$,
  'the buddy can be replaced');
select pg_temp.logout();
select is(pg_temp.live(), 1, 'still a single live buddy after replacing');
select ok((select ended_at is not null from public.onboarding_buddies where id = current_setting('test.r1')::uuid),
  'the previous assignment is closed');
select is((select to_address::text from public.email_outbox where idempotency_key = 'buddy:assigned:' || current_setting('test.r2')),
  'leo@bd-one.com', 'a new mail goes to the new buddy');
select is(pg_temp.mails('buddy_assigned'), 2, 'the previous buddy gets nothing more');
select is((select jsonb_typeof(public.email_render_context(id) -> 'link') from public.email_outbox
  where idempotency_key = 'buddy:assigned:' || current_setting('test.r1')), 'null',
  'the link of a closed assignment is no longer rendered');

-- RLS
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.onboarding_buddies), 0, 'no onboarding access: no rows');
select throws_ok($$select public.onboarding_buddy_overview('10000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'no onboarding access: the overview is forbidden');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.onboarding_buddies), 2, 'onboarding:view reads the rows');
select is(jsonb_array_length(public.onboarding_buddy_overview('10000000-0000-0000-0000-000000000001') -> 'buddies'), 1,
  'the overview lists the live buddy');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.onboarding_buddies), 0, 'another org sees nothing');

-- ---------------------------------------------------------------- reminder
-- Org timezone America/Argentina/Buenos_Aires (UTC-3): 12:00 UTC = 09:00 local.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.save_email_automation('10000000-0000-0000-0000-000000000001', 'onboarding_buddy_reminder',
  '{"enabled": true, "sendHourLocal": 9, "options": {"days": 2}}'::jsonb)$$, 'the owner enables the buddy reminder');
select pg_temp.logout();
select public.email_run_automations('2026-03-10 12:00:00+00');
select is(pg_temp.mails('buddy_reminder'), 1, 'a reminder is enqueued for a step due within 2 days');
select is((select to_address::text from public.email_outbox where kind = 'buddy_reminder'
  and idempotency_key = 'auto:onboarding_buddy_reminder:' || current_setting('test.r2') || ':2026-03-10'),
  'leo@bd-one.com', 'the reminder goes to the current buddy, keyed by row and local day');
select public.email_run_automations('2026-03-10 12:15:00+00');
select is(pg_temp.mails('buddy_reminder'), 1, 'at most one reminder per day');
select public.email_run_automations('2026-03-10 13:00:00+00');
select is(pg_temp.mails('buddy_reminder'), 1, 'nothing outside the local send hour');
select public.email_run_automations('2026-03-08 12:00:00+00');
select is(pg_temp.mails('buddy_reminder'), 1, 'no reminder while the step is further than 2 days away');

update public.employee_checklists set state = pg_temp.checklist(true)
where employee_id = '50000000-0000-0000-0000-0000000000a1' and kind = 'onboarding';
select public.email_run_automations('2026-03-11 12:00:00+00');
select is(pg_temp.mails('buddy_reminder'), 1, 'no reminder when no buddy step is pending');

update public.employee_checklists set state = pg_temp.checklist(false)
where employee_id = '50000000-0000-0000-0000-0000000000a1' and kind = 'onboarding';
update public.employees set stage = 'active' where id = '50000000-0000-0000-0000-0000000000a1';
select public.email_run_automations('2026-03-12 12:00:00+00');
select is(pg_temp.mails('buddy_reminder'), 0 + 1, 'the reminder stops when the onboarding ends');
update public.employees set stage = 'onboarding' where id = '50000000-0000-0000-0000-0000000000a1';

-- ---------------------------------------------------------------- kit
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.save_onboarding_buddy_kit('10000000-0000-0000-0000-000000000001',
  '{"title": "Kit", "links": [{"label": "Wiki", "url": "http://wiki.example.com"}]}'::jsonb)$$,
  '22023', null, 'non-https kit links are rejected');
select throws_ok($$select public.save_onboarding_buddy_kit('10000000-0000-0000-0000-000000000001',
  '{"title": "Kit", "links": [{"label": "Wiki", "url": "javascript:alert(1)"}]}'::jsonb)$$,
  '22023', null, 'script links are rejected');
select lives_ok($$select public.save_onboarding_buddy_kit('10000000-0000-0000-0000-000000000001',
  '{"title": "Kit de buddy", "body": "Bienvenida", "links": [{"label": "Wiki", "url": "https://wiki.example.com/start"}]}'::jsonb)$$,
  'an https kit is saved');
select pg_temp.put_object('10000000-0000-0000-0000-000000000001/org_resources/70000000-0000-0000-0000-000000000001', 100, 'application/pdf');
select lives_ok($$select public.add_buddy_kit_file('10000000-0000-0000-0000-000000000001',
  jsonb_build_object('id', '70000000-0000-0000-0000-000000000001', 'originalName', 'Guia.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 100, 'sha256', repeat('ab', 32)))$$, 'a kit file is registered in org_resources');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.save_onboarding_buddy_kit('10000000-0000-0000-0000-000000000001', '{"title": "x"}'::jsonb)$$,
  '42501', null, 'onboarding:view cannot edit the kit');
select pg_temp.logout();

-- ---------------------------------------------------------------- public kit
select pg_temp.as_service();
select is((select public.buddy_kit_resolve(pg_temp.h('tok2'), '10.0.0.9') -> 'kit' ->> 'title'), 'Kit de buddy',
  'the live link resolves the kit');
select is((select public.buddy_kit_resolve(pg_temp.h('tok1'), '10.0.0.9') ->> 'status'), 'invalid',
  'the link of a closed assignment is invalid');
select is((select public.buddy_kit_file(pg_temp.h('tok2'), '70000000-0000-0000-0000-000000000001', '10.0.0.9') ->> 'objectPath'),
  '10000000-0000-0000-0000-000000000001/org_resources/70000000-0000-0000-0000-000000000001',
  'a kit file is authorized through the link');
select is((select public.buddy_kit_file(pg_temp.h('tok2'), gen_random_uuid(), '10.0.0.9') ->> 'status'), 'invalid',
  'a file outside the kit is refused');
select pg_temp.logout();
-- security review: a buddy who left the company cannot keep using the kit link
update public.employees set stage = 'exited', exit_date = '2026-03-01' where id = (select b.buddy_employee_id from public.onboarding_buddies b
  where b.employee_id = '50000000-0000-0000-0000-0000000000a1' and b.ended_at is null);
select pg_temp.as_service();
select is((select public.buddy_kit_resolve(pg_temp.h('tok2'), '10.0.0.9') ->> 'status'), 'invalid',
  'the link of an exited buddy is invalid');
select is((select public.buddy_kit_file(pg_temp.h('tok2'), '70000000-0000-0000-0000-000000000001', '10.0.0.9') ->> 'status'),
  'invalid', 'an exited buddy cannot download kit files');
select pg_temp.logout();
update public.employees set stage = 'active', exit_date = null where id = (select b.buddy_employee_id from public.onboarding_buddies b
  where b.employee_id = '50000000-0000-0000-0000-0000000000a1' and b.ended_at is null);

-- ---------------------------------------------------------------- end and audit
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.end_onboarding_buddy('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1')$$, 'the buddy can be removed');
select pg_temp.logout();
select ok(pg_temp.live() = 0 and pg_temp.audits('onboarding_buddy.assigned') = 2 and pg_temp.audits('onboarding_buddy.ended') = 1
  and pg_temp.audits('onboarding_buddy_kit.saved') = 1 and pg_temp.audits('onboarding_buddy_kit.file_added') = 1
  and pg_temp.audits('onboarding_buddy_kit.file_downloaded') = 1, 'every write is audited');

-- Planted link (20270121000000_link_hash_verification.sql): assign_onboarding_buddy stored the
-- pair the caller chose; the Worker reads that nonce, cannot re-derive the hash from it and
-- answers /k invalid (link_hash_verification.test.sql, src/server/buddy/public.test.ts).
select pg_temp.as_service();
select is(public.link_token_nonce('buddy_kit', pg_temp.h('tok2')), jsonb_build_object('found', true, 'nonce', pg_temp.n(2)),
  'the Worker reads the nonce the caller passed to assign_onboarding_buddy');
reset role;

select * from finish();
rollback;

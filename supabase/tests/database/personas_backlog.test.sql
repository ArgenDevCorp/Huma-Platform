-- Personas backlog: PL-04 cancel_hire (soft, audited; lifecycle, analytics, onboarding health and
-- the lifecycle RPCs that must not reopen it; the hire_cancelled flag readable without exit
-- details; reopen_cancelled_hire), PL-01 complete_onboarding waits for the hire date, and PL-07
-- checklist templates (RLS, save / reset with versions and audit, validation, the cron row that
-- carries the template and the company language).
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

create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

create or replace function pg_temp.today() returns date language sql as $$
  select private.org_today('10000000-0000-0000-0000-000000000001');
$$;

create or replace function pg_temp.hire(key text, hire_date date, start_onboarding boolean default false)
returns void language plpgsql as $$
declare v_id uuid;
begin
  select h.id into v_id from public.hire_employee('10000000-0000-0000-0000-000000000001',
    jsonb_build_object('firstName', key, 'lastName', 'Test', 'position', 'Dev',
      'departmentName', 'Engineering', 'country', 'Argentina', 'city', 'CABA', 'hireDate', hire_date),
    '{}', null, start_onboarding, null, '10.0.0.1') h;
  perform set_config('t.' || key, v_id::text, false);
end $$;

create or replace function pg_temp.emp(key text) returns uuid language sql as $$
  select current_setting('t.' || key)::uuid;
$$;

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

create or replace function pg_temp.hires_in(p_from date, p_to date) returns jsonb language sql as $$
  select (public.analytics_people('10000000-0000-0000-0000-000000000001', p_from, p_to)
    -> 'ranges' -> (p_from::text || '_' || p_to::text));
$$;

create or replace function pg_temp.tpl(steps jsonb, phase_id text default 'p1') returns jsonb language sql immutable as $$
  select jsonb_build_object('phases', jsonb_build_array(
    jsonb_build_object('id', phase_id, 'title', 'Fase', 'subtitle', '', 'steps', steps)));
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'view-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'onbedit-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'recedit-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'offedit-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', 'cal-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner2-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug, default_locale) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'pl-one-' || current_setting('test.run'), 'en'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'pl-two-' || current_setting('test.run'), 'es');

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a6', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'payroll', 'view'),
  ('20000000-0000-0000-0000-0000000000a2', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a2', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a2', 'offboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'onboarding', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'offboarding', 'edit'),
  ('20000000-0000-0000-0000-0000000000a6', 'calendar', 'view');

select plan(83);

-- ===========================================================================
-- PL-04 cancel_hire
-- ===========================================================================
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select pg_temp.hire('up', pg_temp.today() + 20);                 -- upcoming_hire, future
select pg_temp.hire('late', pg_temp.today() - 5);                -- active (past date)
select pg_temp.hire('pre', pg_temp.today() + 10, true);          -- onboarding before the first day
select pg_temp.hire('onb', pg_temp.today() - 3, true);           -- onboarding, already joined
select pg_temp.hire('rec', pg_temp.today() + 30);
select pg_temp.hire('fut', pg_temp.today() + 3, true);           -- onboarding, first day ahead
select pg_temp.logout();
-- PL-02: an upcoming hire whose date passed without anybody starting the onboarding.
insert into public.employees (organization_id, first_name, department_id, hire_date, stage)
select '10000000-0000-0000-0000-000000000001', 'Stale', d.id, pg_temp.today() - 2, 'upcoming_hire'
from public.departments d where d.organization_id = '10000000-0000-0000-0000-000000000001' limit 1;
select set_config('t.stale', (select id::text from public.employees where first_name = 'Stale'), false);
insert into public.preboarding_links (organization_id, employee_id, token_hash, expires_at)
values ('10000000-0000-0000-0000-000000000001', pg_temp.emp('up'), repeat('a', 64), now() + interval '7 days');

-- Permission denial
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format($$select public.cancel_hire(%L, %L, 'x')$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('up')),
  '42501', null, 'view-only member cannot cancel a hire');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$select public.cancel_hire(%L, %L, 'x')$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('up')),
  '42501', null, 'onboarding:edit alone cannot cancel a hire (same permission as hiring)');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok(format($$select public.cancel_hire(%L, %L, 'x')$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('up')),
  '42501', null, 'another organization''s owner cannot cancel a hire');
select throws_ok(format($$select public.cancel_hire(%L, %L, 'x')$$, '10000000-0000-0000-0000-000000000002', pg_temp.emp('up')),
  'P0002', null, 'an employee of another organization is not found');

-- Invalid transitions and input
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format($$select public.cancel_hire(%L, %L, 'x')$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('late')),
  'P0001', 'invalid_transition', 'an active employee is not a hire to cancel (offboarding instead)');
select throws_ok(format($$select public.cancel_hire(%L, %L, 'x')$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('onb')),
  'P0001', 'invalid_transition', 'an onboarding that already started on or after the first day cannot be cancelled');
select throws_ok(format($$select public.cancel_hire(%L, %L, '   ')$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('up')),
  '22023', null, 'the reason is required');
select throws_ok(format($$select public.cancel_hire(%L, %L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('up'), repeat('x', 201)),
  '22023', null, 'the reason has at most 200 characters');

-- PL-02 analytics before: the stale upcoming hire counts as a hire of the period.
select is((pg_temp.hires_in(pg_temp.today() - 10, pg_temp.today()) ->> 0)::int, 3,
  'before cancelling, the period counts the late, the onboarding and the stale upcoming hire');

-- Happy path (owner) on a future upcoming hire
select lives_ok(format($$select public.cancel_hire(%L, %L, '  Rechazó la oferta  ', '10.0.0.9')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('up')), 'the owner cancels an upcoming hire');
select pg_temp.logout();
select is((select stage::text || '|' || (exit_date = hire_date)::text from public.employees where id = pg_temp.emp('up')),
  'exited|true', 'the record is kept: stage exited, exit date = hire date');
select is((select exit_type::text || '|' || status::text || '|' || reason || '|' || (completed_at is not null)::text
  from public.exit_details where employee_id = pg_temp.emp('up')),
  'hire_cancelled|completed|Rechazó la oferta|true', 'exit_details stores the cancelled hire with the trimmed reason');
select is((select count(*)::int from public.employees where id = pg_temp.emp('up')), 1, 'never deleted');
select is((select hire_cancelled from public.employees where id = pg_temp.emp('up')), true,
  'the record carries the hire_cancelled flag');
select is((select lifecycle from public.employee_roster where id = pg_temp.emp('up')), 'exited',
  'the roster shows a cancelled future hire as exited, not leaving');
select is((select revoked_at is not null from public.preboarding_links where employee_id = pg_temp.emp('up')), true,
  'live preboarding links are revoked');
select is((select event_type::text || '|' || from_stage::text || '|' || to_stage::text || '|' || (changes ? 'reason')::text
  from public.employment_lifecycle_events where employee_id = pg_temp.emp('up') and event_type = 'hire_cancelled'),
  'hire_cancelled|upcoming_hire|exited|false', 'a lifecycle event without the reason');
select is((select metadata ->> 'revokedLinks' from public.audit_log
  where action = 'employee.hire_cancelled' and target_id = pg_temp.emp('up')::text), '1',
  'audit_log row employee.hire_cancelled (with the revoked links)');
select is((select host(ip) from public.audit_log where action = 'employee.hire_cancelled' and target_id = pg_temp.emp('up')::text),
  '10.0.0.9', 'the audit row keeps the caller ip');

-- records:edit may cancel too; an onboarding started before the first day too
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select lives_ok(format($$select public.cancel_hire(%L, %L, 'Sin vacante')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('rec')), 'records:edit can cancel a hire');
select lives_ok(format($$select public.cancel_hire(%L, %L, 'Se arrepintió')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('pre')), 'an onboarding started before the hire date can be cancelled');
select lives_ok(format($$select public.cancel_hire(%L, %L, 'No se presentó')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('stale')), 'PL-02: a stale upcoming hire (date passed) can be cancelled');
select throws_ok(format($$select public.cancel_hire(%L, %L, 'x')$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('rec')),
  'P0001', 'invalid_transition', 'a cancelled hire cannot be cancelled twice');
select pg_temp.logout();
select is(pg_temp.audits('employee.hire_cancelled'), 4, 'one audit row per cancellation');

-- The flag does not depend on exit_details: a calendar-only member (no exit details) sees it.
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is((select coalesce(exit_type::text, '-') || '|' || hire_cancelled::text from public.employee_roster
  where id = pg_temp.emp('up')), '-|true', 'a member without exit details reads hire_cancelled (and no exit type)');

-- Closed for good (until reopened)
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok(format($$select public.reactivate_employee(%L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('up')),
  'P0001', 'invalid_transition', 'a cancelled hire cannot be reactivated');
select throws_ok(format($$select public.start_onboarding(%L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('up')),
  'P0001', 'invalid_transition', 'a cancelled hire cannot restart an onboarding');

-- Analytics: neither a hire nor an exit
select is((pg_temp.hires_in(pg_temp.today() - 10, pg_temp.today()) ->> 0)::int, 2,
  'after cancelling, the stale upcoming hire is no longer a hire of the period');
select is((pg_temp.hires_in(pg_temp.today() - 10, pg_temp.today()) ->> 1)::int, 0,
  'and the cancellation is not an exit of the period');

-- Onboarding health: a cancelled hire within the window is not an early exit.
select is((public.onboarding_health('10000000-0000-0000-0000-000000000001') -> 'kpis' -> 'earlyExits' ->> 'count')::int, 0,
  'onboarding_health does not count cancelled hires as early exits');

-- start_offboarding cannot record a cancelled hire (only cancel_hire sets it).
select throws_ok(format($$select public.start_offboarding(%L, %L, %L, 'hire_cancelled', 'x', null, '', null)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('late'), pg_temp.today() + 5),
  '22023', null, 'start_offboarding refuses exit type hire_cancelled');
select is((select hire_cancelled::text || '|' || stage::text from public.employees where id = pg_temp.emp('late')),
  'false|active', 'and leaves the employee untouched');

-- PL-01: complete_onboarding waits for the hire date.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$select public.complete_onboarding(%L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('fut')),
  'P0001', 'invalid_transition', 'an onboarding cannot finish before the hire date');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');

-- The exited rule is unchanged for real exits
select lives_ok(format($$select public.start_offboarding(%L, %L, %L, 'resignation', 'Mejor oferta', null, '', null)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('late'), pg_temp.today() + 5), 'a normal exit still starts');
select is((select lifecycle from public.employee_roster where id = pg_temp.emp('late')), 'leaving',
  'a future exit of an employee is still leaving');

-- ===========================================================================
-- PL-07 checklist templates
-- ===========================================================================
-- Denials
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "Paso", "owner": "RRHH", "offsetDays": 0}]')),
  '42501', null, 'onboarding:view cannot save the template');
select throws_ok($$select public.reset_checklist_template('10000000-0000-0000-0000-000000000001', 'onboarding', 0)$$,
  '42501', null, 'onboarding:view cannot reset the template');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "Paso", "owner": "RRHH", "offsetDays": 0}]')),
  '42501', null, 'offboarding:edit cannot save the onboarding template');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "Paso", "owner": "RRHH", "offsetDays": 0}]')),
  '42501', null, 'another organization''s owner cannot save the template');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$insert into public.checklist_templates (organization_id, kind, template)
  values ('10000000-0000-0000-0000-000000000001', 'onboarding', '{"phases": []}')$$,
  '42501', null, 'no direct writes (RPC only)');

-- Validation
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', '{"phases": []}'), '22023', null, 'a template needs a phase');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": "x", "title": "Paso", "owner": "RRHH", "offsetDays": 0}]')),
  '22023', null, 'step ids are numbers');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "Paso", "owner": "RRHH", "offsetDays": 800}]')),
  '22023', null, 'offsets stay within -365..730 days');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "A", "owner": "RRHH", "offsetDays": 0}, {"id": 1, "title": "B", "owner": "RRHH", "offsetDays": 0}]')),
  '22023', null, 'step ids are unique');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "Paso", "owner": "RRHH", "offsetDays": 0, "assignee": "leader"}]')),
  '22023', null, 'the only assignee is the buddy');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "Paso", "owner": "   ", "offsetDays": 0}]')),
  '22023', null, 'every step needs an owner (like a checklist task''s area)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok(format($$select public.save_checklist_template(%L, 'offboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "Paso", "owner": "RRHH", "offsetDays": 0, "assignee": "buddy"}]')),
  '22023', null, 'offboarding steps cannot go to the buddy');

-- Save, version, audit
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.save_checklist_template('10000000-0000-0000-0000-000000000001', 'onboarding',
  pg_temp.tpl('[{"id": 1001, "title": "Firmar contrato", "owner": "RRHH", "offsetDays": -2, "assignee": "buddy"}]')
    || '{"extra": 1}'::jsonb, 0, '10.0.0.7'), 1, 'onboarding:edit saves the first version');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 0)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "Paso", "owner": "RRHH", "offsetDays": 0}]')),
  'P0001', 'stale_version', 'a stale version is refused');
select is(public.save_checklist_template('10000000-0000-0000-0000-000000000001', 'onboarding',
  pg_temp.tpl('[{"id": 1001, "title": "Firmar contrato", "owner": "RRHH", "offsetDays": -1}]'), 1), 2,
  'the next save increments the version');
select is((select template from public.checklist_templates where organization_id = '10000000-0000-0000-0000-000000000001'),
  pg_temp.tpl('[{"id": 1001, "title": "Firmar contrato", "owner": "RRHH", "offsetDays": -1}]'),
  'only the phases are stored (unknown keys dropped)');
select pg_temp.logout();
select is(pg_temp.audits('checklist_template.saved'), 2, 'audit_log row checklist_template.saved per save');
select is((select metadata from public.audit_log where action = 'checklist_template.saved' order by id desc limit 1),
  '{"steps": 1, "phases": 1, "version": 2}'::jsonb, 'the audit row carries counts only, never the texts');

-- RLS reads
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.checklist_templates), 1, 'an onboarding viewer reads the onboarding template');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select count(*)::int from public.checklist_templates), 0, 'records:edit alone does not read checklist templates');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.checklist_templates), 0, 'another organization reads nothing');

-- Offboarding template is independent
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is(public.save_checklist_template('10000000-0000-0000-0000-000000000001', 'offboarding',
  pg_temp.tpl('[{"id": 501, "title": "Devolver equipo", "owner": "IT", "offsetDays": -2}]', 'off'), 0), 1,
  'offboarding:edit saves the offboarding template');
select is((select count(*)::int from public.checklist_templates), 1, 'an offboarding editor reads only the offboarding template');

-- Cron: the due row carries the company template and the company language
select pg_temp.logout();
select is((select template from public.onboarding_materialize_due(now(), 50) where employee_id = pg_temp.emp('onb')),
  pg_temp.tpl('[{"id": 1001, "title": "Firmar contrato", "owner": "RRHH", "offsetDays": -1}]'),
  'materialize_due returns the onboarding template of the company');
select is((select locale from public.onboarding_materialize_due(now(), 50) where employee_id = pg_temp.emp('onb')), 'en',
  'and the company language');
select ok(not exists (select 1 from public.onboarding_materialize_due(now(), 50)
  where employee_id in (pg_temp.emp('up'), pg_temp.emp('rec'))), 'cancelled hires are never materialized');
select ok(not has_function_privilege('authenticated', 'public.onboarding_materialize_due(timestamptz, integer)', 'execute'),
  'materialize_due stays service_role only');

-- Reset: optimistic like saving; the row stays with the next version, so versions never repeat.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.reset_checklist_template('10000000-0000-0000-0000-000000000001', 'onboarding', 1)$$,
  'P0001', 'stale_version', 'a reset with a stale version is refused');
select is(public.reset_checklist_template('10000000-0000-0000-0000-000000000001', 'onboarding', 2, '10.0.0.7'), 3,
  'onboarding:edit resets the template to the default (next version)');
select is(public.reset_checklist_template('10000000-0000-0000-0000-000000000001', 'onboarding', 3), 3,
  'resetting the default again is a no-op');
select pg_temp.logout();
select is((select coalesce(template::text, 'default') || '|' || version from public.checklist_templates where kind = 'onboarding'
  and organization_id = '10000000-0000-0000-0000-000000000001'), 'default|3', 'the row stays, without a template');
select is(pg_temp.audits('checklist_template.reset'), 1, 'audit_log row checklist_template.reset (only when a template existed)');
select is((select template from public.onboarding_materialize_due(now(), 50) where employee_id = pg_temp.emp('onb')), null,
  'after a reset the cron gets no company template (built-in default)');
-- A tab that loaded version 2 before the reset cannot overwrite what another tab saves after it.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.save_checklist_template('10000000-0000-0000-0000-000000000001', 'onboarding',
  pg_temp.tpl('[{"id": 7, "title": "Nuevo", "owner": "RRHH", "offsetDays": 0}]'), 3), 4, 'tab B saves after the reset');
select throws_ok(format($$select public.save_checklist_template(%L, 'onboarding', %L, 2)$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.tpl('[{"id": 1, "title": "Viejo", "owner": "RRHH", "offsetDays": 0}]')),
  'P0001', 'stale_version', 'tab A (loaded before the reset) gets stale_version');
select throws_ok($$select public.reset_checklist_template('10000000-0000-0000-0000-000000000001', 'onboarding', 2)$$,
  'P0001', 'stale_version', 'and cannot reset over tab B''s save either');

-- ===========================================================================
-- PL-04 reopen_cancelled_hire
-- ===========================================================================
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok(format($$select public.reopen_cancelled_hire(%L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('rec')),
  '42501', null, 'view-only member cannot reopen a cancelled hire');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$select public.reopen_cancelled_hire(%L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('rec')),
  '42501', null, 'onboarding:edit alone cannot reopen a cancelled hire');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok(format($$select public.reopen_cancelled_hire(%L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('rec')),
  '42501', null, 'another organization''s owner cannot reopen a cancelled hire');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok(format($$select public.reopen_cancelled_hire(%L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('late')),
  'P0001', 'invalid_transition', 'only a cancelled hire can be reopened');
select lives_ok(format($$select public.reopen_cancelled_hire(%L, %L, '10.0.0.5')$$,
  '10000000-0000-0000-0000-000000000001', pg_temp.emp('rec')), 'records:edit reopens a cancelled hire');
select throws_ok(format($$select public.reopen_cancelled_hire(%L, %L)$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('rec')),
  'P0001', 'invalid_transition', 'a reopened hire cannot be reopened twice');
select pg_temp.logout();
select is((select stage::text || '|' || coalesce(exit_date::text, '-') || '|' || hire_cancelled::text
  from public.employees where id = pg_temp.emp('rec')), 'upcoming_hire|-|false', 'back to upcoming_hire, no exit date, no flag');
select is((select status::text from public.exit_details where employee_id = pg_temp.emp('rec')), 'cancelled',
  'the cancellation''s exit_details row is closed as cancelled');
select is((select lifecycle from public.employee_roster where id = pg_temp.emp('rec')), 'upcoming',
  'the roster shows an upcoming hire again');
select is((select from_stage::text || '|' || to_stage::text from public.employment_lifecycle_events
  where employee_id = pg_temp.emp('rec') and event_type = 'hire_reopened'), 'exited|upcoming_hire', 'a hire_reopened lifecycle event');
select is((select host(ip) from public.audit_log where action = 'employee.hire_reopened' and target_id = pg_temp.emp('rec')::text),
  '10.0.0.5', 'audit_log row employee.hire_reopened with the caller ip');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok(format($$select public.cancel_hire(%L, %L, 'Otra vez')$$, '10000000-0000-0000-0000-000000000001', pg_temp.emp('rec')),
  'a reopened hire can be cancelled again');
select pg_temp.logout();

select * from finish();
rollback;

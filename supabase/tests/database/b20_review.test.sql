-- B20 security / correctness review fixes:
--   - an exited buddy is never a respondent and does not count as a buddy;
--   - reminders re-validate on their own (replaced buddy, exited buddy, no work mail);
--   - pulse status never projects a pulse the cron will not send (before enabled_at, past the
--     4-day catch-up window);
--   - the buddy compliance seen with onboarding:view never folds in answers;
--   - a reasons-only change while at_risk does not alert the leader again.
-- Cron dates are fixed (2026-03-09 is a Monday); panel / status dates are relative to today.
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

select plan(15);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@rv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'ov-' || current_setting('test.run') || '@rv-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'oe-' || current_setting('test.run') || '@rv-one.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'rv-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'rv-two-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-000000000003', 'Org Three', 'rv-three-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires');
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000b3', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000a3', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000b2', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000b3', 'onboarding', 'edit');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Eng'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Eng'),
  ('40000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000003', 'Eng');

insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, department_id, manager_id, hire_date, stage) values
  -- org1 (fixed dates): leader, buddies and hires of 2026-03-02
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 1, 'Marta', 'Lider', 'm1@rv-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', 2, 'Bruno', 'Buddy', 'b1@rv-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000001', 3, 'Bea', 'Buddy', 'b2@rv-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000be', '10000000-0000-0000-0000-000000000001', 4, 'Xul', 'Exit', 'bx@rv-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 10, 'Hugo', 'Uno', 'h1@rv-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 11, 'Hebe', 'Dos', 'h2@rv-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 12, 'Ivo', 'Tres', 'h3@rv-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', 13, 'Juan', 'Cuatro', 'h4@rv-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-000000000001', 14, 'Nora', 'Riesgo', 'h9@rv-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  -- org2 (relative to today): status and panel
  ('50000000-0000-0000-0000-0000000000c9', '10000000-0000-0000-0000-000000000002', 1, 'Beto', 'Buddy', 'cb@rv-two.com', '40000000-0000-0000-0000-0000000000b1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000c7', '10000000-0000-0000-0000-000000000002', 2, 'Kira', 'Siete', 'c7@rv-two.com', '40000000-0000-0000-0000-0000000000b1', null, current_date - 9, 'onboarding'),
  ('50000000-0000-0000-0000-0000000000c8', '10000000-0000-0000-0000-000000000002', 3, 'Luis', 'Ocho', 'c8@rv-two.com', '40000000-0000-0000-0000-0000000000b1', null, current_date - 20, 'onboarding'),
  ('50000000-0000-0000-0000-0000000000cb', '10000000-0000-0000-0000-000000000002', 4, 'Mia', 'Buddyless', 'cb2@rv-two.com', '40000000-0000-0000-0000-0000000000b1', null, current_date - 9, 'onboarding'),
  -- org3 (relative to today): pulses turned on today
  ('50000000-0000-0000-0000-0000000000d1', '10000000-0000-0000-0000-000000000003', 1, 'Noa', 'Hoy', 'd1@rv-three.com', '40000000-0000-0000-0000-0000000000c1', null, current_date - 9, 'onboarding');

insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id, assigned_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b1', '2026-02-20 12:00Z'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000be', '2026-02-20 12:00Z'),
  ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000cb', '50000000-0000-0000-0000-0000000000c9', now() - interval '15 days');

insert into public.onboarding_pulse_settings (organization_id, enabled, enabled_at, reminder_after_days) values
  ('10000000-0000-0000-0000-000000000001', true, '2026-03-01 12:00Z', 3),
  ('10000000-0000-0000-0000-000000000002', true, now() - interval '30 days', 3),
  ('10000000-0000-0000-0000-000000000003', true, now(), 3);
insert into public.leader_alert_settings (organization_id, milestone, enabled, send_hour_local) values
  ('10000000-0000-0000-0000-000000000001', 'onboarding_check_in', true, 10);

create or replace function pg_temp.inv(org uuid, emp uuid, resp uuid, aud public.onboarding_pulse_audience, seed int,
  created timestamptz, responded timestamptz default null)
returns uuid language sql as $$
  insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience, stage,
    offset_days, due_on, questions, catalog_version, token_nonce, token_hash, expires_at, created_at, responded_at)
  values (org, emp, resp, aud, 'first_week', 7, (created at time zone 'America/Argentina/Buenos_Aires')::date,
    '[{"id":"nh_comment","type":"text","text":"x"}]', '2027-01', lpad(seed::text, 22, 'N'), lpad(to_hex(seed), 64, '0'),
    created + interval '14 days', created, responded)
  returning id
$$;

-- Exited buddy (an exit does not close the onboarding_buddies row).
update public.employees set stage = 'exited', exit_date = '2026-03-10' where id = '50000000-0000-0000-0000-0000000000be';
select is(private.pulse_respondent('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', 'buddy', '2026-03-09'),
  null, 'an exited buddy is never the respondent');
select is(private.pulse_has_buddy('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2'),
  false, 'an exited buddy does not count as a buddy');

-- Reminders re-validate without the expire step: replaced buddy, exited buddy, no work mail.
create temp table ids as select
  pg_temp.inv('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b1', 'buddy', 1, '2026-03-09 13:09Z') as i_replaced,
  pg_temp.inv('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', '50000000-0000-0000-0000-0000000000be', 'buddy', 2, '2026-03-09 13:09Z') as i_exited,
  pg_temp.inv('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', '50000000-0000-0000-0000-0000000000a3', 'new_hire', 3, '2026-03-09 13:09Z') as i_nomail,
  pg_temp.inv('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a4', '50000000-0000-0000-0000-0000000000a4', 'new_hire', 4, '2026-03-09 13:09Z') as i_ok;
update public.onboarding_buddies set ended_at = '2026-03-10 12:00Z' where employee_id = '50000000-0000-0000-0000-0000000000a1';
insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id, assigned_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b2', '2026-03-10 12:00Z');
update public.employees set work_email = null where id = '50000000-0000-0000-0000-0000000000a3';

select is(public.onboarding_pulse_due_reminders('2026-03-12 13:09Z', 200), 1, 'only the still-valid invitation gets a reminder');
select ok((select revoked_at is not null from public.onboarding_pulse_invitations where id = (select i_replaced from ids)),
  'the replaced buddy link is revoked by the reminder run itself');
select ok((select revoked_at is not null from public.onboarding_pulse_invitations where id = (select i_exited from ids)),
  'the exited buddy link is revoked');
select is((select count(*)::int from public.email_outbox where kind = 'onboarding_pulse_reminder'
  and link_id in ((select i_replaced from ids), (select i_exited from ids), (select i_nomail from ids))), 0,
  'no reminder for a replaced buddy, an exited buddy or a respondent without a work mail');
select ok((select reminded_at is null from public.onboarding_pulse_invitations where id = (select i_nomail from ids)),
  'the invitation without a work mail is left untouched (no failed outbox row)');

-- Status projects only what the cron can still send.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
create temp table st2 as select public.onboarding_pulse_status('10000000-0000-0000-0000-000000000002') as s;
create temp table st3 as select public.onboarding_pulse_status('10000000-0000-0000-0000-000000000003') as s;
select pg_temp.logout();
create or replace function pg_temp.has(st jsonb, emp text, aud text, off int) returns boolean language sql as $$
  select exists (select 1 from jsonb_array_elements(st) x, jsonb_array_elements(x -> 'pulses') p
                 where x ->> 'employeeId' = emp and p ->> 'audience' = aud and (p ->> 'offsetDays')::int = off)
$$;
select ok(pg_temp.has((select s from st2), '50000000-0000-0000-0000-0000000000c7', 'new_hire', 7),
  'a pulse inside the catch-up window is still scheduled');
select ok(not pg_temp.has((select s from st2), '50000000-0000-0000-0000-0000000000c8', 'new_hire', 7)
  and pg_temp.has((select s from st2), '50000000-0000-0000-0000-0000000000c8', 'new_hire', 30),
  'a pulse past the catch-up window without an invitation is not projected (the next one is)');
select ok(not pg_temp.has((select s from st3), '50000000-0000-0000-0000-0000000000d1', 'new_hire', 7)
  and pg_temp.has((select s from st3), '50000000-0000-0000-0000-0000000000d1', 'new_hire', 30),
  'a pulse due before pulses were turned on is not projected (no retroactive pulses)');

-- Buddy compliance: the contact indicator comes from answers, only with onboarding:edit.
select pg_temp.inv('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000cb', '50000000-0000-0000-0000-0000000000cb',
  'new_hire', 20, now() - interval '2 days', now() - interval '1 day');
insert into public.onboarding_pulse_responses (organization_id, invitation_id, employee_id, respondent_employee_id, audience, stage, offset_days, answers)
select organization_id, id, employee_id, respondent_employee_id, audience, stage, offset_days, '{"nh_buddy_contact":false}'
from public.onboarding_pulse_invitations where employee_id = '50000000-0000-0000-0000-0000000000cb';
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((public.onboarding_health('10000000-0000-0000-0000-000000000002') -> 'buddies' -> 0 ->> 'compliancePct')::numeric, 100::numeric,
  'onboarding:view: compliance from process indicators only (the answer cannot be inferred)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((public.onboarding_health('10000000-0000-0000-0000-000000000002') -> 'buddies' -> 0 ->> 'compliancePct')::numeric, 50::numeric,
  'onboarding:edit: compliance includes the reported contact');
select pg_temp.logout();

-- Leader alert only on a move INTO at_risk.
insert into public.onboarding_risk_state (organization_id, employee_id, level, reasons, since, evaluated_on, updated_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a9', 'at_risk', '{low_intent_to_stay}', '2026-03-10', '2026-03-15', '2026-03-15 13:00Z');
select pg_temp.inv('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a9', '50000000-0000-0000-0000-0000000000a9',
  'new_hire', 30, '2026-03-09 13:09Z', '2026-03-16 12:00Z');
insert into public.onboarding_pulse_responses (organization_id, invitation_id, employee_id, respondent_employee_id, audience, stage, offset_days,
  answers, attention_reasons, submitted_at)
select organization_id, id, employee_id, respondent_employee_id, audience, stage, offset_days, '{"nh_intent_stay":1,"nh_clarity":1}',
  private.pulse_attention('new_hire', '{"nh_intent_stay":1,"nh_clarity":1}'), '2026-03-16 12:00Z'
from public.onboarding_pulse_invitations where employee_id = '50000000-0000-0000-0000-0000000000a9';
select public.onboarding_health_process('2026-03-16 13:09Z');
select ok((select reasons @> '{low_clarity,low_intent_to_stay}' and level = 'at_risk' from public.onboarding_risk_state
  where employee_id = '50000000-0000-0000-0000-0000000000a9'), 'the reasons changed while staying at_risk');
select ok((select bool_and(leader_alerted_at is not null) and count(*) = 1 from public.onboarding_risk_events
  where employee_id = '50000000-0000-0000-0000-0000000000a9'), 'that event is recorded as already handled');
select is((select count(*)::int from public.leader_alert_log where employee_id = '50000000-0000-0000-0000-0000000000a9'), 0,
  'no leader alert without a move into at_risk');

select * from finish();
rollback;

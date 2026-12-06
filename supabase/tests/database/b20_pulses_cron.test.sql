-- B20 part A: cron RPCs of the onboarding pulses (due, issue, reminders, expire, purge, mail
-- context). Every date comes from p_now (fixed), so the result does not depend on the day the
-- test runs. 2026-03-09 is a Monday.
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

create or replace function pg_temp.logout() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '', true);
end $$;

select plan(42);

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@pc-one.com', 'authenticated', 'authenticated');

-- org1 in Buenos Aires (UTC-3), org2 in Tokyo (UTC+9).
insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'pc-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'pc-two-' || current_setting('test.run'), 'Asia/Tokyo');
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Eng'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Eng');

insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email,
  department_id, manager_id, hire_date, stage) values
  -- leaders and buddies
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 1, 'Marta', 'Lider', 'm1@pc-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-000000000001', 2, 'Ximena', 'Exit', 'mx@pc-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000001', 3, 'Bruno', 'Buddy', 'b1@pc-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b2', '10000000-0000-0000-0000-000000000001', 4, 'Bea', 'Buddy', 'b2@pc-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2021-01-01', 'active'),
  -- hires
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 10, 'Hugo', 'Uno', 'h1@pc-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 11, 'Hebe', 'Sab', 'h3@pc-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2026-03-07', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', 12, 'Ivo', 'Ventana', 'h4@pc-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2026-02-23', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', 13, 'Juan', 'Retro', 'h5@pc-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2026-02-20', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-000000000001', 14, 'Kira', 'Off', 'h6@pc-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2026-03-02', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a7', '10000000-0000-0000-0000-000000000001', 15, 'Luis', 'Sinmail', null, '40000000-0000-0000-0000-0000000000a1', null, '2026-03-02', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a8', '10000000-0000-0000-0000-000000000001', 16, 'Mia', 'Tarde', 'h8@pc-one.com', '40000000-0000-0000-0000-0000000000a1', null, '2026-03-02', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000a9', '10000000-0000-0000-0000-000000000001', 17, 'Noa', 'Lider', 'h9@pc-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2026-03-02', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000aa', '10000000-0000-0000-0000-000000000001', 18, 'Olga', 'Mes', 'h10@pc-one.com', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f2', '2026-02-07', 'onboarding'),
  ('50000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000002', 1, 'Taro', 'Tokio', 't1@pc-two.com', '40000000-0000-0000-0000-0000000000b1', null, '2026-03-02', 'onboarding');

update public.employees set stage = 'exited', exit_date = '2025-01-01' where id = '50000000-0000-0000-0000-0000000000f2';
update public.employees set stage = 'offboarding', exit_date = '2026-04-30' where id = '50000000-0000-0000-0000-0000000000a6';

insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id, assigned_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b1', '2026-03-01 12:00Z'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a8', '50000000-0000-0000-0000-0000000000b2', '2026-03-08 12:00Z'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a9', '50000000-0000-0000-0000-0000000000f1', '2026-02-20 12:00Z');

insert into public.onboarding_pulse_settings (organization_id, enabled, enabled_at, manager_offsets) values
  ('10000000-0000-0000-0000-000000000001', true, '2026-03-01 12:00Z', '{30}'),
  ('10000000-0000-0000-0000-000000000002', true, '2026-03-01 00:00Z', '{}');

-- Valid frozen copy for an audience / stage (core questions + optional comment).
create or replace function pg_temp.q(aud public.onboarding_pulse_audience, st public.onboarding_pulse_stage, hb boolean)
returns jsonb language sql security definer as $$
  select jsonb_agg(jsonb_build_object('id', c, 'type',
      case when c in ('nh_help', 'nh_buddy_contact', 'bd_contact', 'bd_concern', 'mg_concern') then 'yes_no' else 'scale' end,
      'text', 'Pregunta ' || c, 'required', true))
    || jsonb_build_array(jsonb_build_object('id', case aud when 'new_hire' then 'nh_comment' when 'buddy' then 'bd_comment' else 'mg_comment' end,
         'type', 'text', 'text', 'Comentario', 'required', false))
  from unnest(private.pulse_core_ids(aud, st, hb)) c
$$;

create or replace function pg_temp.n(i int) returns text language sql immutable as $$ select lpad(i::text, 22, 'N') $$;
create or replace function pg_temp.h(i int) returns text language sql immutable as $$ select lpad(to_hex(i), 64, '0') $$;

-- Items the Worker would build from onboarding_pulse_due.
create or replace function pg_temp.items(p_now timestamptz, seed int) returns jsonb language sql as $$
  select coalesce(jsonb_agg(jsonb_build_object('organizationId', d.organization_id, 'employeeId', d.employee_id,
    'audience', d.audience, 'offsetDays', d.offset_days, 'respondentEmployeeId', d.respondent_employee_id,
    'questions', pg_temp.q(d.audience, d.stage, d.has_buddy), 'catalogVersion', '2027-01',
    'tokenNonce', pg_temp.n(seed + rn::int), 'tokenHash', pg_temp.h(seed + rn::int))), '[]'::jsonb)
  from (select x.*, row_number() over () rn from public.onboarding_pulse_due(p_now, 200) x) d
$$;

select pg_temp.logout();
create temp table due_mon as select * from public.onboarding_pulse_due('2026-03-09 13:09Z', 200);

-- onboarding_pulse_due
select ok(exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000a1' and audience = 'new_hire' and offset_days = 7 and due_on = '2026-03-09'),
  'the new hire gets the day-7 pulse at the send hour');
select ok(exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000a1' and audience = 'buddy'
  and respondent_employee_id = '50000000-0000-0000-0000-0000000000b1'), 'the buddy assigned 8 days before gets it');
select ok(not exists (select 1 from public.onboarding_pulse_due('2026-03-09 12:09Z', 200)
  where organization_id = '10000000-0000-0000-0000-000000000001'), 'nothing before the send hour (10 local = 13 UTC)');
select ok(not exists (select 1 from due_mon where organization_id = '10000000-0000-0000-0000-000000000002'),
  'Tokyo is not at its send hour at 13 UTC');
select ok(exists (select 1 from public.onboarding_pulse_due('2026-03-09 01:09Z', 200)
  where employee_id = '50000000-0000-0000-0000-0000000000c1'), 'Tokyo sends at 01 UTC (10 local)');
select ok(not exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000a4'),
  'outside the 4-day catch-up window');
select ok(not exists (select 1 from public.onboarding_pulse_due('2026-03-02 13:09Z', 200)
  where employee_id = '50000000-0000-0000-0000-0000000000a5'), 'no retroactive pulse (due before enabled_at)');
select ok(not exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000a6'),
  'a hire in offboarding gets nothing');
select ok(not exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000a7'),
  'without a work mail there is no pulse');
select ok(not exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000a8' and audience = 'buddy'),
  'a buddy assigned less than 3 days before is skipped');
select ok(exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000a8' and audience = 'new_hire'),
  'that hire still gets their own pulse');
select ok(not exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000a9' and audience = 'buddy'),
  'a buddy that is the leader does not get the buddy pulse');
select ok(exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000aa' and audience = 'new_hire' and offset_days = 30),
  'day 30 of an older hire is due');
select ok(not exists (select 1 from due_mon where employee_id = '50000000-0000-0000-0000-0000000000aa' and audience = 'manager'),
  'an exited leader gets no pulse');
select ok(not exists (select 1 from public.onboarding_pulse_due('2026-03-14 13:09Z', 200) where employee_id = '50000000-0000-0000-0000-0000000000a3')
  and not exists (select 1 from public.onboarding_pulse_due('2026-03-15 13:09Z', 200) where employee_id = '50000000-0000-0000-0000-0000000000a3')
  and exists (select 1 from public.onboarding_pulse_due('2026-03-16 13:09Z', 200) where employee_id = '50000000-0000-0000-0000-0000000000a3'),
  'a Saturday due date goes out on Monday, not on Sunday');
select is((select has_buddy from due_mon where employee_id = '50000000-0000-0000-0000-0000000000a9' and audience = 'new_hire'),
  false, 'the leader as buddy counts as no buddy for the questions');

-- onboarding_pulse_issue
create temp table its as select pg_temp.items('2026-03-09 13:09Z', 100) as j;
select is(public.onboarding_pulse_issue((select j from its), '2026-03-09 13:09Z'), (select count(*)::int from due_mon),
  'issue accepts every item built from due with the same p_now');
select is((select count(*)::int from public.onboarding_pulse_invitations
  where organization_id = '10000000-0000-0000-0000-000000000001' and created_at = '2026-03-09 13:09Z'
    and expires_at = '2026-03-23 13:09Z'), (select count(*)::int from due_mon),
  'created_at = p_now and expires 14 days later');
select is((select count(*)::int from public.email_outbox o
  join public.onboarding_pulse_invitations i on i.id = o.link_id
  where o.kind = 'onboarding_pulse' and o.link_purpose = 'pulse' and o.idempotency_key = 'pulse:' || i.id || ':invite'
    and o.recipient_id = i.respondent_employee_id), (select count(*)::int from due_mon), 'one mail per invitation with its key');
select is(public.onboarding_pulse_issue((select j from its), '2026-03-09 13:09Z'), 0, 'running it twice does not duplicate');
select is((select count(*)::int from public.onboarding_pulse_due('2026-03-09 13:09Z', 200)
  where organization_id = '10000000-0000-0000-0000-000000000001'), 0, 'due is empty after issuing');

-- invalid items are skipped (h3 on Monday 16 is the fresh case)
create or replace function pg_temp.h3(qs jsonb, resp uuid default '50000000-0000-0000-0000-0000000000a3',
  org uuid default '10000000-0000-0000-0000-000000000001', seed int default 900)
returns jsonb language sql security definer as $$
  select jsonb_build_array(jsonb_build_object('organizationId', org, 'employeeId', '50000000-0000-0000-0000-0000000000a3',
    'audience', 'new_hire', 'offsetDays', 7, 'respondentEmployeeId', resp, 'questions', qs, 'catalogVersion', '2027-01',
    'tokenNonce', pg_temp.n(seed), 'tokenHash', pg_temp.h(seed)))
$$;
select is(public.onboarding_pulse_issue(pg_temp.h3(pg_temp.q('new_hire', 'first_week', false) - 0), '2026-03-16 13:09Z'), 0,
  'missing core question -> skipped');
select is(public.onboarding_pulse_issue(pg_temp.h3(pg_temp.q('new_hire', 'first_week', false)
  || '[{"id":"x1","type":"text","text":"a"},{"id":"x2","type":"text","text":"b"},{"id":"x3","type":"text","text":"c"}]'::jsonb), '2026-03-16 13:09Z'), 0,
  'more than 7 questions -> skipped');
select is(public.onboarding_pulse_issue(pg_temp.h3(jsonb_set(pg_temp.q('new_hire', 'first_week', false), '{0,type}', '"nps"')), '2026-03-16 13:09Z'), 0,
  'nps -> skipped');
select is(public.onboarding_pulse_issue(pg_temp.h3(jsonb_set(pg_temp.q('new_hire', 'first_week', false), '{0,dimension}', '"belonging"')), '2026-03-16 13:09Z'), 0,
  'dimension -> skipped');
select is(public.onboarding_pulse_issue(pg_temp.h3(jsonb_set(pg_temp.q('new_hire', 'first_week', false), '{0,text}', '"a\nb"'::jsonb)),'2026-03-16 13:09Z'), 0,
  'line break in a text -> skipped');
select is(public.onboarding_pulse_issue(pg_temp.h3(pg_temp.q('new_hire', 'first_week', false), '50000000-0000-0000-0000-0000000000b1'), '2026-03-16 13:09Z'), 0,
  'a respondent other than the resolved one -> skipped');
select is(public.onboarding_pulse_issue(pg_temp.h3(pg_temp.q('new_hire', 'first_week', false), '50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000002'), '2026-03-16 13:09Z'), 0,
  'an employee of another org -> skipped');
select is(public.onboarding_pulse_issue(pg_temp.h3(pg_temp.q('new_hire', 'first_week', false)), '2026-03-14 13:09Z'), 0,
  'a Saturday p_now -> skipped');
select is(public.onboarding_pulse_issue(pg_temp.h3(pg_temp.q('new_hire', 'first_week', false)), '2026-03-16 13:09Z'), 1,
  'the same item is accepted on Monday');

-- Changing the days of a stage after issuing does not send a second pulse of that stage.
update public.onboarding_pulse_settings set new_hire_offsets = '{10,30,90}' where organization_id = '10000000-0000-0000-0000-000000000001';
select ok(not exists (select 1 from public.onboarding_pulse_due('2026-03-12 13:09Z', 200) where employee_id = '50000000-0000-0000-0000-0000000000a1' and audience = 'new_hire'),
  'day 10 is the same stage as the day-7 pulse already sent');

-- Buddy replaced: the pending buddy pulse is revoked and the new buddy does not get that stage.
update public.onboarding_buddies set ended_at = '2026-03-10 12:00Z' where employee_id = '50000000-0000-0000-0000-0000000000a1' and ended_at is null;
insert into public.onboarding_buddies (organization_id, employee_id, buddy_employee_id, assigned_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000b2', '2026-03-10 12:00Z');
select ok(public.onboarding_pulse_expire('2026-03-10 13:00Z') >= 1, 'expire revokes after a buddy change');
select ok((select revoked_at is not null from public.onboarding_pulse_invitations
  where employee_id = '50000000-0000-0000-0000-0000000000a1' and audience = 'buddy'), 'the old buddy link is revoked');
update public.onboarding_pulse_settings set buddy_offsets = '{12,30}' where organization_id = '10000000-0000-0000-0000-000000000001';
select ok(not exists (select 1 from public.onboarding_pulse_due('2026-03-16 13:09Z', 200) where employee_id = '50000000-0000-0000-0000-0000000000a1' and audience = 'buddy'),
  'the new buddy does not get the first-week pulse again');

-- Offboarding revokes the pending ones.
update public.employees set stage = 'offboarding', exit_date = '2026-04-30' where id = '50000000-0000-0000-0000-0000000000a8';
select pg_temp.logout();
select ok(public.onboarding_pulse_expire('2026-03-10 13:00Z') >= 1, 'expire runs after the stage change');
select ok((select revoked_at is not null from public.onboarding_pulse_invitations where employee_id = '50000000-0000-0000-0000-0000000000a8'),
  'a hire moving to offboarding revokes their pending pulse');

-- Reminders: one, at the send hour, reminder_after_days after the invitation.
select is(public.onboarding_pulse_due_reminders('2026-03-11 13:09Z', 200), 0, 'not before reminder_after_days');
select ok(public.onboarding_pulse_due_reminders('2026-03-12 13:09Z', 200) >= 2, 'reminders after 3 days');
select is(public.onboarding_pulse_due_reminders('2026-03-13 13:09Z', 200), 0, 'only one reminder');

-- Mail context: link only while usable (expiry is checked against the real now()).
update public.onboarding_pulse_invitations set expires_at = now() + interval '1 day'
where employee_id in ('50000000-0000-0000-0000-0000000000a9', '50000000-0000-0000-0000-0000000000a8');
select ok((select public.onboarding_pulse_mail_context(o.id) -> 'link' ->> 'purpose' from public.email_outbox o
  join public.onboarding_pulse_invitations i on i.id = o.link_id
  where i.employee_id = '50000000-0000-0000-0000-0000000000a9' and o.kind = 'onboarding_pulse') = 'pulse'
  and (select public.onboarding_pulse_mail_context(o.id) -> 'link' from public.email_outbox o
  join public.onboarding_pulse_invitations i on i.id = o.link_id
  where i.employee_id = '50000000-0000-0000-0000-0000000000a8' and o.kind = 'onboarding_pulse') = 'null'::jsonb,
  'mail context: link for a pending invitation, null for a revoked one');

-- Purge after 24 months
update public.onboarding_pulse_invitations set created_at = '2024-01-01' where employee_id = '50000000-0000-0000-0000-0000000000aa';
select is(public.onboarding_pulse_purge('2026-03-09 13:00Z'), 1, 'purge deletes invitations older than 24 months');

-- Service-role RPCs are not executable by authenticated.
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$ select public.onboarding_pulse_due(now(), 10) $$, '42501', null, 'authenticated cannot run due');
select pg_temp.logout();

select * from finish();
rollback;

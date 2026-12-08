-- B15 T3: staggered reminders and escalation. Local send hour per company timezone, one mail
-- per step, only the last due step after a gap, never to expired links nor cancelled batches,
-- run cap, escalation once per batch and leader with names only, exited leaders skipped, and
-- payslip mails still go through the org mail sandbox (outbox rows).
begin;

create extension if not exists pgtap with schema extensions;

select plan(14);

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;
-- Run time: the next 13:00 UTC after now() (10:00 in Buenos Aires, 22:00 in Tokyo). Relative to
-- now() so "dispatched 8 days ago" and "expired a minute ago" keep their meaning on any date.
do $$
declare t timestamptz := (date_trunc('day', now() at time zone 'UTC') + interval '13 hours') at time zone 'UTC';
begin
  if t <= now() then t := t + interval '1 day'; end if;
  perform set_config('test.at', t::text, true);
end $$;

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

create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;

create or replace function pg_temp.n(t text) returns text language sql immutable as $$
  select left(rpad(translate(encode(extensions.digest(t, 'sha256'), 'base64'), '+/=', 'AB'), 22, 'N'), 22);
$$;

create or replace function pg_temp.pdf(org uuid, fid uuid) returns jsonb language plpgsql security definer as $$
begin
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', org::text || '/payslips/' || fid::text, jsonb_build_object('size', 1000, 'mimetype', 'application/pdf'));
  -- B15 security fixes: the Worker reserves every payslip object it uploads.
  insert into private.payslip_upload_reservations (file_id, organization_id, object_path, sha256, scan_status)
  values (fid, org, org::text || '/payslips/' || fid::text, encode(extensions.digest(fid::text, 'sha256'), 'hex'),
    'not_scanned'::public.file_scan_status);
  return jsonb_build_object('id', fid, 'originalName', 'recibo.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 1000, 'sha256', encode(extensions.digest(fid::text, 'sha256'), 'hex'));
end $$;

create or replace function pg_temp.mails(prefix text) returns bigint language sql security definer as $$
  select count(*) from public.email_outbox where idempotency_key like prefix || '%';
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@pr.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@pr.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'pr-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'pr-two-' || current_setting('test.run'), 'Asia/Tokyo');
insert into public.memberships (organization_id, user_id, role) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ops'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Ops');
-- m1 leader (active), m2 leader (exited); e1, e2 report to m1; e3 reports to m2; x1 org2.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, manager_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000f1', '10000000-0000-0000-0000-000000000001', 10, 'Marta', 'Lider', 'm1@pr-one.com', 'Lead', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000f2', '10000000-0000-0000-0000-000000000001', 11, 'Ex', 'Lider', 'm2@pr-one.com', 'Lead', '40000000-0000-0000-0000-0000000000a1', null, '2020-01-01', '2026-01-01', 'exited'),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', '<b>Uno</b>', 'e1@pr-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Leo', 'Dos', 'e2@pr-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Ana', 'Tres', 'e3@pr-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000f2', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'x1@pr-two.com', 'Dev', '40000000-0000-0000-0000-0000000000b1', null, '2021-01-01', null, 'active');

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated, service_role;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v from ids where k = key $$;

-- One batch per company, dispatched; reminders 3, 7, 14; escalation after 5 days in org1.
create or replace function pg_temp.batch(org uuid, owner uuid, emps uuid[], key text, extra jsonb)
returns void language plpgsql as $$
declare v_b uuid; v_items uuid[] := '{}'; e uuid; v_i uuid;
begin
  perform pg_temp.login(owner);
  v_b := public.create_payslip_batch(org, jsonb_build_object('period', '2026-11-01', 'kind', 'monthly', 'label', 'Nov',
    'documentName', 'Recibo Nov', 'sourceKind', 'files', 'reminderDays', jsonb_build_array(3, 7, 14)) || extra);
  insert into ids values (key, v_b);
  foreach e in array emps loop
    v_i := public.add_payslip_item(org, v_b, e, pg_temp.pdf(org, gen_random_uuid()), '{"method": "manual"}');
    v_items := v_items || v_i;
  end loop;
  perform public.start_payslip_batch_send(org, v_b);
  perform public.dispatch_payslip_items(org, v_b, (select jsonb_agg(jsonb_build_object('itemId', i,
    'tokenNonce', pg_temp.n(i::text), 'tokenHash', pg_temp.h(i::text))) from unnest(v_items) i));
end $$;

select pg_temp.batch('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1',
  array['50000000-0000-0000-0000-0000000000e1', '50000000-0000-0000-0000-0000000000e2',
        '50000000-0000-0000-0000-0000000000e3']::uuid[], 'b1', '{"escalateAfterDays": 5}');
select pg_temp.batch('10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1',
  array['50000000-0000-0000-0000-0000000000b1']::uuid[], 'b2', '{}');

reset role;
-- Dispatched 8 days ago (steps 1 and 2 are due; only step 2 must go out).
update public.payslip_batch_items set dispatched_at = now() - interval '8 days';
update public.payslip_batches set send_started_at = now() - interval '8 days';
-- e2's link expired: no reminder for it.
update public.signature_links set expires_at = now() - interval '1 minute'
where recipient_id = (select recipient_id from public.payslip_batch_items
                      where employee_id = '50000000-0000-0000-0000-0000000000e2');

-- test.at: 13:00 UTC = 10:00 in Buenos Aires, 22:00 in Tokyo.
reset role;
select ok(public.run_payslip_reminders(current_setting('test.at')::timestamptz) >= 2, 'the run sends at the local hour');
select is(pg_temp.mails('payslip_remind:'), 2::bigint, 'two reminders in org1 (e1 and e3), none for the expired link');
select is((select count(*)::int from public.email_outbox where idempotency_key like 'payslip_remind:%'
  and (params ->> 'step')::int = 2 and (params ->> 'payslip')::boolean), 2, 'only the last due step (2), with params.payslip');
select is((select count(*)::int from public.email_outbox where idempotency_key like 'payslip_remind:%'
  and organization_id = '10000000-0000-0000-0000-000000000002'), 0, 'org2 is not at its local hour');
select is(pg_temp.mails('payslip_escalation:'), 1::bigint, 'one escalation (active leader); the exited leader gets none');
select is((select to_address::text from public.email_outbox where idempotency_key like 'payslip_escalation:%'),
  'm1@pr-one.com', 'the escalation goes to the leader work mail');

select is(public.run_payslip_reminders(current_setting('test.at')::timestamptz), 0, 'a second run sends nothing (one per step and leader)');
select is(public.run_payslip_reminders(current_setting('test.at')::timestamptz + interval '1 hour'), 0, 'outside the local hour nothing is sent');

select is((select public.payslip_escalation_render_vars(id) -> 'names' from public.email_outbox
  where idempotency_key like 'payslip_escalation:%'), '["Eva <b>Uno</b>", "Leo Dos"]'::jsonb,
  'the escalation lists the pending direct reports of that leader (raw names; the renderer escapes them)');
select ok((select not (public.payslip_escalation_render_vars(id) ?| array['decline_reason', 'amount', 'cuil'])
  from public.email_outbox where idempotency_key like 'payslip_escalation:%'), 'render vars carry no reasons nor amounts');

-- run cap
reset role;
update public.payslip_batch_items set dispatched_at = now() - interval '15 days';
reset role;
select is(public.run_payslip_reminders(current_setting('test.at')::timestamptz, 1), 1, 'the run stops at its cap');

-- nothing pending -> render vars null (worker suppresses with nothing_pending)
reset role;
update public.document_recipients set status = 'cancelled', cancelled_at = now()
where employee_id in ('50000000-0000-0000-0000-0000000000e1', '50000000-0000-0000-0000-0000000000e2');
reset role;
select is((select public.payslip_escalation_render_vars(id) from public.email_outbox
  where idempotency_key like 'payslip_escalation:%'), null, 'no pending reports: no render vars');

-- cancelled batch: nothing
reset role;
update public.payslip_batches set status = 'cancelled', cancelled_at = now() where id = pg_temp.id('b1');
update public.payslip_batch_items set dispatched_at = now() - interval '30 days';
reset role;
select is(public.run_payslip_reminders(current_setting('test.at')::timestamptz), 0, 'a cancelled batch gets no reminders');

-- sandbox: payslip mails are outbox rows, so the org sandbox policy applies to them
reset role;
update public.organizations set email_sandbox = true where id = '10000000-0000-0000-0000-000000000001';
reset role;
select is((select public.email_sandbox_policy(id) ->> 'enabled' from public.email_outbox
  where kind = 'signature_request' and organization_id = '10000000-0000-0000-0000-000000000001' limit 1), 'true',
  'a payslip request of a sandboxed company is covered by the sandbox');

select * from finish();
rollback;

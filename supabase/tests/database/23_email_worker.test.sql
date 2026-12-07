-- B4 email worker (service role only): enqueue idempotency, suppression, leases, retries with
-- backoff, provider events, render context with derived links, automations, retention purge,
-- public leads and the public rate-limit wrapper (docs/B4-DESIGN.md 2.3, 2.6).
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

-- Users: a1 owner org1, a2 templates:view, a3 no permissions, a4 onboarding:view,
-- a5 templates:edit + documents:edit + onboarding:edit, a6 admin org1, b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner1-' || current_setting('test.run') || '@mail-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'tplview-' || current_setting('test.run') || '@mail-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'noperm-' || current_setting('test.run') || '@mail-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'onbview-' || current_setting('test.run') || '@mail-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'editor-' || current_setting('test.run') || '@mail-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', 'admin1-' || current_setting('test.run') || '@mail-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner2-' || current_setting('test.run') || '@mail-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'mail-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'mail-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000a6', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a6', 'admin'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'templates', 'view'),
  ('20000000-0000-0000-0000-0000000000a4', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000a5', 'templates', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'onboarding', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');
-- e1 active (work mail), e2 exited, e3 upcoming hire without work mail, f1 of org2.
insert into public.employees (id, organization_id, first_name, last_name, work_email, position, department_id,
  birth_date, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ana', 'Uno', 'ana@mail-one.com',
   'Dev', '40000000-0000-0000-0000-0000000000a1', '1990-03-15', '2020-06-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Ex', 'Dos', 'ex@mail-one.com',
   null, '40000000-0000-0000-0000-0000000000a1', null, '2019-01-01', '2021-01-01', 'exited'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'Nuevo', 'Tres', null,
   null, '40000000-0000-0000-0000-0000000000a1', null, current_date + 10, null, 'upcoming_hire'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Beto', 'Otro', 'beto@mail-two.com',
   null, '40000000-0000-0000-0000-0000000000b1', null, '2020-01-01', null, 'active');
insert into public.employee_personal (employee_id, organization_id, personal_email) values
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'nuevo.personal@mail-three.com');

-- Direct enqueue as the migration owner (the RPCs call the same helper).
create or replace function pg_temp.enq(p_key text, p_to text) returns uuid language sql as $$
  select private.email_enqueue('10000000-0000-0000-0000-000000000001', 'template', null, null, 'employee',
    '50000000-0000-0000-0000-0000000000a1', p_to, '{}'::jsonb, null, null, null, p_key, false);
$$;
create or replace function pg_temp.row_of(p_key text) returns public.email_outbox language sql as $$
  select * from public.email_outbox where idempotency_key = p_key;
$$;

create or replace function pg_temp.leadrow() returns setof public.email_outbox language sql security definer as $$
  select * from public.email_outbox where kind = 'lead_notification';
$$;
grant execute on function pg_temp.leadrow() to service_role;

create temporary table ids (k text primary key, v uuid) on commit drop;
grant select, insert on ids to service_role;

update public.organizations set display_name = 'Uno SA' where id = '10000000-0000-0000-0000-000000000001';

select plan(58);

-- ---------------------------------------------------------------------------------------------
-- Privileges
-- ---------------------------------------------------------------------------------------------
select is((select coalesce(array_agg(p.proname::text order by p.proname), '{}') from pg_proc p
           join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'public'
             and p.proname in ('consume_rate_limit', 'submit_public_lead', 'email_claim_batch', 'email_claim',
               'email_render_context', 'email_mark_sent', 'email_mark_failed', 'email_mark_suppressed',
               'email_record_event', 'email_run_automations', 'email_purge')
             and (has_function_privilege('authenticated', p.oid, 'execute')
                  or has_function_privilege('anon', p.oid, 'execute')
                  or not has_function_privilege('service_role', p.oid, 'execute'))),
  '{}'::text[], 'worker and public-endpoint functions run only with the service role');
select is((select count(*)::int from pg_proc p join pg_namespace n on n.oid = p.pronamespace
           where n.nspname = 'private' and p.proname like 'email\_%'
             and (has_function_privilege('authenticated', p.oid, 'execute')
                  or has_function_privilege('service_role', p.oid, 'execute'))), 0,
  'private email helpers are not executable by API roles');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select * from public.email_claim_batch()$$, '42501', null, 'authenticated cannot claim the queue');
select throws_ok($$select public.consume_rate_limit('pub:x', 1, 60)$$, '42501', null, 'authenticated cannot call consume_rate_limit');
select pg_temp.logout();

-- ---------------------------------------------------------------------------------------------
-- Enqueue: idempotency, suppression, reserved domains
-- ---------------------------------------------------------------------------------------------
select is(pg_temp.enq('w:1', 'Ana@Mail-One.com '), pg_temp.enq('w:1', 'other@mail-one.com'),
  'the same idempotency key returns the same row');
select is((select count(*)::int || '|' || min(to_address::text) from public.email_outbox where idempotency_key = 'w:1'),
  '1|ana@mail-one.com', 'one row, address normalized');
insert into public.email_suppressions (address, reason) values ('gone@mail-one.com', 'bounced');
select pg_temp.enq('w:2', 'GONE@mail-one.com'), pg_temp.enq('w:3', 'someone@example.com'),
  pg_temp.enq('w:4', 'x@host.localhost'), pg_temp.enq('w:5', null);
select is((select status::text || '|' || last_error_code from public.email_outbox where idempotency_key = 'w:2'),
  'suppressed|suppressed_address', 'a suppressed address is never queued');
select is((select status::text from public.email_outbox where idempotency_key = 'w:3'),
  'suppressed_env', 'example.com is reserved');
select is((select status::text from public.email_outbox where idempotency_key = 'w:4'),
  'suppressed_env', '.localhost is reserved');
select is((select status::text || '|' || last_error_code from public.email_outbox where idempotency_key = 'w:5'),
  'failed|no_address', 'no address ends as failed / no_address');

-- ---------------------------------------------------------------------------------------------
-- Claim, retries with backoff, lease expiry, sent
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_service();
select is((select array_agg(idempotency_key || ':' || status::text || ':' || attempts) from public.email_claim_batch(10, 60)),
  array['w:1:sending:1'], 'claim leases due queued rows only');
select is((select count(*)::int from public.email_claim_batch(10, 60)), 0, 'a leased row is not claimed twice');
select pg_temp.logout();
insert into ids values ('w1', (pg_temp.row_of('w:1')).id);
select pg_temp.as_service();
select is((select count(*)::int from public.email_claim((select v from ids where k = 'w1'))), 0,
  'email_claim does not take a row leased by someone else');
select lives_ok($$select public.email_mark_failed((select v from ids where k = 'w1'), 'provider_5xx', false)$$,
  'a transient failure is recorded');
select pg_temp.logout();
select is((select status::text || '|' || last_error_code || '|' || (next_attempt_at = now() + interval '1 minute')::text
           from pg_temp.row_of('w:1')), 'queued|provider_5xx|true', 'first retry after 1 minute');
select pg_temp.as_service();
select is((select count(*)::int from public.email_claim_batch(10, 60)), 0, 'a row waiting for its retry is not due');
select pg_temp.logout();
select is((select array_agg(private.email_backoff(n::smallint)::text order by n) from generate_series(1, 5) n),
  array['00:01:00', '00:05:00', '00:30:00', '02:00:00', '12:00:00'], 'backoff is 1 min, 5 min, 30 min, 2 h, 12 h');
update public.email_outbox set next_attempt_at = now() - interval '1 second', attempts = 4
where idempotency_key = 'w:1';
select pg_temp.as_service();
select is((select attempts from public.email_claim((select v from ids where k = 'w1'))), 5::smallint,
  'the fifth attempt is claimed');
select lives_ok($$select public.email_mark_failed((select v from ids where k = 'w1'), 'provider_5xx', false)$$,
  'the fifth failure is recorded');
select pg_temp.logout();
select is((pg_temp.row_of('w:1')).status::text, 'failed', 'after 5 attempts the row is failed');

select pg_temp.enq('w:6', 'bob@mail-one.com');
insert into ids values ('w6', (pg_temp.row_of('w:6')).id);
select pg_temp.as_service();
select is((select count(*)::int from public.email_claim((select v from ids where k = 'w6'), 30)), 1, 'immediate send claims one row');
select pg_temp.logout();
update public.email_outbox set locked_until = now() - interval '1 second' where idempotency_key = 'w:6';
select pg_temp.as_service();
select is((select attempts from public.email_claim_batch(10, 60)), 2::smallint, 'an expired lease can be claimed again');
select lives_ok($$select public.email_mark_sent((select v from ids where k = 'w6'), 'msg_w6')$$, 'mark sent');
select throws_ok($$select public.email_mark_failed((select v from ids where k = 'w6'), 'Bad Code', false)$$, '22023', null,
  'error codes are machine codes only');
select pg_temp.logout();
select is((select status::text || '|' || (sent_at is not null)::text || '|' || provider_message_id from pg_temp.row_of('w:6')),
  'sent|true|msg_w6', 'the row is sent with the provider id');

-- Suppressed while queued: the claim marks it and does not return it.
select pg_temp.enq('w:7', 'carl@mail-one.com');
insert into public.email_suppressions (address, reason) values ('carl@mail-one.com', 'complained');
select pg_temp.as_service();
select is((select count(*)::int from public.email_claim_batch(10, 60)), 0, 'a row suppressed meanwhile is not returned');
select pg_temp.logout();
select is((pg_temp.row_of('w:7')).status::text, 'suppressed', 'and it is marked suppressed');

select pg_temp.enq('w:8', 'dana@mail-one.com');
insert into ids values ('w8', (pg_temp.row_of('w:8')).id);
select pg_temp.as_service();
select throws_ok($$select public.email_mark_suppressed((select v from ids where k = 'w8'), 'sent', 'x')$$, '22023', null,
  'mark_suppressed accepts only suppression statuses');
select lives_ok($$select public.email_mark_suppressed((select v from ids where k = 'w8'), 'suppressed_env', 'not_allowlisted')$$,
  'staging allowlist suppression');
select pg_temp.logout();
select is((select status::text || '|' || last_error_code from pg_temp.row_of('w:8')), 'suppressed_env|not_allowlisted',
  'the row records why it was not sent');

-- ---------------------------------------------------------------------------------------------
-- Provider events
-- ---------------------------------------------------------------------------------------------
select pg_temp.as_service();
select is(public.email_record_event('evt_1', 'msg_w6', 'delivered', '{"type": "email.delivered"}', now(), false), true,
  'a new event is stored');
select is(public.email_record_event('evt_1', 'msg_w6', 'delivered', '{}', now(), false), false, 'a duplicate event is ignored');
select is(public.email_record_event('evt_2', 'msg_w6', 'bounced', '{"bounce": "soft"}', now(), false), true, 'a soft bounce is stored');
select pg_temp.logout();
select is((select count(*)::int from public.email_suppressions where address = 'bob@mail-one.com'), 0,
  'a soft bounce does not suppress');
select pg_temp.as_service();
select is(public.email_record_event('evt_3', 'msg_w6', 'bounced', '{"bounce": "hard"}', now(), true), true, 'a hard bounce is stored');
select pg_temp.logout();
select is((select s.reason::text || '|' || (e.outbox_id = (select v from ids where k = 'w6'))::text
           from public.email_suppressions s join public.email_events e on e.id = s.source_event_id
           where s.address = 'bob@mail-one.com'), 'bounced|true', 'a hard bounce suppresses the address and links the event');

-- ---------------------------------------------------------------------------------------------
-- Render context: derived link only while the invitation is usable
-- ---------------------------------------------------------------------------------------------
insert into public.invitations (id, organization_id, email, role, token_hash, token_nonce, expires_at) values
  ('80000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'inv@mail-new.com', 'member',
   repeat('9', 64), 'AAECAwQFBgcICQoLDA0ODw', now() + interval '7 days');
insert into ids values ('ctx', private.email_enqueue('10000000-0000-0000-0000-000000000001', 'invitation', 'invitation', null,
  'invitee', '80000000-0000-0000-0000-0000000000a1', 'inv@mail-new.com', '{}', 'invitations',
  '80000000-0000-0000-0000-0000000000a1', 'invitation', 'ctx:1', false));
insert into ids values ('ctx2', pg_temp.enq('ctx:2', 'ana@mail-one.com'));
select pg_temp.as_service();
select is((select (c -> 'link' ->> 'nonce') || '|' || (c -> 'org' ->> 'displayName') || '|' || (c ->> 'kind')
           from public.email_render_context((select v from ids where k = 'ctx')) c),
  'AAECAwQFBgcICQoLDA0ODw|Uno SA|invitation', 'context carries the nonce (never a token) and the org display name');
select is((select (c -> 'variables' ->> 'nombre') || '|' || (c -> 'variables' ->> 'puesto') || '|' || (c -> 'variables' ->> 'area')
             || '|' || (c -> 'variables' ->> 'empresa')
           from public.email_render_context((select v from ids where k = 'ctx2')) c),
  'Ana|Dev|Engineering|Uno SA', 'template variables are resolved from the employee and the org');
select pg_temp.logout();
update public.invitations set revoked_at = now() where id = '80000000-0000-0000-0000-0000000000a1';
select pg_temp.as_service();
select is((select (c ->> 'hasLink') || '|' || coalesce(c ->> 'link', 'null')
           from public.email_render_context((select v from ids where k = 'ctx')) c),
  'true|null', 'a revoked invitation yields no link');
select pg_temp.logout();

-- ---------------------------------------------------------------------------------------------
-- Automations (org timezone America/Argentina/Buenos_Aires, UTC-3)
-- ---------------------------------------------------------------------------------------------
insert into public.email_templates (id, organization_id, name, subject, body) values
  ('70000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Feliz cumple', 'Feliz cumple', 'Hola {{nombre}}');
insert into public.email_automations (organization_id, type, enabled, template_id, send_hour_local, options) values
  ('10000000-0000-0000-0000-000000000001', 'birthday', true, '70000000-0000-0000-0000-0000000000a1', 8, '{}'),
  ('10000000-0000-0000-0000-000000000001', 'anniversary', true, '70000000-0000-0000-0000-0000000000a1', 9, '{}'),
  ('10000000-0000-0000-0000-000000000001', 'document_reminder', true, null, 10, '{"days": 3}'),
  ('10000000-0000-0000-0000-000000000002', 'birthday', false, null, 8, '{}');
insert into public.documents (id, organization_id, name, category) values
  ('63000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Contrato.pdf', 'employment');
insert into public.document_recipients (id, organization_id, document_id, employee_id, sent_on) values
  ('64000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-0000000000a1',
   '50000000-0000-0000-0000-0000000000a1', '2027-01-01');
select pg_temp.as_service();
select is(public.email_run_automations('2027-03-15 11:30:00+00'), 1, 'birthday at 08:xx local enqueues one mail');
select is(public.email_run_automations('2027-03-15 11:45:00+00'), 0, 'running again in the same hour does not duplicate');
select is(public.email_run_automations('2027-03-15 14:00:00+00'), 0, 'nothing outside the configured hour');
select is(public.email_run_automations('2027-06-01 12:10:00+00'), 1, 'work anniversary at 09:xx local');
select is(public.email_run_automations('2027-01-10 13:00:00+00'), 1, 'document reminder after 3 days pending');
select is(public.email_run_automations('2027-01-11 13:00:00+00'), 0, 'no new reminder within the 3-day window');
select pg_temp.logout();
select is((select array_agg(kind::text || ':' || template_key || ':' || recipient_id::text order by idempotency_key)
           from public.email_outbox where idempotency_key like 'auto:%'),
  array['automation:anniversary:50000000-0000-0000-0000-0000000000a1', 'automation:birthday:50000000-0000-0000-0000-0000000000a1',
        'document_reminder:document_reminder:50000000-0000-0000-0000-0000000000a1'],
  'automatic rows carry kind, key and recipient');
insert into ids select 'docrem', id from public.email_outbox where kind = 'document_reminder';
select pg_temp.as_service();
select is((select c -> 'variables' ->> 'documento' from public.email_render_context((select v from ids where k = 'docrem')) c),
  'Contrato.pdf', 'a document reminder context carries the document name');
select pg_temp.logout();

-- Automatic sends over the cap are kept as suppressed / quota; a malformed address is skipped.
select private.email_enqueue('10000000-0000-0000-0000-000000000001', 'template', null, null, 'member',
  '00000000-0000-0000-0000-0000000000a3', 'q@mail-one.com', '{}', null, null, null, 'q:' || i, true)
from generate_series(1, 20) i;
select private.email_enqueue_auto('10000000-0000-0000-0000-000000000001', 'automation', 'birthday', null,
  'member', '00000000-0000-0000-0000-0000000000a3', 'q@mail-one.com', '{}', 'q:auto');
select is((select status::text || '|' || last_error_code from pg_temp.row_of('q:auto')), 'suppressed|quota',
  'an automatic send over the per-recipient cap is stored as suppressed / quota');
select is(private.email_enqueue_auto('10000000-0000-0000-0000-000000000001', 'automation', 'birthday', null,
  'member', '00000000-0000-0000-0000-0000000000a3', 'not-an-address', '{}', 'q:bad'), null,
  'a malformed address in an automatic send is skipped, not raised');

select ok(private.email_same_day('2000-02-29', '2027-02-28') and not private.email_same_day('2000-02-29', '2028-02-28'),
  'Feb 29 birthdays fall on Feb 28 only in non-leap years');

-- ---------------------------------------------------------------------------------------------
-- Retention, leads, public rate limit
-- ---------------------------------------------------------------------------------------------
insert into public.email_outbox (organization_id, kind, recipient_type, to_address, idempotency_key, created_at) values
  ('10000000-0000-0000-0000-000000000001', 'template', 'system', 'old@mail-one.com', 'old:1', now() - interval '91 days');
insert into public.email_events (provider_event_id, type, occurred_at, received_at) values
  ('evt_old', 'delivered', now() - interval '200 days', now() - interval '181 days');
insert into public.public_leads (form, first_name, email, consent_at, ip_hash, created_at) values
  ('contact', 'Old', 'old@mail-hq.com', now() - interval '400 days', repeat('b', 64), now() - interval '366 days');
select pg_temp.as_service();
select is(public.email_purge(), '{"leads": 1, "events": 1, "addresses": 1}'::jsonb, 'purge reports what it removed');
select pg_temp.logout();
select is((select coalesce(to_address::text, 'null') || '|' || (address_purged_at is not null)::text from pg_temp.row_of('old:1')),
  'null|true', 'addresses older than 90 days are erased');
select is((select count(*)::int from public.email_outbox where to_address is null and address_purged_at is not null), 1,
  'recent addresses stay');

select pg_temp.as_service();
select throws_ok($$select public.submit_public_lead('contact', '{"firstName": "Lu", "email": "lu@mail-lead.com"}', null,
  repeat('c', 64), null)$$, '22023', null, 'a lead without consent is rejected');
insert into ids values ('lead', public.submit_public_lead('demo',
  '{"firstName": "Lu", "email": "Lu@Mail-Lead.com", "company": "Acme", "consent": true}',
  '{"day": "2027-01-20", "slot": "morning"}', repeat('c', 64), 'sales@mail-hq.com'));
select is(public.consume_rate_limit('pub:test', 2, 60) and public.consume_rate_limit('pub:test', 2, 60)
  and not public.consume_rate_limit('pub:test', 2, 60), true, 'consume_rate_limit counts per bucket');
select throws_ok($$select public.consume_rate_limit('pb:submit:x', 2, 60)$$, '22023', null, 'only pub: buckets are allowed');
select pg_temp.logout();
select is((select coalesce(o.organization_id::text, 'system-mail') || '|' || o.recipient_type::text || '|' || o.to_address::text || '|' || (o.params ->> 'leadId')
           from public.email_outbox o where o.idempotency_key = 'lead:' || (select v from ids where k = 'lead')),
  'system-mail|system|sales@mail-hq.com|' || (select v::text from ids where k = 'lead'),
  'a lead notifies the sales inbox through the queue, without organization');

select pg_temp.as_service();
select is((select (c -> 'lead' ->> 'first_name') || '|' || (c -> 'lead' ->> 'email') || '|' || (c -> 'lead' -> 'extra' ->> 'slot')
           from public.email_render_context((select o.id from pg_temp.leadrow() o)) c),
  'Lu|lu@mail-lead.com|morning', 'a lead notification context carries the lead');
select pg_temp.logout();

select * from finish();
rollback;

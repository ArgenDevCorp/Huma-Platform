-- B4 email RPCs for authenticated users: templates, sending templates only to people of the
-- own organization (by id, never addresses), invitations and preboarding links that enqueue in
-- the same transaction, document reminders, quotas, automations and subscriptions
-- (docs/B4-DESIGN.md 2.3 to 2.5).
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

-- The queue has no policy: assertions read it through this definer helper.
create or replace function pg_temp.outbox() returns setof public.email_outbox language sql security definer as $$
  select * from public.email_outbox;
$$;
grant execute on function pg_temp.outbox() to authenticated, service_role;

create temporary table ids (k text primary key, v uuid) on commit drop;
grant select, insert, update on ids to authenticated;

select plan(58);

-- ---------------------------------------------------------------------------------------------
-- Templates
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.create_email_template('10000000-0000-0000-0000-000000000001',
  '{"name": "x", "subject": "x", "body": "x"}')$$, '42501', null, 'templates:view cannot create templates');

select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
insert into ids select 'tpl', public.create_email_template('10000000-0000-0000-0000-000000000001',
  '{"name": "Aviso", "subject": "Aviso para {{nombre}}", "body": "Hola {{nombre}}", "category": "general"}');
select is((select kind::text || '|' || category from public.email_templates where id = (select v from ids where k = 'tpl')),
  'original|general', 'templates:edit creates an original template');
select throws_ok($$select public.create_email_template('10000000-0000-0000-0000-000000000001',
  jsonb_build_object('name', 'x', 'subject', E'a\nBcc: evil@x.com', 'body', 'x'))$$, '23514', null,
  'a subject with a line break is rejected');
select throws_ok($$select public.create_email_template('10000000-0000-0000-0000-000000000001',
  '{"name": "x", "subject": "x", "body": "x", "organization_id": "10000000-0000-0000-0000-000000000002"}')$$, '22023', null,
  'unknown template fields are rejected');
insert into ids select 'huma', public.copy_email_template('10000000-0000-0000-0000-000000000001', 'huma.welcome',
  '{"name": "Modelo", "subject": "Bienvenida", "body": "Hola"}');
select is((select kind::text || '|' || source_key from public.email_templates where id = (select v from ids where k = 'huma')),
  'huma|huma.welcome', 'a copy of a HUMA model keeps its source key and kind');
select lives_ok($$select public.update_email_template('10000000-0000-0000-0000-000000000001',
  (select v from ids where k = 'huma'), '{"subject": "Bienvenida editada"}')$$, 'templates:edit updates a template');
select is((select kind::text || '|' || subject from public.email_templates where id = (select v from ids where k = 'huma')),
  'copy|Bienvenida editada', 'editing a HUMA model turns it into a copy');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.update_email_template('10000000-0000-0000-0000-000000000002',
  (select v from ids where k = 'tpl'), '{"subject": "pwned"}')$$, 'P0002', null,
  'a template of another org is not found from the own org');
select throws_ok($$select public.update_email_template('10000000-0000-0000-0000-000000000001',
  (select v from ids where k = 'tpl'), '{"subject": "pwned"}')$$, '42501', null,
  'owner of another org cannot edit the template');

-- ---------------------------------------------------------------------------------------------
-- send_email_template: only ids of the own organization
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "employee", "id": "50000000-0000-0000-0000-0000000000a1"}]')$$, '42501', null, 'templates:view cannot send');

select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is(public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "employee", "id": "50000000-0000-0000-0000-0000000000a1"},
    {"type": "employee", "id": "50000000-0000-0000-0000-0000000000a1"},
    {"type": "member", "id": "00000000-0000-0000-0000-0000000000a4"},
    {"type": "employee", "id": "50000000-0000-0000-0000-0000000000a3", "usePersonal": true}]',
  '{"eventTitle": "Kickoff"}'), 3, 'sends to employees and members of the org (duplicates once)');
select is((select array_agg(to_address::text || '|' || recipient_type::text order by to_address)
           from pg_temp.outbox() where kind = 'template'),
  array['ana@mail-one.com|employee', 'nuevo.personal@mail-three.com|employee',
        'onbview-' || current_setting('test.run') || '@mail-one.com|member'],
  'addresses are resolved in the database from the ids');
select is((select count(*)::int from pg_temp.outbox() where kind = 'template' and status = 'queued'
           and params ->> 'eventTitle' = 'Kickoff' and template_id = (select v from ids where k = 'tpl')
           and created_by = '00000000-0000-0000-0000-0000000000a5'), 3, 'rows are queued with template, params and author');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "employee", "id": "50000000-0000-0000-0000-0000000000b1"}]')$$, '42501', null,
  'an employee of another org cannot be a recipient');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "member", "id": "00000000-0000-0000-0000-0000000000b1"}]')$$, '42501', null,
  'a member of another org cannot be a recipient');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "employee", "id": "50000000-0000-0000-0000-0000000000a2"}]')$$, '42501', null,
  'an exited employee cannot be a recipient');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "address", "email": "victim@spam.com"}]')$$, '22023', null, 'free addresses are rejected');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "employee", "id": "50000000-0000-0000-0000-0000000000a1", "email": "victim@spam.com"}]')$$, '22023', null,
  'an address smuggled next to an id is rejected');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  (select jsonb_agg(jsonb_build_object('type', 'employee', 'id', '50000000-0000-0000-0000-0000000000a1')) from generate_series(1, 51)))$$,
  '22023', null, 'more than 50 recipients are rejected');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "employee", "id": "50000000-0000-0000-0000-0000000000a1"}]', '{"to": "victim@spam.com"}')$$, '22023', null,
  'unknown params are rejected');
select lives_ok($$select public.archive_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'huma'), true)$$,
  'templates:edit archives a template');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'huma'),
  '[{"type": "employee", "id": "50000000-0000-0000-0000-0000000000a1"}]')$$, 'P0002', null, 'an archived template cannot be sent');

-- Quota per recipient: 20 per day (3 rows already exist only for other recipients + 1 for Ana).
select lives_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "employee", "id": "50000000-0000-0000-0000-0000000000a1"}]') from generate_series(1, 19)$$,
  'up to 20 mails per recipient and day');
select throws_ok($$select public.send_email_template('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'tpl'),
  '[{"type": "employee", "id": "50000000-0000-0000-0000-0000000000a1"}]')$$, 'P0001', 'email_quota_exceeded',
  'the 21st mail to the same recipient in a day is refused');

-- ---------------------------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.create_invitation('10000000-0000-0000-0000-000000000001', 'new@mail-new.com', 'member', '{}',
  repeat('1', 64), 'AAECAwQFBgcICQoLDA0ODw', now() + interval '7 days')$$, '42501', null, 'a member cannot invite');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select throws_ok($$select public.create_invitation('10000000-0000-0000-0000-000000000001', 'new@mail-new.com', 'owner', '{}',
  repeat('1', 64), 'AAECAwQFBgcICQoLDA0ODw', now() + interval '7 days')$$, '42501', null, 'an admin cannot invite an owner');
select throws_ok($$select public.create_invitation('10000000-0000-0000-0000-000000000001', 'new@mail-new.com', 'member',
  '{"admin": "edit"}', repeat('1', 64), 'AAECAwQFBgcICQoLDA0ODw', now() + interval '7 days')$$, '22023', null,
  'an invalid permission matrix is rejected');
select throws_ok($$select public.create_invitation('10000000-0000-0000-0000-000000000001', 'new@mail-new.com', 'member', '{}',
  repeat('1', 64), 'short', now() + interval '7 days')$$, '22023', null, 'a malformed nonce is rejected');
insert into ids select 'inv', (public.create_invitation('10000000-0000-0000-0000-000000000001', ' New@Mail-New.com ', 'member',
  '{"templates": "view", "records": "none"}', repeat('1', 64), 'AAECAwQFBgcICQoLDA0ODw', now() + interval '7 days') ->> 'id')::uuid;
select is((select email::text || '|' || token_nonce || '|' || send_count || '|' || module_permissions::text
           from public.invitations where id = (select v from ids where k = 'inv')),
  'new@mail-new.com|AAECAwQFBgcICQoLDA0ODw|1|{"templates": "view"}', 'the invitation stores nonce, send count and the compact matrix');
select is((select status::text || '|' || recipient_type::text || '|' || link_table || '|' || link_purpose || '|' || idempotency_key
           from pg_temp.outbox() where link_id = (select v from ids where k = 'inv')),
  'queued|invitee|invitations|invitation|invitation:' || (select v from ids where k = 'inv') || ':1',
  'the invitation mail is queued in the same transaction');
select ok((select params::text !~ '1111111111' from pg_temp.outbox() where link_id = (select v from ids where k = 'inv')),
  'the queued row holds no token material');
select is((select count(*)::int from public.audit_log where action = 'invitation.created'
           and target_id = (select v::text from ids where k = 'inv')), 1, 'invitation.created is audited');
select is((public.create_invitation('10000000-0000-0000-0000-000000000001', 'copy@mail-new.com', 'admin', null,
  repeat('2', 64), 'AQECAwQFBgcICQoLDA0ODw', now() + interval '7 days', false) ->> 'outboxId'), null,
  'p_send = false creates the invitation without a mail');
insert into ids select 'inv3', (public.create_invitation('10000000-0000-0000-0000-000000000001', 'x@demo.test', 'member', '{}',
  repeat('3', 64), 'AgECAwQFBgcICQoLDA0ODw', now() + interval '7 days') ->> 'id')::uuid;
select is((select status::text || '|' || last_error_code from pg_temp.outbox()
           where link_id = (select v from ids where k = 'inv3')),
  'suppressed_env|reserved_domain', 'reserved domains are stored as suppressed_env');

-- The per-recipient cap also counts by address: a new invitation id per call does not reset it.
select lives_ok($$select public.create_invitation('10000000-0000-0000-0000-000000000001', 'target@victim-mail.com', 'member', '{}',
  lpad(to_hex(4096 + i), 64, 'a'), rpad('cap' || i, 22, 'x'), now() + interval '7 days') from generate_series(1, 20) i$$,
  '20 invitations to one address in a day');
select throws_ok($$select public.create_invitation('10000000-0000-0000-0000-000000000001', 'target@victim-mail.com', 'member', '{}',
  lpad(to_hex(9999), 64, 'a'), rpad('cap99', 22, 'x'), now() + interval '7 days')$$, 'P0001', 'email_quota_exceeded',
  'the 21st invitation mail to the same address in a day is refused');

-- resend: rate limit 3 per day, only pending invitations
insert into ids select 'rs', public.resend_invitation('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'inv'));
select is((select idempotency_key from pg_temp.outbox() where id = (select v from ids where k = 'rs')),
  'invitation:' || (select v from ids where k = 'inv') || ':2', 'resend enqueues with the next send number');
select lives_ok($$select public.resend_invitation('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'inv'))
  from generate_series(1, 2)$$, 'up to 3 resends per day');
select throws_ok($$select public.resend_invitation('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'inv'))$$,
  'P0001', 'rate_limited', 'the 4th resend in a day is rate limited');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.resend_invitation('10000000-0000-0000-0000-000000000002', (select v from ids where k = 'inv'))$$,
  'P0002', null, 'an invitation of another org is not found from the own org');
select pg_temp.logout();
update public.invitations set token_nonce = null, send_count = 0 where email = 'copy@mail-new.com';
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.resend_invitation('10000000-0000-0000-0000-000000000001',
  (select id from public.invitations where email = 'copy@mail-new.com'))$$, 'P0001', 'link_not_derivable',
  'a legacy invitation without nonce cannot be re-sent');

-- ---------------------------------------------------------------------------------------------
-- Preboarding links (B3 function unchanged + derived variant) and document reminders
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select ok(public.issue_preboarding_link('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3',
  repeat('4', 64), now() + interval '7 days') is not null, 'the B3 issue_preboarding_link keeps working (no nonce)');
insert into ids select 'pbl', (public.issue_preboarding_link_derived('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a3', repeat('5', 64), 'AwECAwQFBgcICQoLDA0ODw', now() + interval '7 days', true) ->> 'linkId')::uuid;
select is((select pl.token_nonce || '|' || o.to_address::text || '|' || o.idempotency_key
           from public.preboarding_links pl join pg_temp.outbox() o on o.link_id = pl.id
           where pl.id = (select v from ids where k = 'pbl')),
  'AwECAwQFBgcICQoLDA0ODw|nuevo.personal@mail-three.com|preboarding:' || (select v from ids where k = 'pbl') || ':1',
  'the derived link stores its nonce and queues the mail to the personal address');
select throws_ok($$select public.issue_preboarding_link_derived('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000a1', repeat('6', 64), 'BAECAwQFBgcICQoLDA0ODw', now() + interval '7 days', true)$$,
  'P0001', 'no_personal_email', 'sending needs a personal address');
insert into ids select 'spl', public.send_preboarding_link('10000000-0000-0000-0000-000000000001', (select v from ids where k = 'pbl'));
select is((select idempotency_key from pg_temp.outbox() where id = (select v from ids where k = 'spl')),
  'preboarding:' || (select v from ids where k = 'pbl') || ':2', 'send_preboarding_link re-sends a live link');
select throws_ok($$select public.send_preboarding_link('10000000-0000-0000-0000-000000000001',
  (select id from public.preboarding_links where token_hash = repeat('4', 64)))$$, 'P0001', 'link_invalid',
  'a legacy link without nonce cannot be sent');

select pg_temp.logout();
insert into public.documents (id, organization_id, name, category) values
  ('63000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Contrato.pdf', 'employment');
insert into public.document_recipients (id, organization_id, document_id, employee_id, sent_on) values
  ('64000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '63000000-0000-0000-0000-0000000000a1',
   '50000000-0000-0000-0000-0000000000a3', current_date);
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select ok(public.remind_document('10000000-0000-0000-0000-000000000001', '64000000-0000-0000-0000-0000000000a1') is not null,
  'remind_document keeps its signature and result');
select is((select count(*)::int from pg_temp.outbox() where kind = 'document_reminder'
           and recipient_id = '50000000-0000-0000-0000-0000000000a3' and to_address = 'nuevo.personal@mail-three.com'
           and params ->> 'recipientId' = '64000000-0000-0000-0000-0000000000a1'), 1,
  'remind_document queues the reminder (personal address when there is no work address)');

-- ---------------------------------------------------------------------------------------------
-- Automations and subscriptions
-- ---------------------------------------------------------------------------------------------
select throws_ok($$select public.save_email_automation('10000000-0000-0000-0000-000000000001', 'birthday', '{"enabled": true}')$$,
  '42501', null, 'a member cannot configure automations');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.save_email_automation('10000000-0000-0000-0000-000000000001', 'birthday',
  jsonb_build_object('enabled', true, 'templateId', (select v from ids where k = 'tpl'), 'sendHourLocal', 8))$$,
  'owner enables an automation with a template of the org');
select is((select enabled::text || '|' || send_hour_local from public.email_automations
           where organization_id = '10000000-0000-0000-0000-000000000001' and type = 'birthday'), 'true|8', 'the automation is stored');
select throws_ok($$select public.save_email_automation('10000000-0000-0000-0000-000000000001', 'document_reminder',
  '{"options": {"days": 45}}')$$, '22023', null, 'reminder days outside 1..30 are rejected');
select pg_temp.logout();
insert into public.email_templates (id, organization_id, name, subject, body) values
  ('70000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Ajena', 'x', 'x');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.save_email_automation('10000000-0000-0000-0000-000000000001', 'anniversary',
  '{"templateId": "70000000-0000-0000-0000-0000000000b1"}')$$, 'P0002', null, 'a template of another org cannot be used');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.set_email_subscription('10000000-0000-0000-0000-000000000001', 'preboarding_submitted', true)$$,
  '42501', null, 'subscribing needs onboarding:view');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select lives_ok($$select public.set_email_subscription('10000000-0000-0000-0000-000000000001', 'preboarding_submitted', true)$$,
  'onboarding:view subscribes to preboarding notices');

-- preboarding_submit mails subscribed HR members when the org enabled the automation.
select pg_temp.logout();
insert into public.email_automations (organization_id, type, enabled) values
  ('10000000-0000-0000-0000-000000000001', 'preboarding_submitted_hr', true);
insert into public.email_member_subscriptions (organization_id, user_id, type) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'preboarding_submitted');
select pg_temp.as_service();
select is(public.preboarding_consent(repeat('5', 64), '2026-12-v1', 'es', repeat('d', 64), 'UA', '10.1.2.3') ->> 'status', 'ok',
  'the new hire consents');
select is(public.preboarding_submit(repeat('5', 64), '{"phone": "1122334455"}', null, '10.1.2.3') ->> 'status', 'ok',
  'the new hire submits');
select pg_temp.logout();
select is((select array_agg(recipient_id::text) from pg_temp.outbox() where kind = 'preboarding_submitted'),
  array['00000000-0000-0000-0000-0000000000a4'],
  'only subscribed members who still have onboarding:view get the notice');

select pg_temp.logout();
select * from finish();
rollback;

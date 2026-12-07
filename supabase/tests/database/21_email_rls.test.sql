-- B4 email RLS: nobody reads the outbox, events, suppressions or leads directly; templates,
-- automations and subscriptions are visible only inside the organization and by permission;
-- the send history RPC is owner/admin of the same org only (docs/B4-DESIGN.md 2.2, 2.4).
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

insert into public.email_templates (id, organization_id, name, subject, body) values
  ('70000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Bienvenida', 'Hola', 'Hola {{nombre}}'),
  ('70000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Welcome', 'Hi', 'Hi {{nombre}}');
insert into public.email_outbox (id, organization_id, kind, recipient_type, recipient_id, to_address, idempotency_key, template_id) values
  ('71000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'template', 'employee',
   '50000000-0000-0000-0000-0000000000a1', 'ana@mail-one.com', 'rls:a1', '70000000-0000-0000-0000-0000000000a1'),
  ('71000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'template', 'employee',
   '50000000-0000-0000-0000-0000000000b1', 'beto@mail-two.com', 'rls:b1', '70000000-0000-0000-0000-0000000000b1');
insert into public.email_outbox (organization_id, kind, recipient_type, to_address, idempotency_key) values
  (null, 'lead_notification', 'system', 'sales@mail-hq.com', 'rls:lead');
insert into public.email_suppressions (address, reason) values ('ana@mail-one.com', 'bounced');
insert into public.email_events (provider_event_id, outbox_id, organization_id, type, occurred_at) values
  ('evt-rls-1', '71000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'bounced', now());
insert into public.email_automations (organization_id, type, enabled) values
  ('10000000-0000-0000-0000-000000000001', 'birthday', true),
  ('10000000-0000-0000-0000-000000000002', 'birthday', true);
insert into public.email_member_subscriptions (organization_id, user_id, type) values
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'preboarding_submitted'),
  ('10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'preboarding_submitted');
insert into public.public_leads (form, first_name, email, consent_at, ip_hash) values
  ('contact', 'Lead', 'lead@mail-hq.com', now(), repeat('a', 64));

select plan(33);

-- Structure
select ok((select bool_and(c.relrowsecurity and c.relforcerowsecurity) from pg_class c
           where c.oid in ('public.email_outbox'::regclass, 'public.email_events'::regclass,
             'public.email_suppressions'::regclass, 'public.email_templates'::regclass,
             'public.email_automations'::regclass, 'public.email_member_subscriptions'::regclass,
             'public.public_leads'::regclass)),
  'every email table has RLS enabled and forced');
select is((select count(*)::int from pg_policies where schemaname = 'public'
           and tablename in ('email_outbox', 'email_events', 'email_suppressions', 'public_leads')),
  0, 'outbox, events, suppressions and leads have no policy at all');
select has_column('public', 'invitations', 'token_nonce', 'invitations.token_nonce exists');
select has_column('public', 'preboarding_links', 'token_nonce', 'preboarding_links.token_nonce exists');
select throws_ok($$insert into public.email_templates (organization_id, name, subject, body)
  values ('10000000-0000-0000-0000-000000000001', 'x', E'Hola\r\nBcc: x@y.com', 'x')$$, '23514', null,
  'a template subject cannot carry CR/LF (no header injection)');
select throws_ok($$insert into public.email_outbox (organization_id, kind, recipient_type, idempotency_key)
  values (null, 'template', 'system', 'rls:noorg')$$, '23514', null, 'only lead notifications may lack an organization');

-- Nobody reads the queue directly
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select count(*) from public.email_outbox$$, '42501', null, 'owner cannot select email_outbox');
select throws_ok($$select count(*) from public.email_events$$, '42501', null, 'owner cannot select email_events');
select throws_ok($$select count(*) from public.email_suppressions$$, '42501', null, 'owner cannot select email_suppressions');
select throws_ok($$select count(*) from public.public_leads$$, '42501', null, 'owner cannot select public_leads');
select throws_ok($$insert into public.email_templates (organization_id, name, subject, body)
  values ('10000000-0000-0000-0000-000000000001', 'x', 'x', 'x')$$, '42501', null, 'owner cannot insert templates directly');
select throws_ok($$update public.email_automations set enabled = false$$, '42501', null, 'owner cannot update automations directly');
select pg_temp.as_service();
select throws_ok($$select count(*) from public.email_outbox$$, '42501', null, 'service_role reads the queue only through RPCs');
select pg_temp.as_anon();
select throws_ok($$select count(*) from public.email_templates$$, '42501', null, 'anon cannot read templates');
select throws_ok($$select * from public.list_email_outbox('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'anon cannot call list_email_outbox');

-- Templates: templates:view inside the org
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select array_agg(id::text) from public.email_templates), array['70000000-0000-0000-0000-0000000000a1'],
  'owner of org1 sees only org1 templates');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.email_templates), 1, 'templates:view sees the org template');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.email_templates), 0, 'member without templates access sees none');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select array_agg(id::text) from public.email_templates), array['70000000-0000-0000-0000-0000000000b1'],
  'owner of org2 sees only org2 templates');

-- Automations: owner/admin only
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is((select count(*)::int from public.email_automations), 1, 'admin sees the org automations only');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.email_automations), 0, 'member does not see automations');

-- Subscriptions: own rows; owner/admin all of the org
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is((select array_agg(user_id::text) from public.email_member_subscriptions),
  array['00000000-0000-0000-0000-0000000000a4'], 'member sees only own subscription');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.email_member_subscriptions), 2, 'owner sees the org subscriptions');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is((select count(*)::int from public.email_member_subscriptions), 0, 'other org sees no subscriptions');

-- Send history
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select array_agg(id::text) from public.list_email_outbox('10000000-0000-0000-0000-000000000001')),
  array['71000000-0000-0000-0000-0000000000a1'], 'history returns only rows of the org (no system mails)');
select is((select recipient_name || '|' || template_name || '|' || suppressed::text
           from public.list_email_outbox('10000000-0000-0000-0000-000000000001')),
  'Ana Uno|Bienvenida|true', 'history resolves names and flags suppressed addresses');
select ok(not exists (select 1 from pg_proc p
  where p.proname = 'list_email_outbox' and p.proargnames && array['params', 'body', 'subject']),
  'history exposes neither params nor body');
select pg_temp.login('00000000-0000-0000-0000-0000000000a6');
select is((select count(*)::int from public.list_email_outbox('10000000-0000-0000-0000-000000000001')), 1, 'admin reads the history');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select * from public.list_email_outbox('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'member with templates:edit cannot read the history');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select * from public.list_email_outbox('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'owner of another org cannot read the history');
select is((select count(*)::int from public.list_email_outbox('10000000-0000-0000-0000-000000000002')), 1,
  'owner of org2 reads its own history');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.list_email_outbox('10000000-0000-0000-0000-000000000001', 50, now() - interval '1 day')), 0,
  'p_before pages back in time');

select pg_temp.logout();
-- Security review: an outbox row cannot point at a template of another organization.
select throws_ok($$insert into public.email_outbox (organization_id, kind, recipient_type, to_address, idempotency_key, template_id)
  values ('10000000-0000-0000-0000-000000000001', 'template', 'system', 'x@mail-one.com', 'rls:cross-tpl',
  '70000000-0000-0000-0000-0000000000b1')$$, '23503', null, 'outbox template_id is scoped to the same organization');
select * from finish();
rollback;

-- Company events: RLS (calendar view or home view; editors-only rows need calendar edit),
-- RPCs need calendar edit, cross-tenant isolation and audit in the same transaction.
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

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;

-- a1 owner org1, a2 calendar:view, a3 calendar:edit, a4 no permissions, a5 home:view only,
-- b1 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'owner1-' || current_setting('test.run') || '@ce-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'calview-' || current_setting('test.run') || '@ce-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'caledit-' || current_setting('test.run') || '@ce-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'noperm-' || current_setting('test.run') || '@ce-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', 'home-' || current_setting('test.run') || '@ce-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'owner2-' || current_setting('test.run') || '@ce-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'ce-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'ce-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000a5', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a5', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'calendar', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'calendar', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'home', 'view');

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002')
    and action = act;
$$;

create or replace function pg_temp.visible() returns int language sql as $$
  select count(*)::int from public.company_events;
$$;

select plan(39);

-- ---------------------------------------------------------------- structure
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'public.company_events'::regclass),
  'company_events has forced RLS');
select is((select count(*)::int from pg_policies where schemaname = 'public' and tablename = 'company_events'
  and cmd <> 'SELECT'), 0, 'company_events only has select policies');

-- ---------------------------------------------------------------- create
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select set_config('test.e1', public.create_company_event('10000000-0000-0000-0000-000000000001',
  '{"title": "All-hands", "kind": "company", "startsOn": "2026-12-10", "audience": "Toda la empresa"}')::text, true)$$,
  'calendar:edit creates an event');
select lives_ok($$select set_config('test.e2', public.create_company_event('10000000-0000-0000-0000-000000000001',
  '{"title": "Offsite", "kind": "company", "startsOn": "2026-12-14", "endsOn": "2026-12-16", "location": "Sede"}')::text, true)$$,
  'calendar:edit creates a multi-day event');
select lives_ok($$select set_config('test.e3', public.create_company_event('10000000-0000-0000-0000-000000000001',
  '{"title": "Planning", "startsOn": "2026-12-11", "visibility": "editors"}')::text, true)$$,
  'calendar:edit creates an editors-only event');
select is((select ends_on from public.company_events where id = current_setting('test.e2')::uuid), '2026-12-16'::date,
  'end date stored');
select is((select created_by from public.company_events where id = current_setting('test.e1')::uuid),
  '00000000-0000-0000-0000-0000000000a3'::uuid, 'created_by is the caller');
select is(pg_temp.audits('company_event.created'), 3, 'each create is audited');

select throws_ok($$select public.create_company_event('10000000-0000-0000-0000-000000000001',
  '{"title": "  ", "startsOn": "2026-12-10"}')$$, '22023', null, 'blank title is rejected');
select throws_ok($$select public.create_company_event('10000000-0000-0000-0000-000000000001',
  '{"title": "X", "startsOn": "2026-12-10", "endsOn": "2026-12-01"}')$$, '22023', null, 'end before start is rejected');
select throws_ok($$select public.create_company_event('10000000-0000-0000-0000-000000000001',
  '{"title": "X", "startsOn": "2026-02-30"}')$$, '22023', null, 'impossible date is rejected');
select throws_ok($$select public.create_company_event('10000000-0000-0000-0000-000000000001',
  '{"title": "X", "startsOn": "2026-12-10", "kind": "party"}')$$, '22023', null, 'unknown kind is rejected');
select throws_ok($$select public.create_company_event('10000000-0000-0000-0000-000000000002',
  '{"title": "X", "startsOn": "2026-12-10"}')$$, '42501', null, 'cannot create in another organization');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.create_company_event('10000000-0000-0000-0000-000000000001',
  '{"title": "X", "startsOn": "2026-12-10"}')$$, '42501', null, 'calendar:view cannot create');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$select public.create_company_event('10000000-0000-0000-0000-000000000001',
  '{"title": "X", "startsOn": "2026-12-10"}')$$, '42501', null, 'home:view cannot create');

-- ---------------------------------------------------------------- read (RLS)
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is(pg_temp.visible(), 3, 'owner sees every event of the org');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(pg_temp.visible(), 3, 'calendar:edit sees editors-only events too');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(pg_temp.visible(), 2, 'calendar:view sees organization events, not editors-only');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select is(pg_temp.visible(), 2, 'home:view reads organization events (Inicio news)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select is(pg_temp.visible(), 0, 'member without permissions reads nothing');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select is(pg_temp.visible(), 0, 'owner of another org reads nothing of org1');
select pg_temp.as_anon();
select throws_ok($$select count(*) from public.company_events$$, '42501', null, 'anon cannot read');

-- ---------------------------------------------------------------- direct writes are denied
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$insert into public.company_events (organization_id, title, starts_on)
  values ('10000000-0000-0000-0000-000000000001', 'Direct', '2026-12-10')$$, '42501', null, 'direct insert is denied');
select throws_ok($$update public.company_events set title = 'Hacked'$$, '42501', null, 'direct update is denied');
select throws_ok($$delete from public.company_events$$, '42501', null, 'direct delete is denied');

-- ---------------------------------------------------------------- update / delete
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.update_company_event('10000000-0000-0000-0000-000000000001', current_setting('test.e1')::uuid,
  '{"title": "All-hands Q4", "kind": "company", "startsOn": "2026-12-10", "endsOn": "2026-12-10"}')$$,
  'calendar:edit updates an event');
select is((select title || '|' || coalesce(ends_on::text, 'null') from public.company_events
  where id = current_setting('test.e1')::uuid), 'All-hands Q4|null', 'update applied; same-day end stored as null');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.update_company_event('10000000-0000-0000-0000-000000000001', current_setting('test.e1')::uuid,
  '{"title": "Nope", "startsOn": "2026-12-10"}')$$, '42501', null, 'calendar:view cannot update');
select throws_ok($$select public.delete_company_event('10000000-0000-0000-0000-000000000001', current_setting('test.e1')::uuid)$$,
  '42501', null, 'calendar:view cannot delete');

select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.update_company_event('10000000-0000-0000-0000-000000000001', current_setting('test.e1')::uuid,
  '{"title": "Nope", "startsOn": "2026-12-10"}')$$, '42501', null, 'owner of another org cannot update through org1');
select throws_ok($$select public.update_company_event('10000000-0000-0000-0000-000000000002', current_setting('test.e1')::uuid,
  '{"title": "Nope", "startsOn": "2026-12-10"}')$$, 'P0002', null, 'an org1 event is not found from org2');
select throws_ok($$select public.delete_company_event('10000000-0000-0000-0000-000000000002', current_setting('test.e1')::uuid)$$,
  'P0002', null, 'an org1 event cannot be deleted from org2');

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select lives_ok($$select public.delete_company_event('10000000-0000-0000-0000-000000000001', current_setting('test.e3')::uuid)$$,
  'calendar:edit deletes an event');
select is(pg_temp.audits('company_event.updated') || '/' || pg_temp.audits('company_event.deleted'), '1/1',
  'update and delete are audited');

-- ---------------------------------------------------------------- import
select is(public.import_company_events('10000000-0000-0000-0000-000000000001',
  '[{"title": "A", "startsOn": "2026-01-05"}, {"title": "B", "kind": "hire", "startsOn": "2026-02-01", "endsOn": "2026-02-03"}]'),
  2, 'import inserts every event');
select throws_ok($$select public.import_company_events('10000000-0000-0000-0000-000000000001',
  '[{"title": "C", "startsOn": "2026-01-05"}, {"title": "", "startsOn": "2026-01-06"}]')$$, '22023', null,
  'an invalid row rejects the whole import');
select is((select count(*)::int from public.company_events where organization_id = '10000000-0000-0000-0000-000000000001'),
  4, 'the rejected import left nothing behind');

select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.import_company_events('10000000-0000-0000-0000-000000000001',
  '[{"title": "X", "startsOn": "2026-01-05"}]')$$, '42501', null, 'owner of another org cannot import into org1');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$select public.import_company_events('10000000-0000-0000-0000-000000000001',
  '[{"title": "X", "startsOn": "2026-01-05"}]')$$, '42501', null, 'calendar:view cannot import');

select pg_temp.logout();

select * from finish();
rollback;

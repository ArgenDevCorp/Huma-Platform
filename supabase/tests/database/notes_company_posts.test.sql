-- Company news for the portal: who writes (owner/admin, members with Inicio edit), drafts never
-- reach the portal, publish / unpublish / pin / edit / delete audited, organization scoping, and
-- no direct table access.
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

create or replace function pg_temp.login(uid uuid) returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', json_build_object('sub', uid, 'role', 'authenticated')::text, true);
  set local role authenticated;
end $$;

-- a1 owner, a2 home:edit, a3 home:view, a4 records:edit, b1 owner org2, c1 portal account (e1),
-- c2 portal account of org2 (x1).
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@cp-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'he-' || current_setting('test.run') || '@cp-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 'hv-' || current_setting('test.run') || '@cp-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 're-' || current_setting('test.run') || '@cp-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@cp-two.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'e1-' || current_setting('test.run') || '@cp-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c2', 'x1-' || current_setting('test.run') || '@cp-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'cp-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'cp-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'home', 'edit'),
  ('20000000-0000-0000-0000-0000000000a3', 'home', 'view'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Eng'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Eng');
insert into public.employees (id, organization_id, file_number, first_name, last_name, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Uno', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Dos', '40000000-0000-0000-0000-0000000000b1', '2021-01-01', 'active');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000002', '50000000-0000-0000-0000-0000000000b1', '00000000-0000-0000-0000-0000000000c2', 'portal_invitation');

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

select plan(39);

-- Who writes.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.save_company_post('10000000-0000-0000-0000-000000000001', null,
  '{"title": "Hola", "body": "Texto"}')$$, '42501', null, 'Inicio view cannot write posts');
select throws_ok($$select public.list_company_posts('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'Inicio view cannot list drafts');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.save_company_post('10000000-0000-0000-0000-000000000001', null,
  '{"title": "Hola", "body": "Texto"}')$$, '42501', null, 'another module''s edit does not allow posts');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.save_company_post('10000000-0000-0000-0000-000000000001', null,
  '{"title": "Hola", "body": "Texto"}')$$, '42501', null, 'a portal account cannot write posts');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.save_company_post('10000000-0000-0000-0000-000000000001', null,
  '{"title": "Hola", "body": "Texto"}')$$, '42501', null, 'the owner of another organization cannot write posts');

select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select set_config('test.p1', public.save_company_post('10000000-0000-0000-0000-000000000001', null,
  '{"title": "Bienvenida", "body": "**Hola** equipo"}') ->> 'id', true);
select is(pg_temp.audits('company_post.created'), 1, 'Inicio edit creates a post (audited)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select set_config('test.p2', public.save_company_post('10000000-0000-0000-0000-000000000001', null,
  '{"title": "Feriado", "body": "El lunes no se trabaja", "pinned": true}') ->> 'id', true);
select is(jsonb_array_length(public.list_company_posts('10000000-0000-0000-0000-000000000001')), 2,
  'the owner lists every post, drafts included');
select throws_ok($$select public.save_company_post('10000000-0000-0000-0000-000000000001', null,
  '{"title": "Dos\nlineas", "body": "x"}')$$, '22023', null, 'titles are one line');
select throws_ok($$select public.save_company_post('10000000-0000-0000-0000-000000000001', null,
  '{"title": "T", "body": "   "}')$$, '22023', null, 'the body cannot be empty');
select throws_ok($$select public.save_company_post('10000000-0000-0000-0000-000000000001', null,
  '{"title": "T", "body": "x", "html": "<script>"}')$$, '22023', null, 'unknown keys are rejected');

-- Drafts never reach the portal.
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(public.portal_company_posts('10000000-0000-0000-0000-000000000001'), '[]'::jsonb,
  'the portal shows no drafts');

-- Publish, pin order, unpublish.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select ok(public.set_company_post_published('10000000-0000-0000-0000-000000000001', current_setting('test.p1')::uuid, true)
  ->> 'publishedAt' is not null, 'publishing sets the date');
select ok(public.set_company_post_published('10000000-0000-0000-0000-000000000001', current_setting('test.p2')::uuid, true)
  ->> 'publishedAt' is not null, 'a second post is published');
select is(pg_temp.audits('company_post.published'), 2, 'publishing is audited');
select lives_ok($$select public.set_company_post_published('10000000-0000-0000-0000-000000000001',
  current_setting('test.p1')::uuid, true)$$, 'publishing again is a no-op');
select is(pg_temp.audits('company_post.published'), 2, 'a no-op publish is not audited');

select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is((select jsonb_agg(p ->> 'title') from jsonb_array_elements(public.portal_company_posts('10000000-0000-0000-0000-000000000001')) p),
  '["Feriado", "Bienvenida"]'::jsonb, 'the portal shows published posts, pinned first');
select is((select array_agg(k order by k) from jsonb_object_keys(public.portal_company_posts('10000000-0000-0000-0000-000000000001') -> 0) k),
  array['body', 'id', 'pinned', 'publishedAt', 'title'], 'portal posts carry no author or edit data');
-- Internal news: an upcoming hire with a portal account sees none until the hire date.
reset role;
update public.employees set stage = 'upcoming_hire', hire_date = current_date + 20
where id = '50000000-0000-0000-0000-0000000000e1';
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(public.portal_company_posts('10000000-0000-0000-0000-000000000001'), '[]'::jsonb,
  'an upcoming hire with a portal account sees no internal news yet');
reset role;
update public.employees set stage = 'active', hire_date = '2021-01-01' where id = '50000000-0000-0000-0000-0000000000e1';
select pg_temp.login('00000000-0000-0000-0000-0000000000c2');
select is(public.portal_company_posts('10000000-0000-0000-0000-000000000002'), '[]'::jsonb,
  'another organization''s portal sees none of these posts');
select throws_ok($$select public.portal_company_posts('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'a portal account of another organization is denied');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.portal_company_posts('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'the portal read needs a portal account');
select throws_ok($$select count(*) from public.company_posts$$, '42501', null, 'nobody reads the table directly');

-- Publish, unpublish and delete: denied without Inicio edit and across organizations.
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$select public.set_company_post_published('10000000-0000-0000-0000-000000000001', %L, false)$$,
  current_setting('test.p1')), '42501', null, 'Inicio view cannot unpublish');
select throws_ok(format($$select public.delete_company_post('10000000-0000-0000-0000-000000000001', %L)$$,
  current_setting('test.p1')), '42501', null, 'Inicio view cannot delete');
select throws_ok(format($$select public.save_company_post('10000000-0000-0000-0000-000000000001', %L, '{"title": "x", "body": "y"}')$$,
  current_setting('test.p1')), '42501', null, 'Inicio view cannot edit');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok(format($$select public.set_company_post_published('10000000-0000-0000-0000-000000000001', %L, false)$$,
  current_setting('test.p1')), '42501', null, 'another organization cannot unpublish');
select throws_ok(format($$select public.delete_company_post('10000000-0000-0000-0000-000000000001', %L)$$,
  current_setting('test.p1')), '42501', null, 'another organization cannot delete');
select throws_ok($$select public.list_company_posts('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'another organization cannot list the posts');
select throws_ok(format($$select public.save_company_post('10000000-0000-0000-0000-000000000002', %L, '{"title": "x", "body": "y"}')$$,
  current_setting('test.p1')), 'P0002', null, 'another organization cannot edit the post through its own id');

-- Edit and unpin, unpublish, delete.
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.save_company_post('10000000-0000-0000-0000-000000000001', current_setting('test.p2')::uuid,
  '{"title": "Feriado", "body": "El lunes no se trabaja", "pinned": false}') ->> 'pinned', 'false', 'unpinning works');
select is((select metadata from public.audit_log where action = 'company_post.updated' order by id desc limit 1),
  null, 'audit rows are not readable by members without admin');
reset role;
select is((select metadata from public.audit_log where action = 'company_post.updated'
           and organization_id = '10000000-0000-0000-0000-000000000001' order by id desc limit 1),
  '{"fields": ["pinned"]}'::jsonb, 'editing is audited with the changed fields');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.set_company_post_published('10000000-0000-0000-0000-000000000001', current_setting('test.p1')::uuid, false)
  ->> 'publishedAt', null, 'unpublishing clears the date');
select is(pg_temp.audits('company_post.unpublished'), 1, 'unpublishing is audited');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(jsonb_array_length(public.portal_company_posts('10000000-0000-0000-0000-000000000001')), 1,
  'an unpublished post leaves the portal');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok(format($$select public.delete_company_post('10000000-0000-0000-0000-000000000002', %L)$$,
  current_setting('test.p2')), 'P0002', null, 'another organization cannot delete the post through its own id');
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select lives_ok(format($$select public.delete_company_post('10000000-0000-0000-0000-000000000001', %L)$$,
  current_setting('test.p2')), 'Inicio edit deletes a post');
select is(pg_temp.audits('company_post.deleted'), 1, 'deleting is audited');

select * from finish();
rollback;

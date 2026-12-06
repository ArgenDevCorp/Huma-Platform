-- B21 T6: placeholder users (decision 20).
begin;

create extension if not exists pgtap with schema extensions;

do $$ begin perform set_config('test.run', substr(replace(gen_random_uuid()::text, '-', ''), 1, 12), true); end $$;

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-00000021b000', 'PH', 'ph-' || current_setting('test.run'));

insert into auth.users (id, email, aud, role, raw_app_meta_data, raw_user_meta_data, created_at) values
  -- old placeholder without access: stale
  ('00000000-0000-0000-0000-00000021b001', 'ph1-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated', '{"huma_placeholder": true}', '{}', now() - interval '2 days'),
  -- recent placeholder
  ('00000000-0000-0000-0000-00000021b002', 'ph2-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated', '{"huma_placeholder": true}', '{}', now() - interval '1 hour'),
  -- old placeholder with a membership
  ('00000000-0000-0000-0000-00000021b003', 'ph3-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated', '{"huma_placeholder": true}', '{}', now() - interval '2 days'),
  -- old regular user
  ('00000000-0000-0000-0000-00000021b004', 'ph4-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated', '{}', '{}', now() - interval '2 days'),
  -- old placeholder with a portal account
  ('00000000-0000-0000-0000-00000021b005', 'ph5-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated', '{"huma_placeholder": true}', '{}', now() - interval '2 days'),
  -- recent placeholder whose owner already completed a Google sign-in (callback failed before the claim)
  ('00000000-0000-0000-0000-00000021b006', 'ph6-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated', '{"huma_placeholder": true}', '{}', now() - interval '1 hour'),
  -- recent placeholder that someone signed in to (last_sign_in_at set)
  ('00000000-0000-0000-0000-00000021b007', 'ph7-' || current_setting('test.run') || '@test.local', 'authenticated', 'authenticated', '{"huma_placeholder": true}', '{}', now() - interval '1 hour');

update auth.users set last_sign_in_at = now() where id = '00000000-0000-0000-0000-00000021b007';
insert into auth.identities (provider_id, user_id, identity_data, provider, created_at, updated_at) values
  ('google-sub-21b006', '00000000-0000-0000-0000-00000021b006', '{"sub": "google-sub-21b006"}', 'google', now(), now());

insert into public.memberships (organization_id, user_id, role) values
  ('10000000-0000-0000-0000-00000021b000', '00000000-0000-0000-0000-00000021b003', 'member');

insert into public.departments (id, organization_id, name) values
  ('41000000-0000-0000-0000-00000021b000', '10000000-0000-0000-0000-00000021b000', 'Eng');
insert into public.employees (id, organization_id, file_number, first_name, last_name, position,
  department_id, hire_date, stage)
values ('40000000-0000-0000-0000-00000021b005', '10000000-0000-0000-0000-00000021b000', 1, 'Por', 'Tal', 'Dev',
  '41000000-0000-0000-0000-00000021b000', '2021-01-01', 'active');
insert into public.employee_accounts (organization_id, employee_id, user_id, origin)
values ('10000000-0000-0000-0000-00000021b000', '40000000-0000-0000-0000-00000021b005', '00000000-0000-0000-0000-00000021b005', 'portal_invitation');

select plan(11);

select ok(not has_function_privilege('anon', 'public.auth_stale_placeholders(integer)', 'execute'), 'anon cannot list placeholders');
select ok(not has_function_privilege('authenticated', 'public.auth_stale_placeholders(integer)', 'execute'), 'authenticated cannot list placeholders');
select ok(not has_function_privilege('authenticated', 'public.auth_placeholder_for_email(extensions.citext)', 'execute'), 'authenticated cannot look up placeholders');

select is(array(select * from public.auth_stale_placeholders(50) s where s::text like '00000000-0000-0000-0000-00000021b%'),
  array['00000000-0000-0000-0000-00000021b001'::uuid], 'only old placeholders without membership or portal account');

select is(public.auth_placeholder_for_email(('PH2-' || current_setting('test.run') || '@test.local')::extensions.citext),
  '00000000-0000-0000-0000-00000021b002'::uuid, 'a placeholder is found by email (case-insensitive)');
select is(public.auth_placeholder_for_email(('ph3-' || current_setting('test.run') || '@test.local')::extensions.citext),
  null, 'not when it already has a membership');
select is(public.auth_placeholder_for_email(('ph4-' || current_setting('test.run') || '@test.local')::extensions.citext),
  null, 'null for a regular user');
select is(public.auth_placeholder_for_email(('ph5-' || current_setting('test.run') || '@test.local')::extensions.citext),
  null, 'null for a portal employee');
select is(public.auth_placeholder_for_email(null), null, 'null email');
select is(public.auth_placeholder_for_email(('ph6-' || current_setting('test.run') || '@test.local')::extensions.citext),
  null, 'not when a provider identity is already linked (no password over someone else''s identity)');
select is(public.auth_placeholder_for_email(('ph7-' || current_setting('test.run') || '@test.local')::extensions.citext),
  null, 'not when someone already signed in to it');

select * from finish();
rollback;

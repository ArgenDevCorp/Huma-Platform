-- B9: organization settings only through update_organization_settings, the public org-branding
-- bucket without storage policies, and set_organization_logo (docs/plan/B9-administracion.md, T1).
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

create or replace function pg_temp.put_object(path text, size bigint, mime text, bucket text default 'org-branding')
returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
  values (bucket, path, jsonb_build_object('size', size, 'mimetype', mime));
$$;

create or replace function pg_temp.org(id uuid) returns public.organizations language sql security definer as $$
  select * from public.organizations where organizations.id = org.id;
$$;

create or replace function pg_temp.audits(org uuid, act text) returns setof public.audit_log language sql security definer as $$
  select * from public.audit_log where organization_id = org and action = act order by id;
$$;

create or replace function pg_temp.exists_obj(path text) returns boolean language sql security definer as $$
  select exists (select 1 from storage.objects where bucket_id = 'org-branding' and name = path);
$$;

-- Inserts an object as the current role (no RETURNING, so no SELECT policy is involved).
create or replace function pg_temp.ins(path text) returns void language plpgsql as $$
begin
  insert into storage.objects (bucket_id, name, metadata) values ('org-branding', path, '{"size":1,"mimetype":"image/png"}');
end $$;
grant execute on function pg_temp.ins(text) to anon, authenticated;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000019a1', ('owner19-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000019a2', ('admin19-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000019a3', ('member19-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000019b1', ('ownerb19-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('19000000-0000-0000-0000-00000000000a', 'Nineteen A', 'nineteen-a-' || current_setting('test.run')),
  ('19000000-0000-0000-0000-00000000000b', 'Nineteen B', 'nineteen-b-' || current_setting('test.run'));

insert into public.memberships (organization_id, user_id, role) values
  ('19000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000019a1', 'owner'),
  ('19000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000019a2', 'admin'),
  ('19000000-0000-0000-0000-00000000000a', '00000000-0000-0000-0000-0000000019a3', 'member'),
  ('19000000-0000-0000-0000-00000000000b', '00000000-0000-0000-0000-0000000019b1', 'owner');
insert into public.module_permissions (membership_id, module, access)
select m.id, mod, 'edit' from public.memberships m, unnest(array['home', 'payroll', 'records']::public.app_module[]) mod
where m.user_id = '00000000-0000-0000-0000-0000000019a3';

select plan(51);

-- ---------------------------------------------------------------------------
-- organizations: no direct update
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000019a1');
select throws_ok($$update public.organizations set name = 'Hacked' where id = '19000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'owner cannot update organizations directly');
select throws_ok($$update public.organizations set slug = 'hacked' where id = '19000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'owner cannot change the slug directly');
select pg_temp.login('00000000-0000-0000-0000-0000000019a2');
select throws_ok($$update public.organizations set logo_path = 'x' where id = '19000000-0000-0000-0000-00000000000a'$$,
  '42501', null, 'admin cannot update organizations directly');
select pg_temp.logout();
select is((pg_temp.org('19000000-0000-0000-0000-00000000000a')).name, 'Nineteen A', 'name untouched');

-- ---------------------------------------------------------------------------
-- update_organization_settings: who
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000019a3');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"displayName":"X"}')$$,
  '42501', null, 'member (even with edit modules) cannot update settings');
select pg_temp.login('00000000-0000-0000-0000-0000000019b1');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"displayName":"X"}')$$,
  '42501', null, 'owner of another organization cannot update settings');

-- ---------------------------------------------------------------------------
-- update_organization_settings: validation
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000019a2');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"slug":"x"}')$$,
  '22023', null, 'slug is not editable');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"name":"x"}')$$,
  '22023', null, 'name is not editable');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"logoPath":"x"}')$$,
  '22023', null, 'logo path is not editable through settings');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"whatever":"x"}')$$,
  '22023', null, 'unknown key');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{}')$$,
  '22023', null, 'empty patch');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"taxId":"20123456780"}')$$,
  '22023', null, 'CUIT with a wrong check digit');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"taxId":"2012345678"}')$$,
  '22023', null, 'CUIT with 10 digits');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"taxId":"20A23456786"}')$$,
  '22023', null, 'CUIT with letters');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"countryCode":"ARG"}')$$,
  '22023', null, 'three-letter country');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"timezone":"Mars/Phobos"}')$$,
  '22023', null, 'unknown timezone (B2 trigger)');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"timezone":"XYZ-167"}')$$,
  '22023', null, 'POSIX timezone spec');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"timezone":null}')$$,
  '22023', null, 'timezone cannot be cleared');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"defaultLocale":"fr"}')$$,
  '22023', null, 'unsupported locale');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"defaultLocale":null}')$$,
  '22023', null, 'locale cannot be cleared');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"replyToEmail":"rrhh@acme.com\nBcc: x@evil.com"}')$$,
  '22023', null, 'reply-to with a line break (header injection)');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"replyToEmail":"not-an-email"}')$$,
  '22023', null, 'invalid reply-to');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', jsonb_build_object('displayName', repeat('x', 81)))$$,
  '22023', null, 'display name too long');
select throws_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"displayName":42}')$$,
  '22023', null, 'non-string value');
select pg_temp.logout();
select is((select count(*)::int from pg_temp.audits('19000000-0000-0000-0000-00000000000a', 'organization.settings_updated')), 0,
  'rejected patches left no audit');

-- ---------------------------------------------------------------------------
-- update_organization_settings: effect and audit
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000019a2');
select lives_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a',
  '{"displayName":"  Acme  ","legal_name":"Acme SA","taxId":"20-12345678-6","countryCode":"ar",
    "timezone":"America/Montevideo","defaultLocale":"en","replyToEmail":"RRHH@Acme.com"}', '10.0.0.2')$$,
  'admin updates every editable setting (camelCase and snake_case)');
select pg_temp.logout();
select is((select row(o.display_name, o.legal_name, o.tax_id, o.country_code, o.timezone, o.default_locale, o.reply_to_email, o.name, o.slug)::text
  from pg_temp.org('19000000-0000-0000-0000-00000000000a') o),
  row('Acme', 'Acme SA', '20123456786', 'AR', 'America/Montevideo', 'en', 'rrhh@acme.com', 'Nineteen A', 'nineteen-a-' || current_setting('test.run'))::text,
  'values are normalized and stored; name and slug untouched');
select is((select metadata from pg_temp.audits('19000000-0000-0000-0000-00000000000a', 'organization.settings_updated')),
  '{"changed":["displayName","legalName","taxId","countryCode","timezone","defaultLocale","replyToEmail"]}'::jsonb,
  'audit lists the changed keys (no values)');

select pg_temp.login('00000000-0000-0000-0000-0000000019a1');
select lives_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"displayName":"Acme","countryCode":"AR"}')$$,
  'a patch with the same values is accepted');
select lives_ok($$select public.update_organization_settings('19000000-0000-0000-0000-00000000000a', '{"displayName":null,"legalName":""}')$$,
  'null or empty clears optional values');
select pg_temp.logout();
select is((select count(*)::int from pg_temp.audits('19000000-0000-0000-0000-00000000000a', 'organization.settings_updated')), 2,
  'the no-op patch wrote no audit; the clearing one did');
select is((select coalesce(o.display_name, '<null>') || '|' || coalesce(o.legal_name, '<null>') from pg_temp.org('19000000-0000-0000-0000-00000000000a') o),
  '<null>|<null>', 'optional values cleared');

-- ---------------------------------------------------------------------------
-- org-branding bucket: public read, server-only writes
-- ---------------------------------------------------------------------------
select is((select public::text || '|' || file_size_limit || '|' || array_to_string(allowed_mime_types, ',') from storage.buckets where id = 'org-branding'),
  'true|524288|image/png,image/jpeg,image/webp', 'org-branding is public, 512 KB, png/jpeg/webp only');
select is((select count(*)::int from pg_policy where polrelid = 'storage.objects'::regclass
  and coalesce(pg_get_expr(polqual, polrelid), '') || coalesce(pg_get_expr(polwithcheck, polrelid), '') like '%org-branding%'),
  0, 'no storage.objects policy mentions org-branding');

select pg_temp.put_object('19000000-0000-0000-0000-00000000000a/logo-11111111-1111-4111-8111-111111111111.png', 1000, 'image/png');
select pg_temp.put_object('19000000-0000-0000-0000-00000000000a/logo-22222222-2222-4222-8222-222222222222.webp', 2000, 'image/webp');
select pg_temp.put_object('19000000-0000-0000-0000-00000000000a/logo-33333333-3333-4333-8333-333333333333.png', 1000, 'image/svg+xml');
select pg_temp.put_object('19000000-0000-0000-0000-00000000000a/logo-44444444-4444-4444-8444-444444444444.png', 600000, 'image/png');
select pg_temp.put_object('19000000-0000-0000-0000-00000000000a/logo-55555555-5555-4555-8555-555555555555.png', 1000, 'image/jpeg');
select pg_temp.put_object('19000000-0000-0000-0000-00000000000b/logo-66666666-6666-4666-8666-666666666666.png', 1000, 'image/png');
select pg_temp.put_object('19000000-0000-0000-0000-00000000000a/logo-77777777-7777-4777-8777-777777777777.png', 1000, 'image/png', 'org-files');

select pg_temp.login('00000000-0000-0000-0000-0000000019a1');
select throws_ok($$select pg_temp.ins('19000000-0000-0000-0000-00000000000a/logo-88888888-8888-4888-8888-888888888888.png')$$,
  '42501', null, 'owner cannot upload to org-branding directly');
update storage.objects set metadata = '{"size":1,"mimetype":"image/png"}'
where name = '19000000-0000-0000-0000-00000000000a/logo-33333333-3333-4333-8333-333333333333.png';
set local storage.allow_delete_query = 'true';
delete from storage.objects where bucket_id = 'org-branding';
reset storage.allow_delete_query;
select pg_temp.logout();
select is((select metadata ->> 'mimetype' from storage.objects where bucket_id = 'org-branding'
  and name = '19000000-0000-0000-0000-00000000000a/logo-33333333-3333-4333-8333-333333333333.png'),
  'image/svg+xml', 'owner cannot update objects of org-branding directly');
select ok(pg_temp.exists_obj('19000000-0000-0000-0000-00000000000a/logo-11111111-1111-4111-8111-111111111111.png'),
  'owner cannot delete objects of org-branding directly');
set local role anon;
select throws_ok($$select pg_temp.ins('19000000-0000-0000-0000-00000000000a/logo-99999999-9999-4999-8999-999999999999.png')$$,
  '42501', null, 'anon cannot upload to org-branding');
reset role;

-- ---------------------------------------------------------------------------
-- set_organization_logo
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000019a3');
select throws_ok($$select public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/logo-11111111-1111-4111-8111-111111111111.png')$$, '42501', null, 'member cannot set the logo');
select pg_temp.login('00000000-0000-0000-0000-0000000019b1');
select throws_ok($$select public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/logo-11111111-1111-4111-8111-111111111111.png')$$, '42501', null, 'owner of B cannot set the logo of A');
select throws_ok($$select public.set_organization_logo('19000000-0000-0000-0000-00000000000b',
  '19000000-0000-0000-0000-00000000000a/logo-11111111-1111-4111-8111-111111111111.png')$$, '22023', null, 'owner of B cannot bind an object of A');

select pg_temp.login('00000000-0000-0000-0000-0000000019a1');
select throws_ok($$select public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/logo-00000000-0000-4000-8000-000000000000.png')$$, 'P0002', null, 'object does not exist');
select throws_ok($$select public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/logo-77777777-7777-4777-8777-777777777777.png')$$, 'P0002', null, 'object of another bucket is not found');
select throws_ok($$select public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/../19000000-0000-0000-0000-00000000000b/logo-66666666-6666-4666-8666-666666666666.png')$$,
  '22023', null, 'traversal path rejected');
select throws_ok($$select public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/logo-33333333-3333-4333-8333-333333333333.png')$$, '22023', null, 'svg disguised as png rejected');
select throws_ok($$select public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/logo-44444444-4444-4444-8444-444444444444.png')$$, '22023', null, 'object over 512 KB rejected');
select throws_ok($$select public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/logo-55555555-5555-4555-8555-555555555555.png')$$, '22023', null, 'extension and mime type must match');

select is(public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/logo-11111111-1111-4111-8111-111111111111.png', '10.0.0.3'), null::text,
  'first logo returns no previous path');
select is(public.set_organization_logo('19000000-0000-0000-0000-00000000000a',
  '19000000-0000-0000-0000-00000000000a/logo-22222222-2222-4222-8222-222222222222.webp'),
  '19000000-0000-0000-0000-00000000000a/logo-11111111-1111-4111-8111-111111111111.png', 'second logo returns the previous path');
select pg_temp.logout();
select is((pg_temp.org('19000000-0000-0000-0000-00000000000a')).logo_path,
  '19000000-0000-0000-0000-00000000000a/logo-22222222-2222-4222-8222-222222222222.webp', 'logo_path stored');
select is((select count(*)::int from pg_temp.audits('19000000-0000-0000-0000-00000000000a', 'organization.logo_updated')), 2,
  'one audit row per logo change');

select * from finish();
rollback;

-- B3 public preboarding RPCs (service_role only): link states, rate limits, consent, upload
-- quota, allowlisted submit, link closing, notification and audit (docs/B3-DESIGN.md 1.7, 5).
begin;

create extension if not exists pgtap with schema extensions;

-- Per-run suffix for slugs and mails, so the file does not depend on an empty database.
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

-- Real service_role session (JWT role claim + database role), as the server's admin client.
create or replace function pg_temp.as_service() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"service_role"}', true);
  set local role service_role;
end $$;

-- Rows of `rel` visible to the current role, optionally restricted to one organization.
create or replace function pg_temp.visible(rel text, org uuid default null) returns int language plpgsql as $$
declare n int;
begin
  execute format('select count(*)::int from %s where $1 is null or organization_id = $1', rel) into n using org;
  return n;
end $$;

-- Storage object row as the Storage API writes it (metadata keys size / mimetype).
create or replace function pg_temp.put_object(path text, size bigint, mime text, bucket text default 'org-files')
returns void language sql security definer as $$
  insert into storage.objects (bucket_id, name, metadata)
  values (bucket, path, jsonb_build_object('size', size, 'mimetype', mime));
$$;

create or replace function pg_temp.file_json(id uuid, size bigint, mime text) returns jsonb language sql as $$
  select jsonb_build_object('id', id, 'originalName', 'doc.pdf', 'mimeType', mime, 'sizeBytes', size,
    'sha256', repeat('ab', 32), 'scanStatus', 'not_scanned');
$$;

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', ('owner1-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', ('recview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', ('recedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', ('payedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a5', ('payview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a6', ('docview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a7', ('docedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a8', ('onbview-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a9', ('noperm-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000aa', ('onbedit-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', ('owner2-' || current_setting('test.run') || '@test.local'), 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'org-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'org-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role)
select ('20000000-0000-0000-0000-0000000000' || right(u.id::text, 2))::uuid,
  case when right(u.id::text, 2) = 'b1' then '10000000-0000-0000-0000-000000000002'::uuid
       else '10000000-0000-0000-0000-000000000001'::uuid end,
  u.id,
  case when right(u.id::text, 2) in ('a1', 'b1') then 'owner'::public.member_role else 'member'::public.member_role end
from auth.users u where u.email like '%-' || current_setting('test.run') || '@test.local';

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'payroll', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'payroll', 'view'),
  ('20000000-0000-0000-0000-0000000000a6', 'documents', 'view'),
  ('20000000-0000-0000-0000-0000000000a7', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000000a8', 'onboarding', 'view'),
  ('20000000-0000-0000-0000-0000000000aa', 'onboarding', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');
insert into public.employees (id, organization_id, first_name, last_name, work_email, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ana', 'Uno', 'ana@one.test',
   '40000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('50000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', 'Beto', 'Uno', 'beto@one.test',
   '40000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'Caro', 'Uno', 'caro@one.test',
   '40000000-0000-0000-0000-0000000000a1', '2024-01-10', 'active'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Ana', 'Dos', 'ana@two.test',
   '40000000-0000-0000-0000-0000000000b1', '2024-01-10', 'active');

create or replace function pg_temp.h(c text) returns text language sql as $$ select repeat(c, 64); $$;

-- Pre-loads a rate-limit counter for the current window (now() is fixed inside the test transaction).
create or replace function pg_temp.seed_limit(bucket text, window_seconds int, hits int) returns void language sql security definer as $$
  insert into private.rate_limits (bucket, window_start, hits)
  values (bucket, to_timestamp(floor(extract(epoch from now()) / window_seconds) * window_seconds), hits);
$$;

create or replace function pg_temp.hits(bucket text) returns int language sql security definer as $$
  select coalesce(sum(hits), 0)::int from private.rate_limits r where r.bucket = hits.bucket;
$$;

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = act;
$$;

create or replace function pg_temp.emp_path(emp uuid, id uuid) returns text language sql as $$
  select '10000000-0000-0000-0000-000000000001/employees/' || emp || '/' || id;
$$;

insert into public.preboarding_links (id, organization_id, employee_id, token_hash, expires_at, revoked_at, completed_at, collect_sensitive) values
  ('65000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', repeat('1', 64), now() + interval '7 days', null, null, false),
  ('65000000-0000-0000-0000-000000000002', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a2', repeat('2', 64), now() + interval '7 days', null, null, true),
  ('65000000-0000-0000-0000-000000000003', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', repeat('3', 64), now() - interval '1 minute', null, null, false),
  ('65000000-0000-0000-0000-000000000004', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', repeat('4', 64), now() + interval '7 days', now(), null, false),
  ('65000000-0000-0000-0000-000000000005', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', repeat('5', 64), now() + interval '7 days', null, now(), false),
  ('65000000-0000-0000-0000-000000000006', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a1', repeat('6', 64), now() + interval '7 days', null, null, false),
  ('65000000-0000-0000-0000-000000000007', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3', repeat('7', 64), now() + interval '7 days', null, null, false);
-- Employee a3 already holds DNI 30000001 (duplicate-document case).
-- (B10: duplicates are detected on the blind index document_hmac.)
insert into public.employee_sensitive (employee_id, organization_id, document_type, document_number, document_hmac)
values ('50000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', 'dni', 'v1.1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBB', 'dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd');

select plan(98);

-- ---------------------------------------------------------------------------
-- Who may call
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.preboarding_resolve(repeat('1', 64), '10.0.0.1')$$, '42501', null, 'owner (authenticated) cannot call preboarding_resolve');
select throws_ok($$select public.preboarding_consent(repeat('1', 64), '2026-12-v1', 'es', repeat('d', 64), null, '10.0.0.1')$$,
  '42501', null, 'authenticated cannot call preboarding_consent');
select pg_temp.logout();
set local role anon;
select throws_ok($$select public.preboarding_submit(repeat('1', 64), '{}', null, '10.0.0.1')$$, '42501', null, 'anon cannot call preboarding_submit');
reset role;

-- ---------------------------------------------------------------------------
-- Resolve states
-- ---------------------------------------------------------------------------
select pg_temp.as_service();
select is(public.preboarding_resolve(pg_temp.h('1'), '10.1.0.1') - 'consentVersion' - 'organizationId' - 'employeeId',
  '{"status":"ok","firstName":"Ana","orgName":"Org One","collectSensitive":false,"consented":false,"uploadsRemaining":10,"bytesRemaining":52428800}'::jsonb,
  'resolve ok returns only first name, org name, flags and quotas');
-- B10: the ids go to service_role only (the server needs them to encrypt) and never reach the
-- browser (src/server/preboarding/service.ts whitelists the fields it returns).
select ok((select r ?& array['employeeId', 'organizationId'] and not (r ?| array['lastName', 'phone'])
  from (select public.preboarding_resolve(pg_temp.h('1'), '10.1.0.1') r) x),
  'resolve returns the ids to service_role and never stored personal data');
select is(public.preboarding_resolve(pg_temp.h('f'), '10.1.0.1') ->> 'status', 'invalid', 'unknown token -> invalid');
select is(public.preboarding_resolve('not-a-hash', '10.1.0.1') ->> 'status', 'invalid', 'malformed hash -> invalid');
select is(public.preboarding_resolve(pg_temp.h('3'), '10.1.0.1') ->> 'status', 'invalid', 'expired link -> invalid');
select is(public.preboarding_resolve(pg_temp.h('4'), '10.1.0.1') ->> 'status', 'invalid', 'revoked link -> invalid');
select is(public.preboarding_resolve(pg_temp.h('5'), '10.1.0.1') ->> 'status', 'completed', 'completed link -> completed');
select pg_temp.logout();
select is(pg_temp.hits(private.pb_ip_bucket('invalid', '10.1.0.1')), 4, 'each invalid outcome counts in the per-IP invalid bucket (completed does not)');
select is(pg_temp.hits(private.pb_ip_bucket('resolve', '10.1.0.1')), 7, 'every resolve counts in the per-IP bucket');
select ok((select bool_and(r.bucket !~ '10\.1\.0\.1') from private.rate_limits r), 'buckets store hashed IPs, never the IP');

-- ---------------------------------------------------------------------------
-- Rate limits
-- ---------------------------------------------------------------------------
-- Per-IP invalid bucket: 20 bad tokens in 10 minutes blocks the IP even for a valid token.
select pg_temp.seed_limit(private.pb_ip_bucket('invalid', '10.9.9.9'), 600, 19);
select pg_temp.as_service();
select is(public.preboarding_resolve(pg_temp.h('e'), '10.9.9.9') ->> 'status', 'invalid', '20th bad token from an IP is still answered');
select is(public.preboarding_resolve(pg_temp.h('1'), '10.9.9.9') ->> 'status', 'rate_limited', 'then the IP is blocked even for a valid token');
select is(public.preboarding_submit(pg_temp.h('1'), '{"phone":"1"}', null, '10.9.9.9') ->> 'status', 'rate_limited',
  'the invalid bucket blocks every preboarding RPC');
select pg_temp.logout();
select is(pg_temp.hits(private.pb_ip_bucket('invalid', '10.9.9.9')), 20, 'invalid counter persisted after invalid / rate_limited results');

-- Per-IP resolve bucket: 60 per 10 minutes.
select pg_temp.seed_limit(private.pb_ip_bucket('resolve', '10.8.8.8'), 600, 59);
select pg_temp.as_service();
select is(public.preboarding_resolve(pg_temp.h('1'), '10.8.8.8') ->> 'status', 'ok', '60th resolve from an IP is allowed');
select is(public.preboarding_resolve(pg_temp.h('1'), '10.8.8.8') ->> 'status', 'rate_limited', '61st resolve from an IP is limited');

-- Per-token resolve bucket: 120 per hour.
select pg_temp.seed_limit('pb:resolve:tok:' || pg_temp.h('7'), 3600, 120);
select pg_temp.as_service();
select is(public.preboarding_resolve(pg_temp.h('7'), '10.7.7.7') ->> 'status', 'rate_limited', 'per-token resolve limit applies from any IP');

-- A limited call changes nothing else.
select pg_temp.seed_limit('pb:consent:tok:' || pg_temp.h('6'), 3600, 10);
select pg_temp.as_service();
select is(public.preboarding_consent(pg_temp.h('6'), '2026-12-v1', 'es', pg_temp.h('d'), 'UA', '10.6.6.6') ->> 'status', 'rate_limited',
  'per-token consent limit');
select pg_temp.logout();
select is((select count(*)::int from public.preboarding_submissions where link_id = '65000000-0000-0000-0000-000000000006'), 0,
  'a rate-limited consent stores nothing');
select is(pg_temp.hits('pb:consent:tok:' || pg_temp.h('6')), 11, 'the rate-limited call still counted');

-- IPv6 counts per /64 (rotating addresses inside one /64 does not reset the limit).
select is(private.pb_ip_bucket('invalid', '2001:db8:1:2::1'), private.pb_ip_bucket('invalid', '2001:db8:1:2:ffff:ffff:ffff:fffe'),
  'IPv6 addresses of one /64 share a bucket');
select isnt(private.pb_ip_bucket('invalid', '2001:db8:1:2::1'), private.pb_ip_bucket('invalid', '2001:db8:1:3::1'),
  'different IPv6 /64 networks have separate buckets');
select isnt(private.pb_ip_bucket('invalid', '::ffff:198.51.100.1'), private.pb_ip_bucket('invalid', '::ffff:198.51.100.2'),
  'IPv4-mapped IPv6 addresses count per address, not as one /64');
select pg_temp.seed_limit(private.pb_ip_bucket('invalid', '2001:db8:1:2::1'), 600, 20);
select pg_temp.as_service();
select is(public.preboarding_resolve(pg_temp.h('1'), '2001:db8:1:2::abcd') ->> 'status', 'rate_limited',
  'a blocked IPv6 /64 stays blocked from another address of the same /64');

-- Unknown token hashes never create per-token counters (no unbounded growth of rate_limits).
select pg_temp.logout();
create temp table tok_rows_before as select count(*)::int n from private.rate_limits where bucket like 'pb:%:tok:%';
select pg_temp.as_service();
do $$ begin
  perform public.preboarding_resolve(repeat('a', 64), '10.4.4.4');
  perform public.preboarding_consent(repeat('a', 64), '2026-12-v1', 'es', repeat('d', 64), 'UA', '10.4.4.4');
  perform public.preboarding_reserve_upload(repeat('a', 64), 10, '10.4.4.4');
  perform public.preboarding_submit(repeat('a', 64), '{"phone":"1"}', null, '10.4.4.4');
end $$;
select pg_temp.logout();
select is((select count(*)::int from private.rate_limits where bucket like 'pb:%:tok:%'), (select n from tok_rows_before),
  'calls with an unknown token hash add no per-token rows');

-- ---------------------------------------------------------------------------
-- Consent
-- ---------------------------------------------------------------------------
select pg_temp.as_service();
select is(public.preboarding_reserve_upload(pg_temp.h('1'), 1000, '10.2.0.1') ->> 'status', 'consent_required', 'reserve requires consent');
select is(public.preboarding_commit_upload(pg_temp.h('1'), pg_temp.file_json(gen_random_uuid(), 1, 'application/pdf'), 'X', null, '10.2.0.1') ->> 'status',
  'consent_required', 'commit requires consent');
select is(public.preboarding_submit(pg_temp.h('1'), '{"phone":"1"}', null, '10.2.0.1') ->> 'status', 'consent_required', 'submit requires consent');
select is(public.preboarding_consent(pg_temp.h('1'), '2026-12-v1', 'es', pg_temp.h('d'), 'UA test', '10.2.0.1') ->> 'status', 'ok', 'consent ok');
select pg_temp.logout();
select is((select format('%s|%s|%s|%s|%s|%s|%s', consent_version, consent_locale, consent_text_sha256 = pg_temp.h('d'), consent_org_name,
  consent_ip, consent_user_agent, submitted_at is null) from public.preboarding_submissions where link_id = '65000000-0000-0000-0000-000000000001'),
  '2026-12-v1|es|t|Org One|10.2.0.1|UA test|t', 'consent stores version, locale, text hash, org name, IP and user agent');
select is((select format('%s|%s|%s', organization_id, actor_user_id is null, metadata ->> 'consentVersion') from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = 'preboarding.consented'),
  '10000000-0000-0000-0000-000000000001|t|2026-12-v1', 'preboarding.consented audited without actor');
select pg_temp.as_service();
select is(public.preboarding_consent(pg_temp.h('1'), '2026-12-v1', 'en', pg_temp.h('e'), 'UA other', '10.2.0.2') ->> 'status', 'ok',
  'repeating consent with the same version is accepted');
select is(public.preboarding_resolve(pg_temp.h('1'), '10.2.0.1') -> 'consented', 'true'::jsonb, 'resolve reports consent');
select pg_temp.logout();
select is((select consent_locale || '|' || host(consent_ip) from public.preboarding_submissions where link_id = '65000000-0000-0000-0000-000000000001'),
  'es|10.2.0.1', 'same-version consent does not rewrite the stored proof');
select is(pg_temp.audits('preboarding.consented'), 1, 'and is not audited again');

select pg_temp.as_service();
select is(public.preboarding_consent(pg_temp.h('2'), 'v1', 'es', pg_temp.h('d'), null, '10.2.0.3') ->> 'status', 'invalid',
  'malformed consent version -> invalid');
select is(public.preboarding_consent(pg_temp.h('2'), '2026-12-v1', 'fr', pg_temp.h('d'), null, '10.2.0.3') ->> 'status', 'invalid',
  'unsupported consent locale -> invalid');
select is(public.preboarding_consent(pg_temp.h('2'), '2026-12-v1', 'es', pg_temp.h('d'), null, '10.2.0.3') ->> 'status', 'ok', 'consent on link 2');
select is(public.preboarding_consent(pg_temp.h('2'), '2026-12-v2', 'es', pg_temp.h('a'), null, '10.2.0.4') ->> 'status', 'ok',
  'a new consent version replaces the proof before submission');
select pg_temp.logout();
select is((select consent_version || '|' || host(consent_ip) from public.preboarding_submissions where link_id = '65000000-0000-0000-0000-000000000002'),
  '2026-12-v2|10.2.0.4', 're-consent stored with the new version');

-- Consent rows are immutable outside the RPC rules.
select throws_ok($$update public.preboarding_submissions set consent_ip = '1.2.3.4' where link_id = '65000000-0000-0000-0000-000000000001'$$,
  '42501', 'consent cannot change without a new version', 'consent proof cannot be rewritten without a new version');
select throws_ok($$update public.preboarding_submissions set link_id = '65000000-0000-0000-0000-000000000006' where link_id = '65000000-0000-0000-0000-000000000001'$$,
  '42501', 'preboarding submission identity cannot change', 'consent rows cannot move to another link');
select throws_ok($$delete from public.preboarding_submissions where link_id = '65000000-0000-0000-0000-000000000001'$$,
  '42501', 'preboarding_submissions rows cannot be deleted', 'consent rows cannot be deleted');
select throws_ok($$truncate public.preboarding_submissions$$, '42501', null, 'consent rows cannot be truncated');
select throws_ok($$delete from public.preboarding_links where id = '65000000-0000-0000-0000-000000000001'$$,
  '42501', null, 'deleting a link does not take the consent proof with it');
select pg_temp.as_service();
select throws_ok($$update public.preboarding_submissions set consent_ip = null$$, '42501', null, 'service_role cannot update submissions directly');
select throws_ok($$insert into public.org_notifications (organization_id, kind, module) values ('10000000-0000-0000-0000-000000000001', 'preboarding_submitted', 'onboarding')$$,
  '42501', null, 'service_role cannot insert notifications directly');

-- ---------------------------------------------------------------------------
-- Uploads: reserve, commit, quota
-- ---------------------------------------------------------------------------
select is(public.preboarding_reserve_upload(pg_temp.h('1'), 0, '10.3.0.1') ->> 'status', 'invalid', 'empty file reservation -> invalid');
select is(public.preboarding_reserve_upload(pg_temp.h('1'), 10485761, '10.3.0.1') ->> 'status', 'invalid', 'over 10 MiB -> invalid');
select is(public.preboarding_reserve_upload(pg_temp.h('1'), 1000, '10.3.0.1'),
  '{"status":"ok","organizationId":"10000000-0000-0000-0000-000000000001","employeeId":"50000000-0000-0000-0000-0000000000a1"}'::jsonb,
  'reserve returns the ids for the object path');
select is(public.preboarding_commit_upload(pg_temp.h('1'), pg_temp.file_json('74000000-0000-0000-0000-000000000001', 1000, 'application/pdf'),
  'DNI frente', null, '10.3.0.1') ->> 'status', 'object_mismatch', 'commit without the object -> object_mismatch');
select pg_temp.logout();
select pg_temp.put_object(pg_temp.emp_path('50000000-0000-0000-0000-0000000000a1', '74000000-0000-0000-0000-000000000001'), 1000, 'application/pdf');
select pg_temp.put_object(pg_temp.emp_path('50000000-0000-0000-0000-0000000000a1', '74000000-0000-0000-0000-000000000002'), 1000, 'application/pdf');
select pg_temp.put_object(pg_temp.emp_path('50000000-0000-0000-0000-0000000000a1', '74000000-0000-0000-0000-000000000003'), 2000,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document');
select pg_temp.as_service();
select is(public.preboarding_commit_upload(pg_temp.h('1'), pg_temp.file_json('74000000-0000-0000-0000-000000000001', 1000, 'application/pdf'),
  'DNI frente', null, '10.3.0.1'), '{"status":"ok","fileId":"74000000-0000-0000-0000-000000000001"}'::jsonb, 'commit registers the file');
select is(public.preboarding_commit_upload(pg_temp.h('1'), pg_temp.file_json('74000000-0000-0000-0000-000000000002', 1000, 'application/pdf'),
  'Otro', null, '10.3.0.1') ->> 'status', 'quota_exceeded', 'every commit needs its own reservation');
select is(public.preboarding_reserve_upload(pg_temp.h('1'), 2000, '10.3.0.1') ->> 'status', 'ok', 'second reservation');
select is(public.preboarding_commit_upload(pg_temp.h('1'), pg_temp.file_json('74000000-0000-0000-0000-000000000003', 2000,
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document'), 'CV', null, '10.3.0.1') ->> 'status', 'invalid',
  'preboarding accepts pdf/png/jpeg/webp only');
select pg_temp.logout();
select is((select format('%s|%s|%s|%s|%s|%s', ef.source, ef.category, ef.name, sf.uploaded_via, sf.uploaded_by is null, ef.created_by is null)
  from public.employee_files ef join public.stored_files sf on sf.id = ef.file_id where sf.id = '74000000-0000-0000-0000-000000000001'),
  'preboarding|personal|DNI frente|preboarding|t|t', 'preboarding file filed in the record (default category personal, no actor)');
select is((select format('%s|%s', upload_count, upload_bytes) from public.preboarding_links where id = '65000000-0000-0000-0000-000000000001'),
  '2|3000', 'reservations consume quota, failed uploads included');
select is((select files_submitted from public.preboarding_submissions where link_id = '65000000-0000-0000-0000-000000000001'), 1::smallint,
  'files_submitted counts committed files');
select is((select format('%s|%s', actor_user_id is null, metadata ->> 'fileId') from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = 'preboarding.file_uploaded'),
  't|74000000-0000-0000-0000-000000000001', 'preboarding.file_uploaded audited without actor');

update public.preboarding_links set upload_count = 10 where id = '65000000-0000-0000-0000-000000000001';
select pg_temp.as_service();
select is(public.preboarding_reserve_upload(pg_temp.h('1'), 10, '10.3.0.1') ->> 'status', 'quota_exceeded', 'the 11th file is rejected');
select pg_temp.logout();
update public.preboarding_links set upload_count = 2, upload_bytes = 52428800 - 500 where id = '65000000-0000-0000-0000-000000000001';
select pg_temp.as_service();
select is(public.preboarding_reserve_upload(pg_temp.h('1'), 501, '10.3.0.1') ->> 'status', 'quota_exceeded', 'more than 50 MiB per link is rejected');
select is(public.preboarding_reserve_upload(pg_temp.h('1'), 500, '10.3.0.1') ->> 'status', 'ok', 'exactly 50 MiB per link is allowed');

-- ---------------------------------------------------------------------------
-- Submit
-- ---------------------------------------------------------------------------
select is(public.preboarding_submit(pg_temp.h('1'), '{"phone":"1"}', '{"cuil":"20-30000001-3"}', '10.4.0.1') ->> 'status', 'invalid',
  'sensitive data is rejected when the link does not collect it');
select is(public.preboarding_submit(pg_temp.h('1'), '{"firstName":"Mallory"}', null, '10.4.0.1') ->> 'status', 'invalid',
  'names are not in the allowlist');
select is(public.preboarding_submit(pg_temp.h('1'), '{"birthDate":"1990-01-01"}', null, '10.4.0.1') ->> 'status', 'invalid',
  'birth date is not in the allowlist');
select pg_temp.logout();
select is((select count(*)::int from public.employee_personal where employee_id = '50000000-0000-0000-0000-0000000000a1'), 0,
  'rejected submits left no personal data');
select is((select completed_at is null from public.preboarding_links where id = '65000000-0000-0000-0000-000000000001'), true,
  'rejected submits left the link open');

select pg_temp.as_service();
select is(public.preboarding_submit(pg_temp.h('1'), '{"phone":"555-1234","nationality":"AR"}', '{}', '10.4.0.9') ->> 'status', 'ok',
  'valid submit');
select pg_temp.logout();
select is((select phone || '|' || nationality from public.employee_personal where employee_id = '50000000-0000-0000-0000-0000000000a1'),
  '555-1234|AR', 'allowlisted personal fields applied');
select is((select format('%s|%s|%s', actor_user_id is null, changes ->> 'source', changes -> 'fields') from public.employment_lifecycle_events
  where employee_id = '50000000-0000-0000-0000-0000000000a1' and event_type = 'profile_updated'),
  't|preboarding|["nationality", "phone"]', 'profile_updated event without actor, with source and field names');
select is((select format('%s|%s|%s', submitted_at is not null, submit_ip, fields_submitted) from public.preboarding_submissions
  where link_id = '65000000-0000-0000-0000-000000000001'), 't|10.4.0.9|{nationality,phone}', 'submission recorded with field names only');
select is((select format('%s|%s', completed_at is not null, revoked_at is null) from public.preboarding_links where id = '65000000-0000-0000-0000-000000000001'),
  't|t', 'the link is closed (completed, not revoked)');
select is((select revoked_at is not null from public.preboarding_links where id = '65000000-0000-0000-0000-000000000006'), true,
  'other active links of the employee are revoked');
select is((select format('%s|%s|%s', module, employee_id, params) from public.org_notifications where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002')),
  'onboarding|50000000-0000-0000-0000-0000000000a1|{"files": 1, "fields": 2, "employeeName": "Ana Uno"}', 'one onboarding notification for HR');
select is((select format('%s|%s|%s', actor_user_id is null, metadata -> 'fields', metadata ->> 'files') from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = 'preboarding.submitted'),
  't|["nationality", "phone"]|1', 'preboarding.submitted audited with field names and file count');
select throws_ok($$update public.preboarding_submissions set files_submitted = 5 where link_id = '65000000-0000-0000-0000-000000000001'$$,
  '42501', 'preboarding submission is final', 'a submitted row is frozen');

select pg_temp.as_service();
select is(public.preboarding_resolve(pg_temp.h('1'), '10.4.0.1') ->> 'status', 'completed', 'resolve after submit -> completed');
select is(public.preboarding_submit(pg_temp.h('1'), '{"phone":"2"}', null, '10.4.0.1') ->> 'status', 'completed', 'second submit -> completed');
select is(public.preboarding_reserve_upload(pg_temp.h('1'), 10, '10.4.0.1') ->> 'status', 'completed', 'no uploads after submit');
select is(public.preboarding_consent(pg_temp.h('1'), '2026-12-v3', 'es', pg_temp.h('d'), null, '10.4.0.1') ->> 'status', 'completed',
  'no re-consent after submit');

-- Duplicate document: generic status, whole submit rolled back, counters kept.
select is(public.preboarding_submit(pg_temp.h('2'), '{"phone":"999"}', '{"documentType":"dni","documentNumber":"v1.1.AAAAAAAAAAAAAAAA.CCCCCCCCCCCCCCCCCCCCCC","documentHmac":"dddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddddd"}', '10.5.0.1') ->> 'status',
  'duplicate_document', 'a document number of another employee -> duplicate_document');
select is(public.preboarding_submit(pg_temp.h('2'), null, '{"bankAccount":"0000003100010000000001"}', '10.5.0.1') ->> 'status', 'invalid',
  'bank data is never collected');
select pg_temp.logout();
select is((select count(*)::int from public.employee_personal where employee_id = '50000000-0000-0000-0000-0000000000a2')
  + (select count(*)::int from public.employee_sensitive where employee_id = '50000000-0000-0000-0000-0000000000a2'), 0,
  'duplicate document left personal and sensitive data untouched');
select is((select completed_at is null from public.preboarding_links where id = '65000000-0000-0000-0000-000000000002'), true,
  'duplicate document left the link open');
select is(pg_temp.hits('pb:submit:tok:' || pg_temp.h('2')), 2, 'rejected submits still counted');

select pg_temp.as_service();
select is(public.preboarding_submit(pg_temp.h('2'), null,
  '{"documentType":"dni","documentNumber":"v1.1.AAAAAAAAAAAAAAAA.CCCCCCCCCCCCCCCCCCCCCC","documentHmac":"ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff","cuil":"v1.1.AAAAAAAAAAAAAAAA.DDDDDDDDDDDDDDDDDDDDDD","emergencyContacts":"v1.1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBB"}',
  '10.5.0.2') ->> 'status', 'ok', 'sensitive submit on a link that collects it');
select pg_temp.logout();
select is((select format('%s|%s|%s|%s|%s', document_type, document_number, document_hmac, cuil, emergency_contacts)
  from public.employee_sensitive where employee_id = '50000000-0000-0000-0000-0000000000a2'), 'dni|v1.1.AAAAAAAAAAAAAAAA.CCCCCCCCCCCCCCCCCCCCCC|ffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff|v1.1.AAAAAAAAAAAAAAAA.DDDDDDDDDDDDDDDDDDDDDD|v1.1.AAAAAAAAAAAAAAAA.BBBBBBBBBBBBBBBBBBBBBB',
  'allowlisted sensitive fields applied');
select is((select format('%s|%s', actor_user_id is null, changes ->> 'source') from public.employment_lifecycle_events
  where employee_id = '50000000-0000-0000-0000-0000000000a2' and event_type = 'sensitive_updated'), 't|preboarding',
  'sensitive_updated event without actor');

-- Nothing to submit.
select pg_temp.as_service();
select is(public.preboarding_consent(pg_temp.h('7'), '2026-12-v1', 'es', pg_temp.h('d'), null, '10.6.0.1') ->> 'status', 'ok', 'consent on link 7');
select is(public.preboarding_submit(pg_temp.h('7'), '{}', null, '10.6.0.1') ->> 'status', 'invalid', 'an empty submission is rejected');

-- ---------------------------------------------------------------------------
-- issue_preboarding_link: collecting sensitive data needs records:edit
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000aa');
select throws_ok($$select public.issue_preboarding_link('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3',
  repeat('8', 64), now() + interval '1 day', null, true)$$, '42501', null, 'onboarding:edit alone cannot issue a sensitive link');
select lives_ok($$select public.issue_preboarding_link('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3',
  repeat('8', 64), now() + interval '1 day')$$, 'onboarding:edit issues a non-sensitive link (B2 positional call)');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.issue_preboarding_link('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000a3',
  repeat('9', 64), now() + interval '1 day', '10.0.0.1', true)$$, 'owner issues a sensitive link');
select pg_temp.logout();
select is((select string_agg(collect_sensitive::text, ',' order by token_hash) from public.preboarding_links where token_hash in (repeat('8', 64), repeat('9', 64))),
  'false,true', 'collect_sensitive stored per link');
select is((select string_agg(metadata ->> 'collectSensitive', ',' order by id) from public.audit_log where organization_id in ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000002') and action = 'preboarding_link.issued'),
  'false,true', 'issue audit carries collectSensitive');

select * from finish();
rollback;

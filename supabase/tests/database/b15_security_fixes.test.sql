-- B15 security fixes (20270113000000_b15_security_fixes.sql): upload reservations and the object
-- trash, constancia of a payslip through the record, mails in document_rows / sig_link_info,
-- link expiry after the due date, cancel_document on a payslip, match oracle accounting.
begin;
set local timezone to 'America/Argentina/Buenos_Aires';

create extension if not exists pgtap with schema extensions;

select plan(36);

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

create or replace function pg_temp.h(t text) returns text language sql immutable as $$
  select encode(extensions.digest(t, 'sha256'), 'hex');
$$;
create or replace function pg_temp.n(t text) returns text language sql immutable as $$
  select left(rpad(translate(encode(extensions.digest(t, 'sha256'), 'base64'), '+/=', 'AB'), 22, 'N'), 22);
$$;

-- Storage object only (what the Worker uploaded); the reservation is a separate step.
create or replace function pg_temp.obj(org uuid, fid uuid) returns void language plpgsql security definer as $$
begin
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', org::text || '/payslips/' || fid::text, jsonb_build_object('size', 1000, 'mimetype', 'application/pdf'));
end $$;
create or replace function pg_temp.reserve(org uuid, fid uuid, scan text default 'pending',
  created timestamptz default now()) returns void language plpgsql security definer as $$
begin
  insert into private.payslip_upload_reservations (file_id, organization_id, object_path, sha256, scan_status, created_at)
  values (fid, org, org::text || '/payslips/' || fid::text, pg_temp.h(fid::text), scan::public.file_scan_status, created);
end $$;
create or replace function pg_temp.file(fid uuid, sha text default null, scan text default 'pending')
returns jsonb language sql immutable as $$
  select jsonb_build_object('id', fid, 'originalName', 'recibo-2026-11-mensual-1.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 1000, 'sha256', coalesce(sha, pg_temp.h(fid::text)), 'scanStatus', scan);
$$;
create or replace function pg_temp.pdf(org uuid, fid uuid) returns jsonb language plpgsql security definer as $$
begin
  perform pg_temp.obj(org, fid);
  perform pg_temp.reserve(org, fid, 'not_scanned');
  return pg_temp.file(fid, null, 'not_scanned');
end $$;
create or replace function pg_temp.links(items uuid[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('itemId', i, 'tokenNonce', pg_temp.n(i::text), 'tokenHash', pg_temp.h(i::text)))
  from unnest(items) i;
$$;
create or replace function pg_temp.su(q text) returns bigint language plpgsql security definer as $$
declare v bigint; begin execute q into v; return v; end $$;

-- a1 owner, a2 payslips:view, a3 payslips:edit + records:edit, a5 records:view + payslips:view.
insert into auth.users (id, email, aud, role)
select ('00000000-0000-0000-0000-0000000000' || k)::uuid, k || '-' || current_setting('test.run') || '@sf.com',
  'authenticated', 'authenticated'
from unnest(array['a1', 'a2', 'a3', 'a5']) k;

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'sf-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires');

insert into public.memberships (id, organization_id, user_id, role)
select ('20000000-0000-0000-0000-0000000000' || k)::uuid, '10000000-0000-0000-0000-000000000001',
  ('00000000-0000-0000-0000-0000000000' || k)::uuid,
  case when k = 'a1' then 'owner' else 'member' end::public.member_role
from unnest(array['a1', 'a2', 'a3', 'a5']) k;

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'payslips', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'payslips', 'edit'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a5', 'payslips', 'view');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ops');

-- e1, e2 active; e7 exited recently with only a personal mail.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Uno', 'e1@sf-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Leo', 'Dos', 'e2@sf-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Ana', 'Tres', 'e3@sf-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-000000000001', 7, 'Ida', 'Baja', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '2019-01-01', '2026-11-20', 'exited');
insert into public.employee_personal (employee_id, organization_id, personal_email)
select '50000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-000000000001', 'ida.private@sf-mail.com'
where not exists (select 1 from public.employee_personal where employee_id = '50000000-0000-0000-0000-0000000000e7');

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated, service_role;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v from ids where k = key $$;
insert into ids values ('f1', gen_random_uuid()), ('f2', gen_random_uuid()), ('f3', gen_random_uuid()),
  ('f4', gen_random_uuid()), ('f5', gen_random_uuid());

-- ---------------------------------------------------------------------------
-- 1. Upload reservations and the object trash
-- ---------------------------------------------------------------------------
select ok(not has_function_privilege('authenticated', 'public.payslip_reserve_upload(uuid, uuid, text, public.file_scan_status)', 'execute')
  and has_function_privilege('service_role', 'public.payslip_reserve_upload(uuid, uuid, text, public.file_scan_status)', 'execute'),
  'payslip_reserve_upload is service_role only');
select ok((select relrowsecurity and relforcerowsecurity from pg_class where oid = 'private.payslip_upload_reservations'::regclass),
  'payslip_upload_reservations RLS forced');

select pg_temp.as_service();
select lives_ok(format($$ select public.payslip_reserve_upload('10000000-0000-0000-0000-000000000001', %L, %L, 'pending') $$,
  pg_temp.id('f1'), pg_temp.h(pg_temp.id('f1')::text)), 'the Worker reserves an upload');
select throws_ok(format($$ select public.payslip_reserve_upload('10000000-0000-0000-0000-000000000001', %L, %L, 'pending') $$,
  pg_temp.id('f1'), pg_temp.h(pg_temp.id('f1')::text)), '22023', null, 'a file id is reserved once');
select throws_ok(format($$ select public.payslip_reserve_upload('10000000-0000-0000-0000-000000000001', %L, %L, 'infected') $$,
  pg_temp.id('f2'), pg_temp.h('x')), '22023', null, 'an infected file is never reserved');
select throws_ok(format($$ select public.payslip_reserve_upload('10000000-0000-0000-0000-000000000001', %L, 'abc', 'clean') $$,
  pg_temp.id('f2')), '22023', null, 'the hash must be a sha256');
reset role;
select pg_temp.obj('10000000-0000-0000-0000-000000000001', pg_temp.id('f1'));

select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
insert into ids values ('b1', public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-11-01", "kind": "monthly", "label": "Nov", "documentName": "Recibo Nov", "sourceKind": "files",
    "dueDate": "2099-01-01"}'));

select pg_temp.obj('10000000-0000-0000-0000-000000000001', pg_temp.id('f2'));
select throws_ok(format($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', %L,
  '50000000-0000-0000-0000-0000000000e1', %L, '{"method": "manual"}') $$, pg_temp.id('b1'), pg_temp.file(pg_temp.id('f2'))),
  'P0001', 'object_mismatch', 'an object without a Worker reservation is never registered');
select throws_ok(format($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', %L,
  '50000000-0000-0000-0000-0000000000e1', %L, '{"method": "manual"}') $$, pg_temp.id('b1'),
  pg_temp.file(pg_temp.id('f1'), repeat('0', 60) || 'bbbb')),
  'P0001', 'object_mismatch', 'a declared sha256 other than the reserved one is rejected');
select throws_ok(format($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', %L,
  '50000000-0000-0000-0000-0000000000e1', %L, '{"method": "manual"}') $$, pg_temp.id('b1'),
  pg_temp.file(pg_temp.id('f1'), null, 'clean')),
  'P0001', 'object_mismatch', 'a scan verdict other than the reserved one is rejected');
insert into ids select 'i1', public.add_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  '50000000-0000-0000-0000-0000000000e1', pg_temp.file(pg_temp.id('f1')), '{"method": "manual"}');
select ok(pg_temp.id('i1') is not null, 'the reserved upload is registered');
select is(pg_temp.su($q$select count(*) from private.payslip_upload_reservations where file_id = '$q$ || pg_temp.id('f1') || $q$'$q$),
  0::bigint, 'registering consumes the reservation');
select is(pg_temp.su($q$select count(*) from public.stored_files where id = '$q$ || pg_temp.id('f1') || $q$'
  and sha256 = '$q$ || pg_temp.h(pg_temp.id('f1')::text) || $q$' and scan_status = 'pending'$q$), 1::bigint,
  'the stored hash and verdict are the reserved ones');

-- Remove, then re-add the same object: the trash entry is final.
select ok(public.remove_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i1')) is not null,
  'remove_payslip_item returns the object path');
reset role;
select pg_temp.reserve('10000000-0000-0000-0000-000000000001', pg_temp.id('f1'));
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok(format($$ select public.add_payslip_item('10000000-0000-0000-0000-000000000001', %L,
  '50000000-0000-0000-0000-0000000000e1', %L, '{"method": "manual"}') $$, pg_temp.id('b1'), pg_temp.file(pg_temp.id('f1'))),
  'P0001', 'object_mismatch', 'a path queued in the object trash is never registered again');

-- The purge never deletes a referenced path; stale reservations go to the trash.
reset role;
delete from private.payslip_upload_reservations where file_id = pg_temp.id('f1');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
insert into ids select 'i3', public.add_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  '50000000-0000-0000-0000-0000000000e3', pg_temp.pdf('10000000-0000-0000-0000-000000000001', pg_temp.id('f3')),
  '{"method": "manual"}');
reset role;
insert into private.payslip_object_trash (organization_id, object_path)
values ('10000000-0000-0000-0000-000000000001', '10000000-0000-0000-0000-000000000001/payslips/' || pg_temp.id('f3'));
select pg_temp.reserve('10000000-0000-0000-0000-000000000001', pg_temp.id('f4'), 'pending', now() - interval '2 hours');
select pg_temp.reserve('10000000-0000-0000-0000-000000000001', pg_temp.id('f5'), 'pending', now() - interval '5 minutes');
select pg_temp.as_service();
create temporary table pend as select * from public.payslip_trash_pending(200);
reset role;
select ok(not exists (select 1 from pend where object_path like '%' || pg_temp.id('f3')::text)
  and not exists (select 1 from private.payslip_object_trash where object_path like '%' || pg_temp.id('f3')::text),
  'a trashed path that a file row references is live: never returned, dropped from the trash');
select ok(exists (select 1 from pend where object_path like '%' || pg_temp.id('f4')::text)
  and not exists (select 1 from private.payslip_upload_reservations where file_id = pg_temp.id('f4')),
  'a reservation older than an hour moves its object to the trash');
select ok(not exists (select 1 from pend where object_path like '%' || pg_temp.id('f5')::text)
  and exists (select 1 from private.payslip_upload_reservations where file_id = pg_temp.id('f5')),
  'a fresh reservation stays');
select ok(exists (select 1 from pend where object_path like '%' || pg_temp.id('f1')::text),
  'the removed payslip object is still queued');

-- ---------------------------------------------------------------------------
-- Dispatch for the next sections: e1 (work mail) and e7 (exited, personal mail).
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
insert into ids select 'd' || k, public.add_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  ('50000000-0000-0000-0000-0000000000e' || k)::uuid,
  pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()), '{"method": "manual"}')
from unnest(array['1', '7']) k;
select public.start_payslip_batch_send('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'));
select is((public.dispatch_payslip_items('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  pg_temp.links(array[pg_temp.id('d1'), pg_temp.id('d7'), pg_temp.id('i3')])) ->> 'dispatched')::int, 3,
  'three payslips dispatched');
insert into ids select 'r1', recipient_id from public.payslip_batch_items where id = pg_temp.id('d1');
insert into ids select 'r3', recipient_id from public.payslip_batch_items where id = pg_temp.id('i3');
insert into ids select 'r7', recipient_id from public.payslip_batch_items where id = pg_temp.id('d7');

-- ---------------------------------------------------------------------------
-- 3. Mails: document_rows leaves payslips out; sig_link_info hides the signer mail
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is((select count(*)::int from public.document_rows), 0, 'payslips:view reads no payslip row in document_rows');
select is((select signer_email from private.sig_link_info('10000000-0000-0000-0000-000000000001', pg_temp.id('r7'))),
  null, 'payslips:view never gets the signer mail of a payslip');
select ok((select expires_at from private.sig_link_info('10000000-0000-0000-0000-000000000001', pg_temp.id('r7'))) is not null,
  'payslips:view still reads the link expiry');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is((select count(*)::int from public.document_rows where batch_id is not null), 0,
  'the owner does not read payslips through document_rows either');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select signer_email from private.sig_link_info('10000000-0000-0000-0000-000000000001', pg_temp.id('r7'))),
  'ida.private@sf-mail.com', 'payslips:edit reads the signer mail');

-- ---------------------------------------------------------------------------
-- 2. Constancia of a payslip through the record
-- ---------------------------------------------------------------------------
reset role;
insert into public.stored_files (id, organization_id, area, employee_id, object_path, original_name, mime_type,
  size_bytes, sha256, scan_status, uploaded_via)
values ('60000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', 'employees',
  '50000000-0000-0000-0000-0000000000e1',
  '10000000-0000-0000-0000-000000000001/employees/50000000-0000-0000-0000-0000000000e1/60000000-0000-0000-0000-0000000000c1',
  'constancia.pdf', 'application/pdf', 10, pg_temp.h('c1'), 'clean', 'signature');
insert into public.employee_files (id, organization_id, employee_id, file_id, name, category, source, document_recipient_id)
values ('61000000-0000-0000-0000-0000000000c1', '10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1',
  '60000000-0000-0000-0000-0000000000c1', 'Constancia de conformidad - Recibo Nov', 'payslips', 'signature_evidence',
  pg_temp.id('r1'));

select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select * from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'employee_file',
  '61000000-0000-0000-0000-0000000000c1') $$, '42501', null,
  'records:view + payslips:view cannot download a payslip constancia through the record');
select is((select count(*)::int from public.employee_files where id = '61000000-0000-0000-0000-0000000000c1'), 0,
  'nor list it');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select download_name from public.authorize_file_download('10000000-0000-0000-0000-000000000001', 'employee_file',
  '61000000-0000-0000-0000-0000000000c1')), 'constancia.pdf', 'payslips:edit + records downloads it');
select is((select count(*)::int from public.employee_files where id = '61000000-0000-0000-0000-0000000000c1'), 1,
  'and lists it');

-- ---------------------------------------------------------------------------
-- 5. cancel_document refuses a payslip; the misdelivery records the employee
-- ---------------------------------------------------------------------------
select throws_ok(format($$ select public.cancel_document('10000000-0000-0000-0000-000000000001', %L) $$, pg_temp.id('r3')),
  'P0001', 'use_cancel_payslip_item', 'cancel_document refuses a payslip recipient');
reset role;
update public.signature_links set viewed_at = now() where recipient_id = pg_temp.id('r3');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.cancel_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i3'), 'Mail equivocado'), true,
  'cancel_payslip_item still cancels a viewed payslip with a reason');
select is(pg_temp.su($q$select count(*) from public.audit_log where action = 'payslip.misdelivered'
  and metadata ->> 'employeeId' = '50000000-0000-0000-0000-0000000000e3' and not (metadata ? 'reason')$q$), 1::bigint,
  'payslip.misdelivered records the employee');

-- ---------------------------------------------------------------------------
-- 4. Link expiry after the due date
-- ---------------------------------------------------------------------------
reset role;
update public.payslip_batches set due_date = private.org_today('10000000-0000-0000-0000-000000000001') - 1
where id = pg_temp.id('b1');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
insert into ids select 'i2', public.add_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  '50000000-0000-0000-0000-0000000000e2', pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()),
  '{"method": "manual"}');
select is((public.dispatch_payslip_items('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  pg_temp.links(array[pg_temp.id('i2')])) ->> 'dispatched')::int, 1, 'the late payslip is dispatched');
select ok(pg_temp.su($q$select count(*) from public.signature_links l join public.payslip_batch_items i
  on i.recipient_id = l.recipient_id where i.id = '$q$ || pg_temp.id('i2') || $q$'
  and l.expires_at > now() + interval '20 days'$q$) = 1,
  'after the due date the link lasts link_days, not an hour');
reset role;
update public.payslip_batches set due_date = private.org_today('10000000-0000-0000-0000-000000000001') + 5
where id = pg_temp.id('b1');
select ok((select private.payslip_link_expiry('10000000-0000-0000-0000-000000000001', b, true)
  from public.payslip_batches b where b.id = pg_temp.id('b1'))
  <= ((private.org_today('10000000-0000-0000-0000-000000000001') + 6)::timestamp at time zone 'America/Argentina/Buenos_Aires'),
  'a due date still ahead keeps clamping the link');

-- ---------------------------------------------------------------------------
-- 6. Match oracle: 2 HMACs are one identifier
-- ---------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is((select count(*)::int from public.payslip_match_candidates('10000000-0000-0000-0000-000000000001',
  array[pg_temp.h('m1'), pg_temp.h('m2'), pg_temp.h('m3'), pg_temp.h('m4')], null, '2026-11-01')), 0,
  'four unknown HMACs match nothing');
select is(pg_temp.su($q$select coalesce(sum(hits), 0) from private.rate_limits
  where bucket = 'payslip:match:00000000-0000-0000-0000-0000000000a3'$q$), 2::bigint,
  'four HMACs (two CUILs) are charged as two identifiers');

select * from finish();
rollback;

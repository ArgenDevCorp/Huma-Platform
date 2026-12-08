-- B15 T7: payslip_batch_paused (decision 26) and cancel_payslip_item with the misdelivery
-- record (decisions 4 and 54): permissions, reason rules, audit without the reason text.
begin;

create extension if not exists pgtap with schema extensions;

select plan(13);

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

create or replace function pg_temp.pdf(org uuid, fid uuid, scan text default 'not_scanned')
returns jsonb language plpgsql security definer as $$
begin
  insert into storage.objects (bucket_id, name, metadata)
  values ('org-files', org::text || '/payslips/' || fid::text, jsonb_build_object('size', 1000, 'mimetype', 'application/pdf'));
  -- B15 security fixes: the Worker reserves every payslip object it uploads.
  insert into private.payslip_upload_reservations (file_id, organization_id, object_path, sha256, scan_status)
  values (fid, org, org::text || '/payslips/' || fid::text, encode(extensions.digest(fid::text, 'sha256'), 'hex'),
    scan::public.file_scan_status);
  return jsonb_build_object('id', fid, 'originalName', 'recibo-2026-11-monthly-1.pdf', 'mimeType', 'application/pdf',
    'sizeBytes', 1000, 'sha256', encode(extensions.digest(fid::text, 'sha256'), 'hex'), 'scanStatus', scan);
end $$;

create or replace function pg_temp.links(items uuid[]) returns jsonb language sql as $$
  select jsonb_agg(jsonb_build_object('itemId', i, 'tokenNonce', pg_temp.n(i::text), 'tokenHash', pg_temp.h(i::text)))
  from unnest(items) i;
$$;

create or replace function pg_temp.su(q text) returns bigint language plpgsql security definer as $$
declare v bigint; begin execute q into v; return v; end $$;

-- a1 owner, a2 payslips:view, a3 payslips:edit + records:edit, a4 documents:edit + records:edit,
-- a5 records:view only, a6 payslips:edit only, b1 owner org2.
insert into auth.users (id, email, aud, role)
select ('00000000-0000-0000-0000-0000000000' || k)::uuid, k || '-' || current_setting('test.run') || '@pb.com',
  'authenticated', 'authenticated'
from unnest(array['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'b1']) k;

insert into public.organizations (id, name, slug, timezone) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'pb-one-' || current_setting('test.run'), 'America/Argentina/Buenos_Aires'),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'pb-two-' || current_setting('test.run'), 'Europe/Madrid');

insert into public.memberships (id, organization_id, user_id, role)
select ('20000000-0000-0000-0000-0000000000' || k)::uuid,
  case when k = 'b1' then '10000000-0000-0000-0000-000000000002' else '10000000-0000-0000-0000-000000000001' end::uuid,
  ('00000000-0000-0000-0000-0000000000' || k)::uuid,
  case when k in ('a1', 'b1') then 'owner' else 'member' end::public.member_role
from unnest(array['a1', 'a2', 'a3', 'a4', 'a5', 'a6', 'b1']) k;

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'payslips', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'payslips', 'edit'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'documents', 'edit'),
  ('20000000-0000-0000-0000-0000000000a4', 'records', 'edit'),
  ('20000000-0000-0000-0000-0000000000a5', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a6', 'payslips', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Ops'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Ops');

-- e1..e5 active with mail; e6 active without mail; e7 exited recently (personal mail only); x1 org2.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Uno', 'e1@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Leo', 'Dos', 'e2@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Ana', 'Tres', 'e3@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 4, 'Bea', 'Cuatro', 'e4@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 5, 'Ciro', 'Cinco', 'e5@pb-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-000000000001', 6, 'Sin', 'Mail', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-000000000001', 7, 'Ida', 'Baja', null, 'Dev', '40000000-0000-0000-0000-0000000000a1', '2019-01-01', '2026-11-20', 'exited'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'x1@pb-two.com', 'Dev', '40000000-0000-0000-0000-0000000000b1', '2021-01-01', null, 'active');
insert into public.employee_sensitive (employee_id, organization_id) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001');
insert into public.employee_personal (employee_id, organization_id, personal_email)
select '50000000-0000-0000-0000-0000000000e7', '10000000-0000-0000-0000-000000000001', 'ida.personal@pb-mail.com'
where not exists (select 1 from public.employee_personal where employee_id = '50000000-0000-0000-0000-0000000000e7');

create temporary table ids (k text primary key, v uuid) on commit drop;
grant all on ids to authenticated, service_role;
create or replace function pg_temp.id(key text) returns uuid language sql as $$ select v from ids where k = key $$;

-- Batch b1 (org1) with 7 items; b2 (org2) with 1 item.

-- Batch b1: i1, i2 dispatched; i3 ready (left out of the dispatch).
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
insert into ids values ('b1', public.create_payslip_batch('10000000-0000-0000-0000-000000000001',
  '{"period": "2026-11-01", "kind": "monthly", "label": "Nov", "documentName": "Recibo Nov", "sourceKind": "files",
    "dueDate": "2099-01-01"}'));
insert into ids select 'i' || g, public.add_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  ('50000000-0000-0000-0000-0000000000e' || g)::uuid,
  pg_temp.pdf('10000000-0000-0000-0000-000000000001', gen_random_uuid()), '{"method": "manual"}')
from generate_series(1, 3) g;
select public.start_payslip_batch_send('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'));
select public.dispatch_payslip_items('10000000-0000-0000-0000-000000000001', pg_temp.id('b1'),
  pg_temp.links(array[pg_temp.id('i1'), pg_temp.id('i2')]));

-- payslip_batch_paused
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.payslip_batch_paused('10000000-0000-0000-0000-000000000001', pg_temp.id('b1')), false,
  'a sending batch whose starter keeps payslips:edit is not paused');
select throws_ok($$ select public.payslip_batch_paused('10000000-0000-0000-0000-000000000001', gen_random_uuid()) $$,
  'P0002', 'not_found', 'unknown batch is not_found');
select pg_temp.login('00000000-0000-0000-0000-0000000000a5');
select throws_ok($$ select public.payslip_batch_paused('10000000-0000-0000-0000-000000000001', pg_temp.id('b1')) $$,
  '42501', null, 'records:view alone cannot read the paused flag');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$ select public.payslip_batch_paused('10000000-0000-0000-0000-000000000001', pg_temp.id('b1')) $$,
  '42501', null, 'another org owner cannot read the paused flag');

-- cancel_payslip_item
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select throws_ok($$ select public.cancel_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i1')) $$,
  '42501', null, 'payslips:view cannot cancel');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.cancel_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i3')) $$,
  'P0001', 'invalid_transition', 'a ready item cannot be cancelled');
select is(public.cancel_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i1')), false,
  'an unviewed payslip is cancelled without a reason');

reset role;
update public.signature_links l set viewed_at = now()
from public.payslip_batch_items i where i.id = pg_temp.id('i2') and l.recipient_id = i.recipient_id;
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$ select public.cancel_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i2')) $$,
  '22023', null, 'a viewed payslip needs a reason');
select throws_ok($$ select public.cancel_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i2'), 'ab') $$,
  '22023', null, 'the reason needs at least 3 characters');
select is(public.cancel_payslip_item('10000000-0000-0000-0000-000000000001', pg_temp.id('i2'), 'Mail equivocado'), true,
  'a viewed payslip is cancelled with a reason and reports it was viewed');
select is(pg_temp.su($q$select count(*) from public.audit_log where action = 'payslip.misdelivered'
  and organization_id = '10000000-0000-0000-0000-000000000001'
  and (metadata ->> 'reasonLength')::int = 15 and not (metadata ? 'reason')$q$), 1::bigint,
  'payslip.misdelivered is audited with the reason length, never the text');
select is(pg_temp.su($q$select count(*) from public.audit_log where action = 'payslip.misdelivered'
  and metadata ->> 'itemId' = '$q$ || pg_temp.id('i1') || $q$'$q$), 0::bigint,
  'the unviewed cancellation is not a misdelivery');

-- The starter loses payslips:edit: the batch shows as paused.
reset role;
delete from public.module_permissions where membership_id = '20000000-0000-0000-0000-0000000000a3' and module = 'payslips';
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.payslip_batch_paused('10000000-0000-0000-0000-000000000001', pg_temp.id('b1')), true,
  'the batch is paused once the starter lost payslips:edit');

select * from finish();
rollback;

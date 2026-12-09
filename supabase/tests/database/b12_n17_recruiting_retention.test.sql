begin;
create extension if not exists pgtap with schema extensions;
select plan(18);

insert into public.organizations (id, name, slug)
values ('10000000-0000-4000-8000-0000000b1701', 'North', 'b12-n17-north'), ('10000000-0000-4000-8000-0000000b1702', 'South', 'b12-n17-south'),
       ('10000000-0000-4000-8000-0000000b1703', 'Unset', 'b12-n17-unset');
insert into private.recruiting_settings (organization_id, enabled, retention_days)
values ('10000000-0000-4000-8000-0000000b1701', false, 30), ('10000000-0000-4000-8000-0000000b1702', true, 90), ('10000000-0000-4000-8000-0000000b1703', true, null);
insert into public.recruiting_jobs (id, organization_id, title, status)
values ('40000000-0000-4000-8000-0000000b1701', '10000000-0000-4000-8000-0000000b1701', 'North closed', 'closed'),
       ('40000000-0000-4000-8000-0000000b1702', '10000000-0000-4000-8000-0000000b1701', 'North other closed', 'closed'),
       ('40000000-0000-4000-8000-0000000b1703', '10000000-0000-4000-8000-0000000b1702', 'South closed', 'closed');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position)
values ('50000000-0000-4000-8000-0000000b1701', '10000000-0000-4000-8000-0000000b1701', '40000000-0000-4000-8000-0000000b1701', 'Applied', 'applied', 0),
       ('50000000-0000-4000-8000-0000000b1702', '10000000-0000-4000-8000-0000000b1701', '40000000-0000-4000-8000-0000000b1702', 'Applied', 'applied', 0),
       ('50000000-0000-4000-8000-0000000b1703', '10000000-0000-4000-8000-0000000b1702', '40000000-0000-4000-8000-0000000b1703', 'Applied', 'applied', 0);
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, updated_at)
values ('60000000-0000-4000-8000-0000000b1701', '10000000-0000-4000-8000-0000000b1701', 'Expired', 'North', '2030-01-01T00:00:00Z'),
       ('60000000-0000-4000-8000-0000000b1702', '10000000-0000-4000-8000-0000000b1701', 'Tied', 'North', '2030-01-01T00:00:00Z'),
       ('60000000-0000-4000-8000-0000000b1703', '10000000-0000-4000-8000-0000000b1701', 'Active', 'North', '2030-01-01T00:00:00Z'),
       ('60000000-0000-4000-8000-0000000b1704', '10000000-0000-4000-8000-0000000b1701', 'Recent', 'North', '2030-01-01T00:00:00Z'),
       ('60000000-0000-4000-8000-0000000b1705', '10000000-0000-4000-8000-0000000b1702', 'Candidate', 'South', '2030-01-01T00:00:00Z'),
       ('60000000-0000-4000-8000-0000000b1706', '10000000-0000-4000-8000-0000000b1703', 'Candidate', 'Unset', '2030-01-01T00:00:00Z');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id, status, updated_at)
values ('70000000-0000-4000-8000-0000000b1701', '10000000-0000-4000-8000-0000000b1701', '40000000-0000-4000-8000-0000000b1701', '60000000-0000-4000-8000-0000000b1701', '50000000-0000-4000-8000-0000000b1701', 'rejected', '2030-01-01T00:00:00Z'),
       ('70000000-0000-4000-8000-0000000b1702', '10000000-0000-4000-8000-0000000b1701', '40000000-0000-4000-8000-0000000b1701', '60000000-0000-4000-8000-0000000b1702', '50000000-0000-4000-8000-0000000b1701', 'rejected', '2030-01-01T00:00:00Z'),
       ('70000000-0000-4000-8000-0000000b1703', '10000000-0000-4000-8000-0000000b1701', '40000000-0000-4000-8000-0000000b1701', '60000000-0000-4000-8000-0000000b1703', '50000000-0000-4000-8000-0000000b1701', 'rejected', '2030-01-01T00:00:00Z'),
       ('70000000-0000-4000-8000-0000000b1704', '10000000-0000-4000-8000-0000000b1701', '40000000-0000-4000-8000-0000000b1702', '60000000-0000-4000-8000-0000000b1703', '50000000-0000-4000-8000-0000000b1702', 'active', '2030-01-01T00:00:00Z'),
       ('70000000-0000-4000-8000-0000000b1705', '10000000-0000-4000-8000-0000000b1701', '40000000-0000-4000-8000-0000000b1701', '60000000-0000-4000-8000-0000000b1704', '50000000-0000-4000-8000-0000000b1701', 'rejected', '2030-02-01T00:00:00Z'),
       ('70000000-0000-4000-8000-0000000b1706', '10000000-0000-4000-8000-0000000b1702', '40000000-0000-4000-8000-0000000b1703', '60000000-0000-4000-8000-0000000b1705', '50000000-0000-4000-8000-0000000b1703', 'rejected', '2030-01-01T00:00:00Z');
insert into public.stored_files
  (id, organization_id, area, object_path, original_name, mime_type, size_bytes, sha256, uploaded_via)
select f.id, '10000000-0000-4000-8000-0000000b1701', 'recruiting', '10000000-0000-4000-8000-0000000b1701/recruiting/' || f.id::text,
  'fixture.pdf', 'application/pdf', 10, repeat('a', 64), 'app'
from (values ('80000000-0000-4000-8000-0000000b1701'::uuid), ('80000000-0000-4000-8000-0000000b1702'::uuid)) f(id);
insert into private.recruiting_application_files (organization_id, job_id, application_id, file_id, replaced_at)
values ('10000000-0000-4000-8000-0000000b1701', '40000000-0000-4000-8000-0000000b1701', '70000000-0000-4000-8000-0000000b1701', '80000000-0000-4000-8000-0000000b1701', '2030-01-01T00:00:00Z'),
       ('10000000-0000-4000-8000-0000000b1701', '40000000-0000-4000-8000-0000000b1701', '70000000-0000-4000-8000-0000000b1701', '80000000-0000-4000-8000-0000000b1702', null);

set local role authenticated;
select throws_ok($$select * from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1701', '2030-01-31T00:00:00Z')$$, '42501', null, 'ordinary user cannot access dry-run');
reset role;
set local role service_role;
select is((select array_agg(candidate_id order by candidate_id) from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1701', '2030-01-31T00:00:00Z')),
  array['60000000-0000-4000-8000-0000000b1701'::uuid, '60000000-0000-4000-8000-0000000b1702'::uuid, '60000000-0000-4000-8000-0000000b1703'::uuid],
  'returns the rows at expiry even with pilot off (an active application on a closed vacancy does not keep them)');
select is((select count(*) from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1701', '2030-01-30T23:59:59Z')), 0::bigint, 'one instant before expiry is not eligible');
select is((select count(*) from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1702', '2030-01-31T00:00:00Z')), 0::bigint, 'South has longer retention');
select is((select candidate_id from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1702', '2030-04-01T00:00:00Z')),
  '60000000-0000-4000-8000-0000000b1705'::uuid, 'South has only its own eligible candidate');
-- Review: unset retention uses the default period (365 days) instead of keeping data forever.
select is((select count(*) from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1703', '2030-12-31T00:00:00Z')), 0::bigint, 'unset retention keeps data within the default period');
select is((select count(*) from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1703', '2031-01-01T00:00:00Z')), 1::bigint, 'unset retention uses the default period');
select is((select application_ids from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1701', '2030-01-31T00:00:00Z') where candidate_id = '60000000-0000-4000-8000-0000000b1701'),
  array['70000000-0000-4000-8000-0000000b1701'::uuid], 'returns application IDs');
select is((select cv_file_ids from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1701', '2030-01-31T00:00:00Z') where candidate_id = '60000000-0000-4000-8000-0000000b1701'),
  array['80000000-0000-4000-8000-0000000b1701'::uuid, '80000000-0000-4000-8000-0000000b1702'::uuid], 'returns current and replaced CV IDs');
select is((select candidate_id from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1701', '2030-01-31T00:00:00Z', 1,
  '2030-01-31T00:00:00Z', '60000000-0000-4000-8000-0000000b1701')), '60000000-0000-4000-8000-0000000b1702'::uuid, 'keyset cursor handles tied expiries');
select is((select count(*) from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1701', '2040-01-01T00:00:00Z') where candidate_id = '60000000-0000-4000-8000-0000000b1703'),
  1::bigint, 'an active application left on a closed vacancy does not keep the person forever (review round 3)');
select throws_ok($$select * from private.recruiting_retention_preview('10000000-0000-4000-8000-0000000b1701', now(), 201)$$,
  '22023', 'invalid', 'rejects oversized batch');
select is((select count(*) from public.recruiting_candidates where organization_id = '10000000-0000-4000-8000-0000000b1701'),
  4::bigint, 'selection never deletes candidates');
reset role;

-- The purge (dates are in 2030: move them back so now() is past expiry).
set local session_replication_role = replica; -- keep the updated_at triggers out of the fixture
update public.recruiting_candidates set updated_at = updated_at - interval '10 years';
update public.recruiting_applications set updated_at = updated_at - interval '10 years';
set local session_replication_role = origin;
insert into public.recruiting_candidates (id, organization_id, first_name, last_name, updated_at)
values ('60000000-0000-4000-8000-0000000b1709', '10000000-0000-4000-8000-0000000b1702', 'Hired', 'South', now() - interval '10 years');
insert into public.recruiting_applications (id, organization_id, job_id, candidate_id, stage_id, status, updated_at)
values ('70000000-0000-4000-8000-0000000b1709', '10000000-0000-4000-8000-0000000b1702', '40000000-0000-4000-8000-0000000b1703',
  '60000000-0000-4000-8000-0000000b1709', '50000000-0000-4000-8000-0000000b1703', 'hired', now() - interval '10 years');
set local role service_role;
select is(public.recruiting_purge_expired(200), 5, 'purges every expired candidate, pilot on or off');
reset role;
select is((select array_agg(first_name order by first_name) from public.recruiting_candidates
  where organization_id in ('10000000-0000-4000-8000-0000000b1701', '10000000-0000-4000-8000-0000000b1702', '10000000-0000-4000-8000-0000000b1703')),
  array['Active', 'Hired'], 'active and hired people stay');
select is((select count(*) from public.stored_files where organization_id = '10000000-0000-4000-8000-0000000b1701'), 0::bigint,
  'CV rows are deleted');
select is((select count(*) from private.recruiting_object_trash where organization_id = '10000000-0000-4000-8000-0000000b1701'), 2::bigint,
  'CV objects wait in the trash for Storage');
set local role authenticated;
select throws_ok($$select public.recruiting_purge_expired(10)$$, '42501', null, 'only the service purges');
reset role;
select * from finish();
rollback;

-- B19 decision 9 (Ley 26.743, art. 9): profile_updated never carries identity values nor field
-- names; the one-off redaction of old events; the append-only trigger stays enabled.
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

insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@ip-one.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'ip-one-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering');
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, hire_date, stage, gender, birth_date) values
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Uno', 'eva@ip-one.com', 'Dev',
   '40000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active', 'female', '1990-01-01'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Leo', 'Dos', null, 'Dev',
   '40000000-0000-0000-0000-0000000000a1', '2020-01-01', 'active', null, null);

create or replace function pg_temp.last_changes(emp text) returns jsonb language sql security definer as $$
  select changes from public.employment_lifecycle_events
  where employee_id = ('50000000-0000-0000-0000-0000000000' || emp)::uuid and event_type = 'profile_updated'
  order by id desc limit 1;
$$;

select plan(16);

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e1',
  '{"firstName": "Evan", "gender": "male", "birthDate": "1991-02-02", "workEmail": "evan@ip-one.com"}')$$,
  'identity edit');
select pg_temp.logout();
select is(pg_temp.last_changes('e1') -> 'fields', '["identity"]'::jsonb, 'fields = ["identity"]');
select is(pg_temp.last_changes('e1') -> 'from', '{}'::jsonb, 'from is empty');
select is(pg_temp.last_changes('e1') -> 'to', '{}'::jsonb, 'to is empty');
select ok(pg_temp.last_changes('e1')::text !~ '(first_name|gender|birth_date|work_email|Eva|Evan)',
  'no identity names nor values');
select is((select metadata -> 'fields' from public.audit_log where action = 'employee.updated'
  and target_id = '50000000-0000-0000-0000-0000000000e1' order by id desc limit 1),
  '["first_name", "work_email", "gender", "birth_date"]'::jsonb, 'audit_log keeps the exact field names');

select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.update_employee('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e1', '{"firstName": "Eve", "modality": "hybrid"}')$$, 'mixed edit');
select pg_temp.logout();
select is(pg_temp.last_changes('e1'), '{"from": {"modality": "remote"}, "to": {"modality": "hybrid"},
  "fields": ["modality", "identity"]}'::jsonb, 'only modality values, fields modality + identity');

-- Old events written before B19 (trusted direct insert).
insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date, changes) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', 'profile_updated', '2024-01-01',
   '{"from": {"first_name": "Leonor", "gender": "female", "modality": "remote"}, "to": {"first_name": "Leo", "gender": "male", "modality": "hybrid"}}'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2', 'profile_updated', '2024-02-01',
   '{"from": {"work_schedule": "full_time"}, "to": {"work_schedule": "part_time"}}');

select is(private.redact_identity_events(), 1, 'one event redacted');
select is((select changes from public.employment_lifecycle_events where employee_id = '50000000-0000-0000-0000-0000000000e2'
  and effective_date = '2024-01-01'),
  '{"from": {"modality": "remote"}, "to": {"modality": "hybrid"}, "fields": ["modality", "identity"]}'::jsonb,
  'old event without identity values or names, identity marker added');
select is((select changes from public.employment_lifecycle_events where employee_id = '50000000-0000-0000-0000-0000000000e2'
  and effective_date = '2024-02-01'),
  '{"from": {"work_schedule": "full_time"}, "to": {"work_schedule": "part_time"}}'::jsonb, 'event without identity keys unchanged');
select is(private.redact_identity_events(), 0, 'second run changes nothing');
select is((select count(*)::int from public.audit_log where action = 'employment_lifecycle_events.identity_redacted'
  and organization_id = '10000000-0000-0000-0000-000000000001'), 1, 'one audit row per affected org');
select is((select (metadata ->> 'rows')::int from public.audit_log where action = 'employment_lifecycle_events.identity_redacted'
  and organization_id = '10000000-0000-0000-0000-000000000001'), 1, 'audit carries the count');
select is((select tgenabled::text from pg_trigger where tgname = 'employment_lifecycle_events_no_update'), 'O',
  'append-only trigger re-enabled');
select throws_ok($$update public.employment_lifecycle_events set changes = '{}' where employee_id = '50000000-0000-0000-0000-0000000000e2'$$,
  '42501', null, 'direct update still fails');

select * from finish();
rollback;

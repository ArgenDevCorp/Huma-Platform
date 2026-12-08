-- B19 security fixes: the exit type is not stored in offboarding_started events (records:view
-- reads them; exit_details needs payroll, offboarding or analytics view). The compensation
-- write path is covered in b19_compensation.test.sql.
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

-- f1 owner, f2 records:view only.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000b19f1', 'o-' || current_setting('test.run') || '@sx-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000b19f2', 'r-' || current_setting('test.run') || '@sx-one.com', 'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-0000000b19f0', 'Sec One', 'sx-one-' || current_setting('test.run'));
insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000b19f1', '10000000-0000-0000-0000-0000000b19f0', '00000000-0000-0000-0000-0000000b19f1', 'owner'),
  ('20000000-0000-0000-0000-0000000b19f2', '10000000-0000-0000-0000-0000000b19f0', '00000000-0000-0000-0000-0000000b19f2', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000b19f2', 'records', 'view');
insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000b19d1', '10000000-0000-0000-0000-0000000b19f0', 'Engineering');
insert into public.employees (id, organization_id, file_number, first_name, department_id, hire_date, stage) values
  ('50000000-0000-0000-0000-0000000b19e1', '10000000-0000-0000-0000-0000000b19f0', 1, 'Eva', '40000000-0000-0000-0000-0000000b19d1', '2020-01-01', 'active'),
  ('50000000-0000-0000-0000-0000000b19e2', '10000000-0000-0000-0000-0000000b19f0', 2, 'Ida', '40000000-0000-0000-0000-0000000b19d1', '2020-01-01', 'active');

select plan(8);

-- Writer: start_offboarding no longer leaves the exit type in the event.
select pg_temp.login('00000000-0000-0000-0000-0000000b19f1');
select lives_ok($$select public.start_offboarding('10000000-0000-0000-0000-0000000b19f0',
  '50000000-0000-0000-0000-0000000b19e1', '2027-01-31', 'termination', 'Bajo desempeno', false, '', '')$$,
  'owner starts the offboarding');
select pg_temp.logout();
select ok((select changes -> 'to' ->> 'exitDate' = '2027-01-31' and not ((changes -> 'to') ? 'exitType')
  from public.employment_lifecycle_events
  where employee_id = '50000000-0000-0000-0000-0000000b19e1' and event_type = 'offboarding_started'),
  'the event keeps the exit date and has no exitType');
select is((select exit_type::text from public.exit_details where employee_id = '50000000-0000-0000-0000-0000000b19e1'),
  'termination', 'exit_details still has the exit type');

-- Any writer: the trigger strips it on insert.
insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date, changes) values
  ('10000000-0000-0000-0000-0000000b19f0', '50000000-0000-0000-0000-0000000b19e2', 'offboarding_started', '2027-02-01',
   '{"to": {"exitDate": "2027-02-01", "exitType": "resignation"}}');
select is((select changes -> 'to' from public.employment_lifecycle_events
  where employee_id = '50000000-0000-0000-0000-0000000b19e2' and event_type = 'offboarding_started'),
  '{"exitDate": "2027-02-01"}'::jsonb, 'a direct insert loses exitType too');

-- Stored rows: the one-off redaction removes it and audits per org.
alter table public.employment_lifecycle_events disable trigger employment_lifecycle_events_strip_exit_type;
insert into public.employment_lifecycle_events (organization_id, employee_id, event_type, effective_date, changes) values
  ('10000000-0000-0000-0000-0000000b19f0', '50000000-0000-0000-0000-0000000b19e2', 'offboarding_started', '2027-03-01',
   '{"to": {"exitDate": "2027-03-01", "exitType": "termination"}}');
alter table public.employment_lifecycle_events enable trigger employment_lifecycle_events_strip_exit_type;
select is(private.redact_exit_type_events(), 1, 'the redaction rewrites the stored row');
select is((select count(*)::int from public.employment_lifecycle_events
  where event_type = 'offboarding_started' and (changes -> 'to') ? 'exitType'), 0, 'no event keeps exitType');
select is((select (metadata ->> 'rows')::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-0000000b19f0' and action = 'employment_lifecycle_events.exit_type_redacted'),
  1, 'the redaction is audited per org');

-- records:view reads the events, without the exit type.
select pg_temp.login('00000000-0000-0000-0000-0000000b19f2');
select is((select count(*)::int from public.employment_lifecycle_events
  where event_type = 'offboarding_started' and changes -> 'to' ->> 'exitType' is null), 3,
  'records:view sees the three offboarding events and no exit type');
select pg_temp.logout();

select * from finish();
rollback;

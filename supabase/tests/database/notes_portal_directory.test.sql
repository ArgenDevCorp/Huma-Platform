-- Portal company directory and calendar: every visibility combination (company setting x personal
-- opt-in) through the RPC, listed people, birthday without year, leader only when listed, office
-- only on site / hybrid; profile writes (opt-ins by the person only), HR contact edit, company
-- settings; calendar (holidays, opted-in birthdays, absences as name + dates only); permission
-- denial, organization scoping and audit_log.
begin;
set local timezone to 'America/Argentina/Buenos_Aires';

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

-- a1 owner, a2 records:view, a3 records:edit, a4 member without permissions, b1 owner org2,
-- c1 portal account of e1, c3 portal account of e3.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-0000-0000-0000000000a1', 'o1-' || current_setting('test.run') || '@pd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a2', 'rv-' || current_setting('test.run') || '@pd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a3', 're-' || current_setting('test.run') || '@pd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000a4', 'np-' || current_setting('test.run') || '@pd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000b1', 'o2-' || current_setting('test.run') || '@pd-two.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c1', 'e1-' || current_setting('test.run') || '@pd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c3', 'e3-' || current_setting('test.run') || '@pd-one.com', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-0000000000c4', 'e4-' || current_setting('test.run') || '@pd-one.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-0000-0000-000000000001', 'Org One', 'pd-one-' || current_setting('test.run')),
  ('10000000-0000-0000-0000-000000000002', 'Org Two', 'pd-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a1', 'owner'),
  ('20000000-0000-0000-0000-0000000000a2', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a2', 'member'),
  ('20000000-0000-0000-0000-0000000000a3', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a3', 'member'),
  ('20000000-0000-0000-0000-0000000000a4', '10000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-0000000000a4', 'member'),
  ('20000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', '00000000-0000-0000-0000-0000000000b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-0000-0000-0000000000a2', 'records', 'view'),
  ('20000000-0000-0000-0000-0000000000a3', 'records', 'edit');

insert into public.departments (id, organization_id, name) values
  ('40000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Engineering'),
  ('40000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 'Engineering');
insert into public.locations (id, organization_id, country, city) values
  ('45000000-0000-0000-0000-0000000000a1', '10000000-0000-0000-0000-000000000001', 'Argentina', 'CABA');

-- e1 viewer (on site), e2 hybrid with every personal field, e6 e2's leader, e3 remote whose
-- leader e5 is exited, e4 upcoming hire, e5 exited; x1 in org2.
insert into public.employees (id, organization_id, file_number, first_name, last_name, work_email, position,
  department_id, location_id, manager_id, modality, birth_date, hire_date, exit_date, stage) values
  ('50000000-0000-0000-0000-0000000000e6', '10000000-0000-0000-0000-000000000001', 6, 'Lea', 'Lider', 'lea@pd-one.com', 'CTO', '40000000-0000-0000-0000-0000000000a1', null, null, 'remote', null, '2018-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e5', '10000000-0000-0000-0000-000000000001', 5, 'Ida', 'Exited', 'ida@pd-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, null, 'remote', null, '2018-01-01', '2025-01-01', 'exited'),
  ('50000000-0000-0000-0000-0000000000e1', '10000000-0000-0000-0000-000000000001', 1, 'Eva', 'Viewer', 'eva@pd-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', '45000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e6', 'on_site', '1992-03-10', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 2, 'Beto', 'Full', 'beto@pd-one.com', 'Designer', '40000000-0000-0000-0000-0000000000a1', '45000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e6', 'hybrid', '1985-07-15', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', 3, 'Caro', 'Remota', 'caro@pd-one.com', 'QA', '40000000-0000-0000-0000-0000000000a1', '45000000-0000-0000-0000-0000000000a1', '50000000-0000-0000-0000-0000000000e5', 'remote', '1988-02-29', '2021-01-01', null, 'active'),
  ('50000000-0000-0000-0000-0000000000e4', '10000000-0000-0000-0000-000000000001', 4, 'Nuevo', 'Ingreso', 'nuevo@pd-one.com', 'Dev', '40000000-0000-0000-0000-0000000000a1', null, null, 'remote', '1999-01-01', current_date + 30, null, 'upcoming_hire'),
  ('50000000-0000-0000-0000-0000000000b1', '10000000-0000-0000-0000-000000000002', 1, 'Xavi', 'Ajeno', 'xavi@pd-two.com', 'Dev', '40000000-0000-0000-0000-0000000000b1', null, null, 'remote', '1990-01-01', '2021-01-01', null, 'active');

insert into public.employee_personal (employee_id, organization_id, nationality, native_language, secondary_languages, phone) values
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', 'Uruguaya', 'es', array['en', 'es'], '+54 9 11 0000 0000');
insert into public.employee_directory_profiles (employee_id, organization_id, whatsapp, show_birthday, show_nationality,
  show_languages, show_whatsapp) values
  ('50000000-0000-0000-0000-0000000000e2', '10000000-0000-0000-0000-000000000001', '+54 9 11 5555 0000', true, true, true, true),
  ('50000000-0000-0000-0000-0000000000e3', '10000000-0000-0000-0000-000000000001', '+54 9 11 4444 0000', false, false, false, false);

insert into public.employee_accounts (organization_id, employee_id, user_id, origin) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e1', '00000000-0000-0000-0000-0000000000c1', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e3', '00000000-0000-0000-0000-0000000000c3', 'portal_invitation'),
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e4', '00000000-0000-0000-0000-0000000000c4', 'portal_invitation');

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act;
$$;

create or replace function pg_temp.meta(act text) returns jsonb language sql security definer as $$
  select metadata from public.audit_log
  where organization_id = '10000000-0000-0000-0000-000000000001' and action = act order by id desc limit 1;
$$;

-- Entry of one person as the portal user c1 sees it.
create or replace function pg_temp.entry(emp text) returns jsonb language plpgsql as $$
declare v jsonb;
begin
  perform pg_temp.login('00000000-0000-0000-0000-0000000000c1');
  select p into v from jsonb_array_elements(public.portal_directory('10000000-0000-0000-0000-000000000001') -> 'people') p
  where p ->> 'id' = '50000000-0000-0000-0000-0000000000' || emp;
  reset role;
  return v;
end $$;

select plan(70);

-- ---------------------------------------------------------------------------------------------
-- 1. Defaults and who is listed.
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(public.portal_directory('10000000-0000-0000-0000-000000000001') -> 'fields',
  '["position", "leader", "department", "office", "work_email"]'::jsonb, 'default fields: position, leader, area, office, work email');
select is((select jsonb_agg(p ->> 'firstName' order by p ->> 'firstName')
           from jsonb_array_elements(public.portal_directory('10000000-0000-0000-0000-000000000001') -> 'people') p),
  '["Beto", "Caro", "Eva", "Lea"]'::jsonb, 'only listed people of the organization (no upcoming, exited or other org)');
reset role;
select is(pg_temp.entry('e2') - 'id',
  jsonb_build_object('firstName', 'Beto', 'lastName', 'Full', 'position', 'Designer',
    'managerId', '50000000-0000-0000-0000-0000000000e6', 'managerName', 'Lea Lider', 'department', 'Engineering',
    'office', 'CABA, Argentina', 'modality', null, 'country', null, 'region', null, 'workEmail', 'beto@pd-one.com',
    'birthday', null, 'nationality', null, 'languages', null, 'whatsapp', null),
  'default entry: opted-in personal fields stay hidden until the company shows them');
select is(pg_temp.entry('e3') ->> 'managerName', null, 'a leader who is not listed (exited) is never shown');
select is(pg_temp.entry('e3') ->> 'office', null, 'remote people have no office');

-- ---------------------------------------------------------------------------------------------
-- 2. Every combination: company shows field F (on/off) x person opted in (on/off).
-- ---------------------------------------------------------------------------------------------
create temporary table combo_failures (field text, visible boolean, opted boolean, got text, want text) on commit drop;
do $$
declare
  f text;
  vis boolean;
  opt boolean;
  e jsonb;
  shown text[];
  want text[];
  keys constant jsonb := '{"position": ["position"], "leader": ["managerId", "managerName"], "department": ["department"],
    "office": ["office"], "modality": ["modality"], "region": ["country", "region"], "work_email": ["workEmail"],
    "birthday": ["birthday"], "nationality": ["nationality"], "languages": ["languages"], "whatsapp": ["whatsapp"]}';
  all_keys text[];
begin
  select array_agg(k order by k) into all_keys
  from jsonb_each(keys) j, jsonb_array_elements_text(j.value) k;
  foreach f in array private.directory_fields() loop
    foreach vis in array array[true, false] loop
      foreach opt in array array[true, false] loop
        reset role;
        insert into public.portal_directory_settings (organization_id, visible_fields)
        values ('10000000-0000-0000-0000-000000000001', case when vis then array[f] else '{}'::text[] end)
        on conflict (organization_id) do update set visible_fields = excluded.visible_fields;
        update public.employee_directory_profiles set show_birthday = opt, show_nationality = opt,
          show_languages = opt, show_whatsapp = opt
        where employee_id = '50000000-0000-0000-0000-0000000000e2';
        e := pg_temp.entry('e2');
        select coalesce(array_agg(k order by k), '{}') into shown
        from unnest(all_keys) k where e -> k is not null and jsonb_typeof(e -> k) <> 'null';
        if vis and (opt or not (f = any (private.directory_personal_fields()))) then
          select array_agg(k order by k) into want from jsonb_array_elements_text(keys -> f) k;
        else
          want := '{}';
        end if;
        if shown is distinct from want then
          insert into combo_failures values (f, vis, opt, shown::text, want::text);
        end if;
      end loop;
    end loop;
  end loop;
end $$;
reset role;
select is((select count(*)::int from combo_failures), 0,
  'every field x company setting x opt-in combination shows exactly what it should');
select is((select coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) from combo_failures c), '[]'::jsonb,
  'no combination failed (details)');

-- Values of the personal fields when both gates are open.
update public.portal_directory_settings set visible_fields = private.directory_fields()
where organization_id = '10000000-0000-0000-0000-000000000001';
update public.employee_directory_profiles set show_birthday = true, show_nationality = true, show_languages = true,
  show_whatsapp = true where employee_id = '50000000-0000-0000-0000-0000000000e2';
select is(pg_temp.entry('e2') ->> 'birthday', '07-15', 'birthday is day and month only, never the year');
select is(pg_temp.entry('e2') -> 'languages', '["es", "en"]'::jsonb, 'languages: native first, without repeats');
select is(pg_temp.entry('e2') ->> 'region', 'Ciudad Autónoma de Buenos Aires', 'region comes from the work location');
select is(pg_temp.entry('e2') ->> 'modality', 'hybrid', 'modality when the company shows it');
select ok(position('0000 0000' in pg_temp.entry('e2')::text) = 0, 'the personal phone of the record never appears');
select is(pg_temp.entry('e3') ->> 'whatsapp', null, 'whatsapp without the person''s opt-in stays hidden');
select is(pg_temp.entry('e3') ->> 'birthday', null, 'birthday without the person''s opt-in stays hidden');

-- ---------------------------------------------------------------------------------------------
-- 3. Permission denial and organization scoping of the portal RPCs.
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.portal_directory('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'a member without a portal account cannot read the directory');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.portal_directory('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'the owner of another organization cannot read the directory');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select throws_ok($$select public.portal_directory('10000000-0000-0000-0000-000000000002')$$, '42501', null,
  'a portal account cannot read another organization''s directory');
select throws_ok($$select public.portal_directory_profile('10000000-0000-0000-0000-000000000002')$$, '42501', null,
  'a portal account cannot read its profile in another organization');
select throws_ok($$select public.portal_save_directory_profile('10000000-0000-0000-0000-000000000002', '{"showBirthday": true}')$$,
  '42501', null, 'a portal account cannot save a profile in another organization');
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select throws_ok($$select public.portal_directory('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'an upcoming hire with a portal account does not see the directory yet');
select throws_ok($$select public.portal_calendar('10000000-0000-0000-0000-000000000001', '2026-07-01', '2026-07-31')$$,
  '42501', null, 'an upcoming hire with a portal account does not see who is out yet');
-- Preboarding: onboarding already started but the hire date is still ahead (the hire can still be
-- cancelled), so the person is neither listed nor a viewer.
reset role;
update public.employees set stage = 'onboarding' where id = '50000000-0000-0000-0000-0000000000e4';
select is(pg_temp.entry('e4'), null, 'an onboarding hire whose hire date is ahead is not listed');
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select throws_ok($$select public.portal_directory('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'an onboarding hire before the hire date does not see the directory yet');
select throws_ok($$select public.portal_calendar('10000000-0000-0000-0000-000000000001', '2026-07-01', '2026-07-31')$$,
  '42501', null, 'an onboarding hire before the hire date does not see who is out yet');
reset role;
update public.employees set hire_date = current_date where id = '50000000-0000-0000-0000-0000000000e4';
select is(pg_temp.entry('e4') ->> 'firstName', 'Nuevo', 'from the hire date the onboarding person is listed');
select pg_temp.login('00000000-0000-0000-0000-0000000000c4');
select lives_ok($$select public.portal_directory('10000000-0000-0000-0000-000000000001')$$,
  'from the hire date the onboarding person sees the directory');
reset role;
update public.employees set stage = 'upcoming_hire', hire_date = current_date + 30
where id = '50000000-0000-0000-0000-0000000000e4';
reset role;
update public.employees set stage = 'offboarding', exit_date = current_date where id = '50000000-0000-0000-0000-0000000000e6';
select is(pg_temp.entry('e6') ->> 'firstName', 'Lea', 'offboarding stays listed until the exit date');
reset role;
update public.employees set stage = 'offboarding', exit_date = current_date - 1 where id = '50000000-0000-0000-0000-0000000000e6';
select is(pg_temp.entry('e6'), null, 'offboarding after the exit date leaves the directory');
select is(pg_temp.entry('e2') ->> 'managerName', null, 'and stops showing as anyone''s leader');
reset role;
update public.employees set stage = 'active', exit_date = null where id = '50000000-0000-0000-0000-0000000000e6';
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');

select throws_ok($$select count(*) from public.employee_directory_profiles$$, '42501', null,
  'portal accounts never read the profiles table');
select throws_ok($$select count(*) from public.portal_directory_settings$$, '42501', null,
  'portal accounts never read the settings table');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select count(*) from public.employee_directory_profiles$$, '42501', null,
  'even owners read the profiles only through RPCs');

-- ---------------------------------------------------------------------------------------------
-- 4. Own profile (portal): opt-ins by the person only, audited with field names.
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(public.portal_directory_profile('10000000-0000-0000-0000-000000000001') ->> 'showBirthday', 'false',
  'opt-ins start off');
select is((public.portal_save_directory_profile('10000000-0000-0000-0000-000000000001',
  '{"showBirthday": true, "whatsapp": " +54 9 11 1234 5678 "}') -> 'entry') ->> 'birthday', '03-10',
  'the person opts in and sees their own entry as colleagues do');
select is(public.portal_directory_profile('10000000-0000-0000-0000-000000000001') ->> 'whatsapp', '+54 9 11 1234 5678',
  'whatsapp is stored trimmed');
select is(pg_temp.audits('directory_profile.updated'), 1, 'saving the profile is audited');
select is(pg_temp.meta('directory_profile.updated'),
  '{"fields": ["show_birthday", "whatsapp"]}'::jsonb, 'the audit carries field names, never values');
select lives_ok($$select public.portal_save_directory_profile('10000000-0000-0000-0000-000000000001', '{"showBirthday": true}')$$,
  'saving the same values works');
select is(pg_temp.audits('directory_profile.updated'), 1, 'an unchanged save is not audited');
select throws_ok($$select public.portal_save_directory_profile('10000000-0000-0000-0000-000000000001', '{"whatsapp": "call me"}')$$,
  '22023', null, 'an invalid whatsapp is rejected');
select throws_ok($$select public.portal_save_directory_profile('10000000-0000-0000-0000-000000000001', '{"nationality": "x"}')$$,
  '22023', null, 'only whatsapp and the opt-ins can be saved');
select throws_ok($$select public.portal_save_directory_profile('10000000-0000-0000-0000-000000000001', '{"showBirthday": "yes"}')$$,
  '22023', null, 'opt-ins are booleans');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.portal_save_directory_profile('10000000-0000-0000-0000-000000000001', '{"showBirthday": true}')$$,
  '42501', null, 'a member without a portal account cannot set opt-ins');

-- ---------------------------------------------------------------------------------------------
-- 5. HR contact (records): whatsapp only, never opt-ins.
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a2');
select is(public.get_employee_directory_contact('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3') ->> 'whatsapp', '+54 9 11 4444 0000', 'records view reads the contact');
select throws_ok($$select public.update_employee_directory_contact('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '+54 11 1111 1111')$$, '42501', null, 'records view cannot edit the contact');
select pg_temp.login('00000000-0000-0000-0000-0000000000a4');
select throws_ok($$select public.get_employee_directory_contact('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3')$$, '42501', null, 'without records access the contact is denied');
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select is(public.update_employee_directory_contact('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '+54 11 1111 1111') ->> 'whatsapp', '+54 11 1111 1111', 'records edit updates the whatsapp');
select is(pg_temp.audits('employee_directory.contact_updated'), 1, 'the HR contact edit is audited');
select is(public.get_employee_directory_contact('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3') ->> 'showWhatsapp', 'false', 'HR editing the number never opts the person in');
select throws_ok($$select public.update_employee_directory_contact('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000b1', '+54 11 1111 1111')$$, 'P0002', null, 'an employee of another org is not found');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.update_employee_directory_contact('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3', '+54 11 1111 1111')$$, '42501', null, 'another organization cannot edit the contact');
select throws_ok($$select public.get_employee_directory_contact('10000000-0000-0000-0000-000000000001',
  '50000000-0000-0000-0000-0000000000e3')$$, '42501', null, 'another organization cannot read the contact');

-- ---------------------------------------------------------------------------------------------
-- 6. Company settings (owner / admin).
-- ---------------------------------------------------------------------------------------------
select pg_temp.login('00000000-0000-0000-0000-0000000000a3');
select throws_ok($$select public.get_portal_directory_settings('10000000-0000-0000-0000-000000000001')$$, '42501', null,
  'members cannot read the directory settings');
select throws_ok($$select public.save_portal_directory_settings('10000000-0000-0000-0000-000000000001', '{"showAbsences": false}')$$,
  '42501', null, 'members cannot change the directory settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.save_portal_directory_settings('10000000-0000-0000-0000-000000000001', '{"showAbsences": false}')$$,
  '42501', null, 'another organization cannot change the directory settings');
select throws_ok($$select public.get_portal_directory_settings('10000000-0000-0000-0000-000000000001')$$,
  '42501', null, 'another organization cannot read the directory settings');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select is(public.save_portal_directory_settings('10000000-0000-0000-0000-000000000001',
  '{"visibleFields": ["work_email", "birthday", "position", "birthday"]}'),
  '{"visibleFields": ["position", "work_email", "birthday"], "showAbsences": true}'::jsonb,
  'the owner saves the fields (deduplicated, canonical order)');
select is(pg_temp.audits('portal_directory_settings.updated'), 1, 'changing the settings is audited');
select throws_ok($$select public.save_portal_directory_settings('10000000-0000-0000-0000-000000000001',
  '{"visibleFields": ["salary"]}')$$, '22023', null, 'unknown fields are rejected');

-- ---------------------------------------------------------------------------------------------
-- 7. Calendar: holidays, opted-in birthdays, absences as name + dates only.
-- ---------------------------------------------------------------------------------------------
reset role;
insert into public.absences (organization_id, employee_id, type_id, start_on, end_on, notes) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2',
   (select id from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' order by sort_order limit 1),
   current_date + 10, current_date + 14, 'private note');
insert into public.absences (organization_id, employee_id, type_id, start_on, end_on, cancelled_at) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e3',
   (select id from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' order by sort_order limit 1),
   current_date + 15, current_date + 16, now());
-- An old absence, outside the window the calendar shows.
insert into public.absences (organization_id, employee_id, type_id, start_on, end_on) values
  ('10000000-0000-0000-0000-000000000001', '50000000-0000-0000-0000-0000000000e2',
   (select id from public.absence_types where organization_id = '10000000-0000-0000-0000-000000000001' order by sort_order limit 1),
   current_date - 120, current_date - 118);
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(public.portal_calendar('10000000-0000-0000-0000-000000000001', current_date, current_date + 31) -> 'absences',
  jsonb_build_array(jsonb_build_object('employeeId', '50000000-0000-0000-0000-0000000000e2', 'firstName', 'Beto',
    'lastName', 'Full', 'startOn', current_date + 10, 'endOn', current_date + 14)),
  'absences: who and dates only (no type, notes or cancelled ones)');
select is(public.portal_calendar('10000000-0000-0000-0000-000000000001', current_date - 125, current_date - 100) -> 'absences',
  '[]'::jsonb, 'absences older than last month are never returned (no absence history)');
select is(public.portal_calendar('10000000-0000-0000-0000-000000000001', current_date, current_date + 31)
    - 'from' - 'to' - 'holidays' - 'birthdays' - 'absences' - 'showAbsences',
  jsonb_build_object('absencesFrom', (date_trunc('month', current_date) - interval '1 month')::date,
    'absencesTo', (date_trunc('month', current_date) + interval '13 months' - interval '1 day')::date),
  'the absence window runs from the first day of last month to the end of the month a year ahead');
select is(public.portal_calendar('10000000-0000-0000-0000-000000000001', '2026-07-01', '2026-07-31') -> 'birthdays',
  '[{"employeeId": "50000000-0000-0000-0000-0000000000e2", "firstName": "Beto", "lastName": "Full", "date": "2026-07-15"}]'::jsonb,
  'birthdays: only opted-in people when the company shows birthdays');
select is((select h ->> 'nameEs' from jsonb_array_elements(public.portal_calendar('10000000-0000-0000-0000-000000000001',
  '2026-05-01', '2026-05-31') -> 'holidays') h where h ->> 'date' = '2026-05-25'), 'Día de la Revolución de Mayo',
  'holidays of the viewer''s location, with their name');
select throws_ok($$select public.portal_calendar('10000000-0000-0000-0000-000000000001', '2026-01-01', '2026-12-31')$$,
  '22023', null, 'the calendar range is at most 93 days');
reset role;
update public.employee_directory_profiles set show_birthday = true where employee_id = '50000000-0000-0000-0000-0000000000e3';
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is((select b ->> 'date' from jsonb_array_elements(public.portal_calendar('10000000-0000-0000-0000-000000000001',
  '2026-02-01', '2026-03-31') -> 'birthdays') b where b ->> 'firstName' = 'Caro'), '2026-02-28',
  'a 29 February birthday is on the 28th in non-leap years');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select lives_ok($$select public.save_portal_directory_settings('10000000-0000-0000-0000-000000000001',
  '{"visibleFields": ["position"], "showAbsences": false}')$$, 'the owner hides birthdays and absences');
select pg_temp.login('00000000-0000-0000-0000-0000000000c1');
select is(public.portal_calendar('10000000-0000-0000-0000-000000000001', current_date, current_date + 31)
    - 'from' - 'to' - 'holidays' - 'absencesFrom' - 'absencesTo',
  '{"birthdays": [], "absences": [], "showAbsences": false}'::jsonb,
  'with birthdays and absences hidden, the calendar shows neither');
select pg_temp.login('00000000-0000-0000-0000-0000000000a1');
select throws_ok($$select public.portal_calendar('10000000-0000-0000-0000-000000000001', '2026-07-01', '2026-07-31')$$,
  '42501', null, 'the calendar needs a portal account');
select pg_temp.login('00000000-0000-0000-0000-0000000000b1');
select throws_ok($$select public.portal_calendar('10000000-0000-0000-0000-000000000001', '2026-07-01', '2026-07-31')$$,
  '42501', null, 'another organization cannot read the calendar');

select * from finish();
rollback;

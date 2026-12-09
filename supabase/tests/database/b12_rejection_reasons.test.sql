-- B12 decision (2): rejections carry a reason code from the company's list plus an optional
-- internal note; owners and admins configure the list; "other" always stays.
begin;
create extension if not exists pgtap with schema extensions;
select plan(13);

insert into public.organizations (id, name, slug) values ('10000000-0000-0000-0000-0000000c0101', 'Reasons', 'b12-reasons');
insert into auth.users (id, email, aud, role) values
  ('20000000-0000-0000-0000-0000000c0101', 'rr-owner@example.invalid', 'authenticated', 'authenticated'),
  ('20000000-0000-0000-0000-0000000c0102', 'rr-recruiter@example.invalid', 'authenticated', 'authenticated');
insert into public.memberships (id, organization_id, user_id, role) values
  ('30000000-0000-0000-0000-0000000c0101', '10000000-0000-0000-0000-0000000c0101', '20000000-0000-0000-0000-0000000c0101', 'owner'),
  ('30000000-0000-0000-0000-0000000c0102', '10000000-0000-0000-0000-0000000c0101', '20000000-0000-0000-0000-0000000c0102', 'member');
insert into public.module_permissions (membership_id, module, access) values
  ('30000000-0000-0000-0000-0000000c0102', 'recruiting', 'edit')
on conflict (membership_id, module) do update set access = excluded.access;
insert into private.recruiting_settings (organization_id, enabled) values ('10000000-0000-0000-0000-0000000c0101', true);
insert into public.recruiting_jobs (id, organization_id, title, status) values
  ('40000000-0000-0000-0000-0000000c0101', '10000000-0000-0000-0000-0000000c0101', 'Role', 'open');
insert into public.recruiting_job_team (organization_id, job_id, user_id, role, access) values
  ('10000000-0000-0000-0000-0000000c0101', '40000000-0000-0000-0000-0000000c0101', '20000000-0000-0000-0000-0000000c0102', 'recruiter', 'edit');
insert into public.recruiting_stages (id, organization_id, job_id, name, type, position) values
  ('50000000-0000-0000-0000-0000000c0101', '10000000-0000-0000-0000-0000000c0101', '40000000-0000-0000-0000-0000000c0101', 'Applied', 'applied', 0),
  ('50000000-0000-0000-0000-0000000c0102', '10000000-0000-0000-0000-0000000c0101', '40000000-0000-0000-0000-0000000c0101', 'Rejected', 'rejected', 1);

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0102","role":"authenticated"}';
set local role authenticated;
do $$ begin
  perform set_config('test.app', (public.recruiting_add_application('10000000-0000-0000-0000-0000000c0101',
    '40000000-0000-0000-0000-0000000c0101', gen_random_uuid(), 'Ana', 'Uno')).id::text, true);
  perform set_config('test.app2', (public.recruiting_add_application('10000000-0000-0000-0000-0000000c0101',
    '40000000-0000-0000-0000-0000000c0101', gen_random_uuid(), 'Beto', 'Dos')).id::text, true);
end $$;

select is((select array_agg(code order by position) from public.recruiting_rejection_reasons_for('10000000-0000-0000-0000-0000000c0101')),
  array['profile_mismatch', 'insufficient_experience', 'salary_out_of_range', 'withdrew', 'no_show', 'position_filled', 'other'],
  'the built-in list applies until the company saves its own');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000c0101',
  '40000000-0000-0000-0000-0000000c0101', current_setting('test.app')::uuid, 1, 'reject',
  '50000000-0000-0000-0000-0000000c0102', null, 'Sin código')$$, '22023', 'invalid', 'a rejection needs a code');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000c0101',
  '40000000-0000-0000-0000-0000000c0101', current_setting('test.app')::uuid, 1, 'reject',
  '50000000-0000-0000-0000-0000000c0102', 'made_up')$$, '22023', 'invalid', 'the code must be on the list');
select is((public.recruiting_transition_application('10000000-0000-0000-0000-0000000c0101',
  '40000000-0000-0000-0000-0000000c0101', current_setting('test.app')::uuid, 1, 'reject',
  '50000000-0000-0000-0000-0000000c0102', 'no_show')).status::text, 'rejected', 'the note is optional');
select is((select reason_code from public.recruiting_application_history
  where application_id = current_setting('test.app')::uuid and application_version = 2), 'no_show',
  'the code is kept in the history');
select throws_ok($$select public.recruiting_save_rejection_reasons('10000000-0000-0000-0000-0000000c0101',
  '[{"code":"other","active":true}]')$$, '42501', 'forbidden', 'a recruiter cannot change the list');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0101","role":"authenticated"}';
set local role authenticated;
select throws_ok($$select public.recruiting_save_rejection_reasons('10000000-0000-0000-0000-0000000c0101',
  '[{"code":"no_show","active":true}]')$$, '22023', 'invalid', '"other" cannot be removed');
select throws_ok($$select public.recruiting_save_rejection_reasons('10000000-0000-0000-0000-0000000c0101',
  '[{"code":"other","active":false}]')$$, '22023', 'invalid', '"other" cannot be deactivated');
select throws_ok($$select public.recruiting_save_rejection_reasons('10000000-0000-0000-0000-0000000c0101',
  '[{"code":"culture","active":true},{"code":"other","active":true}]')$$, '22023', 'invalid',
  'a company code needs a label');
select lives_ok($$select public.recruiting_save_rejection_reasons('10000000-0000-0000-0000-0000000c0101',
  '[{"code":"no_show","active":false},{"code":"visa","label":"Sin permiso de trabajo","active":true},{"code":"other","active":true}]')$$,
  'an owner saves its own list');
reset role;

set local request.jwt.claims = '{"sub":"20000000-0000-0000-0000-0000000c0102","role":"authenticated"}';
set local role authenticated;
select is((select array_agg(code || ':' || active order by position) from public.recruiting_rejection_reasons_for('10000000-0000-0000-0000-0000000c0101')),
  array['no_show:false', 'visa:true', 'other:true'], 'the company list replaces the built-in one');
select throws_ok($$select public.recruiting_transition_application('10000000-0000-0000-0000-0000000c0101',
  '40000000-0000-0000-0000-0000000c0101', current_setting('test.app2')::uuid, 1, 'reject',
  '50000000-0000-0000-0000-0000000c0102', 'no_show')$$, '22023', 'invalid', 'an inactive code is refused');
select is((public.recruiting_transition_application('10000000-0000-0000-0000-0000000c0101',
  '40000000-0000-0000-0000-0000000c0101', current_setting('test.app2')::uuid, 1, 'reject',
  '50000000-0000-0000-0000-0000000c0102', 'visa', 'Pidió patrocinio')).status::text, 'rejected',
  'a company code with a note is accepted');
reset role;

select * from finish();
rollback;

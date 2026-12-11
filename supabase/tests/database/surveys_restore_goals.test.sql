-- OPS-06: an archived copy of a HUMA template is restored as it was (not edited in the dark, not
-- overwritten by the catalog text) when the catalog entry is used again; restore_survey_template. OPS-12: every Analytics goal and the cost
-- per exit in analytics_goals (set_analytics_goals with a jsonb of goals; the old two-goal overload
-- kept for one release). Permissions and audit.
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

create or replace function pg_temp.as_anon() returns void language plpgsql as $$
begin
  reset role;
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  set local role anon;
end $$;

create or replace function pg_temp.audits(act text) returns int language sql security definer as $$
  select count(*)::int from public.audit_log
  where organization_id in ('10000000-0000-4000-8000-0000000c0601', '10000000-0000-4000-8000-0000000c0602')
    and action = act;
$$;

-- Metadata value of the (single) audit row of an action, read past RLS.
create or replace function pg_temp.audit_meta(act text, k text) returns text language sql security definer as $$
  select metadata ->> k from public.audit_log
  where organization_id = '10000000-0000-4000-8000-0000000c0601' and action = act;
$$;

create or replace function pg_temp.qs() returns jsonb language sql as $$
  select '[{"id": "q1", "type": "scale", "text": "Q1", "dimension": "engagement", "required": true}]'::jsonb;
$$;

create or replace function pg_temp.goals(fav int, enps int, turnover int, early int, onb int, cost int)
returns jsonb language sql as $$
  select jsonb_build_object('favorability', fav, 'enps', enps, 'turnover', turnover, 'earlyExit', early,
    'onboarding', onb, 'costPerExit', cost);
$$;

-- Users: e1 surveys:edit, v1 surveys:view, ae analytics:edit, av analytics:view, o2 owner org2.
insert into auth.users (id, email, aud, role) values
  ('00000000-0000-4000-8000-0000000c06e1', 'svedit-' || current_setting('test.run') || '@ops06.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000c06f1', 'svview-' || current_setting('test.run') || '@ops06.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000c06a1', 'anedit-' || current_setting('test.run') || '@ops06.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000c06a2', 'anview-' || current_setting('test.run') || '@ops06.com', 'authenticated', 'authenticated'),
  ('00000000-0000-4000-8000-0000000c06b1', 'owner2-' || current_setting('test.run') || '@ops06-two.com', 'authenticated', 'authenticated');

insert into public.organizations (id, name, slug) values
  ('10000000-0000-4000-8000-0000000c0601', 'Ops One', 'ops06-one-' || current_setting('test.run')),
  ('10000000-0000-4000-8000-0000000c0602', 'Ops Two', 'ops06-two-' || current_setting('test.run'));

insert into public.memberships (id, organization_id, user_id, role) values
  ('20000000-0000-4000-8000-0000000c06e1', '10000000-0000-4000-8000-0000000c0601', '00000000-0000-4000-8000-0000000c06e1', 'member'),
  ('20000000-0000-4000-8000-0000000c06f1', '10000000-0000-4000-8000-0000000c0601', '00000000-0000-4000-8000-0000000c06f1', 'member'),
  ('20000000-0000-4000-8000-0000000c06a1', '10000000-0000-4000-8000-0000000c0601', '00000000-0000-4000-8000-0000000c06a1', 'member'),
  ('20000000-0000-4000-8000-0000000c06a2', '10000000-0000-4000-8000-0000000c0601', '00000000-0000-4000-8000-0000000c06a2', 'member'),
  ('20000000-0000-4000-8000-0000000c06b1', '10000000-0000-4000-8000-0000000c0602', '00000000-0000-4000-8000-0000000c06b1', 'owner');

insert into public.module_permissions (membership_id, module, access) values
  ('20000000-0000-4000-8000-0000000c06e1', 'surveys', 'edit'),
  ('20000000-0000-4000-8000-0000000c06f1', 'surveys', 'view'),
  ('20000000-0000-4000-8000-0000000c06a1', 'analytics', 'edit'),
  ('20000000-0000-4000-8000-0000000c06a2', 'analytics', 'view');

select plan(40);

-- ---------------------------------------------------------------- OPS-06: catalog copy restore
select pg_temp.login('00000000-0000-4000-8000-0000000c06e1');
select set_config('test.copy', public.upsert_survey_template('10000000-0000-4000-8000-0000000c0601', null,
  jsonb_build_object('name', 'Pulso', 'categoryKey', 'pulse', 'questions', pg_temp.qs(), 'humaKey', 'pulse-semanal'))::text, true);
select is(pg_temp.audits('survey_template.created'), 1, 'the first copy of a HUMA template is created and audited');
select public.upsert_survey_template('10000000-0000-4000-8000-0000000c0601', current_setting('test.copy')::uuid,
  jsonb_build_object('name', 'Pulso editado', 'categoryKey', 'pulse', 'questions',
    jsonb_set(pg_temp.qs(), '{0,text}', '"Pregunta propia"')));
select lives_ok($$select public.archive_survey_template('10000000-0000-4000-8000-0000000c0601', current_setting('test.copy')::uuid)$$,
  'the copy is archived');
select is(public.upsert_survey_template('10000000-0000-4000-8000-0000000c0601', null,
  jsonb_build_object('name', 'Pulso del catálogo', 'categoryKey', 'pulse', 'questions', pg_temp.qs(), 'humaKey', 'pulse-semanal')),
  current_setting('test.copy')::uuid, 'using the catalog entry again returns the same copy');
select is((select archived_at from public.survey_templates where id = current_setting('test.copy')::uuid), null,
  'and restores it instead of handing back an archived row');
select is((select name || ':' || (questions -> 0 ->> 'text') from public.survey_templates
  where id = current_setting('test.copy')::uuid), 'Pulso editado:Pregunta propia',
  'keeping the company''s own name and questions (the catalog text never overwrites them)');
select is(pg_temp.audits('survey_template.restored'), 1, 'the restore is audited');
select is(pg_temp.audit_meta('survey_template.restored', 'via'), 'catalog', 'with where it came from');
select is(public.upsert_survey_template('10000000-0000-4000-8000-0000000c0601', current_setting('test.copy')::uuid,
  jsonb_build_object('name', 'Pulso visible', 'categoryKey', 'pulse', 'questions', pg_temp.qs())),
  current_setting('test.copy')::uuid, 'the next edit saves into the restored copy');
select is((select name || ':' || (archived_at is null)::text from public.survey_templates
  where id = current_setting('test.copy')::uuid), 'Pulso visible:true', 'which stays visible');
select is(public.upsert_survey_template('10000000-0000-4000-8000-0000000c0601', null,
  jsonb_build_object('name', 'Otra vez', 'categoryKey', 'pulse', 'questions', pg_temp.qs(), 'humaKey', 'pulse-semanal')),
  current_setting('test.copy')::uuid, 'an active copy is returned as is');
select is((select name from public.survey_templates where id = current_setting('test.copy')::uuid), 'Pulso visible',
  'without overwriting it');
select is(pg_temp.audits('survey_template.restored'), 1, 'nor auditing a restore');

-- Lifecycle copies stay archived: archiving them is how a company keeps its own version out.
select pg_temp.logout();
insert into public.survey_templates (organization_id, source, huma_key, category_key, name, questions, archived_at)
values ('10000000-0000-4000-8000-0000000c0601', 'huma', 'lifecycle-exit', 'lifecycle', 'Salida', pg_temp.qs(), now());
select set_config('test.life', (select id::text from public.survey_templates
  where organization_id = '10000000-0000-4000-8000-0000000c0601' and huma_key = 'lifecycle-exit'), true);
select pg_temp.login('00000000-0000-4000-8000-0000000c06e1');
select is(public.upsert_survey_template('10000000-0000-4000-8000-0000000c0601', null,
  jsonb_build_object('name', 'Salida', 'categoryKey', 'lifecycle', 'questions', pg_temp.qs(), 'humaKey', 'lifecycle-exit')),
  current_setting('test.life')::uuid, 'copying an archived lifecycle template returns its id');
select isnt((select archived_at from public.survey_templates where id = current_setting('test.life')::uuid), null,
  'but leaves it archived');

-- restore_survey_template: surveys:edit of the same organization only.
select pg_temp.login('00000000-0000-4000-8000-0000000c06f1');
select throws_ok($$select public.restore_survey_template('10000000-0000-4000-8000-0000000c0601', current_setting('test.life')::uuid)$$,
  '42501', null, 'surveys:view cannot restore a template');
select pg_temp.login('00000000-0000-4000-8000-0000000c06b1');
select throws_ok($$select public.restore_survey_template('10000000-0000-4000-8000-0000000c0601', current_setting('test.life')::uuid)$$,
  '42501', null, 'the owner of another organization cannot restore it');
select throws_ok($$select public.restore_survey_template('10000000-0000-4000-8000-0000000c0602', current_setting('test.life')::uuid)$$,
  'P0002', null, 'nor reach it from its own organization');
select pg_temp.as_anon();
select throws_ok($$select public.restore_survey_template('10000000-0000-4000-8000-0000000c0601', current_setting('test.life')::uuid)$$,
  '42501', null, 'anon cannot call it');
select pg_temp.login('00000000-0000-4000-8000-0000000c06e1');
select lives_ok($$select public.restore_survey_template('10000000-0000-4000-8000-0000000c0601', current_setting('test.life')::uuid)$$,
  'surveys:edit restores an archived template');
select is((select archived_at from public.survey_templates where id = current_setting('test.life')::uuid), null,
  'which is active again');
select lives_ok($$select public.restore_survey_template('10000000-0000-4000-8000-0000000c0601', current_setting('test.life')::uuid)$$,
  'restoring an active template is a no-op');
select pg_temp.logout();
select is(pg_temp.audits('survey_template.restored'), 2, 'only the real restore is audited');

-- ---------------------------------------------------------------- OPS-12: every goal
insert into public.analytics_goals (organization_id) values ('10000000-0000-4000-8000-0000000c0602');
select is((select array[turnover_target, early_exit_target, onboarding_target, cost_per_exit]::int[]
  from public.analytics_goals where organization_id = '10000000-0000-4000-8000-0000000c0602'),
  array[12, 25, 90, 6000], 'a row without them keeps the suggested values used until now');

select pg_temp.login('00000000-0000-4000-8000-0000000c06a2');
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601', pg_temp.goals(75, 25, 10, 20, 95, 8000))$$,
  '42501', null, 'analytics:view cannot set goals');
select pg_temp.login('00000000-0000-4000-8000-0000000c06e1');
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601', pg_temp.goals(75, 25, 10, 20, 95, 8000))$$,
  '42501', null, 'surveys:edit cannot set goals');
select pg_temp.as_anon();
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601', pg_temp.goals(75, 25, 10, 20, 95, 8000))$$,
  '42501', null, 'anon cannot call it');

select pg_temp.login('00000000-0000-4000-8000-0000000c06a1');
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601',
  pg_temp.goals(75, 25, 10, 20, 95, 8000) - 'costPerExit')$$, '22023', null, 'every goal is required');
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601',
  pg_temp.goals(75, 25, 10, 20, 95, 8000) || '{"extra": 1}')$$, '22023', null, 'unknown keys are rejected');
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601',
  pg_temp.goals(75, 25, 10, 20, 95, 8000) || '{"turnover": 12.5}')$$, '22023', null, 'goals are whole numbers');
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601',
  pg_temp.goals(75, 25, 10, 20, 95, 8000) || '{"onboarding": "90"}')$$, '22023', null, 'and numbers, not strings');
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601', pg_temp.goals(75, 25, 101, 20, 95, 8000))$$,
  '22023', null, 'turnover above 100% is rejected');
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601', pg_temp.goals(75, 25, 10, 20, 95, -1))$$,
  '22023', null, 'a negative cost per exit is rejected');
select lives_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601', pg_temp.goals(75, -5, 10, 20, 95, 8000))$$,
  'analytics:edit sets every goal');
select pg_temp.logout();
select is((select array[favorability_target, enps_target, turnover_target, early_exit_target, onboarding_target, cost_per_exit]::int[]
  from public.analytics_goals where organization_id = '10000000-0000-4000-8000-0000000c0601'),
  array[75, -5, 10, 20, 95, 8000], 'every goal and the cost per exit are stored');
select is(pg_temp.audit_meta('analytics_goals.updated', 'costPerExit'), '8000', 'and audited with the new values');

-- The old (uuid, integer, integer, inet) overload stays for one release (worker deployed after
-- the migrations): it still checks access, audits, and keeps the other four goals.
select pg_temp.login('00000000-0000-4000-8000-0000000c06a2');
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601', 60, 0)$$,
  '42501', null, 'the old signature still denies analytics:view');
select pg_temp.as_anon();
select throws_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601', 60, 0)$$,
  '42501', null, 'and anon');
select pg_temp.login('00000000-0000-4000-8000-0000000c06a1');
select lives_ok($$select public.set_analytics_goals('10000000-0000-4000-8000-0000000c0601', 60, 0)$$,
  'the old signature still saves favorability and eNPS');
select pg_temp.logout();
select is((select array[favorability_target, enps_target, turnover_target, early_exit_target, onboarding_target, cost_per_exit]::int[]
  from public.analytics_goals where organization_id = '10000000-0000-4000-8000-0000000c0601'),
  array[60, 0, 10, 20, 95, 8000], 'without touching the other four goals');
select is((select count(*)::int from public.audit_log
  where organization_id = '10000000-0000-4000-8000-0000000c0601' and action = 'analytics_goals.updated'
    and metadata ->> 'favorability' = '60'), 1, 'and is audited');

select * from finish();
rollback;

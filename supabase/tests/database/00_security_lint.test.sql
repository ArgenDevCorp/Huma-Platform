-- Database security lint (B11 T2).
--
-- Generic checks over the Postgres catalog that catch pattern mistakes in any block, present or
-- future. Every later block inherits this file: adding an exception requires a justification
-- here and in the PR description.
--
-- Does not depend on an empty database: the dynamic probe creates its own users and orgs with
-- random ids and everything runs inside begin / rollback.
begin;

create extension if not exists pgtap with schema extensions;

-- ---------------------------------------------------------------------------------------------
-- Exception lists (keep them short and justified).
-- ---------------------------------------------------------------------------------------------

-- Checks 2 and 3: direct writes by `authenticated` / `anon` on public tables.
-- The auth/tenancy tables of 20261204000100_auth_tenancy.sql still use RLS write policies with
-- column grants (admin screens, profile edit, invitations). They move to security definer RPCs
-- in B9; this list must be empty when B9 ends.
create temporary table sec_write_exceptions (relname text, privilege text) on commit drop;
insert into sec_write_exceptions values
  ('organizations', 'UPDATE'),
  ('profiles', 'UPDATE'),
  ('memberships', 'UPDATE'),
  ('memberships', 'DELETE'),
  ('module_permissions', 'INSERT'),
  ('module_permissions', 'UPDATE'),
  ('module_permissions', 'DELETE'),
  ('invitations', 'INSERT'),
  ('invitations', 'UPDATE'),
  ('invitations', 'DELETE');

-- Check 5: public functions that `anon` / PUBLIC may execute. Empty: the preboarding_* functions
-- are called by the server with the secret key (service_role) after it hashes the token; that is
-- asserted separately below.
create temporary table sec_anon_exec_exceptions (proname text) on commit drop;

-- Check 6: public functions with a p_org parameter that do not call can_access / has_role /
-- require_access directly. Only create_org_keys (B10): it is executable by service_role alone
-- (asserted in 26_encryption.test.sql), called by the server after its own permission check.
create temporary table sec_porg_exceptions (proname text) on commit drop;
insert into sec_porg_exceptions values ('create_org_keys');
-- B10 B3: encryption maintenance RPCs, service_role only (asserted in 27_encryption_maintenance.test.sql).
insert into sec_porg_exceptions values ('reseal_sensitive_row'), ('reseal_draft'), ('rotate_org_key'),
  ('rewrap_org_key'), ('delete_retired_org_key');
-- B19: service_role only (asserted in b19_compensation.test.sql).
insert into sec_porg_exceptions values ('reseal_compensation_row');
-- B19 security fixes: the Worker inserts salary amounts with the secret key after the user's
-- JWT passes authorize_compensation_write; the RPC re-checks the explicit actor with
-- private.actor_can_access. service_role only (asserted in b19_compensation.test.sql).
insert into sec_porg_exceptions values ('record_compensation');
-- B15 security fixes: the Worker reserves a payslip upload with the secret key after its own
-- permission check; service_role only (asserted in b15_security_fixes.test.sql).
insert into sec_porg_exceptions values ('payslip_reserve_upload');
-- HUMA platform admins (not company members): private.require_platform_admin gates it; the
-- dynamic probe below still calls it as another company's owner and expects 42501
-- (asserted in platform_admin_recruiting.test.sql).
insert into sec_porg_exceptions values ('platform_set_recruiting_enabled');

-- Check 7: argument overrides for the dynamic cross-org probe. By default every argument other
-- than p_org is null. Functions that validate an argument before checking permissions get one
-- case per value they branch on, so the permission check of every branch is exercised.
create temporary table sec_probe_cases (proname text, overrides jsonb) on commit drop;
insert into sec_probe_cases values
  ('authorize_file_download', '{"p_kind": "''employee_file''::text"}'),
  ('authorize_file_download', '{"p_kind": "''document_recipient''::text"}'),
  ('save_employee_checklist', '{"p_kind": "''onboarding''::public.checklist_kind"}'),
  ('save_employee_checklist', '{"p_kind": "''offboarding''::public.checklist_kind"}');

-- Check 7: write RPCs with p_org that cannot be probed generically (covered by hand in their own
-- test file; name the file in the comment). Empty today.
create temporary table sec_probe_manual (proname text) on commit drop;

grant select on sec_probe_cases, sec_probe_manual to authenticated;

select plan(11);

-- 1. RLS enabled and forced on every public table.
select is(
  (select coalesce(array_agg(c.relname::text order by c.relname), '{}')
   from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind in ('r', 'p')
     and not (c.relrowsecurity and c.relforcerowsecurity)),
  '{}'::text[], 'check 1: every public table has RLS enabled and forced');

-- 2. No insert/update/delete/all policies for authenticated, anon or PUBLIC (outside the list).
select is(
  (select coalesce(array_agg(p.tablename || '.' || p.policyname || ' (' || p.cmd || ')' order by 1), '{}')
   from pg_policies p
   where p.schemaname = 'public' and p.cmd <> 'SELECT'
     and p.roles && array['authenticated', 'anon', 'public']::name[]
     and (p.cmd = 'ALL' or not exists (
       select 1 from sec_write_exceptions e where e.relname = p.tablename and e.privilege = p.cmd))),
  '{}'::text[], 'check 2: no write policies for authenticated/anon in public (outside the exception list)');

-- 3. No insert/update/delete/truncate privileges (table or column level, direct or through
-- PUBLIC) for authenticated or anon on public tables and views (outside the list).
select is(
  (select coalesce(array_agg(x.who || ':' || x.relname || '.' || x.privilege order by 1), '{}')
   from (
     select r.rolname::text as who, c.relname::text as relname, pr.privilege
     from pg_class c
     join pg_namespace n on n.oid = c.relnamespace
     cross join (values ('anon'), ('authenticated')) r(rolname)
     cross join (values ('INSERT'), ('UPDATE'), ('DELETE'), ('TRUNCATE')) pr(privilege)
     where n.nspname = 'public' and c.relkind in ('r', 'p', 'v', 'm', 'f')
       and case
             when pr.privilege in ('INSERT', 'UPDATE') then has_any_column_privilege(r.rolname, c.oid, pr.privilege)
             else has_table_privilege(r.rolname, c.oid, pr.privilege)
           end
       and (r.rolname = 'anon' or pr.privilege = 'TRUNCATE' or not exists (
         select 1 from sec_write_exceptions e where e.relname = c.relname and e.privilege = pr.privilege))
   ) x),
  '{}'::text[], 'check 3: authenticated/anon have no write privileges on public relations (outside the exception list)');

-- 4. Every security definer function in public or private pins an empty search_path.
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by 1), '{}')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname in ('public', 'private') and p.prosecdef
     and not coalesce(p.proconfig @> array['search_path=""'], false)),
  '{}'::text[], 'check 4: security definer functions set search_path = ''''');

-- 5. anon / PUBLIC cannot execute public functions (outside the list).
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by 1), '{}')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public'
     and (has_function_privilege('anon', p.oid, 'execute')
          or exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
                     where a.grantee = 0 and a.privilege_type = 'EXECUTE'))
     and not exists (select 1 from sec_anon_exec_exceptions e where e.proname = p.proname)),
  '{}'::text[], 'check 5: anon/PUBLIC cannot execute public functions (outside the exception list)');

-- 5b. The public preboarding functions run only with the secret key (service_role).
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by 1), '{}')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'preboarding\_%'
     and (has_function_privilege('anon', p.oid, 'execute')
          or has_function_privilege('authenticated', p.oid, 'execute'))),
  '{}'::text[], 'check 5b: preboarding_* functions are not executable by anon or authenticated');

select ok(
  (select count(*) > 0 from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and p.proname like 'preboarding\_%'
     and has_function_privilege('service_role', p.oid, 'execute')),
  'check 5b: preboarding_* functions exist and service_role can execute them');

-- 6. Every public function with p_org calls a permission helper (outside the list). B14: the
-- portal RPCs authorize with private.current_employee (employee account bound to auth.uid()),
-- which counts as a permission helper; check 7 still probes them.
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by 1), '{}')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and 'p_org' = any(p.proargnames)
     and p.prosrc !~ 'private\.(can_access|has_role|require_access|current_employee)\s*\('
     and not exists (select 1 from sec_porg_exceptions e where e.proname = p.proname)),
  '{}'::text[], 'check 6: public functions with p_org call can_access/has_role/require_access');

-- 7. Dynamic probe: every public function with p_org that authenticated can execute, called by
-- the owner of another organization, must fail with 42501.
select set_config('test.prober', gen_random_uuid()::text, true),
       set_config('test.victim', gen_random_uuid()::text, true),
       set_config('test.attacker', gen_random_uuid()::text, true);
insert into auth.users (id, email, aud, role) values
  (current_setting('test.prober')::uuid, 'seclint-' || current_setting('test.prober') || '@test.local',
   'authenticated', 'authenticated');
insert into public.organizations (id, name, slug) values
  (current_setting('test.victim')::uuid, 'Seclint Victim', 'seclint-v-' || current_setting('test.victim')),
  (current_setting('test.attacker')::uuid, 'Seclint Attacker', 'seclint-a-' || current_setting('test.attacker'));
insert into public.memberships (organization_id, user_id, role) values
  (current_setting('test.attacker')::uuid, current_setting('test.prober')::uuid, 'owner');

create temporary table sec_probe_results (proname text, sig text, overrides jsonb, sqlstate text, message text) on commit drop;
grant insert, select on sec_probe_results to authenticated;
select set_config('request.jwt.claims', json_build_object('sub', current_setting('test.prober'), 'role', 'authenticated')::text, true);
set local role authenticated;

do $$
declare
  r record;
  c record;
  v_args text;
  v_state text;
  v_msg text;
begin
  for r in
    select p.oid, p.proname, p.oid::regprocedure::text as sig, p.proargnames, p.proargtypes::oid[] as t, p.pronargs
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and 'p_org' = any(p.proargnames)
      and has_function_privilege('authenticated', p.oid, 'execute')
      and not exists (select 1 from sec_probe_manual m where m.proname = p.proname)
    order by p.proname
  loop
    for c in
      select o.overrides from sec_probe_cases o where o.proname = r.proname
      union all
      select '{}'::jsonb where not exists (select 1 from sec_probe_cases o where o.proname = r.proname)
    loop
      select string_agg(
               case
                 when r.proargnames[i] = 'p_org' then quote_literal(current_setting('test.victim')) || '::uuid'
                 when c.overrides ? r.proargnames[i] then c.overrides ->> r.proargnames[i]
                 else 'null::' || format_type(r.t[i - 1], null)
               end, ', ' order by i)
        into v_args
      from generate_series(1, r.pronargs) i;
      begin
        execute format('select public.%I(%s)', r.proname, v_args);
        v_state := 'no error';
        v_msg := null;
      exception when others then
        get stacked diagnostics v_state = returned_sqlstate, v_msg = message_text;
      end;
      insert into sec_probe_results values (r.proname, r.sig, c.overrides, v_state, v_msg);
    end loop;
  end loop;
end $$;

reset role;

select is(
  (select coalesce(array_agg(sig || ' ' || overrides::text || ' -> ' || sqlstate || coalesce(' ' || message, '') order by 1), '{}')
   from sec_probe_results where sqlstate <> '42501'),
  '{}'::text[], 'check 7: every p_org RPC called by the owner of another org fails with 42501');

-- Coverage: every executable p_org function was probed (or is listed as manual), and the
-- probe actually ran.
select is(
  (select coalesce(array_agg(p.oid::regprocedure::text order by 1), '{}')
   from pg_proc p join pg_namespace n on n.oid = p.pronamespace
   where n.nspname = 'public' and 'p_org' = any(p.proargnames)
     and has_function_privilege('authenticated', p.oid, 'execute')
     and not exists (select 1 from sec_probe_results r where r.sig = p.oid::regprocedure::text)
     and not exists (select 1 from sec_probe_manual m where m.proname = p.proname)),
  '{}'::text[], 'check 7: every executable p_org function was probed');

select ok((select count(*) >= 20 from sec_probe_results), 'check 7: the probe ran over the write RPCs');

select * from finish();
rollback;

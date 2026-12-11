-- OPS-12: every Analytics goal and the cost per exit are stored per organization, not only the
-- climate ones. The defaults are the values the app used until now (DEFAULT_GOALS in
-- src/lib/analytics-model.ts), so an organization without a row (or with an old row) sees the same
-- numbers as before.
--
-- set_analytics_goals now takes every goal as one jsonb object (all keys required). The old
-- (uuid, integer, integer, inet) overload stays for one release: deploy.yml pushes migrations
-- before the worker, so the running worker (or a worker-only rollback) still calls it with
-- p_favorability/p_enps. Its body (20261218000100_surveys.sql) only touches those two columns, so
-- the other four keep their stored values or the defaults; same require_access and audit. Drop it
-- in a later migration once the worker that calls the jsonb version is live.

alter table public.analytics_goals
  add column turnover_target smallint not null default 12 check (turnover_target between 0 and 100),
  add column early_exit_target smallint not null default 25 check (early_exit_target between 0 and 100),
  add column onboarding_target smallint not null default 90 check (onboarding_target between 0 and 100),
  add column cost_per_exit integer not null default 6000 check (cost_per_exit between 0 and 10000000);

-- p_goals: {favorability, enps, turnover, earlyExit, onboarding, costPerExit}, integers only.
create function public.set_analytics_goals(p_org uuid, p_goals jsonb, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_keys constant text[] := array['favorability', 'enps', 'turnover', 'earlyExit', 'onboarding', 'costPerExit'];
  v_fav integer;
  v_enps integer;
  v_turnover integer;
  v_early integer;
  v_onb integer;
  v_cost integer;
begin
  perform private.require_access(p_org, array['analytics']::public.app_module[], 'edit');
  if p_goals is null or jsonb_typeof(p_goals) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_goals) k where k <> all (v_keys))
     or exists (select 1 from unnest(v_keys) k
                where jsonb_typeof(p_goals -> k) is distinct from 'number'
                   or (p_goals ->> k) !~ '^-?[0-9]{1,8}$') then
    raise exception 'invalid goals' using errcode = '22023';
  end if;
  v_fav := (p_goals ->> 'favorability')::integer;
  v_enps := (p_goals ->> 'enps')::integer;
  v_turnover := (p_goals ->> 'turnover')::integer;
  v_early := (p_goals ->> 'earlyExit')::integer;
  v_onb := (p_goals ->> 'onboarding')::integer;
  v_cost := (p_goals ->> 'costPerExit')::integer;
  if v_fav not between 0 and 100 or v_enps not between -100 and 100
     or v_turnover not between 0 and 100 or v_early not between 0 and 100
     or v_onb not between 0 and 100 or v_cost not between 0 and 10000000 then
    raise exception 'invalid goals' using errcode = '22023';
  end if;
  insert into public.analytics_goals (organization_id, favorability_target, enps_target, turnover_target,
    early_exit_target, onboarding_target, cost_per_exit, updated_by, updated_at)
  values (p_org, v_fav, v_enps, v_turnover, v_early, v_onb, v_cost, (select auth.uid()), now())
  on conflict (organization_id) do update
    set favorability_target = excluded.favorability_target, enps_target = excluded.enps_target,
        turnover_target = excluded.turnover_target, early_exit_target = excluded.early_exit_target,
        onboarding_target = excluded.onboarding_target, cost_per_exit = excluded.cost_per_exit,
        updated_by = excluded.updated_by, updated_at = excluded.updated_at;
  perform private.write_audit(p_org, 'analytics_goals.updated', 'organization', p_org::text,
    jsonb_build_object('favorability', v_fav, 'enps', v_enps, 'turnover', v_turnover,
      'earlyExit', v_early, 'onboarding', v_onb, 'costPerExit', v_cost), p_ip);
end;
$$;

revoke all on function public.set_analytics_goals(uuid, jsonb, inet) from public, anon, service_role;
grant execute on function public.set_analytics_goals(uuid, jsonb, inet) to authenticated;

-- B19 decision 9 (Ley 26.743, art. 9): one-off redaction of identity values already stored in
-- `profile_updated` events. Removes first_name, last_name, work_email, gender, gender_other and
-- birth_date from changes.from / changes.to and adds the "identity" marker to changes.fields.
-- IRREVERSIBLE (Supabase backups keep the old values until they expire).
-- The whole logic, including disabling and re-enabling the append-only trigger, lives in the
-- function so pgTAP calls exactly what the migration runs.

create or replace function private.redact_identity_events()
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_identity constant text[] := array['first_name', 'last_name', 'work_email', 'gender', 'gender_other', 'birth_date'];
  v_total integer := 0;
  v_counts jsonb := '{}'::jsonb;
  v_from jsonb;
  v_to jsonb;
  v_fields text[];
  v_org text;
  r record;
begin
  alter table public.employment_lifecycle_events disable trigger employment_lifecycle_events_no_update;

  for r in
    select ev.id, ev.organization_id, ev.changes
    from public.employment_lifecycle_events ev
    where ev.event_type = 'profile_updated'
      and (coalesce(ev.changes -> 'from', '{}'::jsonb) ?| v_identity
        or coalesce(ev.changes -> 'to', '{}'::jsonb) ?| v_identity
        or (jsonb_typeof(ev.changes -> 'fields') = 'array' and (ev.changes -> 'fields') ?| v_identity))
    for update
  loop
    v_from := coalesce(r.changes -> 'from', '{}'::jsonb);
    v_to := coalesce(r.changes -> 'to', '{}'::jsonb);
    if jsonb_typeof(r.changes -> 'fields') = 'array' then
      v_fields := array(select jsonb_array_elements_text(r.changes -> 'fields'));
    else
      v_fields := array(select jsonb_object_keys(v_from));
    end if;
    v_fields := array(
      select f from (select distinct f from unnest(v_fields) as f) s
      where f <> all (v_identity) and f <> 'identity' order by f) || array['identity'];
    update public.employment_lifecycle_events set changes = r.changes || jsonb_build_object(
        'from', v_from - v_identity, 'to', v_to - v_identity, 'fields', to_jsonb(v_fields))
    where id = r.id;
    v_total := v_total + 1;
    v_counts := jsonb_set(v_counts, array[r.organization_id::text],
      to_jsonb(coalesce((v_counts ->> r.organization_id::text)::int, 0) + 1));
  end loop;

  alter table public.employment_lifecycle_events enable trigger employment_lifecycle_events_no_update;

  for v_org in select jsonb_object_keys(v_counts) loop
    perform private.write_audit(v_org::uuid, 'employment_lifecycle_events.identity_redacted', 'organization',
      v_org, jsonb_build_object('rows', (v_counts ->> v_org)::int), null);
  end loop;
  return v_total;
end;
$$;

revoke all on function private.redact_identity_events() from public, anon, authenticated, service_role;

select private.redact_identity_events();

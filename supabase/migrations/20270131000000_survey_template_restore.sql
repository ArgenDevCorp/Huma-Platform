-- OPS-06: copying a HUMA catalog template whose company copy was archived used to return the
-- archived row, so the next edit saved into a row nobody sees ("Guardado" and no change).
--
-- 1. upsert_survey_template (p_id null + humaKey): an archived copy is restored as it was
--    (archived_at null, the company's name, description and questions kept), audited as
--    'survey_template.restored' {via: 'catalog'}. The payload never overwrites it here: the app
--    asks first (restore the company's version, or use HUMA's, which is a separate explicit
--    update audited as 'survey_template.updated'). Lifecycle copies are left archived: archiving
--    them is how a company keeps its own version out (survey_ensure_lifecycle_templates), and the
--    catalog never lists them, so the old behavior (return the id) stays for them.
-- 2. restore_survey_template: the "Archivadas" list of Encuestas restores any archived template
--    (lifecycle included: that is an explicit choice), audited the same way.
-- Same body as 20261218000100_surveys.sql otherwise.

create or replace function public.upsert_survey_template(p_org uuid, p_id uuid, p_payload jsonb, p_ip inet default null)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_name text := p_payload ->> 'name';
  v_description text := nullif(p_payload ->> 'description', '');
  v_category text := p_payload ->> 'categoryKey';
  v_questions jsonb := p_payload -> 'questions';
  v_huma text := p_payload ->> 'humaKey';
  v_id uuid;
  v_archived timestamptz;
  v_existing_category text;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or exists (select 1 from jsonb_object_keys(p_payload) k
                where k not in ('name', 'description', 'categoryKey', 'questions', 'humaKey'))
     or v_name is null or length(trim(v_name)) not between 1 and 120 or v_name ~ '[\r\n]'
     or (v_description is not null and length(v_description) > 500)
     or v_category is null or v_category not in ('pulse', 'climate', 'training', 'events', 'lifecycle')
     or not private.survey_questions_valid(v_questions)
     or (v_huma is not null and v_huma !~ '^[a-z0-9_-]{1,40}$') then
    raise exception 'invalid template' using errcode = '22023';
  end if;

  if p_id is null then
    if v_huma is not null then
      insert into public.survey_templates (organization_id, source, huma_key, category_key, name, description,
        questions, created_by)
      values (p_org, 'huma'::public.survey_source, v_huma, v_category, trim(v_name), v_description, v_questions,
        (select auth.uid()))
      on conflict (organization_id, huma_key) do nothing
      returning id into v_id;
      if v_id is not null then
        perform private.write_audit(p_org, 'survey_template.created', 'survey_template', v_id::text,
          jsonb_build_object('source', 'huma'), p_ip);
        return v_id;
      end if;
      -- The company already has its copy (possibly archived): lock it and decide.
      select t.id, t.archived_at, t.category_key into v_id, v_archived, v_existing_category
      from public.survey_templates t
      where t.organization_id = p_org and t.huma_key = v_huma
      for update;
      if v_archived is not null and v_existing_category <> 'lifecycle' then
        update public.survey_templates t
        set archived_at = null
        where t.organization_id = p_org and t.id = v_id;
        perform private.write_audit(p_org, 'survey_template.restored', 'survey_template', v_id::text,
          jsonb_build_object('via', 'catalog'), p_ip);
      end if;
      return v_id;
    end if;
    insert into public.survey_templates (organization_id, source, huma_key, category_key, name, description,
      questions, created_by)
    values (p_org, 'custom'::public.survey_source, null, v_category, trim(v_name), v_description, v_questions,
      (select auth.uid()))
    returning id into v_id;
    perform private.write_audit(p_org, 'survey_template.created', 'survey_template', v_id::text,
      jsonb_build_object('source', 'custom'), p_ip);
    return v_id;
  end if;

  select t.id into v_id from public.survey_templates t where t.organization_id = p_org and t.id = p_id for update;
  if v_id is null then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  update public.survey_templates t
  set name = trim(v_name), description = v_description, category_key = v_category, questions = v_questions
  where t.organization_id = p_org and t.id = p_id;
  perform private.write_audit(p_org, 'survey_template.updated', 'survey_template', p_id::text, '{}'::jsonb, p_ip);
  return p_id;
end;
$$;

create or replace function public.restore_survey_template(p_org uuid, p_id uuid, p_ip inet default null)
returns void
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_archived timestamptz;
begin
  perform private.require_access(p_org, array['surveys']::public.app_module[], 'edit');
  select t.archived_at into v_archived from public.survey_templates t
  where t.organization_id = p_org and t.id = p_id for update;
  if not found then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  -- Already active: nothing to restore (and nothing to audit).
  if v_archived is null then return; end if;
  update public.survey_templates t set archived_at = null
  where t.organization_id = p_org and t.id = p_id;
  perform private.write_audit(p_org, 'survey_template.restored', 'survey_template', p_id::text,
    jsonb_build_object('via', 'archive'), p_ip);
end;
$$;

revoke all on function public.restore_survey_template(uuid, uuid, inet) from public, anon, service_role;
grant execute on function public.restore_survey_template(uuid, uuid, inet) to authenticated;

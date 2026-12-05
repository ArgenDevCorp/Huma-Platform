-- B5 T6: demo survey campaigns (docs/B5-DESIGN.md section 7).
--
-- [addition to the contract] admin:seed-demo runs as service_role, which can only read
-- survey_templates / survey_campaigns, and launch_survey cannot create a past, closed campaign
-- without invitations and mails (section 7 forbids both). This function creates, for the DEMO
-- organization only, the company copy of a HUMA template and a closed one-off campaign with past
-- dates. No invitations, no outbox rows, no audit (seed data, like survey_seed_responses).
--
-- p_payload: {humaKey, categoryKey, templateName, templateDescription?, questions, name,
--             opensAt, closesAt, invitedCount}
-- Idempotent: the template copy is reused (unique per huma_key) and an existing campaign with the
-- same name for that template is returned instead of creating another one.
create or replace function public.survey_seed_campaign(p_organization_id uuid, p_payload jsonb)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_huma text := p_payload ->> 'humaKey';
  v_category text := p_payload ->> 'categoryKey';
  v_questions jsonb := p_payload -> 'questions';
  v_name text := p_payload ->> 'name';
  v_template uuid;
  v_campaign uuid;
  v_opens timestamptz;
  v_closes timestamptz;
  v_invited integer;
begin
  -- Same demo marker as survey_seed_responses (scripts/seed-guard.ts roster refs).
  if (select count(*) from public.employees e
      where e.organization_id = p_organization_id and e.external_ref ~ '^E-[0-9]{4}$') < 100 then
    raise exception 'not a demo organization' using errcode = '42501';
  end if;

  begin
    v_opens := (p_payload ->> 'opensAt')::timestamptz;
    v_closes := (p_payload ->> 'closesAt')::timestamptz;
    v_invited := (p_payload ->> 'invitedCount')::integer;
  exception when others then
    raise exception 'invalid campaign' using errcode = '22023';
  end;
  if p_payload is null or jsonb_typeof(p_payload) <> 'object'
     or v_huma is null or v_huma !~ '^[a-z0-9_-]{1,40}$'
     or v_category is null or v_category not in ('pulse', 'climate', 'training', 'events')
     or not private.survey_questions_valid(v_questions)
     or v_name is null or length(trim(v_name)) not between 1 and 120 or v_name ~ '[\r\n]'
     or coalesce(length(trim(p_payload ->> 'templateName')), 0) not between 1 and 120
     or (p_payload ->> 'templateName') ~ '[\r\n]'
     or length(p_payload ->> 'templateDescription') > 500
     or v_opens is null or v_closes is null or v_closes > now()
     or v_closes <= v_opens + interval '1 hour' or v_closes > v_opens + interval '90 days'
     or v_invited is null or v_invited not between 5 and 1000 then
    raise exception 'invalid campaign' using errcode = '22023';
  end if;

  insert into public.survey_templates (organization_id, source, huma_key, category_key, name, description, questions)
  values (p_organization_id, 'huma', v_huma, v_category, trim(p_payload ->> 'templateName'),
    nullif(p_payload ->> 'templateDescription', ''), v_questions)
  on conflict (organization_id, huma_key) do nothing;
  select t.id into v_template from public.survey_templates t
  where t.organization_id = p_organization_id and t.huma_key = v_huma;

  select c.id into v_campaign from public.survey_campaigns c
  where c.organization_id = p_organization_id and c.template_id = v_template and c.name = trim(v_name)
  order by c.created_at limit 1;
  if v_campaign is not null then
    return v_campaign;
  end if;

  insert into public.survey_campaigns (organization_id, template_id, kind, name, category_key, audience, questions,
    status, opens_at, closes_at, closed_at, reminder_offsets_days, invited_count, excluded_no_email, created_at)
  values (p_organization_id, v_template, 'one_off', trim(v_name), v_category, '{"type": "all"}'::jsonb, v_questions,
    'closed', v_opens, v_closes, v_closes, '{3}', v_invited, 0, v_opens)
  returning id into v_campaign;
  return v_campaign;
end;
$$;

revoke all on function public.survey_seed_campaign(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.survey_seed_campaign(uuid, jsonb) to service_role;

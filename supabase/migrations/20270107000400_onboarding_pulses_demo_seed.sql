-- B20 T9: demo seed of onboarding pulses (docs/plan/B20-pulsos-onboarding-buddy.md, T9).
--
-- Only the demo company (same mark as survey_seed_responses: 100 or more employees with an
-- external_ref like 'E-0000'). Creates already-answered invitations WITHOUT a token (they can
-- never open the public page) and their identified responses, validated with the same rules as
-- a real pulse (pulse_questions_ok + survey_answers_valid). processed_at stays null so the next
-- cron tick computes the signal and escalations like for real answers. Turns pulses on for the
-- demo company without overwriting an existing settings row. No outbox, no audit. Only
-- service_role can run it.

create or replace function public.onboarding_pulse_seed(p_organization_id uuid, p_rows jsonb)
returns integer
language plpgsql volatile security definer set search_path = ''
as $$
declare
  x jsonb;
  v_emp uuid;
  v_resp uuid;
  v_aud public.onboarding_pulse_audience;
  v_off smallint;
  v_stage public.onboarding_pulse_stage;
  v_hire date;
  v_tz text;
  v_hour smallint;
  v_created timestamptz;
  v_submitted timestamptz;
  v_inv uuid;
  v_n integer := 0;
  v_uuid text := '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$';
begin
  if p_organization_id is null or (select count(*) from public.employees e
      where e.organization_id = p_organization_id and e.external_ref ~ '^E-[0-9]{4}$') < 100 then
    raise exception 'not a demo organization' using errcode = '42501';
  end if;
  if p_rows is null or jsonb_typeof(p_rows) <> 'array' or jsonb_array_length(p_rows) > 200 then
    raise exception 'invalid rows' using errcode = '22023';
  end if;

  -- Turn pulses on (never overwrite a company's own settings row).
  insert into public.onboarding_pulse_settings (organization_id, enabled, enabled_at)
  values (p_organization_id, true, now())
  on conflict (organization_id) do nothing;

  select o.timezone into v_tz from public.organizations o where o.id = p_organization_id;
  select s.send_hour_local into v_hour from public.onboarding_pulse_settings s
  where s.organization_id = p_organization_id;

  for x in select y from jsonb_array_elements(p_rows) y loop
    if jsonb_typeof(x) <> 'object'
       or coalesce(x ->> 'employeeId', '') !~ v_uuid or coalesce(x ->> 'respondentEmployeeId', '') !~ v_uuid
       or coalesce(x ->> 'audience', '') not in ('new_hire', 'buddy', 'manager')
       or coalesce(x ->> 'offsetDays', '') !~ '^[0-9]{1,3}$'
       or jsonb_typeof(x -> 'questions') is distinct from 'array'
       or jsonb_typeof(x -> 'answers') is distinct from 'object' then
      raise exception 'invalid row' using errcode = '22023';
    end if;
    v_emp := (x ->> 'employeeId')::uuid;
    v_resp := (x ->> 'respondentEmployeeId')::uuid;
    v_aud := (x ->> 'audience')::public.onboarding_pulse_audience;
    v_off := (x ->> 'offsetDays')::smallint;
    if v_off not between 1 and 180 or ((v_aud = 'new_hire') <> (v_resp = v_emp)) then
      raise exception 'invalid row' using errcode = '22023';
    end if;
    v_stage := private.pulse_stage_for(v_off);
    select e.hire_date into v_hire from public.employees e
    where e.organization_id = p_organization_id and e.id = v_emp;
    if v_hire is null or not exists (select 1 from public.employees e
                                     where e.organization_id = p_organization_id and e.id = v_resp) then
      raise exception 'not_found' using errcode = 'P0002';
    end if;
    if not private.pulse_questions_ok(v_aud, v_stage, private.pulse_has_buddy(p_organization_id, v_emp), x -> 'questions')
       or not private.survey_answers_valid(x -> 'questions', x -> 'answers') then
      raise exception 'invalid questions or answers' using errcode = '22023';
    end if;
    begin
      v_submitted := (x ->> 'submittedAt')::timestamptz;
    exception when others then
      raise exception 'invalid submittedAt' using errcode = '22023';
    end;
    -- created_at = due_on at the send hour (company timezone).
    v_created := ((v_hire + v_off)::timestamp + make_interval(hours => coalesce(v_hour, 10))) at time zone v_tz;
    if v_submitted is null or v_submitted < v_created or v_submitted > now() then
      raise exception 'invalid submittedAt' using errcode = '22023';
    end if;

    v_inv := null;
    insert into public.onboarding_pulse_invitations (organization_id, employee_id, respondent_employee_id, audience,
      stage, offset_days, due_on, questions, catalog_version, token_nonce, token_hash, expires_at, created_at,
      responded_at)
    values (p_organization_id, v_emp, v_resp, v_aud, v_stage, v_off, v_hire + v_off, x -> 'questions',
      coalesce(nullif(x ->> 'catalogVersion', ''), '2027-01'), null, null, v_created + interval '14 days', v_created,
      v_submitted)
    on conflict do nothing
    returning id into v_inv;
    continue when v_inv is null;
    insert into public.onboarding_pulse_responses (organization_id, invitation_id, employee_id, respondent_employee_id,
      audience, stage, offset_days, submitted_at, answers, attention_reasons)
    values (p_organization_id, v_inv, v_emp, v_resp, v_aud, v_stage, v_off, v_submitted, x -> 'answers',
      private.pulse_attention(v_aud, x -> 'answers'));
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke all on function public.onboarding_pulse_seed(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.onboarding_pulse_seed(uuid, jsonb) to service_role;

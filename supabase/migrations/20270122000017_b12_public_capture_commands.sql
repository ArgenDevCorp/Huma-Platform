create function public.recruiting_public_apply_definition(p_org_slug text, p_job_slug text)
returns jsonb
language sql volatile security definer set search_path = ''
as $$
  select jsonb_build_object('questionsVersion', f.questions_version, 'privacyVersion', f.privacy_version,
    'privacyNotice', f.privacy_notice, 'questions', f.questions)
  from public.organizations o
  join public.recruiting_job_postings p on p.organization_id = o.id
  join private.recruiting_public_forms f on f.posting_id = p.id
  where (o.slug, p.slug) = (p_org_slug, p_job_slug) and private.recruiting_posting_accepts_public_apply(p.id);
$$;

create function public.recruiting_capture_public_application(
  p_org_slug text, p_job_slug text, p_request_id uuid, p_token_hash text,
  p_first_name text, p_last_name text, p_email text,
  p_questions_version integer, p_privacy_version integer, p_privacy_accepted boolean, p_answers jsonb
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_posting public.recruiting_job_postings;
  v_form private.recruiting_public_forms;
  v_capture private.recruiting_public_captures;
  v_fingerprint bytea;
  v_first text := nullif(trim(p_first_name), '');
  v_last text := nullif(trim(p_last_name), '');
  v_email text := private.email_normalize(p_email);
  v_errors jsonb := '{}'::jsonb;
  v_question jsonb;
  v_key text;
  v_value jsonb;
begin
  select p.* into v_posting from public.recruiting_job_postings p
  join public.organizations o on o.id = p.organization_id
  where (o.slug, p.slug) = (p_org_slug, p_job_slug);
  if not found then return '{"status":"job_closed"}'; end if;
  perform private.lock_recruiting_public_apply_job(v_posting.organization_id, v_posting.job_id);
  if not private.recruiting_posting_accepts_public_apply(v_posting.id)
    or not exists (select 1 from public.recruiting_job_postings p where p.id = v_posting.id and p.slug = p_job_slug) then
    return '{"status":"job_closed"}';
  end if;
  select * into v_form from private.recruiting_public_forms f where f.posting_id = v_posting.id for share;
  if not found then return '{"status":"job_closed"}'; end if;

  if p_request_id is null or p_token_hash is null or p_token_hash !~ '^[a-f0-9]{64}$'
    or jsonb_typeof(p_answers) is distinct from 'object' or pg_column_size(p_answers) > 16384 then
    return '{"status":"invalid"}';
  end if;
  if v_first is null or length(v_first) > 120 then v_errors := v_errors || '{"firstName":"invalid"}'; end if;
  if v_last is null or length(v_last) > 120 then v_errors := v_errors || '{"lastName":"invalid"}'; end if;
  if v_email is null then v_errors := v_errors || '{"email":"invalid"}'; end if;
  if p_privacy_accepted is distinct from true then v_errors := v_errors || '{"privacy":"required"}'; end if;
  if v_errors <> '{}'::jsonb then return jsonb_build_object('status', 'invalid', 'fields', v_errors); end if;

  v_fingerprint := extensions.digest(jsonb_build_array(v_first, v_last, v_email,
    p_questions_version, p_privacy_version, p_answers)::text, 'sha256');
  select * into v_capture from private.recruiting_public_captures c
    where (c.posting_id, c.request_id) = (v_posting.id, p_request_id) for update;
  if found then
    if v_capture.expires_at <= clock_timestamp() then return '{"status":"link_unavailable"}'; end if;
    if v_capture.fingerprint is distinct from v_fingerprint then
      return '{"status":"request_conflict"}';
    end if;
    return jsonb_build_object('status', 'check_email', 'captureId', v_capture.id,
      'tokenRevision', v_capture.token_revision,
      'issueConfirmation', v_capture.confirmed_at is null and v_capture.token_hash = p_token_hash);
  end if;

  if (v_form.questions_version, v_form.privacy_version) is distinct from
     (p_questions_version, p_privacy_version) then
    return jsonb_build_object('status', 'form_changed', 'questionsVersion', v_form.questions_version,
      'privacyVersion', v_form.privacy_version);
  end if;
  if exists (
    select 1 from jsonb_object_keys(p_answers) k
    where not exists (select 1 from jsonb_array_elements(v_form.questions) q where q ->> 'id' = k)
  ) then return '{"status":"invalid"}'; end if;
  for v_question in select q from jsonb_array_elements(v_form.questions) q loop
    v_key := v_question ->> 'id';
    if v_key is null or length(v_key) not between 1 and 100 then return '{"status":"form_unavailable"}'; end if;
    v_value := p_answers -> v_key;
    if v_value is null or v_value = 'null'::jsonb then
      if v_question -> 'required' = 'true'::jsonb then
        v_errors := v_errors || jsonb_build_object('question:' || v_key, 'required');
      end if;
    elsif not coalesce(case v_question ->> 'type'
      when 'short_text' then jsonb_typeof(v_value) = 'string' and length(trim(v_value #>> '{}')) between 1 and 300
      when 'long_text' then jsonb_typeof(v_value) = 'string' and length(trim(v_value #>> '{}')) between 1 and 4000
      when 'single_choice' then jsonb_typeof(v_value) = 'string' and v_question -> 'options' @> jsonb_build_array(v_value)
      when 'yes_no' then jsonb_typeof(v_value) = 'boolean'
      else false end, false) then
      v_errors := v_errors || jsonb_build_object('question:' || v_key, 'invalid');
    end if;
  end loop;
  if v_errors <> '{}'::jsonb then return jsonb_build_object('status', 'invalid', 'fields', v_errors); end if;

  insert into private.recruiting_public_captures (posting_id, organization_id, job_id, request_id,
    fingerprint, token_hash, first_name, last_name, email, answers, questions_version, privacy_version)
  values (v_posting.id, v_posting.organization_id, v_posting.job_id, p_request_id, v_fingerprint,
    p_token_hash, v_first, v_last, v_email, p_answers, p_questions_version, p_privacy_version)
  returning * into v_capture;
  return jsonb_build_object('status', 'check_email', 'captureId', v_capture.id,
    'tokenRevision', v_capture.token_revision, 'issueConfirmation', true);
end;
$$;

revoke all on function public.recruiting_public_apply_definition(text, text),
  public.recruiting_capture_public_application(text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb)
  from public, anon, authenticated;
grant execute on function public.recruiting_public_apply_definition(text, text),
  public.recruiting_capture_public_application(text, text, uuid, text, text, text, text, integer, integer, boolean, jsonb)
  to service_role;

-- B12 review: the public application form gets an editor (questions and privacy notice per
-- posting, versioned), and the answers of a confirmed application become visible to the team.

-- Every published version is kept, so answers are always read with the questions they answered.
create table private.recruiting_public_form_versions (
  posting_id uuid not null references public.recruiting_job_postings (id) on delete cascade,
  questions_version integer not null check (questions_version > 0),
  privacy_version integer not null check (privacy_version > 0),
  questions jsonb not null check (jsonb_typeof(questions) = 'array' and pg_column_size(questions) <= 16384),
  privacy_notice text not null check (length(trim(privacy_notice)) between 1 and 20000),
  created_at timestamptz not null default now(),
  primary key (posting_id, questions_version, privacy_version)
);
revoke all on private.recruiting_public_form_versions from public, anon, authenticated;
grant select on private.recruiting_public_form_versions to service_role;

insert into private.recruiting_public_form_versions (posting_id, questions_version, privacy_version, questions, privacy_notice)
select posting_id, questions_version, privacy_version, questions, privacy_notice from private.recruiting_public_forms
on conflict do nothing;

create function private.recruiting_snapshot_public_form()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  insert into private.recruiting_public_form_versions (posting_id, questions_version, privacy_version, questions, privacy_notice)
  values (new.posting_id, new.questions_version, new.privacy_version, new.questions, new.privacy_notice)
  on conflict (posting_id, questions_version, privacy_version) do nothing;
  return new;
end;
$$;
revoke all on function private.recruiting_snapshot_public_form() from public, anon, authenticated, service_role;
create trigger recruiting_public_forms_snapshot
  after insert or update on private.recruiting_public_forms
  for each row execute function private.recruiting_snapshot_public_form();

-- Shape accepted by recruiting_capture_public_application: id, label, help, required, type, options.
create function private.recruiting_public_questions_valid(p_questions jsonb)
returns boolean
language sql immutable set search_path = ''
as $$
  select jsonb_typeof(p_questions) = 'array'
    and jsonb_array_length(p_questions) <= 20
    and (select count(distinct q ->> 'id') = count(*) from jsonb_array_elements(p_questions) q)
    and not exists (
      select 1 from jsonb_array_elements(p_questions) q
      where jsonb_typeof(q) <> 'object'
        or exists (select 1 from jsonb_object_keys(q) k
                   where k not in ('id', 'label', 'help', 'required', 'type', 'options'))
        or coalesce(q ->> 'id', '') !~ '^[a-z0-9_]{1,40}$'
        or length(trim(coalesce(q ->> 'label', ''))) not between 1 and 300
        or length(coalesce(q ->> 'help', '')) > 500
        or jsonb_typeof(coalesce(q -> 'required', 'false')) <> 'boolean'
        or coalesce(q ->> 'type', '') not in ('short_text', 'long_text', 'single_choice', 'yes_no')
        or (q ->> 'type' = 'single_choice') <> (q ? 'options')
        or (q ? 'options' and (
          jsonb_typeof(q -> 'options') <> 'array'
          or jsonb_array_length(q -> 'options') not between 1 and 20
          or exists (select 1 from jsonb_array_elements(q -> 'options') o
                     where jsonb_typeof(o) <> 'string' or length(trim(o #>> '{}')) not between 1 and 200)
          or (select count(distinct o) <> count(*) from jsonb_array_elements(q -> 'options') o)
        ))
    );
$$;
revoke all on function private.recruiting_public_questions_valid(jsonb) from public, anon, authenticated;

-- The current form of a vacancy's posting, for the team (null: no posting or no form yet).
create function public.recruiting_public_form(p_org uuid, p_job uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if not private.can_access_recruiting_job(p_org, p_job, 'view') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return (
    select jsonb_build_object('questionsVersion', f.questions_version, 'privacyVersion', f.privacy_version,
      'privacyNotice', f.privacy_notice, 'questions', f.questions)
    from public.recruiting_job_postings p
    join private.recruiting_public_forms f on f.posting_id = p.id
    where (p.organization_id, p.job_id) = (p_org, p_job)
  );
end;
$$;

-- Saves the form of the vacancy's posting. Each part gets a new version only when it changes,
-- so applications in flight answer "form_changed" only when something really changed.
create function public.recruiting_save_public_form(
  p_org uuid, p_job uuid, p_expected_questions_version integer, p_expected_privacy_version integer,
  p_questions jsonb, p_privacy_notice text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_posting uuid;
  v_form private.recruiting_public_forms;
  v_notice text := trim(coalesce(p_privacy_notice, ''));
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'edit');
  if not private.can_access_recruiting_job(p_org, p_job, 'edit') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  if not private.recruiting_public_questions_valid(coalesce(p_questions, 'null'::jsonb))
    or length(v_notice) not between 1 and 20000 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  select p.id into v_posting from public.recruiting_job_postings p
  where (p.organization_id, p.job_id) = (p_org, p_job) for update;
  if not found then raise exception 'posting_required' using errcode = 'P0001'; end if;

  select * into v_form from private.recruiting_public_forms f where f.posting_id = v_posting for update;
  if not found then
    if p_expected_questions_version is distinct from 0 or p_expected_privacy_version is distinct from 0 then
      raise exception 'conflict' using errcode = '40001';
    end if;
    insert into private.recruiting_public_forms (posting_id, questions_version, privacy_version, privacy_notice, questions)
    values (v_posting, 1, 1, v_notice, p_questions)
    returning * into v_form;
  else
    if (v_form.questions_version, v_form.privacy_version)
      is distinct from (p_expected_questions_version, p_expected_privacy_version) then
      raise exception 'conflict' using errcode = '40001';
    end if;
    update private.recruiting_public_forms f
       set questions = p_questions,
           questions_version = f.questions_version + (f.questions is distinct from p_questions)::int,
           privacy_notice = v_notice,
           privacy_version = f.privacy_version + (f.privacy_notice is distinct from v_notice)::int
     where f.posting_id = v_posting
    returning * into v_form;
  end if;

  perform private.write_audit(p_org, 'recruiting.public_form.save', 'recruiting_job', p_job::text,
    jsonb_build_object('questionsVersion', v_form.questions_version, 'privacyVersion', v_form.privacy_version,
      'questions', jsonb_array_length(v_form.questions)));
  return jsonb_build_object('questionsVersion', v_form.questions_version, 'privacyVersion', v_form.privacy_version,
    'privacyNotice', v_form.privacy_notice, 'questions', v_form.questions);
end;
$$;

-- What the person answered on the public form, with the labels of the version they answered.
create function public.recruiting_application_intake(p_org uuid, p_job uuid, p_application uuid)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  if not private.can_access_recruiting_job(p_org, p_job, 'view') then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  return (
    select jsonb_build_object(
      'acceptedAt', i.accepted_at, 'questionsVersion', i.questions_version, 'privacyVersion', i.privacy_version,
      'answers', coalesce((
        select jsonb_agg(jsonb_build_object(
          'id', a.key, 'label', coalesce(q.value ->> 'label', a.key), 'type', q.value ->> 'type', 'value', a.value)
          order by coalesce(q.ordinality, 1000), a.key)
        from jsonb_each(i.answers) a
        left join lateral (
          select e.value, e.ordinality
          from jsonb_array_elements(v.questions) with ordinality e
          where e.value ->> 'id' = a.key
        ) q on true
      ), '[]'::jsonb))
    from private.recruiting_public_application_intake i
    left join private.recruiting_public_form_versions v
      on (v.posting_id, v.questions_version, v.privacy_version) = (i.posting_id, i.questions_version, i.privacy_version)
    where (i.organization_id, i.job_id, i.application_id) = (p_org, p_job, p_application)
  );
end;
$$;

revoke all on function public.recruiting_public_form(uuid, uuid),
  public.recruiting_save_public_form(uuid, uuid, integer, integer, jsonb, text),
  public.recruiting_application_intake(uuid, uuid, uuid) from public, anon;
grant execute on function public.recruiting_public_form(uuid, uuid),
  public.recruiting_save_public_form(uuid, uuid, integer, integer, jsonb, text),
  public.recruiting_application_intake(uuid, uuid, uuid) to authenticated;

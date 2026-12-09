-- B12 review: access and deletion requests of a candidate (Ley 25.326, arts. 14 and 16), by
-- email, for owners and admins. They cover every candidate row with that address (since L1 there
-- can be more than one), unconfirmed public captures and CV objects. The audit never stores the
-- address, only counts.

create function public.recruiting_subject_export(p_org uuid, p_email text)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_email text := private.email_normalize(p_email);
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  if v_email is null or length(v_email) > 254 or position('@' in v_email) < 2 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform private.write_audit(p_org, 'recruiting.subject.export', 'organization', p_org::text,
    jsonb_build_object('candidates', (select count(*) from public.recruiting_candidates c
      where c.organization_id = p_org and c.email = v_email)));
  return jsonb_build_object(
    'email', v_email,
    'generatedAt', now(),
    'candidates', coalesce((
      select jsonb_agg(jsonb_build_object(
        'firstName', c.first_name, 'lastName', c.last_name, 'email', c.email,
        'createdAt', c.created_at, 'updatedAt', c.updated_at,
        'applications', coalesce((
          select jsonb_agg(jsonb_build_object(
            'vacancy', j.title, 'status', a.status, 'stage', s.name, 'source', a.source,
            'createdAt', a.created_at, 'updatedAt', a.updated_at,
            'formAnswers', (select i.answers from private.recruiting_public_application_intake i
              where (i.organization_id, i.job_id, i.application_id) = (a.organization_id, a.job_id, a.id)),
            'privacyNoticeAccepted', (select jsonb_build_object('version', i.privacy_version, 'at', i.accepted_at)
              from private.recruiting_public_application_intake i
              where (i.organization_id, i.job_id, i.application_id) = (a.organization_id, a.job_id, a.id)),
            'history', coalesce((select jsonb_agg(jsonb_build_object('type', h.type, 'at', h.occurred_at,
                'reasonCode', h.reason_code, 'note', h.note) order by h.occurred_at, h.id)
              from public.recruiting_application_history h
              where (h.organization_id, h.job_id, h.application_id) = (a.organization_id, a.job_id, a.id)), '[]'),
            'notes', coalesce((select jsonb_agg(jsonb_build_object('at', n.created_at, 'text', n.body)
                order by n.created_at, n.id)
              from public.recruiting_application_notes n
              where (n.organization_id, n.job_id, n.application_id) = (a.organization_id, a.job_id, a.id)), '[]'),
            'interviews', coalesce((select jsonb_agg(jsonb_build_object('startsAt', iv.starts_at,
                'durationMinutes', iv.duration_minutes, 'timezone', iv.timezone, 'cancelledAt', iv.cancelled_at,
                'evaluation', (select jsonb_build_object('score', e.score, 'feedback', e.feedback)
                  from public.recruiting_interview_evaluations e where e.interview_id = iv.id))
                order by iv.starts_at, iv.id)
              from public.recruiting_interviews iv
              where (iv.organization_id, iv.job_id, iv.application_id) = (a.organization_id, a.job_id, a.id)), '[]'),
            'cvFiles', coalesce((select jsonb_agg(jsonb_build_object('name', sf.original_name,
                'uploadedAt', sf.created_at, 'current', f.replaced_at is null) order by f.linked_at)
              from private.recruiting_application_files f
              join public.stored_files sf on (sf.organization_id, sf.id) = (f.organization_id, f.file_id)
              where (f.organization_id, f.job_id, f.application_id) = (a.organization_id, a.job_id, a.id)), '[]')
          ) order by a.created_at, a.id)
          from public.recruiting_applications a
          join public.recruiting_jobs j on (j.organization_id, j.id) = (a.organization_id, a.job_id)
          join public.recruiting_stages s on (s.organization_id, s.job_id, s.id) = (a.organization_id, a.job_id, a.stage_id)
          where (a.organization_id, a.candidate_id) = (c.organization_id, c.id)), '[]')
      ) order by c.created_at, c.id)
      from public.recruiting_candidates c
      where c.organization_id = p_org and c.email = v_email), '[]'),
    'pendingPublicApplications', (select count(*) from private.recruiting_public_captures pc
      where pc.organization_id = p_org and pc.email = v_email and pc.confirmed_at is null)
  );
end;
$$;

-- Deletes everything Selección holds about the address. A hired person keeps their employee
-- record in Personas (outside this request); only the recruiting side goes.
create function public.recruiting_subject_delete(p_org uuid, p_email text)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_email text := private.email_normalize(p_email);
  v_ids uuid[];
  v_files uuid[];
  v_candidates integer;
  v_captures integer;
begin
  perform private.require_access(p_org, array['recruiting']::public.app_module[], 'view');
  perform private.recruiting_require_settings_admin(p_org);
  if v_email is null or length(v_email) > 254 or position('@' in v_email) < 2 then
    raise exception 'invalid' using errcode = '22023';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_org::text || ':' || v_email, 12712));
  select coalesce(array_agg(c.id), '{}') into v_ids from public.recruiting_candidates c
  where c.organization_id = p_org and c.email = v_email;
  select coalesce(array_agg(f.file_id), '{}') into v_files
  from private.recruiting_application_files f
  join public.recruiting_applications a on (a.organization_id, a.job_id, a.id) = (f.organization_id, f.job_id, f.application_id)
  where a.organization_id = p_org and a.candidate_id = any (v_ids);

  insert into private.recruiting_object_trash (organization_id, object_path)
    select p_org, sf.object_path from public.stored_files sf where sf.organization_id = p_org and sf.id = any (v_files)
  on conflict (object_path) do nothing;
  delete from public.recruiting_candidates c where c.organization_id = p_org and c.id = any (v_ids);
  get diagnostics v_candidates = row_count;
  delete from public.stored_files sf where sf.organization_id = p_org and sf.id = any (v_files);
  delete from private.recruiting_public_captures pc where pc.organization_id = p_org and pc.email = v_email;
  get diagnostics v_captures = row_count;

  perform private.write_audit(p_org, 'recruiting.subject.delete', 'organization', p_org::text,
    jsonb_build_object('candidates', v_candidates, 'files', cardinality(v_files), 'captures', v_captures));
  return jsonb_build_object('candidates', v_candidates, 'files', cardinality(v_files), 'pendingApplications', v_captures);
end;
$$;

revoke all on function public.recruiting_subject_export(uuid, text), public.recruiting_subject_delete(uuid, text)
  from public, anon;
grant execute on function public.recruiting_subject_export(uuid, text), public.recruiting_subject_delete(uuid, text)
  to authenticated;

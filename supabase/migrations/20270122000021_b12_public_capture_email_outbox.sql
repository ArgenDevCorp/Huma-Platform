create table private.recruiting_public_capture_mail (
  capture_id uuid not null references private.recruiting_public_captures (id) on delete cascade,
  token_revision integer not null check (token_revision > 0),
  outbox_id uuid not null unique references public.email_outbox (id) on delete cascade,
  nonce text not null check (nonce ~ '^[A-Za-z0-9_-]{22}$'),
  locale text not null check (locale in ('es', 'en')),
  primary key (capture_id, token_revision)
);
revoke all on private.recruiting_public_capture_mail from public, anon, authenticated;

-- The route generates the nonce/hash in its own trusted code. Only the hash
-- and nonce enter the database; the Worker derives the bearer token on send.
create function private.queue_recruiting_public_capture_email(
  p_capture uuid, p_token_hash text, p_nonce text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_capture private.recruiting_public_captures;
  v_locale text;
  v_outbox_id uuid;
begin
  select * into v_capture from private.recruiting_public_captures c
    where c.id = p_capture and c.token_hash = p_token_hash and c.confirmed_at is null
      and c.expires_at > clock_timestamp();
  if not found then return; end if;
  select case when o.default_locale like 'en%' then 'en' else 'es' end into v_locale
    from public.organizations o where o.id = v_capture.organization_id;
  v_outbox_id := private.email_enqueue(
    v_capture.organization_id, 'recruiting_apply_verification', null, null,
    'invitee', null, v_capture.email, '{}'::jsonb, null, null, null,
    'recruiting.apply:' || v_capture.id || ':' || v_capture.token_revision, true
  );
  insert into private.recruiting_public_capture_mail (capture_id, token_revision, outbox_id, nonce, locale)
    values (v_capture.id, v_capture.token_revision, v_outbox_id, p_nonce, v_locale)
    on conflict (capture_id, token_revision) do nothing;
end;
$$;
revoke all on function private.queue_recruiting_public_capture_email(uuid, text, text)
  from public, anon, authenticated, service_role;

create function public.recruiting_capture_public_application_with_mail(
  p_org_slug text, p_job_slug text, p_request_id uuid, p_token_hash text,
  p_first_name text, p_last_name text, p_email text, p_questions_version integer,
  p_privacy_version integer, p_privacy_accepted boolean, p_answers jsonb, p_nonce text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_nonce is null or p_nonce !~ '^[A-Za-z0-9_-]{22}$' then return '{"status":"invalid"}'; end if;
  v_result := public.recruiting_capture_public_application(
    p_org_slug, p_job_slug, p_request_id, p_token_hash, p_first_name, p_last_name, p_email,
    p_questions_version, p_privacy_version, p_privacy_accepted, p_answers
  );
  if v_result ->> 'status' <> 'check_email' then return v_result; end if;
  if v_result -> 'issueConfirmation' = 'true'::jsonb then
    perform private.queue_recruiting_public_capture_email((v_result ->> 'captureId')::uuid, p_token_hash, p_nonce);
  end if;
  return '{"status":"check_email"}';
exception when raise_exception then
  if sqlerrm <> 'email_quota_exceeded' then raise; end if;
  return '{"status":"rate_limited","retryAfter":60}';
end;
$$;

create function public.recruiting_rotate_public_application_token_with_mail(
  p_token_hash text, p_new_token_hash text, p_nonce text
)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_result jsonb;
begin
  if p_nonce is null or p_nonce !~ '^[A-Za-z0-9_-]{22}$' then return '{"status":"link_unavailable"}'; end if;
  v_result := public.recruiting_rotate_public_application_token(p_token_hash, p_new_token_hash);
  if v_result ->> 'status' <> 'check_email' then return v_result; end if;
  perform private.queue_recruiting_public_capture_email((v_result ->> 'captureId')::uuid, p_new_token_hash, p_nonce);
  return '{"status":"check_email"}';
exception when raise_exception then
  if sqlerrm <> 'email_quota_exceeded' then raise; end if;
  return '{"status":"rate_limited","retryAfter":60}';
end;
$$;

create function public.email_recruiting_apply_verification_context(p_id uuid)
returns jsonb
language sql volatile security definer set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object('kind', 'recruiting_apply_verification',
      'recipient', jsonb_build_object('locale', m.locale),
      'params', jsonb_build_object('tokenHash', c.token_hash),
      'link', jsonb_build_object('purpose', 'recruiting_public_apply', 'nonce', m.nonce, 'expiresAt', c.expires_at))
    from private.recruiting_public_capture_mail m
    join private.recruiting_public_captures c on c.id = m.capture_id
    join public.email_outbox o on o.id = m.outbox_id and o.organization_id = c.organization_id
    where m.outbox_id = p_id and o.kind = 'recruiting_apply_verification'
      and c.token_revision = m.token_revision and c.confirmed_at is null and c.expires_at > clock_timestamp()
      and o.to_address::text = c.email and private.recruiting_posting_accepts_public_apply(c.posting_id)
  ), '{"kind":"recruiting_apply_verification","params":{"superseded":true}}'::jsonb);
$$;

revoke all on function
  public.recruiting_capture_public_application_with_mail(text,text,uuid,text,text,text,text,integer,integer,boolean,jsonb,text),
  public.recruiting_rotate_public_application_token_with_mail(text,text,text),
  public.email_recruiting_apply_verification_context(uuid) from public, anon, authenticated;
grant execute on function
  public.recruiting_capture_public_application_with_mail(text,text,uuid,text,text,text,text,integer,integer,boolean,jsonb,text),
  public.recruiting_rotate_public_application_token_with_mail(text,text,text),
  public.email_recruiting_apply_verification_context(uuid) to service_role;

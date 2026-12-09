-- Service-managed opt-in. Absence of a row leaves interview scheduling local.
create table private.recruiting_interview_mail_settings (
  organization_id uuid primary key references public.organizations (id) on delete cascade,
  organizer_email text not null check (length(organizer_email) <= 254
    and organizer_email ~ '^no-reply@[a-z0-9.-]+\.[a-z0-9]+$')
);
revoke all on private.recruiting_interview_mail_settings from public, anon, authenticated;
grant select, insert, update, delete on private.recruiting_interview_mail_settings to service_role;

-- Preserve the identity for updates and cancellations, with the application's retention.
create table private.recruiting_interview_mail_identity (
  interview_id uuid primary key references public.recruiting_interviews (id) on delete cascade,
  organizer_email text not null,
  recipient_email text not null,
  locale text not null check (locale in ('en', 'es'))
);
create table private.recruiting_interview_mail_payloads (
  outbox_id uuid primary key references public.email_outbox (id) on delete cascade,
  payload jsonb not null check (jsonb_typeof(payload) = 'object' and pg_column_size(payload) <= 65536)
);
revoke all on private.recruiting_interview_mail_identity, private.recruiting_interview_mail_payloads
  from public, anon, authenticated;

create function private.purge_recruiting_interview_mail_payload()
returns trigger
language plpgsql security definer set search_path = ''
as $$
begin
  delete from private.recruiting_interview_mail_payloads p where p.outbox_id = new.id;
  return new;
end;
$$;
revoke all on function private.purge_recruiting_interview_mail_payload() from public, anon, authenticated;
create trigger recruiting_interview_payload_address_purged
after update of to_address on public.email_outbox
for each row when (old.kind = 'recruiting_interview' and old.to_address is not null and new.to_address is null)
execute function private.purge_recruiting_interview_mail_payload();

create function private.queue_recruiting_interview_email()
returns trigger
language plpgsql security definer set search_path = ''
as $$
declare
  v_identity private.recruiting_interview_mail_identity;
  v_candidate_id uuid;
  v_recipient text;
  v_organizer text;
  v_locale text;
  v_revision_at timestamptz := clock_timestamp();
begin
  if (tg_op = 'UPDATE' and new.version = old.version)
    or not private.recruiting_is_enabled(new.organization_id) then
    return new;
  end if;
  select s.organizer_email, case when o.default_locale like 'en%' then 'en' else 'es' end
    into v_organizer, v_locale
    from private.recruiting_interview_mail_settings s
    join public.organizations o on o.id = s.organization_id
    where s.organization_id = new.organization_id;
  if not found then return new; end if;

  select c.id, private.email_normalize(c.email) into v_candidate_id, v_recipient
    from public.recruiting_applications a
    join public.recruiting_candidates c on (c.organization_id, c.id) = (a.organization_id, a.candidate_id)
    where (a.organization_id, a.job_id, a.id) = (new.organization_id, new.job_id, new.application_id);
  if v_recipient is null then return new; end if;
  select * into v_identity from private.recruiting_interview_mail_identity m where m.interview_id = new.id;
  if not found then
    if new.cancelled_at is not null then return new; end if;
    insert into private.recruiting_interview_mail_identity
      (interview_id, organizer_email, recipient_email, locale)
      values (new.id, v_organizer, v_recipient, v_locale)
      returning * into v_identity;
  elsif v_identity.recipient_email is distinct from v_recipient
    or v_identity.organizer_email is distinct from v_organizer then
    -- A different recipient or organizer needs an explicit migration of the calendar identity.
    return new;
  end if;

  begin
    perform private.email_enqueue(
      new.organization_id, 'recruiting_interview', null, null, 'invitee', v_candidate_id, v_recipient,
      jsonb_build_object('interviewId', new.id, 'version', new.version, 'startsAt', new.starts_at,
        'durationMinutes', new.duration_minutes, 'cancelledAt', new.cancelled_at,
        'revisionAt', v_revision_at),
      null, null, null, 'recruiting.interview:' || new.id || ':' || new.version || ':candidate', true
    );
  exception when raise_exception then
    if sqlerrm <> 'email_quota_exceeded' then raise; end if;
    perform private.write_audit(new.organization_id, 'recruiting.interview.mail_quota',
      'recruiting_application', new.application_id::text,
      jsonb_build_object('interviewId', new.id, 'version', new.version));
  end;
  return new;
end;
$$;

create trigger recruiting_queue_interview_email
after insert or update of version on public.recruiting_interviews
for each row execute function private.queue_recruiting_interview_email();
revoke all on function private.queue_recruiting_interview_email() from public, anon, authenticated;

-- Gone, superseded, revoked, or address-changed contexts return a suppression marker.
create function public.email_recruiting_interview_context(p_id uuid)
returns jsonb
language sql stable security definer set search_path = ''
as $$
  select coalesce((
    select jsonb_build_object('kind', 'recruiting_interview', 'params',
      jsonb_build_object('revision', jsonb_build_object(
        'id', i.id, 'startsAt', o.params -> 'startsAt', 'durationMinutes', o.params -> 'durationMinutes',
        'version', i.version, 'cancelledAt', o.params -> 'cancelledAt',
        'revisionAt', o.params -> 'revisionAt', 'locale', m.locale,
        'organizerEmail', m.organizer_email, 'recipientEmail', o.to_address),
        'prepared', p.payload
      ))
    from public.email_outbox o
    join public.recruiting_interviews i on i.id::text = o.params ->> 'interviewId'
      and i.organization_id = o.organization_id and i.version::text = o.params ->> 'version'
    join private.recruiting_interview_mail_identity m on m.interview_id = i.id
    join private.recruiting_interview_mail_settings s on s.organization_id = i.organization_id
      and s.organizer_email = m.organizer_email
    join public.recruiting_applications a on (a.organization_id, a.job_id, a.id) =
      (i.organization_id, i.job_id, i.application_id)
    join public.recruiting_candidates c on (c.organization_id, c.id) = (a.organization_id, a.candidate_id)
    left join private.recruiting_interview_mail_payloads p on p.outbox_id = o.id
    where o.id = p_id and o.kind = 'recruiting_interview' and private.recruiting_is_enabled(i.organization_id)
      and o.to_address::text = m.recipient_email and private.email_normalize(c.email) = m.recipient_email
  ), '{"kind":"recruiting_interview","params":{"superseded":true}}'::jsonb);
$$;

create function public.email_store_recruiting_interview_payload(p_id uuid, p_payload jsonb)
returns jsonb
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_payload jsonb;
begin
  if not exists (select 1 from public.email_outbox o
    where o.id = p_id and o.kind = 'recruiting_interview' and o.status = 'sending')
    or public.email_recruiting_interview_context(p_id) -> 'params' ->> 'superseded' = 'true' then
    raise exception 'not_found' using errcode = 'P0002';
  end if;
  insert into private.recruiting_interview_mail_payloads (outbox_id, payload)
  values (p_id, p_payload) on conflict (outbox_id) do nothing;
  select p.payload into v_payload from private.recruiting_interview_mail_payloads p where p.outbox_id = p_id;
  return v_payload;
end;
$$;

revoke all on function public.email_recruiting_interview_context(uuid),
  public.email_store_recruiting_interview_payload(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.email_recruiting_interview_context(uuid),
  public.email_store_recruiting_interview_payload(uuid, jsonb) to service_role;

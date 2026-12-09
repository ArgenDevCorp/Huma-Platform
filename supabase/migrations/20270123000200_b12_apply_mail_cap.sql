-- B12 review M1: public application verification mails counted toward the organization's daily
-- cap of 500, so anonymous visitors could exhaust the mail budget of the company (invitations,
-- receipts, absences). They leave the main cap like signature mails (decision 52) and get
-- their own caps per UTC day, independent of the main budget: per organization, per posting
-- and per address.

create or replace function private.email_daily_cap(p_org uuid)
returns integer
language sql stable set search_path = ''
as $$
  select 500 + (
    select count(*)::integer from public.email_outbox o
    where o.organization_id = p_org
      and o.created_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
      and o.status in ('queued', 'sending', 'sent', 'failed')
      and o.kind in ('signature_request', 'signature_reminder', 'signature_otp', 'signature_receipt',
                     'recruiting_apply_verification'));
$$;

create function private.recruiting_apply_mail_caps()
returns table (per_org integer, per_posting integer, per_address integer)
language sql immutable set search_path = ''
as $$ select 300, 100, 5 $$;
revoke all on function private.recruiting_apply_mail_caps() from public, anon, authenticated, service_role;

create or replace function private.queue_recruiting_public_capture_email(
  p_capture uuid, p_token_hash text, p_nonce text
)
returns void
language plpgsql security definer set search_path = ''
as $$
declare
  v_capture private.recruiting_public_captures;
  v_locale text;
  v_outbox_id uuid;
  v_day timestamptz := date_trunc('day', now() at time zone 'utc') at time zone 'utc';
  v_caps record;
begin
  select * into v_capture from private.recruiting_public_captures c
    where c.id = p_capture and c.token_hash = p_token_hash and c.confirmed_at is null
      and c.expires_at > clock_timestamp();
  if not found then return; end if;

  -- Same per-organization lock as email_enqueue's quota check, so concurrent captures do not
  -- overshoot these caps. The main quota is not enforced for this kind (see above).
  perform private.email_quota_lock(v_capture.organization_id);
  select * into v_caps from private.recruiting_apply_mail_caps();
  if (select count(*) from public.email_outbox o
      where o.organization_id = v_capture.organization_id and o.created_at >= v_day
        and o.kind = 'recruiting_apply_verification'
        and o.status in ('queued', 'sending', 'sent', 'failed')) >= v_caps.per_org
     or (select count(*) from private.recruiting_public_capture_mail m
         join private.recruiting_public_captures c on c.id = m.capture_id
         join public.email_outbox o on o.id = m.outbox_id
         where c.posting_id = v_capture.posting_id and o.created_at >= v_day
           and o.status in ('queued', 'sending', 'sent', 'failed')) >= v_caps.per_posting
     or (select count(*) from public.email_outbox o
         where o.organization_id = v_capture.organization_id and o.created_at >= v_day
           and o.kind = 'recruiting_apply_verification'
           and o.to_address = v_capture.email::extensions.citext
           and o.status in ('queued', 'sending', 'sent', 'failed')) >= v_caps.per_address then
    raise exception 'email_quota_exceeded' using errcode = 'P0001';
  end if;

  select case when o.default_locale like 'en%' then 'en' else 'es' end into v_locale
    from public.organizations o where o.id = v_capture.organization_id;
  v_outbox_id := private.email_enqueue(
    v_capture.organization_id, 'recruiting_apply_verification', null, null,
    'invitee', null, v_capture.email, '{}'::jsonb, null, null, null,
    'recruiting.apply:' || v_capture.id || ':' || v_capture.token_revision, false
  );
  insert into private.recruiting_public_capture_mail (capture_id, token_revision, outbox_id, nonce, locale)
    values (v_capture.id, v_capture.token_revision, v_outbox_id, p_nonce, v_locale)
    on conflict (capture_id, token_revision) do nothing;
end;
$$;
revoke all on function private.queue_recruiting_public_capture_email(uuid, text, text)
  from public, anon, authenticated, service_role;

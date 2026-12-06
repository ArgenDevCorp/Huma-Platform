-- B21 T2b: "new passkey" security mail through the B4 queue (decision 7).
--
-- A system mail like lead_notification: no organization (the passkey belongs to the user, not
-- to a company), recipient_type 'member' with the user id so email_render_context picks the
-- profile locale and first name without being redefined. Params carry the passkey's friendly
-- name only (escaped by the renderer); never tokens, credential ids or IPs.

-- The unnamed check of 20261211000000_email.sql (email_outbox_check2) only let lead_notification
-- go without organization. Recreated with a name and the new kind.
alter table public.email_outbox drop constraint if exists email_outbox_check2;
alter table public.email_outbox add constraint email_outbox_org_required_check
  check (organization_id is not null or kind in ('lead_notification', 'security_passkey_added'));

create or replace function public.auth_enqueue_security_mail(
  p_kind public.email_kind,
  p_user_id uuid,
  p_params jsonb,
  p_idempotency_key text
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_email text;
  v_name text;
begin
  if p_kind is distinct from 'security_passkey_added'::public.email_kind then
    raise exception 'invalid_kind' using errcode = '22023';
  end if;
  if p_user_id is null or p_idempotency_key is null or length(p_idempotency_key) not between 1 and 160 then
    raise exception 'invalid_arguments' using errcode = '22023';
  end if;
  select u.email into v_email from auth.users u where u.id = p_user_id;
  if v_email is null then
    return null;
  end if;
  v_name := left(coalesce(p_params ->> 'passkeyName', ''), 120);
  return private.email_enqueue(null, p_kind, p_kind::text, null, 'member', p_user_id, v_email,
    case when v_name = '' then '{}'::jsonb else jsonb_build_object('passkeyName', v_name) end,
    null, null, null, 'security:' || p_idempotency_key, false);
end;
$$;

revoke all on function public.auth_enqueue_security_mail(public.email_kind, uuid, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.auth_enqueue_security_mail(public.email_kind, uuid, jsonb, text)
  to service_role;

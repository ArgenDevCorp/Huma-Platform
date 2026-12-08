-- Derived links checked at use time (same fix as B14 for portal invitations).
--
-- send_document_for_signature, issue_signature_link (documents:edit),
-- send_generated_document_for_signature (document templates), dispatch_payslip_items and
-- reissue_payslip_links (payslips:edit) write signature_links, and assign_onboarding_buddy writes
-- onboarding_buddy_links. All are executable by `authenticated` and store whatever
-- {tokenNonce, tokenHash} they are given: a member with edit permission could store the hash of a
-- token of their choosing and then act through /sign as the employee (view, OTP, sign, decline)
-- or keep a /k kit link of their own.
--
-- The database cannot tell a derived pair from a planted one (it never sees LINK_SIGNING_SECRET),
-- so the Worker decides: before any public RPC of these flows it reads the stored nonce with
-- link_token_nonce (service_role only, no side effects) and re-derives the token with
-- isIssuedLinkHash (src/server/links/index.ts). A hash that is unknown or does not match is
-- answered `invalid` and the public RPC is never called. Existing rows are not rewritten: a link
-- that was derived correctly keeps working.
--
-- Not changed: absence_action_links (absence_assignment_notify), onboarding_pulse_invitations
-- (onboarding_pulse_issue) and survey_invitations (survey_stage_invites, survey_issue_lifecycle_
-- invites; launch_survey only consumes an invite set staged by the service role) are written by
-- service_role only; portal_invitations already go through portal_invitation_preview (B14);
-- invitations and preboarding_links hand the link to the issuer by design (copy link), so a
-- planted token gives the issuer nothing they could not already get.
--
-- Ordering rule: later than every migration in develop.

create function public.link_token_nonce(p_purpose text, p_token_hash text)
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
declare
  v_nonce text;
begin
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    return jsonb_build_object('found', false);
  end if;
  case p_purpose
    when 'signature' then
      select l.token_nonce into v_nonce from public.signature_links l where l.token_hash = p_token_hash;
    when 'buddy_kit' then
      select l.token_nonce into v_nonce from public.onboarding_buddy_links l where l.token_hash = p_token_hash;
    else
      raise exception 'invalid purpose' using errcode = '22023';
  end case;
  if not found then
    return jsonb_build_object('found', false);
  end if;
  return jsonb_build_object('found', true, 'nonce', v_nonce);
end;
$$;

comment on function public.link_token_nonce(text, text) is
  'Stored nonce of a derived link (signature, buddy_kit) so the Worker can re-derive the token with LINK_SIGNING_SECRET and reject a planted hash. service_role only.';

revoke all on function public.link_token_nonce(text, text) from public, anon, authenticated;
grant execute on function public.link_token_nonce(text, text) to service_role;

/**
 * B21 T2b: security notices for the user, queued as system mails (B4 outbox, organization null).
 * Only the passkey notice lives here: identity links and new TOTP factors are notified by
 * Supabase Auth itself (`identity_linked` / `mfa_factor_enrolled`, P7). Failures are logged and
 * never break the flow that triggered them.
 */
import { createAdminClient } from "../supabase";

export async function enqueuePasskeyAdded(
  userId: string,
  passkeyId: string,
  name: string | null,
): Promise<void> {
  const { error } = await createAdminClient().rpc("auth_enqueue_security_mail", {
    p_kind: "security_passkey_added",
    p_user_id: userId,
    p_params: name ? { passkeyName: name.slice(0, 120) } : {},
    p_idempotency_key: `passkey_added:${passkeyId}`,
  });
  if (error) console.error("auth.security_mail.enqueue_failed", error.code ?? "unknown");
}

/**
 * B21 decision 21 bis (default "yes"): a Google / Microsoft identity linked for the first time to
 * an account that existed before the flow is handled like a mail recovery, because whoever knew
 * the old password (or planted a passkey) does not necessarily control the mailbox:
 * other sessions closed, password replaced by 32 random bytes nobody knows, passkeys deleted,
 * audited. The notice is Supabase's own `identity_linked` mail (P7), whose text explains how to
 * create a new password. TOTP is kept (it only gives no access by itself).
 *
 * Fails closed and survives a retry: the user is marked (`app_metadata`, only the secret key
 * writes it) before anything else and the mark is removed only when every step worked. The
 * callback treats a marked user like a fresh link, because on the next attempt the identity is
 * no longer "created in this flow" and the reset would otherwise never happen.
 */
import { createAdminClient } from "../supabase";
import { writeAudit } from "./audit";
import { clearUserPasskeysChecked } from "./passkeys";

export const RESET_PENDING_FLAG = "huma_credentials_reset_pending";

/** True when an earlier callback started the reset of this user and could not finish it. */
export function resetPending(appMetadata: unknown): boolean {
  return (
    !!appMetadata &&
    typeof appMetadata === "object" &&
    (appMetadata as Record<string, unknown>)[RESET_PENDING_FLAG] === true
  );
}

function randomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

/** True when the old credentials are gone; false means the caller must not sign the user in. */
export async function resetCredentialsAfterLink(input: {
  userId: string;
  accessToken: string;
  provider: string;
  organizationId: string | null;
  alreadyPending?: boolean;
}): Promise<boolean> {
  const admin = createAdminClient();
  if (!input.alreadyPending) {
    const { error } = await admin.auth.admin.updateUserById(input.userId, {
      app_metadata: { [RESET_PENDING_FLAG]: true },
    });
    if (error) {
      console.error("auth.credential_reset.mark_failed");
      return false;
    }
  }
  const { error: signOutError } = await admin.auth.admin.signOut(input.accessToken, "others");
  if (signOutError) {
    console.error("auth.credential_reset.sign_out_failed");
    return false;
  }
  const { error: updateError } = await admin.auth.admin.updateUserById(input.userId, {
    password: randomPassword(),
  });
  if (updateError) {
    console.error("auth.credential_reset.password_failed");
    return false;
  }
  const passkeys = await clearUserPasskeysChecked(input.userId).catch(() => ({
    removed: 0,
    ok: false,
  }));
  if (!passkeys.ok) {
    console.error("auth.credential_reset.passkeys_failed");
    return false;
  }
  await writeAudit({
    organizationId: input.organizationId,
    actorUserId: input.userId,
    action: "auth.identity_linked",
    targetType: "user",
    targetId: input.userId,
    metadata: {
      provider: input.provider,
      credentials_reset: true,
      passkeys_removed: passkeys.removed,
    },
  });
  const { error: unmarkError } = await admin.auth.admin.updateUserById(input.userId, {
    app_metadata: { [RESET_PENDING_FLAG]: null },
  });
  // The old credentials are already gone: a leftover mark only repeats the reset next time.
  if (unmarkError) console.error("auth.credential_reset.unmark_failed");
  return true;
}

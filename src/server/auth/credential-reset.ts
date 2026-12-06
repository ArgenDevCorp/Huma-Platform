/**
 * B21 decision 21 bis (default "yes"): a Google / Microsoft identity linked for the first time to
 * an account that existed before the flow is handled like a mail recovery, because whoever knew
 * the old password (or planted a passkey) does not necessarily control the mailbox:
 * other sessions closed, password replaced by 32 random bytes nobody knows, passkeys deleted,
 * audited. The notice is Supabase's own `identity_linked` mail (P7), whose text explains how to
 * create a new password. TOTP is kept (it only gives no access by itself).
 */
import { createAdminClient } from "../supabase";
import { writeAudit } from "./audit";
import { clearUserPasskeys } from "./passkeys";

function randomPassword(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary);
}

export async function resetCredentialsAfterLink(input: {
  userId: string;
  accessToken: string;
  provider: string;
  organizationId: string | null;
}): Promise<void> {
  const admin = createAdminClient();
  const { error: signOutError } = await admin.auth.admin.signOut(input.accessToken, "others");
  if (signOutError) console.error("auth.credential_reset.sign_out_failed");
  const { error: updateError } = await admin.auth.admin.updateUserById(input.userId, {
    password: randomPassword(),
  });
  if (updateError) console.error("auth.credential_reset.password_failed");
  const removed = await clearUserPasskeys(input.userId).catch(() => {
    console.error("auth.credential_reset.passkeys_failed");
    return 0;
  });
  await writeAudit({
    organizationId: input.organizationId,
    actorUserId: input.userId,
    action: "auth.identity_linked",
    targetType: "user",
    targetId: input.userId,
    metadata: { provider: input.provider, credentials_reset: true, passkeys_removed: removed },
  });
}

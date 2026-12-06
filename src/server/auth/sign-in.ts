/**
 * One end of sign-in for every method (B21 decision 2): password, passkey and, later, Google,
 * Microsoft and the email code. Called once the method produced a Supabase token pair.
 */
import { createAdminClient } from "../supabase";
import { writeAudit } from "./audit";
import {
  clearAuthCookies,
  readActiveOrg,
  writeActiveOrg,
  writeTokens,
  type TokenPair,
} from "./cookies";
import type { LoginMethod } from "./login-methods";
import { loadSessionReadOnly, type Session } from "./session";

/** Where a signed-in user lands: the dashboard for members, the portal for portal-only users. */
export type HomePath = "/dashboard" | "/portal";

export function homeFor(session: Pick<Session, "memberships" | "employeeAccounts">): HomePath {
  return session.memberships.length === 0 && session.employeeAccounts.length > 0
    ? "/portal"
    : "/dashboard";
}

/** Organization for auth audit rows: the active membership, else the first portal account. */
export function auditOrgFor(
  session: Pick<Session, "activeOrganizationId" | "employeeAccounts">,
): string | null {
  return session.activeOrganizationId ?? session.employeeAccounts[0]?.organizationId ?? null;
}

export type FinishSignInResult =
  | { ok: true; home: HomePath; session: Session }
  | { ok: false; error: "no_access" };

/**
 * Reads the session for the new tokens without side effects. Neither an active member nor a
 * portal account (B14) → revokes that session and answers `no_access` without writing the
 * session cookies. Otherwise writes the cookies and audits `auth.login` with the method.
 */
export async function finishSignIn(
  tokens: TokenPair,
  options: { method: LoginMethod },
): Promise<FinishSignInResult> {
  const session = await loadSessionReadOnly({ accessToken: tokens.access_token });
  if (!session || (session.memberships.length === 0 && session.employeeAccounts.length === 0)) {
    const { error } = await createAdminClient().auth.admin.signOut(tokens.access_token, "local");
    if (error) console.error("auth.sign_in.revoke_failed");
    // Stale cookies of a previous session must not survive a rejected sign-in either.
    clearAuthCookies();
    return { ok: false, error: "no_access" };
  }
  writeTokens(tokens);
  if (session.activeOrganizationId && session.activeOrganizationId !== readActiveOrg()) {
    writeActiveOrg(session.activeOrganizationId);
  }
  await writeAudit({
    organizationId: auditOrgFor(session),
    actorUserId: session.user.id,
    action: "auth.login",
    targetType: "user",
    targetId: session.user.id,
    metadata: { method: options.method },
  });
  return { ok: true, home: homeFor(session), session };
}

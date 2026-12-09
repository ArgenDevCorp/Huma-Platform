/**
 * Server-side auth flows. Called only from server function handlers in
 * src/lib/auth.functions.ts.
 *
 * Email delivery (B4): invitations go through HUMA's own outbox
 * (src/server/invitations). Password-reset mails are sent by Supabase Auth,
 * which must use the provider's SMTP in staging/production (configured in the
 * Supabase dashboard, see docs/plan/PENDIENTES-USUARIO.md); locally they land
 * in the stack's Mailpit.
 */
import { getRequestUrl } from "@tanstack/react-start/server";
import { permissionRows } from "@/lib/admin/mapping";
import { serverEnv } from "../env";
import { createAdminClient } from "../supabase";
import { writeAudit } from "./audit";
import { createAuthClient } from "./clients";
import { clearAuthCookies, readActiveOrg, writeActiveOrg, writeTokens } from "./cookies";
import { sha256Hex } from "./crypto";
import { getSession, type MemberRole, type Session } from "./session";
import { clientIp } from "../request-ip";
import {
  authSubjects,
  captchaRequired,
  checkCaptcha,
  consumeAuthLimit,
  edgeBurstAllowed,
  INVITE_PREVIEW_LIMITS,
  recordAuthFailure,
  type AuthScope,
  type AuthSubjects,
} from "../security/auth-limits";
import { consumeRateLimit } from "../security/rate-limit";
import { resolveTurnstileConfig } from "../security/turnstile";

export {
  authCaptchaSiteKey,
  authTurnstileConfig,
  failAttempt,
  guardAttempt,
  type GuardedResult,
  type LimitError,
  type Result,
} from "./guard";
import {
  failAttempt,
  guardAttempt,
  hashKey,
  type GuardedResult,
  type LimitError,
  type Result,
} from "./guard";
export type LoginError = "invalid_credentials" | "no_access" | LimitError;

function isRateLimited(error: { status?: number; code?: string } | null): boolean {
  return !!error && (error.status === 429 || error.code === "over_request_rate_limit");
}

export { auditOrgFor, homeFor, type HomePath } from "./sign-in";
import { clearUserPasskeysChecked } from "./passkeys";
import { auditOrgFor, finishSignIn, type HomePath } from "./sign-in";

export async function login(
  email: string,
  password: string,
  captchaToken?: string,
): Promise<{ ok: true; home: HomePath } | { ok: false; error: LoginError; captcha: boolean }> {
  const guard = await guardAttempt("login", email, captchaToken);
  if (!guard.ok) return guard;
  const { data, error } = await createAuthClient().auth.signInWithPassword({ email, password });
  if (isRateLimited(error)) return { ok: false, error: "rate_limited", captcha: false };
  // One generic error for unknown email, wrong password or unconfirmed account,
  // so the response never reveals whether an account exists.
  if (error || !data.session) {
    const captcha = await failAttempt("login", guard.subjects);
    return { ok: false, error: "invalid_credentials", captcha };
  }

  const finished = await finishSignIn(data.session, { method: "password" });
  if (!finished.ok) return { ok: false, error: "no_access", captcha: false };
  return { ok: true, home: finished.home };
}

export async function logout(): Promise<void> {
  const session = await getSession().catch(() => null);
  if (session) {
    // Revokes this session's refresh token server-side (scope "local").
    const { error } = await createAdminClient().auth.admin.signOut(session.accessToken, "local");
    if (error) console.error("logout: revoke failed", error.message);
    await writeAudit({
      organizationId: auditOrgFor(session),
      actorUserId: session.user.id,
      action: "auth.logout",
      targetType: "user",
      targetId: session.user.id,
    });
  }
  clearAuthCookies();
}

export type ForgotError = LimitError;

/**
 * Turnstile is always required here (decision 2). The answer never depends on whether the
 * account exists: limits are counted per email hash for every address.
 */
export async function requestPasswordReset(
  email: string,
  captchaToken?: string,
): Promise<GuardedResult<ForgotError>> {
  const guard = await guardAttempt("forgot", email, captchaToken);
  if (!guard.ok) return guard;
  await sendPasswordReset(email);
  return { ok: true };
}

async function sendPasswordReset(email: string): Promise<void> {
  // Per-environment base (APP_URL set by the deploy); the request origin only locally. The
  // redirect must be in Supabase Auth's allow-list, otherwise Auth falls back to `site_url`.
  const origin = serverEnv.appUrl ?? getRequestUrl().origin;
  const { error } = await createAuthClient().auth.resetPasswordForEmail(email, {
    redirectTo: `${origin}/auth/reset-password`,
  });
  // Never surface the outcome: the caller always reports success.
  if (error && !isRateLimited(error)) console.error("password reset request failed", error.code);
}

/**
 * B21 decision 21 bis: "Crear contraseña" after an identity link reset the credentials. Sends
 * the recovery mail to the signed-in user's own address (no Turnstile: the session is the
 * proof), limited to 3 per hour per user.
 */
export async function sendOwnPasswordSetup(
  session: Session,
): Promise<Result<"rate_limited" | "failed">> {
  let allowed: boolean;
  try {
    allowed = await consumeRateLimit(createAdminClient(), "auth-own-reset", session.user.id, [
      { max: 3, windowSeconds: 3600 },
    ]);
  } catch {
    console.error("auth.own_reset.rate_limit_error");
    return { ok: false, error: "failed" };
  }
  if (!allowed) return { ok: false, error: "rate_limited" };
  await sendPasswordReset(session.user.email);
  return { ok: true };
}

export type ResetError = "invalid_link" | "weak_password" | "rate_limited" | "failed";

/**
 * Completes a recovery: obtains a session from the recovery link (token_hash
 * from a custom email template, or the access/refresh tokens the default
 * template puts in the URL fragment), sets the new password and signs the user in.
 */
export async function resetPassword(input: {
  password: string;
  tokenHash?: string;
  accessToken?: string;
  refreshToken?: string;
}): Promise<Result<ResetError>> {
  // Strict per-IP limit only: the recovery token itself is the secret (no captcha here).
  const guard = await guardAttempt("reset", null, undefined);
  if (!guard.ok) return { ok: false, error: guard.error === "failed" ? "failed" : "rate_limited" };
  const auth = createAuthClient();
  if (input.tokenHash) {
    const { error } = await auth.auth.verifyOtp({ token_hash: input.tokenHash, type: "recovery" });
    if (error) return { ok: false, error: isRateLimited(error) ? "rate_limited" : "invalid_link" };
  } else if (input.accessToken && input.refreshToken) {
    const { error } = await auth.auth.setSession({
      access_token: input.accessToken,
      refresh_token: input.refreshToken,
    });
    if (error) return { ok: false, error: "invalid_link" };
  } else {
    return { ok: false, error: "invalid_link" };
  }

  const { data: userData, error: updateError } = await auth.auth.updateUser({
    password: input.password,
  });
  if (updateError) {
    if (updateError.code === "weak_password" || updateError.code === "same_password") {
      return { ok: false, error: "weak_password" };
    }
    return { ok: false, error: isRateLimited(updateError) ? "rate_limited" : "invalid_link" };
  }
  const { data } = await auth.auth.getSession();
  if (data.session) {
    // A password reset must evict whoever else holds a session (e.g. a stolen
    // refresh token); updateUser alone leaves every other session alive.
    const { error } = await createAdminClient().auth.admin.signOut(
      data.session.access_token,
      "others",
    );
    if (error) console.error("password reset: revoking other sessions failed", error.message);
    writeTokens(data.session);
  }
  // B21 decision 21 bis (default "yes"): recovering the account by mail also removes the
  // passkeys, so a passkey planted by whoever held the account does not survive. The password
  // is already replaced, so a failure does not undo the recovery, but it is audited (support
  // runs `admin:auth-support --delete-passkeys`) instead of being swallowed.
  if (userData.user?.id) {
    const passkeys = await clearUserPasskeysChecked(userData.user.id).catch(() => ({
      removed: 0,
      ok: false,
    }));
    if (passkeys.removed > 0) {
      await writeAudit({
        actorUserId: userData.user.id,
        action: "auth.passkeys_cleared",
        targetType: "user",
        targetId: userData.user.id,
        metadata: { reason: "password_reset", count: passkeys.removed },
      });
    }
    if (!passkeys.ok) {
      console.error("password reset: clearing passkeys failed");
      await writeAudit({
        actorUserId: userData.user.id,
        action: "auth.passkeys_clear_failed",
        targetType: "user",
        targetId: userData.user.id,
        metadata: { reason: "password_reset", removed: passkeys.removed },
      });
    }
  }
  await writeAudit({
    actorUserId: userData.user?.id ?? null,
    action: "auth.password_reset",
    targetType: "user",
    targetId: userData.user?.id,
  });
  return { ok: true };
}

type InvitationRow = {
  id: string;
  organization_id: string;
  email: string;
  role: MemberRole;
  expires_at: string;
  accepted_at: string | null;
  revoked_at: string | null;
  /** Initial matrix chosen when inviting (B9); applied only to leader/member. */
  module_permissions?: unknown;
  organizations: { name: string } | null;
};

async function findPendingInvitation(token: string): Promise<InvitationRow | null> {
  if (!/^[A-Za-z0-9_-]{20,200}$/.test(token)) return null;
  const { data, error } = await createAdminClient()
    .from("invitations")
    .select(
      "id, organization_id, email, role, expires_at, accepted_at, revoked_at, module_permissions, organizations(name)",
    )
    .eq("token_hash", await sha256Hex(token))
    .maybeSingle();
  if (error) {
    console.error("invitation lookup failed", error.message);
    return null;
  }
  const row = data as unknown as InvitationRow | null;
  if (!row || row.accepted_at || row.revoked_at) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  return row;
}

export type InvitationPreview = {
  email: string;
  organizationName: string;
  role: MemberRole;
  /** B21 part C: the organization requires SSO; accept only with these providers. */
  ssoProviders: ("google" | "microsoft")[] | null;
};

export async function previewInvitation(token: string): Promise<InvitationPreview | null> {
  // Token lookups per IP: an over-limit answer looks like an invalid link.
  try {
    const subjects = await authSubjects(clientIp(), null, hashKey());
    const allowed = await consumeRateLimit(
      createAdminClient(),
      "auth-invite-preview",
      subjects.ip,
      INVITE_PREVIEW_LIMITS,
    );
    if (!allowed) return null;
  } catch {
    console.error("auth.invite_preview.rate_limit_error");
    return null;
  }
  const row = await findPendingInvitation(token);
  if (!row) return null;
  const { orgSsoProviders } = await import("./sso-policy");
  const ssoProviders =
    row.role === "owner" ? null : await orgSsoProviders(row.organization_id).catch(() => null);
  return {
    email: row.email,
    organizationName: row.organizations?.name ?? "",
    role: row.role,
    ssoProviders,
  };
}

export type AcceptError =
  | "invalid_invitation"
  | "email_mismatch"
  | "existing_account_password"
  | "already_member"
  | "weak_password"
  | "sso_required"
  | LimitError;

export async function acceptInvitation(input: {
  token: string;
  firstName: string;
  lastName: string;
  password: string;
  captchaToken?: string;
}): Promise<GuardedResult<AcceptError>> {
  const guard = await guardAttempt("accept", null, input.captchaToken);
  if (!guard.ok) return guard;
  const result = await acceptInvitationUnguarded(input);
  if (result.ok) return result;
  // A wrong token or a wrong password of an existing account count as failures.
  const counts =
    result.error === "invalid_invitation" || result.error === "existing_account_password";
  const captcha = counts ? await failAttempt("accept", guard.subjects) : false;
  return { ok: false, error: result.error, captcha };
}

async function acceptInvitationUnguarded(input: {
  token: string;
  firstName: string;
  lastName: string;
  password: string;
}): Promise<Result<AcceptError>> {
  const invitation = await findPendingInvitation(input.token);
  if (!invitation) return { ok: false, error: "invalid_invitation" };
  const email = invitation.email.toLowerCase();
  // B21 decision 30: an organization that requires SSO only accepts with its provider.
  if (invitation.role !== "owner") {
    const { orgSsoProviders } = await import("./sso-policy");
    const sso = await orgSsoProviders(invitation.organization_id).catch(() => [] as const);
    if (sso !== null) return { ok: false, error: "sso_required" };
  }

  // Someone already signed in as a different person must not consume this invite.
  const current = await getSession().catch(() => null);
  if (current && current.user.email.toLowerCase() !== email) {
    return { ok: false, error: "email_mismatch" };
  }

  const admin = createAdminClient();

  // Claim the invitation first and atomically, so a token is consumed at most once and a
  // concurrent submit cannot create (and later roll back) an account for the same invite.
  const nowIso = new Date().toISOString();
  const claimed = await admin
    .from("invitations")
    .update({ accepted_at: nowIso })
    .eq("id", invitation.id)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .select("id");
  if (claimed.error || !claimed.data?.length) return { ok: false, error: "invalid_invitation" };
  const unclaim = async () => {
    await admin
      .from("invitations")
      .update({ accepted_at: null })
      .eq("id", invitation.id)
      .eq("accepted_at", nowIso);
  };

  let userId: string;
  let createdUser = false;
  const created = await admin.auth.admin.createUser({
    email,
    password: input.password,
    email_confirm: true, // the invitation link proves control of the mailbox
    user_metadata: { first_name: input.firstName, last_name: input.lastName, locale: "es" },
  });
  if (created.data.user) {
    userId = created.data.user.id;
    createdUser = true;
  } else if (created.error?.code === "email_exists") {
    // B21 decision 20 (b): a user pre-created without password by an unfinished OAuth
    // acceptance gets this password, so nobody can block an invitation of someone else by
    // starting an OAuth flow with it.
    const placeholderId = await placeholderForEmail(email);
    if (placeholderId) {
      const { error } = await admin.auth.admin.updateUserById(placeholderId, {
        password: input.password,
        app_metadata: { huma_placeholder: null },
        user_metadata: { first_name: input.firstName, last_name: input.lastName, locale: "es" },
      });
      if (error) {
        await unclaim();
        if (error.code === "weak_password") return { ok: false, error: "weak_password" };
        console.error("accept invitation: placeholder update failed", error.code);
        return { ok: false, error: "failed" };
      }
      userId = placeholderId;
    } else {
      // Existing account: link it only if the person proves they own it.
      const signIn = await createAuthClient().auth.signInWithPassword({
        email,
        password: input.password,
      });
      if (signIn.error || !signIn.data.user) {
        await unclaim();
        return { ok: false, error: "existing_account_password" };
      }
      userId = signIn.data.user.id;
    }
  } else {
    await unclaim();
    if (created.error?.code === "weak_password") return { ok: false, error: "weak_password" };
    console.error("accept invitation: createUser failed", created.error?.code);
    return { ok: false, error: "failed" };
  }

  const granted = await grantInvitation({
    invitation,
    userId,
    createdUser,
    method: "password",
    unclaim,
  });
  if (!granted.ok) return granted;

  const signIn = await createAuthClient().auth.signInWithPassword({
    email,
    password: input.password,
  });
  if (signIn.data.session) {
    writeTokens(signIn.data.session);
    writeActiveOrg(invitation.organization_id);
  }
  return { ok: true };
}

/** B21 decision 20: the id of a pre-created user without access for this email, if any. */
export async function placeholderForEmail(email: string): Promise<string | null> {
  const { data, error } = await createAdminClient().rpc("auth_placeholder_for_email", {
    p_email: email,
  });
  if (error) {
    console.error("auth.placeholder_lookup_failed", error.code);
    return null;
  }
  return typeof data === "string" ? data : null;
}

export type AcceptMethod = "password" | "google" | "microsoft";

/**
 * Membership, initial permissions and audit for a claimed invitation, with the same
 * compensation as before B21: if anything fails, nothing of the acceptance remains (the
 * invitation is unclaimed and a user created for it is deleted).
 */
async function grantInvitation(input: {
  invitation: InvitationRow;
  userId: string;
  createdUser: boolean;
  method: AcceptMethod;
  unclaim: () => Promise<void>;
}): Promise<Result<AcceptError>> {
  const { invitation, userId, createdUser, unclaim } = input;
  const admin = createAdminClient();
  const rollbackUser = async () => {
    if (createdUser) await admin.auth.admin.deleteUser(userId);
  };

  const membership = await admin
    .from("memberships")
    .insert({ organization_id: invitation.organization_id, user_id: userId, role: invitation.role })
    .select("id")
    .single();
  if (membership.error) {
    await unclaim();
    await rollbackUser();
    if (membership.error.code === "23505") return { ok: false, error: "already_member" };
    console.error("accept invitation: membership insert failed", membership.error.message);
    return { ok: false, error: "failed" };
  }

  // Initial module permissions chosen in the invitation (leader/member only), inside the
  // same compensation block: if they cannot be written, nothing of the acceptance remains.
  const rows = permissionRows(membership.data.id, invitation.role, invitation.module_permissions);
  if (rows.length) {
    const granted = await admin.from("module_permissions").insert(rows);
    if (granted.error) {
      await admin.from("memberships").delete().eq("id", membership.data.id);
      await unclaim();
      await rollbackUser();
      console.error("accept invitation: permissions insert failed", granted.error.code);
      return { ok: false, error: "failed" };
    }
  }

  await writeAudit({
    organizationId: invitation.organization_id,
    actorUserId: userId,
    action: "invitation.accepted",
    targetType: "invitation",
    targetId: invitation.id,
    metadata: {
      role: invitation.role,
      membership_id: membership.data.id,
      new_user: createdUser,
      method: input.method,
      permissions: Object.fromEntries(rows.map((r) => [r.module, r.access])),
    },
  });
  return { ok: true };
}

/** A pending invitation by id (OAuth callback: the cookie keeps the id, never the token). */
export async function findPendingInvitationById(id: string): Promise<InvitationRow | null> {
  const { data, error } = await createAdminClient()
    .from("invitations")
    .select(
      "id, organization_id, email, role, expires_at, accepted_at, revoked_at, module_permissions, organizations(name)",
    )
    .eq("id", id)
    .maybeSingle();
  if (error) {
    console.error("invitation lookup failed", error.message);
    return null;
  }
  const row = data as unknown as InvitationRow | null;
  if (!row || row.accepted_at || row.revoked_at) return null;
  if (new Date(row.expires_at).getTime() <= Date.now()) return null;
  return row;
}

export { findPendingInvitation, type InvitationRow };

/**
 * B21 T6: shared core for accepting without password (OAuth callback). Claims atomically, then
 * membership, permissions, audit and compensation like the password path, and removes the
 * placeholder mark (decision 20).
 */
export async function claimInvitationForUser(input: {
  invitation: InvitationRow;
  userId: string;
  createdUser: boolean;
  method: AcceptMethod;
}): Promise<Result<AcceptError>> {
  const admin = createAdminClient();
  const nowIso = new Date().toISOString();
  const claimed = await admin
    .from("invitations")
    .update({ accepted_at: nowIso })
    .eq("id", input.invitation.id)
    .is("accepted_at", null)
    .is("revoked_at", null)
    .gt("expires_at", nowIso)
    .select("id");
  if (claimed.error || !claimed.data?.length) return { ok: false, error: "invalid_invitation" };
  const unclaim = async () => {
    await admin
      .from("invitations")
      .update({ accepted_at: null })
      .eq("id", input.invitation.id)
      .eq("accepted_at", nowIso);
  };
  const granted = await grantInvitation({ ...input, unclaim });
  if (!granted.ok) return granted;
  const { error } = await admin.auth.admin.updateUserById(input.userId, {
    app_metadata: { huma_placeholder: null },
  });
  if (error) console.error("auth.placeholder_unmark_failed", error.code);
  return { ok: true };
}

/** Switches the active organization; only to one the user is an active member of. */
export async function switchOrganization(organizationId: string): Promise<boolean> {
  const session = await getSession();
  if (!session?.memberships.some((m) => m.organizationId === organizationId)) return false;
  if (readActiveOrg() !== organizationId) writeActiveOrg(organizationId);
  return true;
}

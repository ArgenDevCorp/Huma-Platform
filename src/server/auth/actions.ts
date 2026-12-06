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

/** Errors of the shared limits (B10 A3). `failed` = the counters could not be read. */
export type LimitError = "rate_limited" | "captcha_required" | "captcha_invalid" | "failed";
export type LoginError = "invalid_credentials" | "no_access" | LimitError;
export type Result<E extends string> = { ok: true } | { ok: false; error: E };
/** Failures also say whether the next attempt needs the Turnstile widget. */
export type GuardedResult<E extends string> =
  | { ok: true }
  | { ok: false; error: E; captcha: boolean };

export function authTurnstileConfig() {
  return resolveTurnstileConfig({
    appEnv: serverEnv.appEnv,
    secretKey: serverEnv.turnstileSecretKey,
    siteKey: serverEnv.turnstileSiteKey,
  });
}

/** Public site key for the auth widgets (null = Turnstile not configured here). */
export function authCaptchaSiteKey(): string | null {
  const config = authTurnstileConfig();
  return config.status === "enabled" ? config.siteKey : null;
}

function hashKey(): string | undefined {
  try {
    return serverEnv.linkSigningSecret;
  } catch {
    return undefined;
  }
}

type Guard =
  | { ok: true; subjects: AuthSubjects }
  | { ok: false; error: LimitError; captcha: boolean };

/**
 * Runs the three layers of decision 2 before an auth attempt: edge burst barrier, strict
 * counters, and Turnstile when required. Fails closed when the counters cannot be read.
 */
export async function guardAttempt(
  scope: AuthScope,
  email: string | null,
  captchaToken: string | undefined,
): Promise<Guard> {
  const ip = clientIp();
  const subjects = await authSubjects(ip, email, hashKey());
  if (!(await edgeBurstAllowed(`${scope}:${subjects.ip}`))) {
    return { ok: false, error: "rate_limited", captcha: false };
  }
  const admin = createAdminClient();
  let needsCaptcha: boolean;
  try {
    if (!(await consumeAuthLimit(admin, scope, subjects))) {
      return { ok: false, error: "rate_limited", captcha: false };
    }
    needsCaptcha = await captchaRequired(admin, scope, subjects);
  } catch {
    console.error(`auth.${scope}.rate_limit_error`);
    return { ok: false, error: "failed", captcha: false };
  }
  if (needsCaptcha) {
    const check = await checkCaptcha(authTurnstileConfig(), captchaToken, ip);
    if (!check.ok) return { ok: false, error: check.code, captcha: true };
  }
  return { ok: true, subjects };
}

/** Counts a failure and tells whether the next attempt needs the widget. */
export async function failAttempt(scope: AuthScope, subjects: AuthSubjects): Promise<boolean> {
  const admin = createAdminClient();
  try {
    await recordAuthFailure(admin, scope, subjects);
    return await captchaRequired(admin, scope, subjects);
  } catch {
    console.error(`auth.${scope}.rate_limit_error`);
    return true;
  }
}

function isRateLimited(error: { status?: number; code?: string } | null): boolean {
  return !!error && (error.status === 429 || error.code === "over_request_rate_limit");
}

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

  writeTokens(data.session);
  const session = await getSession({
    accessToken: data.session.access_token,
    refreshToken: data.session.refresh_token,
  });
  if (!session || (session.memberships.length === 0 && session.employeeAccounts.length === 0)) {
    // Authenticated but neither an active member nor a portal account (B14): nothing to show.
    if (session) await createAdminClient().auth.admin.signOut(session.accessToken, "local");
    clearAuthCookies();
    return { ok: false, error: "no_access", captcha: false };
  }
  await writeAudit({
    organizationId: auditOrgFor(session),
    actorUserId: session.user.id,
    action: "auth.login",
    targetType: "user",
    targetId: session.user.id,
  });
  return { ok: true, home: homeFor(session) };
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

export type InvitationPreview = { email: string; organizationName: string; role: MemberRole };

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
  return row
    ? { email: row.email, organizationName: row.organizations?.name ?? "", role: row.role }
    : null;
}

export type AcceptError =
  | "invalid_invitation"
  | "email_mismatch"
  | "existing_account_password"
  | "already_member"
  | "weak_password"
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
  } else {
    await unclaim();
    if (created.error?.code === "weak_password") return { ok: false, error: "weak_password" };
    console.error("accept invitation: createUser failed", created.error?.code);
    return { ok: false, error: "failed" };
  }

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
      permissions: Object.fromEntries(rows.map((r) => [r.module, r.access])),
    },
  });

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

/** Switches the active organization; only to one the user is an active member of. */
export async function switchOrganization(organizationId: string): Promise<boolean> {
  const session = await getSession();
  if (!session?.memberships.some((m) => m.organizationId === organizationId)) return false;
  if (readActiveOrg() !== organizationId) writeActiveOrg(organizationId);
  return true;
}

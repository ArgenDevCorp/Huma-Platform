/**
 * B21 part B (T6, decisions 16 to 21 bis): Google and Microsoft sign-in with PKCE run by the
 * Worker. The browser only navigates to Supabase's `authorize` URL and comes back to the
 * `/auth/callback` server route; tokens never reach it, and `provider_token` /
 * `provider_refresh_token` are dropped without being stored or logged.
 *
 * These checks are UX, not the security barrier (anyone can run the OAuth flow directly
 * against Supabase with the publishable key): the barriers are the provider configuration
 * (Supabase, Entra `xms_edov`, organizations tenant) and the database.
 */
import { getRequestUrl } from "@tanstack/react-start/server";
import { hashLinkToken } from "../links";
import { clientIp } from "../request-ip";
import { serverEnv } from "../env";
import { createAdminClient } from "../supabase";
import {
  claimInvitationForUser,
  findPendingInvitation,
  findPendingInvitationById,
  type InvitationRow,
} from "./actions";
import { authRest } from "./auth-rest";
import { sessionOriginHeaders } from "./clients";
import { readTokens, writeActiveOrg, writePortalOrg } from "./cookies";
import { resetCredentialsAfterLink, resetPending } from "./credential-reset";
import { failAttempt, guardAttempt, type LimitError } from "./guard";
import {
  IDENTITIES_ACK_KEY,
  linkedToExistingUser,
  nextAcknowledged,
  readClaims,
  unacknowledgedLink,
  SUPABASE_PROVIDER,
  type ProviderClaims,
  type RawIdentity,
} from "./identity-claims";
import { isMethodEnabled } from "./login-methods";
import { getMfaState } from "./mfa";
import {
  codeChallengeS256,
  createCodeVerifier,
  takeOAuthState,
  writeOAuthState,
  type OAuthIntent,
  type OAuthProvider,
  type OAuthState,
} from "./oauth-state";
import { PORTAL_TOKEN, portalLinkIssued } from "./portal-accept";
import { safeRedirect } from "./redirect";
import { getSession, loadSessionReadOnly, type Session } from "./session";
import { finishSignIn } from "./sign-in";

export type OAuthStartError =
  | "method_disabled"
  | "invalid_invitation"
  | "email_mismatch"
  | "not_allowed"
  | LimitError;

/** Errors shown by /login and the acceptance screens (`?error=`). */
export type CallbackError =
  | "sso_failed"
  | "sso_no_account"
  | "email_mismatch"
  | "email_unverified"
  | "personal_account"
  | "no_access"
  | "invalid_invitation"
  | "already_member"
  | "sso_tenant_mismatch"
  | "method_disabled";

export type StartInput = {
  provider: OAuthProvider;
  intent: OAuthIntent;
  inviteToken?: string;
  firstName?: string;
  lastName?: string;
  redirect?: string;
};

function signingKey(): string {
  return serverEnv.linkSigningSecret;
}

/** APP_URL in staging and production; the request origin only locally (per-host cookies). */
function appOrigin(): string {
  return serverEnv.appUrl ?? getRequestUrl().origin;
}

/** Same query as `_handleProviderSignIn` of @supabase/auth-js 2.120 (PKCE, s256). */
export function buildAuthorizeUrl(input: {
  supabaseUrl: string;
  provider: OAuthProvider;
  redirectTo: string;
  codeChallenge: string;
}): string {
  const params = new URLSearchParams({
    provider: SUPABASE_PROVIDER[input.provider],
    redirect_to: input.redirectTo,
    scopes: "openid email profile",
    code_challenge: input.codeChallenge,
    code_challenge_method: "s256",
  });
  if (input.provider === "google") params.set("prompt", "select_account");
  return `${input.supabaseUrl}/auth/v1/authorize?${params.toString()}`;
}

async function precreateUser(
  email: string,
  firstName: string | undefined,
  lastName: string | undefined,
): Promise<string | null> {
  const { data, error } = await createAdminClient().auth.admin.createUser({
    email,
    email_confirm: true, // the invitation link proves control of the mailbox
    user_metadata: { first_name: firstName ?? "", last_name: lastName ?? "", locale: "es" },
    app_metadata: { huma_placeholder: true },
  });
  if (data.user) return data.user.id;
  // Existing user (or a placeholder of a previous attempt, decision 20): go on without one.
  if (error?.code !== "email_exists") console.error("auth.oauth.precreate_failed", error?.code);
  return null;
}

type PortalPreview = { email: string; organizationId?: string };

async function portalPreview(tokenHash: string): Promise<PortalPreview | null> {
  const { data, error } = await createAdminClient().rpc("portal_invitation_preview", {
    p_token_hash: tokenHash,
    p_ip: clientIp(),
  });
  const r = (data ?? {}) as Record<string, unknown>;
  if (error || r.status !== "ok" || typeof r.email !== "string") return null;
  // Only an invitation whose nonce re-derives this hash (a records:edit caller cannot plant one).
  if (!(await portalLinkIssued(r, tokenHash, () => serverEnv.linkSigningSecret))) return null;
  return { email: r.email.toLowerCase() };
}

export async function startOAuth(
  input: StartInput,
): Promise<{ ok: true; url: string } | { ok: false; error: OAuthStartError; captcha?: boolean }> {
  if (!isMethodEnabled(serverEnv.authMethods, input.provider)) {
    return { ok: false, error: "method_disabled" };
  }
  const guard = await guardAttempt("oauth_start", null, undefined);
  if (!guard.ok) return guard;
  const startedAt = Date.now();
  const current = await getSession().catch(() => null);

  const state: OAuthState = {
    verifier: createCodeVerifier(),
    provider: input.provider,
    intent: input.intent,
    redirect: safeRedirect(input.redirect, "/dashboard"),
    initiatorUserId: current?.user.id ?? null,
    startedAt,
  };

  if (input.intent === "accept" || input.intent === "accept_portal") {
    // Same validation as the password acceptance (limit `accept`), without claiming.
    const acceptGuard = await guardAttempt("accept", null, undefined);
    if (!acceptGuard.ok) return acceptGuard;
    const token = input.inviteToken ?? "";
    let email: string;
    if (input.intent === "accept") {
      const invitation = await findPendingInvitation(token);
      if (!invitation) {
        await failAttempt("accept", acceptGuard.subjects);
        return { ok: false, error: "invalid_invitation" };
      }
      email = invitation.email.toLowerCase();
      state.invitationId = invitation.id;
    } else {
      if (!PORTAL_TOKEN.test(token)) return { ok: false, error: "invalid_invitation" };
      const tokenHash = await hashLinkToken(token);
      const preview = await portalPreview(tokenHash);
      if (!preview) {
        await failAttempt("accept", acceptGuard.subjects);
        return { ok: false, error: "invalid_invitation" };
      }
      email = preview.email;
      state.portalTokenHash = tokenHash;
    }
    if (current && current.user.email.toLowerCase() !== email) {
      return { ok: false, error: "email_mismatch" };
    }
    if (!current) {
      const placeholder = await precreateUser(email, input.firstName, input.lastName);
      if (placeholder) state.placeholderUserId = placeholder;
    }
  } else if (input.intent === "test") {
    // Part C: only an owner or admin of the active organization tests a connection.
    const active = current?.memberships.find(
      (m) => m.organizationId === current.activeOrganizationId,
    );
    if (!active || (active.role !== "owner" && active.role !== "admin")) {
      return { ok: false, error: "not_allowed" };
    }
    state.redirect = "/dashboard/admin";
  }

  await writeOAuthState(state, signingKey());
  return {
    ok: true,
    url: buildAuthorizeUrl({
      supabaseUrl: serverEnv.supabaseUrl,
      provider: input.provider,
      redirectTo: `${appOrigin()}/auth/callback`,
      codeChallenge: await codeChallengeS256(state.verifier),
    }),
  };
}

// ---------------------------------------------------------------------------
// Callback
// ---------------------------------------------------------------------------

type TokenResponse = {
  access_token?: string;
  refresh_token?: string;
  user?: { id?: string; email?: string; created_at?: string };
  // provider_token / provider_refresh_token are ignored on purpose.
};

type Tokens = { access_token: string; refresh_token: string };

/** Hook for part C (`sso_record_login`); a no-op until then. */
export type SsoRecorder = (input: {
  accessToken: string;
  userId: string;
  claims: ProviderClaims;
}) => Promise<void>;

export type CallbackDeps = {
  /** Part C: records the SSO session before the access step is computed. */
  recordSso?: SsoRecorder;
  /** Part C: access step (`ok | challenge | enroll | sso`); defaults to the MFA step. */
  accessStep?: (session: Session) => Promise<string>;
  /** Part C, intent `accept` with SSO required: true when the claims match the org. */
  ssoAllowsInvitation?: (invitation: InvitationRow, claims: ProviderClaims) => Promise<boolean>;
};

function loginError(error: CallbackError, intent?: OAuthIntent): string {
  if (intent === "test") return `/dashboard/admin?sso_error=${error}`;
  return `/login?error=${error}`;
}

async function revoke(accessToken: string): Promise<void> {
  const { error } = await createAdminClient().auth.admin.signOut(accessToken, "local");
  if (error) console.error("auth.oauth.revoke_failed");
}

async function dropPlaceholder(state: OAuthState): Promise<void> {
  if (!state.placeholderUserId) return;
  // Only while it still has no access (no membership, no portal account).
  const admin = createAdminClient();
  const [{ count: members }, { count: accounts }] = await Promise.all([
    admin
      .from("memberships")
      .select("id", { count: "exact", head: true })
      .eq("user_id", state.placeholderUserId),
    admin
      .from("employee_accounts")
      .select("id", { count: "exact", head: true })
      .eq("user_id", state.placeholderUserId),
  ]);
  if ((members ?? 1) === 0 && (accounts ?? 1) === 0) {
    // Still a placeholder (a password acceptance may have turned it into a real account).
    const { data: current } = await admin.auth.admin.getUserById(state.placeholderUserId);
    if (current?.user?.app_metadata?.huma_placeholder !== true) return;
    const { error } = await admin.auth.admin.deleteUser(state.placeholderUserId);
    if (error) console.error("auth.oauth.placeholder_delete_failed");
  }
}

async function nextStep(session: Session, deps: CallbackDeps): Promise<string> {
  if (deps.accessStep) return deps.accessStep(session);
  return (await getMfaState(session)).step;
}

/** Destination after a successful callback: the target, or /login when a step is missing. */
function afterSignIn(step: string, target: string): string {
  return step === "ok" ? target : `/login?redirect=${encodeURIComponent(target)}`;
}

/**
 * Handles `/auth/callback`. Returns a relative Location (the route answers 303). Never writes
 * cookies before the result is known, except the one-use state cookie, always deleted.
 */
export async function handleOAuthCallback(url: URL, deps: CallbackDeps = {}): Promise<string> {
  const guard = await guardAttempt("oauth_callback", null, undefined);
  if (!guard.ok) return loginError("sso_failed");
  const state = await takeOAuthState(signingKey());
  if (!state) {
    await failAttempt("oauth_callback", guard.subjects);
    return loginError("sso_failed");
  }
  const fail = (error: CallbackError) =>
    state.intent === "accept" || state.intent === "accept_portal"
      ? `/login?error=${error}`
      : loginError(error, state.intent);

  if (!isMethodEnabled(serverEnv.authMethods, state.provider)) return fail("method_disabled");

  const providerError = url.searchParams.get("error");
  const code = url.searchParams.get("code");
  if (providerError || !code) {
    // error_description is never shown or logged raw.
    const errorCode = url.searchParams.get("error_code");
    if (errorCode === "signup_disabled") return fail("sso_no_account");
    if (providerError) console.error("auth.oauth.provider_error", errorCode ?? "unknown");
    return fail("sso_failed");
  }
  if (code.length > 512) return fail("sso_failed");

  const exchanged = await authRest<TokenResponse>("POST", "/token?grant_type=pkce", {
    body: { auth_code: code, code_verifier: state.verifier },
    headers: sessionOriginHeaders(),
  });
  if (!exchanged.ok || !exchanged.data?.access_token || !exchanged.data.refresh_token) {
    await failAttempt("oauth_callback", guard.subjects);
    if (!exchanged.ok) console.error("auth.oauth.exchange_failed", exchanged.code ?? "unknown");
    return fail("sso_failed");
  }
  const tokens: Tokens = {
    access_token: exchanged.data.access_token,
    refresh_token: exchanged.data.refresh_token,
  };

  const session = await loadSessionReadOnly({ accessToken: tokens.access_token });
  if (!session) {
    await revoke(tokens.access_token);
    return fail("sso_failed");
  }
  const { data: full, error: userError } = await createAdminClient().auth.admin.getUserById(
    session.user.id,
  );
  if (userError || !full.user) {
    await revoke(tokens.access_token);
    return fail("sso_failed");
  }
  const identities = (full.user.identities ?? []) as RawIdentity[];
  // Bound to the identity this flow used (newest across providers, used after startedAt): an
  // edited authorize URL must not satisfy the SSO of another provider with old claims.
  const claimsResult = readClaims(identities, state.provider, full.user.email, state.startedAt);
  if (!claimsResult.ok) {
    await revoke(tokens.access_token);
    await dropPlaceholder(state);
    const map: Record<string, CallbackError> = {
      email_mismatch: "email_mismatch",
      email_unverified: "email_unverified",
      personal_account: "personal_account",
    };
    return fail(map[claimsResult.error] ?? "sso_failed");
  }
  const claims = claimsResult.claims;
  const userId = session.user.id;

  // Intent `test`: the session that comes back must be the initiator's.
  if (state.intent === "test" && state.initiatorUserId !== userId) {
    await revoke(tokens.access_token);
    return loginError("email_mismatch", "test");
  }

  // Decision 21 bis: identity created in this flow on a user that existed before it, a reset
  // that an earlier callback started and could not finish (the mark survives the retry), or a
  // provider identity linked earlier that no successful callback reviewed yet (Supabase links it
  // before HUMA's callback runs, so a callback that failed early must not skip the reset).
  const pendingReset = resetPending(full.user.app_metadata);
  const reset =
    state.initiatorUserId !== userId &&
    (pendingReset ||
      linkedToExistingUser({
        identityCreatedAt: claims.identityCreatedAt,
        userCreatedAt: full.user.created_at,
        startedAt: state.startedAt,
      }) ||
      unacknowledgedLink({
        identities,
        appMetadata: full.user.app_metadata,
        userCreatedAt: full.user.created_at,
      }));

  let target = state.redirect;
  let activeOrg: string | null = null;
  let portalOrg: string | null = null;

  if (state.intent === "accept") {
    const invitation = state.invitationId
      ? await findPendingInvitationById(state.invitationId)
      : null;
    if (!invitation) {
      await revoke(tokens.access_token);
      return fail("invalid_invitation");
    }
    if (invitation.email.toLowerCase() !== session.user.email.toLowerCase()) {
      await revoke(tokens.access_token);
      await dropPlaceholder(state);
      return fail("email_mismatch");
    }
    if (deps.ssoAllowsInvitation && !(await deps.ssoAllowsInvitation(invitation, claims))) {
      await revoke(tokens.access_token);
      return fail("sso_tenant_mismatch");
    }
    const claimed = await claimInvitationForUser({
      invitation,
      userId,
      createdUser: false,
      method: state.provider,
    });
    if (!claimed.ok) {
      await revoke(tokens.access_token);
      return fail(claimed.error === "already_member" ? "already_member" : "invalid_invitation");
    }
    activeOrg = invitation.organization_id;
    target = "/dashboard";
  } else if (state.intent === "accept_portal") {
    const tokenHash = state.portalTokenHash ?? "";
    const preview = await portalPreview(tokenHash);
    if (!preview) {
      await revoke(tokens.access_token);
      return fail("invalid_invitation");
    }
    if (preview.email !== session.user.email.toLowerCase()) {
      await revoke(tokens.access_token);
      await dropPlaceholder(state);
      return fail("email_mismatch");
    }
    const { data, error } = await createAdminClient().rpc("portal_invitation_accept", {
      p_token_hash: tokenHash,
      p_user_id: userId,
      p_ip: clientIp(),
    });
    const r = (data ?? {}) as Record<string, unknown>;
    if (error || r.status !== "ok") {
      await revoke(tokens.access_token);
      return fail("invalid_invitation");
    }
    const { error: unmarkError } = await createAdminClient().auth.admin.updateUserById(userId, {
      app_metadata: { huma_placeholder: null },
    });
    if (unmarkError) console.error("auth.placeholder_unmark_failed");
    portalOrg = typeof r.organizationId === "string" ? r.organizationId : null;
    target = "/portal";
  }

  if (deps.recordSso) await deps.recordSso({ accessToken: tokens.access_token, userId, claims });

  if (state.intent === "test") {
    // Same person, now with an SSO session: close the old one, keep going with the new one.
    const old = readTokens().accessToken;
    if (old && old !== tokens.access_token) await revoke(old);
  }

  if (reset) {
    // Before any cookie: if the old password or a planted passkey could survive, nobody signs in.
    const done = await resetCredentialsAfterLink({
      userId,
      accessToken: tokens.access_token,
      provider: state.provider,
      organizationId: activeOrg ?? portalOrg ?? session.activeOrganizationId,
      alreadyPending: pendingReset,
    });
    if (!done) {
      await revoke(tokens.access_token);
      return fail("sso_failed");
    }
    target = "/dashboard/account?notice=credentials_reset";
  }

  // Only after the reset (if any) worked: these identities are reviewed. A failed write only
  // repeats the reset on the next sign-in.
  const acked = nextAcknowledged(identities, full.user.app_metadata);
  if (acked) {
    const { error: ackError } = await createAdminClient().auth.admin.updateUserById(userId, {
      app_metadata: { [IDENTITIES_ACK_KEY]: acked },
    });
    if (ackError) console.error("auth.oauth.identities_ack_failed");
  }

  const finished = await finishSignIn(tokens, { method: state.provider });
  if (!finished.ok) return fail("no_access");
  if (activeOrg) writeActiveOrg(activeOrg);
  if (portalOrg) writePortalOrg(portalOrg);
  if (target === "/dashboard" && finished.home === "/portal") target = "/portal";

  const step = await nextStep(finished.session, deps).catch(() => "challenge");
  return afterSignIn(step, safeRedirect(target, finished.home));
}

/**
 * Employee portal invitation (B14 part A, decision 2): preview and acceptance of
 * `/auth/accept-portal?token=…`. Same shape as `acceptInvitation` (guard and captcha, reject a
 * signed-in session of another address, createUser or the existing account's password,
 * compensation if the link cannot be written, sign-in), but the link is an employee account,
 * not a membership. Only `sha256(token)` reaches the `service_role`-only RPCs; tokens and
 * hashes are never logged. The invitation is honoured only if its stored nonce re-derives the
 * token with LINK_SIGNING_SECRET: `create_portal_invitations` is callable by a records:edit
 * member, who must not be able to plant a token of their choosing.
 */
import { serverEnv } from "../env";
import { hashLinkToken, isIssuedLinkHash } from "../links";
import { clientIp } from "../request-ip";
import { createAdminClient } from "../supabase";
import { failAttempt, guardAttempt, type GuardedResult, type LimitError } from "./actions";
import { createAuthClient } from "./clients";
import { writePortalOrg, writeTokens } from "./cookies";
import { getSession } from "./session";

/** Derived link tokens are base64url(HMAC-SHA256): exactly 43 characters. */
export const PORTAL_TOKEN = /^[A-Za-z0-9_-]{43}$/;

export type PortalInvitationPreview =
  | { status: "ok"; email: string; organizationName: string; firstName: string; lastName: string }
  | { status: "invalid" | "rate_limited" };

type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { code?: string } | null }>;

export type PortalAcceptDeps = {
  rpc: Rpc;
  /** LINK_SIGNING_SECRET (B4 decision 3). */
  linkSecret: () => string;
  createUser: (input: {
    email: string;
    password: string;
    firstName: string;
    lastName: string;
  }) => Promise<{ userId: string | null; errorCode: string | null }>;
  deleteUser: (userId: string) => Promise<void>;
  signIn: (
    email: string,
    password: string,
  ) => Promise<{
    userId: string | null;
    session: { access_token: string; refresh_token: string } | null;
  }>;
  currentEmail: () => Promise<string | null>;
  onSignedIn: (
    session: { access_token: string; refresh_token: string },
    organizationId: string,
  ) => void;
};

export const defaultPortalAcceptDeps = (): PortalAcceptDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  linkSecret: () => serverEnv.linkSigningSecret,
  createUser: async ({ email, password, firstName, lastName }) => {
    const { data, error } = await createAdminClient().auth.admin.createUser({
      email,
      password,
      email_confirm: true, // the invitation link proves control of the mailbox
      user_metadata: { first_name: firstName, last_name: lastName, locale: "es" },
    });
    return { userId: data.user?.id ?? null, errorCode: error?.code ?? null };
  },
  deleteUser: async (userId) => {
    const { error } = await createAdminClient().auth.admin.deleteUser(userId);
    if (error) console.error("portal_accept.rollback_failed", error.code);
  },
  signIn: async (email, password) => {
    const { data, error } = await createAuthClient().auth.signInWithPassword({ email, password });
    if (error || !data.user) return { userId: null, session: null };
    return { userId: data.user.id, session: data.session };
  },
  currentEmail: async () => {
    const current = await getSession().catch(() => null);
    return current ? current.user.email.toLowerCase() : null;
  },
  onSignedIn: (session, organizationId) => {
    writeTokens(session);
    writePortalOrg(organizationId);
  },
});

const str = (v: unknown) => (typeof v === "string" ? v : "");

/** The preview's nonce must re-derive the hash: otherwise the link was not issued by us. */
export async function portalLinkIssued(
  preview: Record<string, unknown>,
  tokenHash: string,
  linkSecret: () => string,
): Promise<boolean> {
  let secret: string;
  try {
    secret = linkSecret();
  } catch {
    console.error("portal_accept.link_secret_missing");
    return false;
  }
  return isIssuedLinkHash("portal_invite", preview.tokenNonce, tokenHash, secret);
}

export async function previewPortalInvitation(
  token: string,
  deps: Pick<PortalAcceptDeps, "rpc" | "linkSecret"> = defaultPortalAcceptDeps(),
  ip: string | null = clientIp(),
): Promise<PortalInvitationPreview> {
  if (!PORTAL_TOKEN.test(token)) return { status: "invalid" };
  const tokenHash = await hashLinkToken(token);
  const { data, error } = await deps.rpc("portal_invitation_preview", {
    p_token_hash: tokenHash,
    p_ip: ip,
  });
  if (error) {
    console.error("portal_accept.preview_failed", error.code);
    return { status: "invalid" };
  }
  const r = (data ?? {}) as Record<string, unknown>;
  if (r.status === "rate_limited") return { status: "rate_limited" };
  if (r.status !== "ok") return { status: "invalid" };
  if (!(await portalLinkIssued(r, tokenHash, deps.linkSecret))) return { status: "invalid" };
  return {
    status: "ok",
    email: str(r.email),
    organizationName: str(r.orgName),
    firstName: str(r.firstName),
    lastName: str(r.lastName),
  };
}

export type PortalAcceptError =
  | "invalid_invitation"
  | "email_mismatch"
  | "existing_account_password"
  | "already_linked"
  | "weak_password"
  | LimitError;

export type PortalAcceptInput = {
  token: string;
  firstName: string;
  lastName: string;
  password: string;
  captchaToken?: string;
};

export async function acceptPortalInvitation(
  input: PortalAcceptInput,
): Promise<GuardedResult<PortalAcceptError>> {
  const guard = await guardAttempt("accept", null, input.captchaToken);
  if (!guard.ok) return guard;
  const result = await acceptPortalInvitationUnguarded(input);
  if (result.ok) return result;
  const counts =
    result.error === "invalid_invitation" || result.error === "existing_account_password";
  const captcha = counts ? await failAttempt("accept", guard.subjects) : false;
  return { ok: false, error: result.error, captcha };
}

export async function acceptPortalInvitationUnguarded(
  input: PortalAcceptInput,
  deps: PortalAcceptDeps = defaultPortalAcceptDeps(),
  ip: string | null = clientIp(),
): Promise<{ ok: true } | { ok: false; error: PortalAcceptError }> {
  if (!PORTAL_TOKEN.test(input.token)) return { ok: false, error: "invalid_invitation" };
  const tokenHash = await hashLinkToken(input.token);
  const preview = await deps.rpc("portal_invitation_preview", {
    p_token_hash: tokenHash,
    p_ip: ip,
  });
  const p = (preview.data ?? {}) as Record<string, unknown>;
  if (preview.error || p.status !== "ok") {
    if (p.status === "rate_limited") return { ok: false, error: "rate_limited" };
    return { ok: false, error: "invalid_invitation" };
  }
  if (!(await portalLinkIssued(p, tokenHash, deps.linkSecret))) {
    return { ok: false, error: "invalid_invitation" };
  }
  const email = str(p.email).toLowerCase();

  // Someone already signed in as a different person must not consume this invitation.
  const current = await deps.currentEmail();
  if (current && current !== email) return { ok: false, error: "email_mismatch" };

  let userId: string;
  let createdUser = false;
  const created = await deps.createUser({
    email,
    password: input.password,
    firstName: input.firstName,
    lastName: input.lastName,
  });
  if (created.userId) {
    userId = created.userId;
    createdUser = true;
  } else if (created.errorCode === "email_exists") {
    // Existing account (for example, a member): link it only if the person proves they own it.
    const signIn = await deps.signIn(email, input.password);
    if (!signIn.userId) return { ok: false, error: "existing_account_password" };
    userId = signIn.userId;
  } else {
    if (created.errorCode === "weak_password") return { ok: false, error: "weak_password" };
    console.error("portal_accept.create_user_failed", created.errorCode);
    return { ok: false, error: "failed" };
  }

  const accepted = await deps.rpc("portal_invitation_accept", {
    p_token_hash: tokenHash,
    p_user_id: userId,
    p_ip: ip,
  });
  const a = (accepted.data ?? {}) as Record<string, unknown>;
  if (accepted.error || a.status !== "ok") {
    // Nothing of the acceptance remains: a user created here is removed.
    if (createdUser) await deps.deleteUser(userId);
    if (accepted.error) {
      console.error("portal_accept.accept_failed", accepted.error.code);
      return { ok: false, error: "failed" };
    }
    if (a.status === "already_linked") return { ok: false, error: "already_linked" };
    return { ok: false, error: "invalid_invitation" };
  }

  const signIn = await deps.signIn(email, input.password);
  if (signIn.session) deps.onSignedIn(signIn.session, str(a.organizationId));
  return { ok: true };
}

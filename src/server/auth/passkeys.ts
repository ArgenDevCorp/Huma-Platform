/**
 * Passkeys as first factor (B21 part A, decisions 10 to 12). The Worker mediates both steps of
 * each ceremony against Supabase Auth's REST API; the browser only runs
 * `navigator.credentials` and never sees tokens.
 *
 * - Sign-in: options (public) -> challenge id in the signed `huma-pk` cookie -> verify, which
 *   must present the same challenge id -> `finishSignIn(method: "passkey")`. A passkey gives
 *   aal1: users with TOTP still do the second step (decision 5).
 * - Registration needs a recent session (decision 11): newest `amr` timestamp under 10 minutes
 *   in every case, plus aal2 when the user has a verified TOTP factor.
 */
import type { JsonObject } from "@/lib/passkeys/types";
import { serverEnv } from "../env";
import { createAdminClient } from "../supabase";
import { writeAudit } from "./audit";
import { authRest } from "./auth-rest";
import { sessionOriginHeaders } from "./clients";
import { clearCookie, readSignedCookie, writeSignedCookie } from "./cookies";
import { failAttempt, guardAttempt, type LimitError } from "./guard";
import { isMethodEnabled } from "./login-methods";
import { getMfaState, tokenAal } from "./mfa";
import type { Session } from "./session";
import { enqueuePasskeyAdded } from "./security-mail";
import { finishSignIn, type HomePath } from "./sign-in";

export const PASSKEY_COOKIE = "huma-pk";
export const PASSKEY_COOKIE_PURPOSE = "passkey-challenge:v1:";
const CHALLENGE_TTL_SECONDS = 300;
/** Decision 11: the session must have authenticated less than this long ago. */
export const RECENT_AUTH_SECONDS = 600;

export type PasskeyItem = {
  id: string;
  friendlyName: string | null;
  createdAt: string;
  lastUsedAt: string | null;
};

type RawPasskey = { id: string; friendly_name?: string; created_at: string; last_used_at?: string };
type OptionsResponse = {
  challenge_id: string;
  options: JsonObject;
  expires_at: number;
};
type SessionResponse = { access_token?: string; refresh_token?: string; expires_in?: number };
type ChallengeCookie = { challengeId: string; kind: "login" | "register"; userId?: string };

export type PasskeyLoginError =
  | "method_disabled"
  | "invalid"
  | "expired"
  | "unavailable"
  | "no_access"
  | LimitError;
export type PasskeyRegisterError =
  | "method_disabled"
  | "reauth_required"
  | "invalid"
  | "expired"
  | "unavailable"
  | "limit"
  | "already_registered"
  | "failed";

type MappedError =
  | "expired"
  | "invalid"
  | "unavailable"
  | "limit"
  | "already_registered"
  | "failed";

function signingKey(): string {
  return serverEnv.linkSigningSecret;
}

function passkeysEnabled(): boolean {
  return isMethodEnabled(serverEnv.authMethods, "passkey");
}

/**
 * Supabase error code -> own code. Only `webauthn_challenge_expired` is in auth-js; the rest
 * follow the plan and must be checked against what the hosted project returns (P1, T1b).
 */
export function mapPasskeyError(code: string | null, phase: "login" | "register"): MappedError {
  switch (code) {
    case "webauthn_challenge_expired":
      return "expired";
    case "webauthn_challenge_not_found":
    case "webauthn_credential_not_found":
    case "webauthn_verification_failed":
      return "invalid";
    case "passkey_disabled":
      return "unavailable";
    case "too_many_passkeys":
      return phase === "register" ? "limit" : "invalid";
    case "webauthn_credential_exists":
      return phase === "register" ? "already_registered" : "invalid";
    default:
      console.error(`auth.passkey.${phase}_error`, code ?? "unknown");
      return phase === "login" ? "invalid" : "failed";
  }
}

function loginError(mapped: MappedError): "expired" | "unavailable" | "invalid" {
  return mapped === "expired" || mapped === "unavailable" ? mapped : "invalid";
}

/** Newest `amr[].timestamp` (unix seconds) of an access token already validated by Auth. */
export function latestAuthTime(token: string): number | null {
  try {
    const payload = token.split(".")[1];
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const amr = (JSON.parse(json) as { amr?: unknown }).amr;
    if (!Array.isArray(amr)) return null;
    let latest: number | null = null;
    for (const entry of amr) {
      const ts = (entry as { timestamp?: unknown } | null)?.timestamp;
      if (typeof ts === "number" && (latest === null || ts > latest)) latest = ts;
    }
    return latest;
  } catch {
    return null;
  }
}

/** Pure rule of decision 11, unit tested. */
export function isRecentEnough(input: {
  latestAuth: number | null;
  aal: "aal1" | "aal2";
  hasTotp: boolean;
  now?: number;
}): boolean {
  const now = input.now ?? Math.floor(Date.now() / 1000);
  if (input.latestAuth === null || now - input.latestAuth >= RECENT_AUTH_SECONDS) return false;
  if (input.hasTotp && input.aal !== "aal2") return false;
  return true;
}

async function readChallenge(): Promise<ChallengeCookie | null> {
  const cookie = await readSignedCookie<ChallengeCookie>(
    PASSKEY_COOKIE,
    PASSKEY_COOKIE_PURPOSE,
    signingKey(),
  );
  // Single use: the cookie goes away whatever the outcome.
  clearCookie(PASSKEY_COOKIE);
  return cookie;
}

// ---------------------------------------------------------------------------
// Sign-in (public)
// ---------------------------------------------------------------------------

export async function loginOptions(): Promise<
  | { ok: true; options: JsonObject; challengeId: string }
  | { ok: false; error: PasskeyLoginError; captcha: boolean }
> {
  if (!passkeysEnabled()) return { ok: false, error: "method_disabled", captcha: false };
  const guard = await guardAttempt("passkey", null, undefined);
  if (!guard.ok) return guard;
  // No bearer: discoverable credentials, the browser picks the account.
  const res = await authRest<OptionsResponse>("POST", "/passkeys/authentication/options", {
    body: {},
  });
  if (!res.ok || !res.data?.challenge_id) {
    const error = res.ok ? "invalid" : loginError(mapPasskeyError(res.code, "login"));
    return { ok: false, error, captcha: false };
  }
  await writeSignedCookie(
    PASSKEY_COOKIE,
    PASSKEY_COOKIE_PURPOSE,
    { challengeId: res.data.challenge_id, kind: "login" } satisfies ChallengeCookie,
    { ttlSeconds: CHALLENGE_TTL_SECONDS, key: signingKey() },
  );
  return { ok: true, options: res.data.options, challengeId: res.data.challenge_id };
}

export async function loginVerify(
  challengeId: string,
  credential: Record<string, unknown>,
): Promise<
  { ok: true; home: HomePath } | { ok: false; error: PasskeyLoginError; captcha: boolean }
> {
  if (!passkeysEnabled()) return { ok: false, error: "method_disabled", captcha: false };
  const guard = await guardAttempt("passkey", null, undefined);
  if (!guard.ok) return guard;
  const cookie = await readChallenge();
  if (!cookie || cookie.kind !== "login" || cookie.challengeId !== challengeId) {
    await failAttempt("passkey", guard.subjects);
    return { ok: false, error: "invalid", captcha: false };
  }
  const res = await authRest<SessionResponse>("POST", "/passkeys/authentication/verify", {
    headers: sessionOriginHeaders(),
    body: { challenge_id: challengeId, credential },
  });
  if (!res.ok || !res.data?.access_token || !res.data.refresh_token) {
    await failAttempt("passkey", guard.subjects);
    // No organization, user or email: the account is unknown when the assertion fails.
    await writeAudit({
      action: "passkey.login_failed",
      metadata: { reason: res.ok ? "no_session" : (res.code ?? "unknown") },
    });
    const error = res.ok ? "invalid" : loginError(mapPasskeyError(res.code, "login"));
    return { ok: false, error, captcha: false };
  }
  const finished = await finishSignIn(
    {
      access_token: res.data.access_token,
      refresh_token: res.data.refresh_token,
      expires_in: res.data.expires_in,
    },
    { method: "passkey" },
  );
  if (!finished.ok) return { ok: false, error: "no_access", captcha: false };
  return { ok: true, home: finished.home };
}

// ---------------------------------------------------------------------------
// Registration and management (signed-in user, authMiddleware)
// ---------------------------------------------------------------------------

async function sessionIsRecent(session: Session): Promise<boolean> {
  const state = await getMfaState(session, true).catch(() => null);
  if (!state) return false;
  return isRecentEnough({
    latestAuth: latestAuthTime(session.accessToken),
    aal: tokenAal(session.accessToken),
    hasTotp: !!state.factorId,
  });
}

export async function registerOptions(
  session: Session,
): Promise<
  | { ok: true; options: JsonObject; challengeId: string }
  | { ok: false; error: PasskeyRegisterError }
> {
  if (!passkeysEnabled()) return { ok: false, error: "method_disabled" };
  if (!(await sessionIsRecent(session))) return { ok: false, error: "reauth_required" };
  const res = await authRest<OptionsResponse>("POST", "/passkeys/registration/options", {
    bearer: session.accessToken,
    body: {},
  });
  if (!res.ok || !res.data?.challenge_id) {
    return { ok: false, error: res.ok ? "failed" : mapPasskeyError(res.code, "register") };
  }
  await writeSignedCookie(
    PASSKEY_COOKIE,
    PASSKEY_COOKIE_PURPOSE,
    {
      challengeId: res.data.challenge_id,
      kind: "register",
      userId: session.user.id,
    } satisfies ChallengeCookie,
    { ttlSeconds: CHALLENGE_TTL_SECONDS, key: signingKey() },
  );
  return { ok: true, options: res.data.options, challengeId: res.data.challenge_id };
}

function toItem(raw: RawPasskey): PasskeyItem {
  return {
    id: raw.id,
    friendlyName: raw.friendly_name ?? null,
    createdAt: raw.created_at,
    lastUsedAt: raw.last_used_at ?? null,
  };
}

export async function registerVerify(
  session: Session,
  challengeId: string,
  credential: Record<string, unknown>,
  friendlyName: string | null,
): Promise<{ ok: true; passkey: PasskeyItem } | { ok: false; error: PasskeyRegisterError }> {
  if (!passkeysEnabled()) return { ok: false, error: "method_disabled" };
  if (!(await sessionIsRecent(session))) return { ok: false, error: "reauth_required" };
  const cookie = await readChallenge();
  if (
    !cookie ||
    cookie.kind !== "register" ||
    cookie.challengeId !== challengeId ||
    cookie.userId !== session.user.id
  ) {
    return { ok: false, error: "invalid" };
  }
  const res = await authRest<RawPasskey>("POST", "/passkeys/registration/verify", {
    bearer: session.accessToken,
    body: { challenge_id: challengeId, credential },
  });
  if (!res.ok || !res.data?.id) {
    return { ok: false, error: res.ok ? "failed" : mapPasskeyError(res.code, "register") };
  }
  let item = toItem(res.data);
  if (friendlyName) {
    const renamed = await authRest<RawPasskey>(
      "PATCH",
      `/passkeys/${encodeURIComponent(item.id)}`,
      { bearer: session.accessToken, body: { friendly_name: friendlyName } },
    );
    if (renamed.ok && renamed.data?.id) item = toItem(renamed.data);
  }
  await writeAudit({
    organizationId: null,
    actorUserId: session.user.id,
    action: "passkey.registered",
    targetType: "user",
    targetId: session.user.id,
    metadata: { passkey_id: item.id },
  });
  await enqueuePasskeyAdded(session.user.id, item.id, item.friendlyName);
  return { ok: true, passkey: item };
}

export async function listPasskeys(session: Session): Promise<PasskeyItem[]> {
  const res = await authRest<RawPasskey[]>("GET", "/passkeys", { bearer: session.accessToken });
  if (!res.ok) {
    // Passkeys off in Supabase: an empty list, not an error screen.
    if (res.code !== "passkey_disabled") {
      console.error("auth.passkey.list_error", res.code ?? String(res.status));
    }
    return [];
  }
  return (Array.isArray(res.data) ? res.data : []).map(toItem);
}

export async function renamePasskey(
  session: Session,
  passkeyId: string,
  friendlyName: string,
): Promise<{ ok: true } | { ok: false; error: "failed" }> {
  const res = await authRest("PATCH", `/passkeys/${encodeURIComponent(passkeyId)}`, {
    bearer: session.accessToken,
    body: { friendly_name: friendlyName },
  });
  if (!res.ok) return { ok: false, error: "failed" };
  await writeAudit({
    actorUserId: session.user.id,
    action: "passkey.renamed",
    targetType: "user",
    targetId: session.user.id,
    metadata: { passkey_id: passkeyId },
  });
  return { ok: true };
}

export async function deletePasskey(
  session: Session,
  passkeyId: string,
): Promise<{ ok: true } | { ok: false; error: "failed" }> {
  const res = await authRest("DELETE", `/passkeys/${encodeURIComponent(passkeyId)}`, {
    bearer: session.accessToken,
  });
  if (!res.ok) return { ok: false, error: "failed" };
  await writeAudit({
    actorUserId: session.user.id,
    action: "passkey.deleted",
    targetType: "user",
    targetId: session.user.id,
    metadata: { passkey_id: passkeyId },
  });
  return { ok: true };
}

/**
 * Decision 21 bis (default "yes"): a password recovery by mail also removes the user's
 * passkeys, with the secret key. Returns how many were removed.
 */
export async function clearUserPasskeys(userId: string): Promise<number> {
  return (await clearUserPasskeysChecked(userId)).removed;
}

/**
 * Same as `clearUserPasskeys`, telling whether every passkey is gone (B21 decision 21 bis needs
 * to fail closed: a planted passkey must not survive the reset after an identity link).
 */
export async function clearUserPasskeysChecked(
  userId: string,
): Promise<{ removed: number; ok: boolean }> {
  const admin = createAdminClient().auth.admin;
  const { data, error } = await admin.passkey.listPasskeys({ userId });
  if (error || !data) {
    // Passkeys off in Supabase means there is nothing to clear; anything else must be visible.
    if (error && error.code !== "passkey_disabled") {
      console.error("auth.passkey.clear_list_failed", error.code ?? String(error.status ?? ""));
      return { removed: 0, ok: false };
    }
    return { removed: 0, ok: true };
  }
  let removed = 0;
  let failed = 0;
  for (const p of data) {
    const res = await admin.passkey.deletePasskey({ userId, passkeyId: p.id });
    if (res.error) failed++;
    else removed++;
  }
  if (failed > 0) console.error("auth.passkey.clear_delete_failed", failed);
  return { removed, ok: failed === 0 };
}

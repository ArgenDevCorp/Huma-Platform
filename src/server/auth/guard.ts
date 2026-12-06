/**
 * Shared guard of the auth flows (B10 A3, generalized in B21 T2): edge burst barrier, strict
 * counters and Turnstile according to the scope's policy (`CAPTCHA_POLICY`). Used by login,
 * invitations, the portal, passkeys and (later) OAuth and the email code.
 */
import { serverEnv } from "../env";
import { createAdminClient } from "../supabase";
import { clientIp } from "../request-ip";
import {
  authSubjects,
  captchaRequired,
  checkCaptcha,
  consumeAuthLimit,
  edgeBurstAllowed,
  recordAuthFailure,
  type AuthScope,
  type AuthSubjects,
} from "../security/auth-limits";
import { resolveTurnstileConfig } from "../security/turnstile";

/** Errors of the shared limits (B10 A3). `failed` = the counters could not be read. */
export type LimitError = "rate_limited" | "captcha_required" | "captcha_invalid" | "failed";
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

export function hashKey(): string | undefined {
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

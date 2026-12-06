/**
 * Own limits for the auth flows (B10 A3, decision 2): login, "forgot password", completing a
 * password reset and accepting an invitation.
 *
 * Three layers:
 * 1. Strict counters in the database (`consume_rate_limit`, fixed windows) per hashed IP and,
 *    where there is one, per hashed email. Over the limit = `rate_limited`, without calling
 *    Supabase Auth.
 * 2. Turnstile from the third failed attempt (per email or per IP, 15 minutes) on login and
 *    invitation acceptance, and always on "forgot password". Failures are counted with
 *    `consume_rate_limit` and read with `peek_rate_limit` (does not count).
 * 3. The Cloudflare rate limiting binding (`AUTH_RATE_LIMITER`, approximate, per colo) only as
 *    a first barrier against bursts; without the binding it is a no-op.
 *
 * Turnstile in staging/production without keys is `unavailable`: unlike the contact form, the
 * auth flows then rely on the counters only (locking everyone out of login is worse), and log
 * `auth.captcha_unavailable`. Locally the official test keys are used (they always pass).
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { consumeRateLimit, hashIp, rateLimitBucket, type RateLimitRule } from "./rate-limit";
import { verifyTurnstile, type TurnstileConfig } from "./turnstile";

export type AuthScope =
  | "login"
  | "forgot"
  | "reset"
  | "accept"
  // B21 decision 6. Higher IP limits than login: a whole office signs in from one NAT IP, and
  // a WebAuthn assertion or a PKCE code cannot be guessed (these only stop abuse).
  | "passkey"
  | "oauth_start"
  | "oauth_callback"
  | "email_code_send"
  | "email_code_verify";

/** When the Turnstile widget is required, per scope (B21 decision 6). */
export type CaptchaPolicy = "never" | "after_failures" | "always";

export const CAPTCHA_POLICY: Record<AuthScope, CaptchaPolicy> = {
  login: "after_failures",
  forgot: "always",
  reset: "after_failures",
  accept: "after_failures",
  passkey: "never",
  oauth_start: "never",
  oauth_callback: "never",
  email_code_send: "always",
  email_code_verify: "after_failures",
};

const SSO_IP_LIMITS: RateLimitRule[] = [
  { max: 120, windowSeconds: 600 },
  { max: 2_000, windowSeconds: 86_400 },
];

/** Strict limits per scope (every attempt counts, successful or not). */
export const AUTH_LIMITS: Record<AuthScope, { ip: RateLimitRule[]; email?: RateLimitRule[] }> = {
  login: {
    ip: [
      { max: 30, windowSeconds: 600 },
      { max: 200, windowSeconds: 86_400 },
    ],
    email: [
      { max: 10, windowSeconds: 600 },
      { max: 50, windowSeconds: 86_400 },
    ],
  },
  forgot: {
    ip: [
      { max: 5, windowSeconds: 600 },
      { max: 20, windowSeconds: 86_400 },
    ],
    email: [
      { max: 3, windowSeconds: 3_600 },
      { max: 6, windowSeconds: 86_400 },
    ],
  },
  reset: {
    ip: [
      { max: 10, windowSeconds: 600 },
      { max: 50, windowSeconds: 86_400 },
    ],
  },
  accept: {
    ip: [
      { max: 10, windowSeconds: 600 },
      { max: 50, windowSeconds: 86_400 },
    ],
  },
  passkey: { ip: SSO_IP_LIMITS },
  oauth_start: { ip: SSO_IP_LIMITS },
  oauth_callback: { ip: SSO_IP_LIMITS },
  email_code_send: {
    ip: [
      { max: 30, windowSeconds: 600 },
      { max: 300, windowSeconds: 86_400 },
    ],
    email: [
      { max: 3, windowSeconds: 3_600 },
      { max: 6, windowSeconds: 86_400 },
    ],
  },
  email_code_verify: {
    ip: [{ max: 30, windowSeconds: 600 }],
    email: [{ max: 5, windowSeconds: 900 }],
  },
};

/** Invitation previews (token lookups) per IP: generous, but stops token enumeration. */
export const INVITE_PREVIEW_LIMITS: RateLimitRule[] = [
  { max: 60, windowSeconds: 600 },
  { max: 300, windowSeconds: 86_400 },
];

/** Turnstile kicks in after this many failures in the window (decision 2: "from the third"). */
export const CAPTCHA_AFTER_FAILURES = 2;
export const FAILURE_WINDOW_SECONDS = 900;
/** Failures are counted with a max that is never reached (only the peek decides). */
const FAILURE_COUNT_MAX = 100_000;

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 64 hex chars; HMAC with `key` when there is one. The raw email never reaches the database. */
export async function hashEmail(email: string, key?: string): Promise<string> {
  const data = encoder.encode(`email:${email.trim().toLowerCase()}`);
  if (!key) return toHex(await crypto.subtle.digest("SHA-256", data));
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return toHex(await crypto.subtle.sign("HMAC", cryptoKey, data));
}

export type AuthSubjects = { ip: string; email: string | null };

export async function authSubjects(
  ip: string | null,
  email: string | null,
  key?: string,
): Promise<AuthSubjects> {
  return {
    ip: `ip-${await hashIp(ip, key)}`,
    email: email ? `em-${await hashEmail(email, key)}` : null,
  };
}

/** One strict hit on every rule of the scope; false = over the limit. Throws on RPC errors. */
export async function consumeAuthLimit(
  admin: SupabaseClient,
  scope: AuthScope,
  subjects: AuthSubjects,
): Promise<boolean> {
  const limits = AUTH_LIMITS[scope];
  const ipOk = await consumeRateLimit(admin, `auth-${scope}`, subjects.ip, limits.ip);
  let emailOk = true;
  if (limits.email && subjects.email) {
    emailOk = await consumeRateLimit(admin, `auth-${scope}`, subjects.email, limits.email);
  }
  return ipOk && emailOk;
}

function failureSubjects(subjects: AuthSubjects): string[] {
  return subjects.email ? [subjects.ip, subjects.email] : [subjects.ip];
}

/** Counts a failed attempt for the IP and the email. Throws on RPC errors. */
export async function recordAuthFailure(
  admin: SupabaseClient,
  scope: AuthScope,
  subjects: AuthSubjects,
): Promise<void> {
  for (const subject of failureSubjects(subjects)) {
    await consumeRateLimit(admin, `auth-${scope}-fail`, subject, [
      { max: FAILURE_COUNT_MAX, windowSeconds: FAILURE_WINDOW_SECONDS },
    ]);
  }
}

/** True once the IP or the email reached `CAPTCHA_AFTER_FAILURES` failures. Throws on errors. */
export async function captchaRequired(
  admin: SupabaseClient,
  scope: AuthScope,
  subjects: AuthSubjects,
): Promise<boolean> {
  const policy = CAPTCHA_POLICY[scope];
  if (policy === "always") return true;
  if (policy === "never") return false;
  for (const subject of failureSubjects(subjects)) {
    const { data, error } = await admin.rpc("peek_rate_limit", {
      p_bucket: rateLimitBucket(`auth-${scope}-fail`, subject, FAILURE_WINDOW_SECONDS),
      p_max: CAPTCHA_AFTER_FAILURES,
      p_window_seconds: FAILURE_WINDOW_SECONDS,
    });
    if (error) throw new Error(`rate_limit_error ${error.code ?? ""}`.trim());
    if (data !== true) return true;
  }
  return false;
}

export type CaptchaCheck =
  | { ok: true }
  | { ok: false; code: "captcha_required" | "captcha_invalid" };

/**
 * Verifies the widget token when the captcha is required. Unavailable Turnstile (staging or
 * production without keys) lets the attempt through: the strict counters still apply.
 */
export async function checkCaptcha(
  config: TurnstileConfig,
  token: string | null | undefined,
  remoteIp: string | null,
  options: { fetchImpl?: typeof fetch } = {},
): Promise<CaptchaCheck> {
  if (config.status !== "enabled") {
    console.warn("auth.captcha_unavailable");
    return { ok: true };
  }
  if (!token) return { ok: false, code: "captcha_required" };
  const result = await verifyTurnstile(token, {
    secretKey: config.secretKey,
    remoteIp,
    fetchImpl: options.fetchImpl,
  });
  if (result.ok) return { ok: true };
  return {
    ok: false,
    code: result.code === "captcha_missing" ? "captcha_required" : "captcha_invalid",
  };
}

type RateLimiterBinding = { limit: (options: { key: string }) => Promise<{ success: boolean }> };

/**
 * Cloudflare rate limiting binding (`AUTH_RATE_LIMITER`), if the Worker has one. Approximate and
 * per location: only a first barrier, never the real limit. No binding (local, or not yet
 * configured in wrangler) or an error = allowed.
 */
export async function edgeBurstAllowed(
  key: string,
  env: unknown = readWorkerEnv(),
): Promise<boolean> {
  const binding = (env as { AUTH_RATE_LIMITER?: RateLimiterBinding } | undefined)
    ?.AUTH_RATE_LIMITER;
  if (!binding || typeof binding.limit !== "function") return true;
  try {
    return (await binding.limit({ key })).success;
  } catch {
    return true;
  }
}

function readWorkerEnv(): unknown {
  // Nitro's cloudflare presets expose the Worker env on globalThis.__env__.
  return (globalThis as { __env__?: unknown }).__env__;
}

/**
 * Cloudflare Turnstile, verified on the server (B4 T7; reused by B10 A3). Without a secret,
 * local development uses Cloudflare's official test keys (they always pass); staging and
 * production refuse (`captcha_unavailable`) instead of silently accepting anything.
 */
import type { AppEnv } from "../env";

export const TURNSTILE_VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";
/** Official test keys: "always passes" (https://developers.cloudflare.com/turnstile/troubleshooting/testing/). */
export const TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
export const TURNSTILE_TEST_SECRET_KEY = "1x0000000000000000000000000000000AA";
export const TURNSTILE_TIMEOUT_MS = 5_000;
const MAX_TOKEN_LENGTH = 2048;

export type TurnstileConfig =
  | { status: "enabled"; siteKey: string; secretKey: string; test: boolean }
  | { status: "unavailable" };

export function resolveTurnstileConfig(input: {
  appEnv: AppEnv;
  secretKey: string | undefined;
  siteKey: string | undefined;
}): TurnstileConfig {
  if (input.secretKey && input.siteKey) {
    return { status: "enabled", siteKey: input.siteKey, secretKey: input.secretKey, test: false };
  }
  if (input.appEnv === "local" && !input.secretKey) {
    return {
      status: "enabled",
      siteKey: TURNSTILE_TEST_SITE_KEY,
      secretKey: TURNSTILE_TEST_SECRET_KEY,
      test: true,
    };
  }
  return { status: "unavailable" };
}

export type TurnstileResult =
  | { ok: true }
  | { ok: false; code: "captcha_missing" | "captcha_invalid" | "captcha_unavailable" };

/**
 * Asks Cloudflare whether the widget token is valid. Fails closed: network errors, timeouts,
 * non-200 answers and unparseable bodies count as invalid.
 */
export async function verifyTurnstile(
  token: string | null | undefined,
  options: {
    secretKey: string;
    remoteIp?: string | null;
    fetchImpl?: typeof fetch;
    timeoutMs?: number;
  },
): Promise<TurnstileResult> {
  if (!token || token.length > MAX_TOKEN_LENGTH) return { ok: false, code: "captcha_missing" };
  const body = new FormData();
  body.append("secret", options.secretKey);
  body.append("response", token);
  if (options.remoteIp) body.append("remoteip", options.remoteIp);
  const fetchImpl = options.fetchImpl ?? fetch;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), options.timeoutMs ?? TURNSTILE_TIMEOUT_MS);
  try {
    const res = await fetchImpl(TURNSTILE_VERIFY_URL, {
      method: "POST",
      body,
      signal: controller.signal,
    });
    if (!res.ok) return { ok: false, code: "captcha_invalid" };
    const data = (await res.json()) as { success?: unknown };
    return data?.success === true ? { ok: true } : { ok: false, code: "captcha_invalid" };
  } catch {
    return { ok: false, code: "captcha_invalid" };
  } finally {
    clearTimeout(timer);
  }
}

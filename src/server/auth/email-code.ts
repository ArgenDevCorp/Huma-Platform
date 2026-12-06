/**
 * B21 T13: sign-in with a 6-digit code sent by email (Supabase email OTP, never creates users).
 *
 * - Request: same answer whether the account exists or not, and without waiting for Supabase
 *   (decision 39): the call goes to `waitUntil` on workerd, or runs detached elsewhere.
 * - Verify: format checked before any call; limits + Turnstile after failures; success ends in
 *   `finishSignIn(method: "email_code")`, so the MFA and SSO steps apply as for a password.
 * Off unless `AUTH_METHODS` includes `email_code` (and the provider's SMTP is configured).
 */
import { getRequest } from "@tanstack/react-start/server";
import { serverEnv } from "../env";
import { authRest } from "./auth-rest";
import { sessionOriginHeaders } from "./clients";
import type { TokenPair } from "./cookies";
import { failAttempt, guardAttempt, type LimitError } from "./guard";
import type { LoginMethod } from "./login-methods";
import { finishSignIn, type HomePath } from "./sign-in";

export type EmailCodeDeps = {
  methods: () => readonly LoginMethod[];
  guard: typeof guardAttempt;
  fail: typeof failAttempt;
  /** Fire-and-forget: must not delay the response. */
  background: (work: Promise<unknown>) => void;
  sendOtp: (email: string) => Promise<void>;
  verifyOtp: (email: string, code: string) => Promise<TokenPair | null>;
  finish: (tokens: TokenPair) => ReturnType<typeof finishSignIn>;
};

export type RequestCodeResult =
  | { ok: true }
  | { ok: false; error: LimitError | "method_disabled"; captcha?: boolean };

export type VerifyCodeResult =
  | { ok: true; home: HomePath }
  | {
      ok: false;
      error: LimitError | "method_disabled" | "invalid_code" | "no_access";
      captcha?: boolean;
    };

export function isEmailCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}

type WaitUntilRequest = Request & { waitUntil?: (promise: Promise<unknown>) => void };

export function defaultEmailCodeDeps(): EmailCodeDeps {
  return {
    methods: () => serverEnv.authMethods,
    guard: guardAttempt,
    fail: failAttempt,
    background: (work) => {
      const safe = work.catch(() => console.error("auth.email_code.send_failed"));
      let request: WaitUntilRequest | null = null;
      try {
        request = (getRequest() as WaitUntilRequest | undefined) ?? null;
      } catch {
        request = null;
      }
      if (typeof request?.waitUntil === "function") request.waitUntil(safe);
      // Elsewhere (vite dev, tests) the promise simply runs detached.
    },
    sendOtp: async (email) => {
      const res = await authRest("POST", "/otp", {
        body: { email, create_user: false },
        headers: sessionOriginHeaders(),
      });
      // An unknown email answers an error too: nothing to tell the visitor either way.
      if (!res.ok && res.status >= 500) throw new Error("otp_send_failed");
    },
    verifyOtp: async (email, code) => {
      const res = await authRest<TokenPair>("POST", "/verify", {
        body: { type: "email", email, token: code },
        headers: sessionOriginHeaders(),
      });
      return res.ok && res.data?.access_token && res.data.refresh_token ? res.data : null;
    },
    finish: (tokens) => finishSignIn(tokens, { method: "email_code" }),
  };
}

export async function requestEmailCode(
  email: string,
  captchaToken: string | undefined,
  deps: EmailCodeDeps = defaultEmailCodeDeps(),
): Promise<RequestCodeResult> {
  if (!deps.methods().includes("email_code")) return { ok: false, error: "method_disabled" };
  const guard = await deps.guard("email_code_send", email, captchaToken);
  if (!guard.ok) return guard;
  deps.background(deps.sendOtp(email));
  return { ok: true };
}

export async function verifyEmailCode(
  email: string,
  code: string,
  captchaToken: string | undefined,
  deps: EmailCodeDeps = defaultEmailCodeDeps(),
): Promise<VerifyCodeResult> {
  if (!deps.methods().includes("email_code")) return { ok: false, error: "method_disabled" };
  if (!isEmailCode(code)) return { ok: false, error: "invalid_code" };
  const guard = await deps.guard("email_code_verify", email, captchaToken);
  if (!guard.ok) return guard;
  const tokens = await deps.verifyOtp(email, code);
  if (!tokens) {
    const captcha = await deps.fail("email_code_verify", guard.subjects);
    return { ok: false, error: "invalid_code", captcha };
  }
  const result = await deps.finish(tokens);
  return result.ok ? { ok: true, home: result.home } : { ok: false, error: "no_access" };
}

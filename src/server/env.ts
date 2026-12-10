import { parseAuthMethods, type LoginMethod } from "./auth/login-methods";
/**
 * Server-only environment. Values come from Worker secrets in Cloudflare and
 * from .dev.vars locally. Never import this from client code (enforced by
 * importProtection on src/server/**).
 */
function required(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`Missing environment variable ${name}`);
  return value;
}

/**
 * Supabase project base URL. Tolerates values pasted from the dashboard with a
 * trailing slash or an API path (`/rest/v1/`, `/auth/v1`), which supabase-js
 * would otherwise duplicate and reject.
 */
export function normalizeSupabaseUrl(raw: string): string {
  return raw
    .trim()
    .replace(/\/+$/, "")
    .replace(/\/(rest|auth|storage)\/v1$/, "");
}

function optional(name: string): string | undefined {
  const value = process.env[name]?.trim();
  return value ? value : undefined;
}

export type AppEnv = "local" | "staging" | "production";

/** `APP_ENV` (set by the deploy). Missing or unknown values are `local` (never production). */
export function parseAppEnv(raw: string | undefined): AppEnv {
  const value = raw?.trim().toLowerCase();
  return value === "staging" || value === "production" ? value : "local";
}

export const MIN_LINK_SECRET_LENGTH = 32;

/**
 * B15 decision 56: payslips switch. `PAYSLIPS_ENABLED` ("true"/"false", a plain var in
 * wrangler.jsonc) wins; when it is missing, only the local dev server has payslips on.
 */
export function parsePayslipsEnabled(raw: string | undefined, appEnv: AppEnv): boolean {
  const value = raw?.trim().toLowerCase();
  if (value === "true") return true;
  if (value === "false") return false;
  return appEnv === "local";
}

/**
 * ATS public API v1 deployment switch. `RECRUITING_API_ENABLED` ("true"/"false") wins; when it
 * is missing only the local dev server serves /api/v1. Deployed Workers pin it to "false" in
 * wrangler.jsonc (both environments), so a Worker without APP_ENV (parsed as local) still keeps
 * it off until the pentest (every company also has its own switch, off by default).
 */
export function parseRecruitingApiEnabled(raw: string | undefined, appEnv: AppEnv): boolean {
  const value = raw?.trim().toLowerCase();
  if (value === "true") return true;
  if (value === "false") return false;
  return appEnv === "local";
}

/** Comma separated list of exact addresses or `*@domain` (B4 design §4/§5), lower-cased. */
export function parseEmailAllowlist(raw: string | undefined): string[] {
  if (!raw) return [];
  return raw
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry.length > 0);
}

/** True when `raw` is base64/base64url (padding optional) of exactly 32 bytes. */
export function isMasterKeyValue(raw: string): boolean {
  if (!/^[A-Za-z0-9+/_-]+={0,2}$/.test(raw)) return false;
  const body = raw.replace(/=+$/, "");
  // 32 bytes = 43 base64 characters without padding.
  return body.length === 43 && /[AEIMQUYcgkosw048]$/.test(body);
}

function validMasterKey(name: string): string | undefined {
  const value = optional(name);
  if (!value) return undefined;
  if (!isMasterKeyValue(value)) {
    console.error(`env: ${name} is malformed (expected base64 of 32 bytes)`);
    return undefined;
  }
  return value;
}

export const serverEnv = {
  get supabaseUrl() {
    return normalizeSupabaseUrl(required("SUPABASE_URL"));
  },
  get supabasePublishableKey() {
    return required("SUPABASE_PUBLISHABLE_KEY");
  },
  get supabaseSecretKey() {
    return required("SUPABASE_SECRET_KEY");
  },
  /** local (default) / staging / production. */
  get appEnv(): AppEnv {
    return parseAppEnv(process.env.APP_ENV);
  },
  /** B15: payslips on (local, staging) or off (production until the legal answer). */
  get payslipsEnabled(): boolean {
    return parsePayslipsEnabled(process.env.PAYSLIPS_ENABLED, parseAppEnv(process.env.APP_ENV));
  },
  /** ATS API v1 served in this deployment (local only by default). */
  get recruitingApiEnabled(): boolean {
    return parseRecruitingApiEnabled(
      process.env.RECRUITING_API_ENABLED,
      parseAppEnv(process.env.APP_ENV),
    );
  },
  /** B21: sign-in methods on in this environment (always includes "password"). */
  get authMethods(): LoginMethod[] {
    return parseAuthMethods(process.env.AUTH_METHODS);
  },
  /** Base URL of links in mails sent without a request (cron). */
  get appUrl(): string | undefined {
    return optional("APP_URL")?.replace(/\/+$/, "");
  },
  /** HMAC key of derived links (B4 decision 3). Throws if missing or shorter than 32 chars. */
  get linkSigningSecret(): string {
    const value = required("LINK_SIGNING_SECRET");
    if (value.length < MIN_LINK_SECRET_LENGTH) {
      throw new Error(
        `LINK_SIGNING_SECRET must have at least ${MIN_LINK_SECRET_LENGTH} characters`,
      );
    }
    return value;
  },
  /** Resend API key. Without it (or without the from domain) the dev transport is used. */
  get emailApiKey(): string | undefined {
    return optional("EMAIL_API_KEY");
  },
  /** Resend webhook signing secret (`whsec_...`). Without it the webhook answers 503. */
  get emailWebhookSecret(): string | undefined {
    return optional("EMAIL_WEBHOOK_SECRET");
  },
  /** Sending domain, e.g. `mail.sekai.com.ar`. */
  get emailFromDomain(): string | undefined {
    return optional("EMAIL_FROM_DOMAIN")?.toLowerCase();
  },
  /** Outside production only these recipients get mail (empty = nothing is sent). */
  get emailAllowlist(): string[] {
    return parseEmailAllowlist(process.env.EMAIL_ALLOWLIST);
  },
  /** Cloudflare Turnstile secret (contact form, B4 T7). Local without it: official test keys. */
  get turnstileSecretKey(): string | undefined {
    return optional("TURNSTILE_SECRET_KEY");
  },
  /** Cloudflare Turnstile site key (public; handed to the client by a server function). */
  get turnstileSiteKey(): string | undefined {
    return optional("TURNSTILE_SITE_KEY");
  },
  /** Inbox that gets the landing lead notifications. Without it leads are only stored. */
  get leadsNotifyEmail(): string | undefined {
    return optional("LEADS_NOTIFY_EMAIL")?.toLowerCase();
  },
  /**
   * Master key of the sensitive data (B10 encryption §4.1): base64 of exactly 32 bytes.
   * Optional: missing or malformed → undefined, and only sensitive-data operations fail
   * (`encryption_unavailable`). Never log or return it.
   */
  get dataMasterKey(): string | undefined {
    return validMasterKey("DATA_MASTER_KEY");
  },
  /** Id stored in org_keys.kek_id (`^[a-z0-9-]{1,32}$`); `k1` when missing. */
  get dataMasterKeyId(): string {
    return optional("DATA_MASTER_KEY_ID") ?? "k1";
  },
  /** Previous master key, only while org keys are re-wrapped after a rotation. */
  get dataMasterKeyPrevious(): string | undefined {
    return validMasterKey("DATA_MASTER_KEY_PREVIOUS");
  },
  get dataMasterKeyPreviousId(): string | undefined {
    return optional("DATA_MASTER_KEY_PREVIOUS_ID");
  },
  /** Local only: Mailpit web/API base of the Supabase stack (`http://127.0.0.1:<prefix>24`). */
  get mailpitUrl(): string | undefined {
    return optional("MAILPIT_URL")?.replace(/\/+$/, "");
  },
};

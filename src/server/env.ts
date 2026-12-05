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
};

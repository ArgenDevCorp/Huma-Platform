/**
 * Public rate limits (B4 T7; reused by B10 A3). Wraps the service-role RPC
 * `consume_rate_limit` (fixed windows in `private.rate_limits`). Buckets always start with
 * `pub:` and never contain a raw IP: the IP goes in as a keyed hash.
 */
import type { SupabaseClient } from "@supabase/supabase-js";

const encoder = new TextEncoder();

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (b) => b.toString(16).padStart(2, "0")).join("");
}

/**
 * 64 hex chars. HMAC-SHA256 with `key` when there is one (a plain hash of an IPv4 address is
 * trivially reversible), plain SHA-256 otherwise. A missing IP hashes the fixed `unknown`.
 */
export async function hashIp(ip: string | null | undefined, key?: string): Promise<string> {
  const data = encoder.encode(`ip:${ip?.trim().toLowerCase() || "unknown"}`);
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

export type RateLimitRule = { max: number; windowSeconds: number };

export function rateLimitBucket(scope: string, subject: string, windowSeconds: number): string {
  if (!/^[a-z0-9_.-]{1,40}$/.test(scope)) throw new Error("invalid rate limit scope");
  return `pub:${scope}:${windowSeconds}:${subject}`.slice(0, 200);
}

/**
 * Counts one hit in every rule; true only if all are under their limit. Fails closed: an RPC
 * error throws (callers answer with a generic error).
 */
export async function consumeRateLimit(
  admin: SupabaseClient,
  scope: string,
  subject: string,
  rules: RateLimitRule[],
): Promise<boolean> {
  let allowed = true;
  for (const rule of rules) {
    const { data, error } = await admin.rpc("consume_rate_limit", {
      p_bucket: rateLimitBucket(scope, subject, rule.windowSeconds),
      p_max: rule.max,
      p_window_seconds: rule.windowSeconds,
    });
    if (error) throw new Error(`rate_limit_error ${error.code ?? ""}`.trim());
    if (data !== true) allowed = false;
  }
  return allowed;
}

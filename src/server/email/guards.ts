/**
 * Recipient protections applied by the worker before any transport (design §5, steps 2-4).
 * Suppression lists and quotas live in the database (email_enqueue / email_claim*).
 */
import type { AppEnv } from "../env";
import { DEMO_ADDRESSES, DEMO_DOMAINS } from "./demo-addresses";

export function normalizeAddress(address: string): string {
  return address.trim().toLowerCase();
}

/** Domain after the last `@` (lower-case), or "" when there is none. */
export function addressDomain(address: string): string {
  const at = address.lastIndexOf("@");
  return at < 0 ? "" : normalizeAddress(address.slice(at + 1));
}

/** Reserved domains (same rule as private.email_reserved): never deliverable. */
export function isReservedAddress(address: string): boolean {
  const domain = addressDomain(address);
  if (!domain) return true;
  if (["example.com", "example.net", "example.org", "localhost"].includes(domain)) return true;
  return [".test", ".invalid", ".example", ".localhost"].some((tld) => domain.endsWith(tld));
}

export function isDemoAddress(address: string): boolean {
  const normalized = normalizeAddress(address);
  return DEMO_DOMAINS.includes(addressDomain(normalized)) || DEMO_ADDRESSES.has(normalized);
}

/** Exact address or `*@domain` (the domain must match exactly, not as a suffix). */
export function isAllowlisted(address: string, allowlist: readonly string[]): boolean {
  const normalized = normalizeAddress(address);
  const domain = addressDomain(normalized);
  return allowlist.some((entry) =>
    entry.startsWith("*@") ? entry.slice(2) === domain : entry === normalized,
  );
}

export type RecipientVerdict =
  | { ok: true; address: string }
  | { ok: false; status: "failed"; code: "no_address" }
  | {
      ok: false;
      status: "suppressed_env";
      code: "reserved_domain" | "demo_address" | "not_allowlisted";
    };

export function checkRecipient(
  address: string | null | undefined,
  env: { appEnv: AppEnv; allowlist: readonly string[] },
): RecipientVerdict {
  if (!address || !address.includes("@"))
    return { ok: false, status: "failed", code: "no_address" };
  const normalized = normalizeAddress(address);
  if (isReservedAddress(normalized)) {
    return { ok: false, status: "suppressed_env", code: "reserved_domain" };
  }
  if (isDemoAddress(normalized))
    return { ok: false, status: "suppressed_env", code: "demo_address" };
  // Outside production only the allowlist gets mail; an empty list sends nothing (fails closed).
  if (env.appEnv !== "production" && !isAllowlisted(normalized, env.allowlist)) {
    return { ok: false, status: "suppressed_env", code: "not_allowlisted" };
  }
  return { ok: true, address: normalized };
}

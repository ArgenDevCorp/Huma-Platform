/**
 * B21 part C (T9): resolves a Microsoft Entra tenant id from a verified domain, through the
 * public OpenID discovery document. Only a helper for the owner's form: the database stores the
 * id the owner confirms, and the gate compares the `tid` claim with it.
 */
const DOMAIN = /^(?=.{3,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/;
const TENANT = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function normalizeDomain(input: string): string | null {
  const d = input.trim().toLowerCase();
  return DOMAIN.test(d) ? d : null;
}

/** Tenant id inside an issuer like `https://login.microsoftonline.com/{tid}/v2.0`. */
export function tenantFromIssuer(issuer: unknown): string | null {
  if (typeof issuer !== "string") return null;
  const m = /^https:\/\/login\.microsoftonline\.com\/([0-9a-f-]{36})\/v2\.0\/?$/i.exec(issuer);
  const tid = m?.[1]?.toLowerCase() ?? null;
  return tid && TENANT.test(tid) ? tid : null;
}

export type ResolveResult =
  | { ok: true; tenantId: string }
  | { ok: false; error: "invalid" | "not_found" };

export async function resolveEntraTenant(
  domain: string,
  fetcher: typeof fetch = fetch,
): Promise<ResolveResult> {
  const d = normalizeDomain(domain);
  if (!d) return { ok: false, error: "invalid" };
  try {
    const res = await fetcher(
      `https://login.microsoftonline.com/${encodeURIComponent(d)}/v2.0/.well-known/openid-configuration`,
      { redirect: "error", signal: AbortSignal.timeout(5000) },
    );
    if (!res.ok) return { ok: false, error: "not_found" };
    const tid = tenantFromIssuer(((await res.json()) as { issuer?: unknown }).issuer);
    return tid ? { ok: true, tenantId: tid } : { ok: false, error: "not_found" };
  } catch {
    return { ok: false, error: "not_found" };
  }
}

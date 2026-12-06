import { deleteCookie, getCookie, getRequestUrl, setCookie } from "@tanstack/react-start/server";

export const ACCESS_COOKIE = "huma-at";
export const REFRESH_COOKIE = "huma-rt";
export const ORG_COOKIE = "huma-org";
/** Active organization of the employee portal (B14); separate from huma-org on purpose. */
export const PORTAL_ORG_COOKIE = "huma-portal-org";

/** Refresh tokens (and so the session) live at most this long without activity. */
const SESSION_MAX_AGE = 60 * 60 * 24 * 30;

function isLocalhost(): boolean {
  try {
    const host = getRequestUrl().hostname;
    return host === "localhost" || host === "127.0.0.1" || host === "[::1]" || host === "::1";
  } catch {
    return false;
  }
}

/** Shared cookie options (B21 exports them for the signed cookies). */
export function baseOptions() {
  return {
    httpOnly: true,
    // Browsers drop Secure cookies on plain-http localhost, so relax only there.
    secure: !isLocalhost(),
    sameSite: "lax" as const,
    path: "/",
  };
}

export type TokenPair = { access_token: string; refresh_token: string; expires_in?: number };

export function readTokens(): { accessToken?: string; refreshToken?: string } {
  return { accessToken: getCookie(ACCESS_COOKIE), refreshToken: getCookie(REFRESH_COOKIE) };
}

export function writeTokens(session: TokenPair): void {
  const opts = baseOptions();
  // The access cookie outlives the JWT on purpose: getSession() refreshes on expiry.
  setCookie(ACCESS_COOKIE, session.access_token, { ...opts, maxAge: SESSION_MAX_AGE });
  setCookie(REFRESH_COOKIE, session.refresh_token, { ...opts, maxAge: SESSION_MAX_AGE });
}

export function readActiveOrg(): string | undefined {
  return getCookie(ORG_COOKIE);
}

export function writeActiveOrg(orgId: string): void {
  setCookie(ORG_COOKIE, orgId, { ...baseOptions(), maxAge: SESSION_MAX_AGE });
}

export function readPortalOrg(): string | undefined {
  return getCookie(PORTAL_ORG_COOKIE);
}

export function writePortalOrg(orgId: string): void {
  setCookie(PORTAL_ORG_COOKIE, orgId, { ...baseOptions(), maxAge: SESSION_MAX_AGE });
}

export function clearAuthCookies(): void {
  const opts = baseOptions();
  for (const name of [ACCESS_COOKIE, REFRESH_COOKIE, ORG_COOKIE, PORTAL_ORG_COOKIE]) {
    deleteCookie(name, opts);
  }
}

// ---------------------------------------------------------------------------
// Signed short-lived cookies (B21: `huma-pk` passkey challenge, `huma-oauth` PKCE state)
// ---------------------------------------------------------------------------

const encoder = new TextEncoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array | null {
  if (!/^[A-Za-z0-9_-]*$/.test(value)) return null;
  try {
    const binary = atob(value.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(binary, (c) => c.charCodeAt(0));
  } catch {
    return null;
  }
}

async function hmac(key: string, message: string): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message)));
}

function timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i];
  return diff === 0;
}

/**
 * Value format: `base64url(JSON {d: data, exp: unix seconds}).base64url(HMAC)`, where the HMAC
 * covers `<purpose><payload>` with LINK_SIGNING_SECRET. Signed, not encrypted: never put in it
 * anything the browser itself must not see.
 */
export async function signCookieValue(
  purpose: string,
  data: unknown,
  ttlSeconds: number,
  key: string,
  now: number = Date.now(),
): Promise<string> {
  const payload = toBase64Url(
    encoder.encode(JSON.stringify({ d: data, exp: Math.floor(now / 1000) + ttlSeconds })),
  );
  return `${payload}.${toBase64Url(await hmac(key, purpose + payload))}`;
}

/** The data, or null if tampered, expired, malformed or signed for another purpose. */
export async function verifyCookieValue<T>(
  purpose: string,
  value: string | undefined | null,
  key: string,
  now: number = Date.now(),
): Promise<T | null> {
  if (!value || value.length > 4096) return null;
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra !== undefined) return null;
  const given = fromBase64Url(signature);
  if (!given || !timingSafeEqual(given, await hmac(key, purpose + payload))) return null;
  const raw = fromBase64Url(payload);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(new TextDecoder().decode(raw)) as { d?: T; exp?: unknown };
    if (typeof parsed.exp !== "number" || parsed.exp * 1000 <= now) return null;
    return parsed.d ?? null;
  } catch {
    return null;
  }
}

export async function writeSignedCookie(
  name: string,
  purpose: string,
  data: unknown,
  options: { ttlSeconds: number; key: string; path?: string },
): Promise<void> {
  const value = await signCookieValue(purpose, data, options.ttlSeconds, options.key);
  setCookie(name, value, {
    ...baseOptions(),
    path: options.path ?? "/",
    maxAge: options.ttlSeconds,
  });
}

export async function readSignedCookie<T>(
  name: string,
  purpose: string,
  key: string,
): Promise<T | null> {
  return verifyCookieValue<T>(purpose, getCookie(name), key);
}

export function clearCookie(name: string, path = "/"): void {
  deleteCookie(name, { ...baseOptions(), path });
}

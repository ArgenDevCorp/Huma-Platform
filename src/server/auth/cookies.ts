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

function baseOptions() {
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

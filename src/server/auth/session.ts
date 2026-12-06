import type { User } from "@supabase/supabase-js";
import { getRequest, setResponseStatus } from "@tanstack/react-start/server";
import { DEFAULT_TIMEZONE } from "@/lib/org-today";
import { createAuthClient, createUserClient } from "./clients";
import {
  clearAuthCookies,
  readActiveOrg,
  readTokens,
  writeActiveOrg,
  writeTokens,
} from "./cookies";

export type MemberRole = "owner" | "admin" | "leader" | "member";

export type SessionProfile = {
  firstName: string;
  lastName: string;
  nickname: string | null;
  locale: string;
};

export type SessionMembership = {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationSlug: string;
  /** IANA zone that defines "today" for the organization (B2). */
  organizationTimezone: string;
  role: MemberRole;
  /** B21 part C: from when the organization requires SSO (null = not required). */
  ssoRequiredAt: string | null;
};

/** Employee portal account (B14 part A): a link user <-> employee record, not a membership. */
export type SessionEmployeeAccount = {
  id: string;
  organizationId: string;
  organizationName: string;
  organizationTimezone: string;
  employeeId: string;
};

export type Session = {
  user: { id: string; email: string };
  profile: SessionProfile | null;
  memberships: SessionMembership[];
  /** Live portal accounts of the user (B14); independent of the memberships. */
  employeeAccounts: SessionEmployeeAccount[];
  activeOrganizationId: string | null;
  /** Current access token; server-only, never return it to the browser. */
  accessToken: string;
};

type CookieTokens = { accessToken?: string; refreshToken?: string };

/** Refresh slightly before the JWT expires so downstream calls never race the clock. */
const EXPIRY_SKEW_SECONDS = 30;

function jwtExpiry(token: string): number | null {
  try {
    const payload = token.split(".")[1];
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const exp = (JSON.parse(json) as { exp?: unknown }).exp;
    return typeof exp === "number" ? exp : null;
  } catch {
    return null;
  }
}

async function refresh(refreshToken: string): Promise<string | null> {
  const { data, error } = await createAuthClient().auth.refreshSession({
    refresh_token: refreshToken,
  });
  if (error || !data.session) return null;
  writeTokens(data.session);
  return data.session.access_token;
}

/** Resolves a valid access token from the cookies, rotating them when expired. */
async function resolveAccessToken(
  tokens: CookieTokens,
): Promise<{ token: string; user: User } | null> {
  const { accessToken, refreshToken } = tokens;
  if (!accessToken && !refreshToken) return null;

  let token = accessToken ?? null;
  const exp = token ? jwtExpiry(token) : null;
  const expired = !exp || exp - EXPIRY_SKEW_SECONDS <= Date.now() / 1000;
  if (expired) {
    token = refreshToken ? await refresh(refreshToken) : null;
    if (!token) return null;
  }

  // Validate with Supabase Auth (signature, revocation, banned users), not just decode.
  const { data, error } = await createAuthClient().auth.getUser(token!);
  if (error || !data.user) {
    // A revoked/rotated access token: one more try through the refresh token.
    if (!expired && refreshToken) {
      const retried = await refresh(refreshToken);
      if (retried) {
        const again = await createAuthClient().auth.getUser(retried);
        if (!again.error && again.data.user) return { token: retried, user: again.data.user };
      }
    }
    return null;
  }
  return { token: token!, user: data.user };
}

type MembershipRow = {
  id: string;
  organization_id: string;
  role: MemberRole;
  organizations: {
    name: string;
    slug: string;
    timezone: string;
    sso_required_at?: string | null;
  } | null;
};

type PortalAccountRow = {
  account_id: string;
  organization_id: string;
  organization_name: string | null;
  organization_timezone: string | null;
  employee_id: string;
};

/**
 * Reads the session from the HttpOnly cookies. Returns null (and clears stale
 * cookies) when there is no valid session. Profile and memberships are read with
 * the user's own token, so RLS decides what is visible.
 */
export function getSession(fresh?: CookieTokens): Promise<Session | null> {
  // `fresh` covers the request that just signed in: request cookies are still the old ones.
  if (fresh) return loadSession(fresh);
  const request = currentRequest();
  if (!request) return loadSession(readTokens());
  // One read (and at most one refresh) per request: the route guard and the loader's
  // server functions share it during SSR. Request cookies never change mid-request,
  // so the memoized result is what every later read would compute anyway; reading
  // again would only rotate the refresh token again and rewrite the cookies.
  const cached = sessionByRequest.get(request);
  if (cached) return cached;
  const pending = loadSession(readTokens());
  sessionByRequest.set(request, pending);
  // A failure (network, Auth down) must not stick for the rest of the request.
  pending.catch(() => {
    if (sessionByRequest.get(request) === pending) sessionByRequest.delete(request);
  });
  return pending;
}

/** Per-request memo, keyed by the Request object so it is freed with the request. */
const sessionByRequest = new WeakMap<Request, Promise<Session | null>>();

function currentRequest(): Request | null {
  try {
    return getRequest() ?? null;
  } catch {
    // Outside a request context (scripts, tests): no memoization.
    return null;
  }
}

/**
 * B21: reads the session for tokens that were just issued (sign-in, OAuth callback) without
 * side effects: no refresh, no cookie writes or deletes, no active-org cookie. The caller
 * decides what to write once it knows the user may enter.
 */
export async function loadSessionReadOnly(tokens: {
  accessToken: string;
}): Promise<Session | null> {
  const { data, error } = await createAuthClient().auth.getUser(tokens.accessToken);
  if (error || !data.user) return null;
  return buildSession(tokens.accessToken, data.user, { readOnly: true });
}

async function loadSession(tokens: CookieTokens): Promise<Session | null> {
  const resolved = await resolveAccessToken(tokens);
  if (!resolved) {
    const { accessToken, refreshToken } = tokens;
    if (accessToken || refreshToken) clearAuthCookies();
    return null;
  }
  return buildSession(resolved.token, resolved.user, { readOnly: false });
}

async function buildSession(
  token: string,
  user: User,
  options: { readOnly: boolean },
): Promise<Session> {
  const db = createUserClient(token);

  const [profileRes, membershipsRes, accountsRes] = await Promise.all([
    db
      .from("profiles")
      .select("first_name, last_name, nickname, locale")
      .eq("user_id", user.id)
      .maybeSingle(),
    db
      .from("memberships")
      .select(
        "id, organization_id, role, organizations!memberships_organization_id_fkey(name, slug, timezone, sso_required_at)",
      )
      .eq("user_id", user.id)
      .eq("status", "active")
      .order("created_at", { ascending: true }),
    db.rpc("portal_accounts"),
  ]);
  if (profileRes.error) console.error("session: profile query failed", profileRes.error.message);
  if (membershipsRes.error) {
    console.error("session: memberships query failed", membershipsRes.error.message);
  }
  if (accountsRes.error)
    console.error("session: portal accounts query failed", accountsRes.error.code);
  const employeeAccounts: SessionEmployeeAccount[] = (
    (accountsRes.data ?? []) as PortalAccountRow[]
  ).map((a) => ({
    id: a.account_id,
    organizationId: a.organization_id,
    organizationName: a.organization_name ?? "",
    organizationTimezone: a.organization_timezone ?? DEFAULT_TIMEZONE,
    employeeId: a.employee_id,
  }));

  const memberships: SessionMembership[] = (
    (membershipsRes.data ?? []) as unknown as MembershipRow[]
  ).map((m) => ({
    id: m.id,
    organizationId: m.organization_id,
    organizationName: m.organizations?.name ?? "",
    organizationSlug: m.organizations?.slug ?? "",
    organizationTimezone: m.organizations?.timezone ?? DEFAULT_TIMEZONE,
    role: m.role,
    ssoRequiredAt: m.organizations?.sso_required_at ?? null,
  }));

  // The active-org cookie is a preference only: it is re-validated on every request.
  const requested = readActiveOrg();
  const active = memberships.find((m) => m.organizationId === requested) ?? memberships[0] ?? null;
  if (!options.readOnly && active && active.organizationId !== requested) {
    writeActiveOrg(active.organizationId);
  }

  const p = profileRes.data;
  return {
    user: { id: user.id, email: user.email ?? "" },
    profile: p
      ? {
          firstName: p.first_name ?? "",
          lastName: p.last_name ?? "",
          nickname: p.nickname ?? null,
          locale: p.locale ?? "es",
        }
      : null,
    memberships,
    employeeAccounts,
    activeOrganizationId: active?.organizationId ?? null,
    accessToken: token,
  };
}

export class AuthError extends Error {
  constructor(public readonly code: "UNAUTHENTICATED" | "FORBIDDEN") {
    super(code);
    this.name = "AuthError";
  }
}

/**
 * Sets the HTTP status of the current server-function response (401/403) and throws.
 * Every guard goes through here so callers get a real status, not a generic 500.
 */
export function failAuth(code: AuthError["code"]): never {
  setResponseStatus(code === "UNAUTHENTICATED" ? 401 : 403);
  throw new AuthError(code);
}

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) failAuth("UNAUTHENTICATED");
  return session;
}

/** Requires an active membership in `organizationId` with one of `roles`. */
export async function requireRole(
  organizationId: string,
  roles: readonly MemberRole[],
): Promise<Session & { membership: SessionMembership }> {
  const session = await requireSession();
  const membership = session.memberships.find((m) => m.organizationId === organizationId);
  if (!membership || !roles.includes(membership.role)) failAuth("FORBIDDEN");
  return { ...session, membership };
}

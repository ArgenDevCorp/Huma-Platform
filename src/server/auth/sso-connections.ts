/**
 * B21 part C (T9): owner/admin management of the organization's SSO connections. Every write
 * goes through a security definer RPC that checks owner + aal2 again and audits.
 */
import { clientIp } from "../request-ip";
import { createUserClient } from "./clients";
import type { Session } from "./session";
import type { SsoProvider } from "./sso-policy";

export const SSO_BUSINESS_ERRORS = [
  "sso_enforced_locked",
  "invalid_domains",
  "invalid_tenant",
  "last_active_connection",
  "no_active_connection",
  "mfa_enforcement_required",
] as const;
export type SsoBusinessError = (typeof SSO_BUSINESS_ERRORS)[number];
export type SsoWriteError = SsoBusinessError | "forbidden" | "failed";

export type SsoConnection = {
  provider: SsoProvider;
  status: "pending" | "active" | "disabled";
  googleDomains: string[];
  microsoftTenantId: string | null;
  activatedAt: string | null;
  updatedAt: string | null;
};

export type SsoSettings = {
  connections: SsoConnection[];
  requiredAt: string | null;
  sessionMaxHours: number;
  mfaEnforcedAt: string | null;
};

export type ReadinessRow = {
  userId: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
  role: string;
  domainMatches: boolean | null;
  linked: boolean;
  lastVerifiedAt: string | null;
};

/** Maps a Postgres error to a business code (P0001 with a known message) or a generic one. */
export function mapSsoError(error: { code?: string; message?: string } | null): SsoWriteError {
  if (!error) return "failed";
  if (error.code === "42501") return "forbidden";
  if (error.code === "P0001") {
    const hit = SSO_BUSINESS_ERRORS.find((e) => error.message === e);
    if (hit) return hit;
  }
  return "failed";
}

type Result<T = undefined> = { ok: true; value: T } | { ok: false; error: SsoWriteError };

function fail(
  scope: string,
  error: { code?: string; message?: string },
): { ok: false; error: SsoWriteError } {
  const mapped = mapSsoError(error);
  if (mapped === "failed") console.error(`auth.sso.${scope}_error`, error.code);
  return { ok: false, error: mapped };
}

export async function readSettings(session: Session, org: string): Promise<Result<SsoSettings>> {
  const db = createUserClient(session.accessToken);
  const [conns, orgRow] = await Promise.all([
    db
      .from("org_sso_connections")
      .select(
        "provider, status, google_hosted_domains, microsoft_tenant_id, activated_at, updated_at",
      )
      .eq("organization_id", org)
      .order("provider"),
    db
      .from("organizations")
      .select("sso_required_at, sso_session_max_hours, mfa_enforced_at")
      .eq("id", org)
      .maybeSingle(),
  ]);
  if (conns.error) return fail("settings", conns.error);
  if (orgRow.error) return fail("settings", orgRow.error);
  type Row = {
    provider: SsoProvider;
    status: SsoConnection["status"];
    google_hosted_domains: string[] | null;
    microsoft_tenant_id: string | null;
    activated_at: string | null;
    updated_at: string | null;
  };
  const o = orgRow.data as {
    sso_required_at: string | null;
    sso_session_max_hours: number | null;
    mfa_enforced_at: string | null;
  } | null;
  return {
    ok: true,
    value: {
      connections: ((conns.data ?? []) as Row[]).map((r) => ({
        provider: r.provider,
        status: r.status,
        googleDomains: r.google_hosted_domains ?? [],
        microsoftTenantId: r.microsoft_tenant_id,
        activatedAt: r.activated_at,
        updatedAt: r.updated_at,
      })),
      requiredAt: o?.sso_required_at ?? null,
      sessionMaxHours: o?.sso_session_max_hours ?? 12,
      mfaEnforcedAt: o?.mfa_enforced_at ?? null,
    },
  };
}

export async function saveConnection(
  session: Session,
  input: {
    org: string;
    provider: SsoProvider;
    googleDomains: string[];
    microsoftTenantId: string | null;
  },
): Promise<Result> {
  const { error } = await createUserClient(session.accessToken).rpc("save_sso_connection", {
    p_org: input.org,
    p_provider: input.provider,
    p_google_domains: input.provider === "google" ? input.googleDomains : null,
    p_microsoft_tenant: input.provider === "microsoft" ? input.microsoftTenantId : null,
    p_ip: clientIp(),
  });
  return error ? fail("save", error) : { ok: true, value: undefined };
}

export async function disableConnection(
  session: Session,
  org: string,
  provider: SsoProvider,
): Promise<Result> {
  const { error } = await createUserClient(session.accessToken).rpc("disable_sso_connection", {
    p_org: org,
    p_provider: provider,
    p_ip: clientIp(),
  });
  return error ? fail("disable", error) : { ok: true, value: undefined };
}

export async function setEnforcement(
  session: Session,
  input: { org: string; enabled: boolean; immediate: boolean; sessionMaxHours: number | null },
): Promise<Result<string | null>> {
  const { data, error } = await createUserClient(session.accessToken).rpc("set_sso_enforcement", {
    p_org: input.org,
    p_enabled: input.enabled,
    p_immediate: input.immediate,
    p_session_max_hours: input.sessionMaxHours,
    p_ip: clientIp(),
  });
  return error ? fail("enforcement", error) : { ok: true, value: (data as string | null) ?? null };
}

export async function resetIdentity(
  session: Session,
  org: string,
  userId: string,
): Promise<Result> {
  const { error } = await createUserClient(session.accessToken).rpc("reset_sso_identity", {
    p_org: org,
    p_user_id: userId,
    p_ip: clientIp(),
  });
  return error ? fail("reset", error) : { ok: true, value: undefined };
}

export async function readiness(session: Session, org: string): Promise<Result<ReadinessRow[]>> {
  const { data, error } = await createUserClient(session.accessToken).rpc("sso_readiness", {
    p_org: org,
  });
  if (error) return fail("readiness", error);
  type Row = {
    user_id: string;
    first_name: string | null;
    last_name: string | null;
    email: string;
    role: string;
    domain_matches: boolean | null;
    linked: boolean;
    last_verified_at: string | null;
  };
  return {
    ok: true,
    value: ((data ?? []) as Row[]).map((r) => ({
      userId: r.user_id,
      firstName: r.first_name,
      lastName: r.last_name,
      email: r.email,
      role: r.role,
      domainMatches: r.domain_matches,
      linked: r.linked,
      lastVerifiedAt: r.last_verified_at,
    })),
  };
}

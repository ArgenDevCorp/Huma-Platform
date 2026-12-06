/**
 * B21 part C (T9, decisions 23 to 31): access step of a session, MFA first and then the
 * per-organization SSO requirement. The database gate (`private.sso_satisfied`) is the real
 * enforcement; this step only decides where the UI sends the user.
 */
import { getRequest } from "@tanstack/react-start/server";
import { createAdminClient } from "../supabase";
import { createUserClient } from "./clients";
import { getMfaState, type MfaStep } from "./mfa";
import type { ProviderClaims } from "./identity-claims";
import type { Session } from "./session";
import { clientIp } from "../request-ip";

export type AccessStep = MfaStep | "sso";
export type SsoProvider = "google" | "microsoft";

export type SsoRequirement = {
  role: string;
  required: boolean;
  inForce: boolean;
  requiredAt: string | null;
  satisfied: boolean;
  providers: SsoProvider[];
  sessionMaxHours: number | null;
};

/**
 * Pure decision, unit tested: SSO goes first and then the MFA (decision 29), so an admin of an
 * organization that requires SSO enters the TOTP once, on the SSO session (the TOTP done on a
 * password session would be lost when the IdP sign-in creates a new session).
 */
export function accessStep(mfa: MfaStep, sso: SsoRequirement | null): AccessStep {
  if (sso && sso.inForce && !sso.satisfied) return "sso";
  return mfa;
}

/** True when the SSO step is pending (no MFA lookup needed). */
function ssoPending(sso: SsoRequirement | null): boolean {
  return !!sso && sso.inForce && !sso.satisfied;
}

/** `session_id` claim of an access token already validated by Supabase Auth. */
export function tokenSessionId(token: string): string | null {
  try {
    const payload = token.split(".")[1];
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    const sid = (JSON.parse(json) as { session_id?: unknown }).session_id;
    return typeof sid === "string" && /^[0-9a-f-]{36}$/i.test(sid) ? sid : null;
  } catch {
    return null;
  }
}

type RequirementRow = {
  role?: string;
  required?: boolean;
  in_force?: boolean;
  required_at?: string | null;
  satisfied?: boolean;
  providers?: string[] | null;
  session_max_hours?: number | null;
};

export function parseRequirement(row: RequirementRow | null): SsoRequirement | null {
  if (!row) return null;
  return {
    role: row.role ?? "member",
    required: !!row.required,
    inForce: !!row.in_force,
    requiredAt: row.required_at ?? null,
    satisfied: !!row.satisfied,
    providers: (row.providers ?? []).filter(
      (p): p is SsoProvider => p === "google" || p === "microsoft",
    ),
    sessionMaxHours: row.session_max_hours ?? null,
  };
}

export async function readSsoRequirement(
  token: string,
  organizationId: string,
): Promise<SsoRequirement | null> {
  const { data, error } = await createUserClient(token).rpc("sso_requirement", {
    p_organization_id: organizationId,
  });
  if (error) throw new Error(`sso_requirement_error ${error.code ?? ""}`.trim());
  return parseRequirement(data as RequirementRow | null);
}

/**
 * Organization whose requirement applies: the active membership; a portal-only user uses
 * their first portal account (the portal picks one too). Null when nothing applies.
 */
function relevantOrg(session: Session): { id: string; maybeRequired: boolean } | null {
  const active = session.memberships.find((m) => m.organizationId === session.activeOrganizationId);
  if (active) {
    // Owners are exempt (decision 26); orgs without a date skip the query.
    return {
      id: active.organizationId,
      maybeRequired: !!active.ssoRequiredAt && active.role !== "owner",
    };
  }
  const account = session.employeeAccounts[0];
  // Portal accounts do not carry the date: ask the database.
  return account ? { id: account.organizationId, maybeRequired: true } : null;
}

export async function getSsoRequirement(session: Session): Promise<SsoRequirement | null> {
  const org = relevantOrg(session);
  if (!org || !org.maybeRequired) return null;
  return readSsoRequirement(session.accessToken, org.id);
}

async function computeStep(session: Session): Promise<AccessStep> {
  const sso = await getSsoRequirement(session);
  if (ssoPending(sso)) return "sso";
  return accessStep((await getMfaState(session)).step, sso);
}

const stepByRequest = new WeakMap<Request, Promise<AccessStep>>();

/** Access step, memoized per request like the MFA state. */
export function getAccessStep(session: Session): Promise<AccessStep> {
  let request: Request | null = null;
  try {
    request = getRequest() ?? null;
  } catch {
    request = null;
  }
  if (!request) return computeStep(session);
  const cached = stepByRequest.get(request);
  if (cached) return cached;
  const pending = computeStep(session);
  stepByRequest.set(request, pending);
  pending.catch(() => {
    if (stepByRequest.get(request) === pending) stepByRequest.delete(request);
  });
  return pending;
}

/**
 * Records the SSO proof of a fresh OAuth session (service role). Rejections are audited by
 * the database; nothing identifying is logged here.
 */
export async function recordSsoLogin(input: {
  accessToken: string;
  userId: string;
  claims: ProviderClaims;
}): Promise<void> {
  const sessionId = tokenSessionId(input.accessToken);
  // Consumer Google accounts have no hosted domain: they can never satisfy a connection.
  if (!sessionId || !input.claims.tenant) return;
  const { error } = await createAdminClient().rpc("sso_record_login", {
    p_session_id: sessionId,
    p_user_id: input.userId,
    p_provider: input.claims.provider,
    p_subject: input.claims.subject,
    p_tenant: input.claims.tenant,
    p_email: input.claims.email,
    p_email_verified: input.claims.emailVerified,
    p_ip: clientIp(),
  });
  if (error) console.error("auth.sso.record_failed", error.code);
}

/** Hourly cron: drops SSO proofs of sessions that no longer exist or expired. */
export async function purgeStaleSsoSessions(): Promise<number> {
  const { data, error } = await createAdminClient().rpc("sso_purge_stale");
  if (error) throw new Error(`sso_purge_stale ${error.code ?? ""}`.trim());
  return typeof data === "number" ? data : 0;
}

/**
 * Active providers of an organization that requires SSO (grace period included), or null when
 * it does not require it. Service role: used before the user has a session (invitations).
 */
export async function orgSsoProviders(organizationId: string): Promise<SsoProvider[] | null> {
  const admin = createAdminClient();
  const { data: org, error } = await admin
    .from("organizations")
    .select("sso_required_at")
    .eq("id", organizationId)
    .maybeSingle();
  if (error) throw new Error(`sso_org_error ${error.code ?? ""}`.trim());
  if (!org?.sso_required_at) return null;
  const { data, error: connError } = await admin
    .from("org_sso_connections")
    .select("provider")
    .eq("organization_id", organizationId)
    .eq("status", "active");
  if (connError) throw new Error(`sso_org_error ${connError.code ?? ""}`.trim());
  return ((data ?? []) as { provider: string }[])
    .map((r) => r.provider)
    .filter((p): p is SsoProvider => p === "google" || p === "microsoft");
}

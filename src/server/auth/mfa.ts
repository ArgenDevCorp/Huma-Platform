/**
 * MFA with TOTP (B10 A4). Mandatory for owners and admins of an organization once
 * `organizations.mfa_enforced_at` has passed; optional for everyone else, but a user who
 * enrolled a factor must always complete the second step.
 *
 * Three layers: the login screen (challenge / forced enrollment), `authMiddleware`
 * (rejects sessions whose step is not done) and the database (`private.can_access` and
 * `private.has_role` require aal2 for owners/admins, migration `*_mfa.sql`).
 *
 * Factor calls go straight to Supabase Auth's REST API with the user's bearer token, so
 * the new aal2 token pair returned by `verify` can be written to the cookies.
 */
import { getRequest } from "@tanstack/react-start/server";
import { serverEnv } from "../env";
import { createAdminClient } from "../supabase";
import { consumeRateLimit } from "../security/rate-limit";
import { writeAudit } from "./audit";
import { createAuthClient, createUserClient } from "./clients";
import { writeTokens, type TokenPair } from "./cookies";
import type { MemberRole, Session } from "./session";

export type Aal = "aal1" | "aal2";

/** What the session still has to do before it can use the app. */
export type MfaStep = "ok" | "challenge" | "enroll";

export type MfaRequirement = {
  role: MemberRole;
  enforcedAt: string | null;
  /** Owner/admin of an organization that requires MFA (also during the grace period). */
  required: boolean;
  /** The grace period is over. */
  inForce: boolean;
};

export type MfaState = {
  step: MfaStep;
  aal: Aal;
  /** Verified TOTP factor, if any (only one is allowed). */
  factorId: string | null;
  requirement: MfaRequirement | null;
};

type Factor = { id: string; factor_type?: string; status?: string };

/** Reads the `aal` claim of an access token already validated by Supabase Auth. */
export function tokenAal(token: string): Aal {
  try {
    const payload = token.split(".")[1];
    const json = atob(payload.replace(/-/g, "+").replace(/_/g, "/"));
    return (JSON.parse(json) as { aal?: unknown }).aal === "aal2" ? "aal2" : "aal1";
  } catch {
    return "aal1";
  }
}

/** Pure decision, unit tested: what a session must do next. */
export function mfaStep(input: {
  aal: Aal;
  hasVerifiedFactor: boolean;
  requirementInForce: boolean;
}): MfaStep {
  if (input.aal === "aal2") return "ok";
  if (input.hasVerifiedFactor) return "challenge";
  if (input.requirementInForce) return "enroll";
  return "ok";
}

export function isPrivilegedRole(role: MemberRole | null | undefined): boolean {
  return role === "owner" || role === "admin";
}

/** A 6-digit TOTP code. */
export function isTotpCode(code: string): boolean {
  return /^\d{6}$/.test(code);
}

function verifiedTotp(factors: Factor[] | undefined): Factor | null {
  return factors?.find((f) => f.factor_type === "totp" && f.status === "verified") ?? null;
}

async function listFactors(token: string): Promise<Factor[]> {
  const { data, error } = await createAuthClient().auth.getUser(token);
  if (error || !data.user) throw new Error("mfa_factors_unavailable");
  return (data.user.factors ?? []) as Factor[];
}

type RequirementRow = {
  role: MemberRole;
  enforced_at: string | null;
  required: boolean;
  in_force: boolean;
};

export async function readRequirement(
  token: string,
  organizationId: string,
): Promise<MfaRequirement | null> {
  const { data, error } = await createUserClient(token).rpc("mfa_requirement", {
    p_organization_id: organizationId,
  });
  if (error) throw new Error(`mfa_requirement_error ${error.code ?? ""}`.trim());
  const row = data as RequirementRow | null;
  if (!row) return null;
  return {
    role: row.role,
    enforcedAt: row.enforced_at,
    required: row.required,
    inForce: row.in_force,
  };
}

async function computeState(session: Session, full: boolean): Promise<MfaState> {
  const aal = tokenAal(session.accessToken);
  const active = session.memberships.find((m) => m.organizationId === session.activeOrganizationId);
  // Fast path for most requests: aal2 needs nothing else, and a plain member at aal1 only
  // needs the factor list.
  if (aal === "aal2" && !full) {
    return { step: "ok", aal, factorId: null, requirement: null };
  }
  const [factors, requirement] = await Promise.all([
    listFactors(session.accessToken),
    active && (full || isPrivilegedRole(active.role))
      ? readRequirement(session.accessToken, active.organizationId)
      : Promise.resolve(null),
  ]);
  const factor = verifiedTotp(factors);
  return {
    step: mfaStep({
      aal,
      hasVerifiedFactor: !!factor,
      requirementInForce: !!requirement?.inForce,
    }),
    aal,
    factorId: factor?.id ?? null,
    requirement,
  };
}

const stateByRequest = new WeakMap<Request, Promise<MfaState>>();

function currentRequest(): Request | null {
  try {
    return getRequest() ?? null;
  } catch {
    return null;
  }
}

/**
 * MFA state of a session. The guard (`full = false`) is memoized per request; it skips
 * Auth and the database entirely for aal2 sessions.
 */
export function getMfaState(session: Session, full = false): Promise<MfaState> {
  if (full) return computeState(session, true);
  const request = currentRequest();
  if (!request) return computeState(session, false);
  const cached = stateByRequest.get(request);
  if (cached) return cached;
  const pending = computeState(session, false);
  stateByRequest.set(request, pending);
  pending.catch(() => {
    if (stateByRequest.get(request) === pending) stateByRequest.delete(request);
  });
  return pending;
}

// ---------------------------------------------------------------------------
// Supabase Auth factor API (REST, user's bearer token)
// ---------------------------------------------------------------------------

async function authFetch(
  token: string,
  path: string,
  init: { method: "POST" | "DELETE"; body?: unknown },
): Promise<{ ok: boolean; status: number; data: Record<string, unknown> | null }> {
  const res = await fetch(`${serverEnv.supabaseUrl}/auth/v1${path}`, {
    method: init.method,
    headers: {
      apikey: serverEnv.supabasePublishableKey,
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: init.body === undefined ? undefined : JSON.stringify(init.body),
  });
  let data: Record<string, unknown> | null = null;
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    data = null;
  }
  return { ok: res.ok, status: res.status, data };
}

/**
 * Supabase Auth returns the QR as raw SVG markup (or as an unencoded `data:` URI, depending on
 * the version). The browser only renders it reliably as an encoded data URI, shown in an
 * <img> (no scripts run there; the CSP already allows `data:` images).
 */
export function qrDataUri(raw: string): string | null {
  const svg = raw.replace(/^data:image\/svg\+xml;(?:utf-8|charset=utf-8),/i, "");
  if (!/<svg[\s>]/i.test(svg)) return null;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export type EnrollResult =
  | { ok: true; factorId: string; qrCode: string; secret: string }
  | { ok: false; error: "already_enrolled" | "failed" };

/** Starts a TOTP enrollment. Refused when a verified factor exists (only one per user). */
export async function enroll(session: Session): Promise<EnrollResult> {
  const factors = await listFactors(session.accessToken);
  if (verifiedTotp(factors)) return { ok: false, error: "already_enrolled" };
  // Abandoned enrollments would pile up against the factor limit.
  for (const f of factors.filter((x) => x.status !== "verified")) {
    await authFetch(session.accessToken, `/factors/${encodeURIComponent(f.id)}`, {
      method: "DELETE",
    });
  }
  const res = await authFetch(session.accessToken, "/factors", {
    method: "POST",
    body: { factor_type: "totp", issuer: "HUMA", friendly_name: `HUMA ${Date.now()}` },
  });
  const totp = res.data?.totp as { qr_code?: string; secret?: string } | undefined;
  if (!res.ok || typeof res.data?.id !== "string" || !totp?.qr_code || !totp.secret) {
    console.error("auth.mfa.enroll_error", res.status);
    return { ok: false, error: "failed" };
  }
  const qrCode = qrDataUri(totp.qr_code);
  if (!qrCode) {
    console.error("auth.mfa.enroll_qr_error");
    return { ok: false, error: "failed" };
  }
  return { ok: true, factorId: res.data.id, qrCode, secret: totp.secret };
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; error: "invalid_code" | "rate_limited" | "failed" };

/** 10 attempts per user every 15 minutes (TOTP has 10^6 codes; this keeps guessing useless). */
const VERIFY_LIMITS = [{ max: 10, windowSeconds: 900 }];

/**
 * Challenge + verify in one step. On success Supabase returns an aal2 token pair, which
 * replaces the session cookies. Used both to finish an enrollment and for the login step.
 */
export async function verify(
  session: Session,
  factorId: string,
  code: string,
): Promise<VerifyResult> {
  if (!isTotpCode(code)) return { ok: false, error: "invalid_code" };
  try {
    const allowed = await consumeRateLimit(
      createAdminClient(),
      "mfa-verify",
      session.user.id,
      VERIFY_LIMITS,
    );
    if (!allowed) return { ok: false, error: "rate_limited" };
  } catch {
    console.error("auth.mfa.rate_limit_error");
    return { ok: false, error: "failed" };
  }

  const factors = await listFactors(session.accessToken);
  const factor = factors.find((f) => f.id === factorId && f.factor_type === "totp");
  if (!factor) return { ok: false, error: "invalid_code" };
  const enrolling = factor.status !== "verified";

  const id = encodeURIComponent(factorId);
  const challenge = await authFetch(session.accessToken, `/factors/${id}/challenge`, {
    method: "POST",
    body: {},
  });
  if (!challenge.ok || typeof challenge.data?.id !== "string") {
    console.error("auth.mfa.challenge_error", challenge.status);
    return { ok: false, error: "failed" };
  }
  const result = await authFetch(session.accessToken, `/factors/${id}/verify`, {
    method: "POST",
    body: { challenge_id: challenge.data.id, code },
  });
  const tokens = result.data as Partial<TokenPair> | null;
  if (!result.ok || !tokens?.access_token || !tokens.refresh_token) {
    if (result.status === 429) return { ok: false, error: "rate_limited" };
    await writeAudit({
      organizationId: session.activeOrganizationId,
      actorUserId: session.user.id,
      action: "mfa.challenge_failed",
      targetType: "user",
      targetId: session.user.id,
    });
    return { ok: false, error: "invalid_code" };
  }
  writeTokens({
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    expires_in: tokens.expires_in,
  });
  await writeAudit({
    organizationId: session.activeOrganizationId,
    actorUserId: session.user.id,
    action: enrolling ? "mfa.enrolled" : "mfa.verified",
    targetType: "user",
    targetId: session.user.id,
  });
  return { ok: true };
}

export type UnenrollResult = { ok: true } | { ok: false; error: "required" | "failed" };

/**
 * Removes the user's factor. Refused while the user is owner/admin of any organization
 * that requires MFA (also during the grace period). Supabase itself demands aal2.
 */
export async function unenroll(session: Session, factorId: string): Promise<UnenrollResult> {
  for (const m of session.memberships.filter((x) => isPrivilegedRole(x.role))) {
    const requirement = await readRequirement(session.accessToken, m.organizationId);
    if (requirement?.required) return { ok: false, error: "required" };
  }
  const res = await authFetch(session.accessToken, `/factors/${encodeURIComponent(factorId)}`, {
    method: "DELETE",
  });
  if (!res.ok) {
    console.error("auth.mfa.unenroll_error", res.status);
    return { ok: false, error: "failed" };
  }
  await writeAudit({
    organizationId: session.activeOrganizationId,
    actorUserId: session.user.id,
    action: "mfa.unenrolled",
    targetType: "user",
    targetId: session.user.id,
  });
  return { ok: true };
}

export type EnforcementResult =
  | { ok: true; enforcedAt: string | null }
  | { ok: false; error: "forbidden" | "sso_enforced" | "failed" };

/** Owner only, from an aal2 session (checked again by `set_mfa_enforcement`). */
export async function setEnforcement(
  session: Session,
  organizationId: string,
  enabled: boolean,
): Promise<EnforcementResult> {
  const { data, error } = await createUserClient(session.accessToken).rpc("set_mfa_enforcement", {
    p_org: organizationId,
    p_enabled: enabled,
  });
  if (error) {
    if (error.code === "42501") return { ok: false, error: "forbidden" };
    // B21 decision 25: MFA cannot be turned off while the organization requires SSO.
    if (error.code === "P0001" && error.message === "sso_enforced") {
      return { ok: false, error: "sso_enforced" };
    }
    console.error("auth.mfa.enforcement_error", error.code);
    return { ok: false, error: "failed" };
  }
  return { ok: true, enforcedAt: (data as string | null) ?? null };
}

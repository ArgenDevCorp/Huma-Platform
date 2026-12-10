/**
 * Settings → Selección → API: credentials of the ATS public API v1 for owners and admins. The
 * RPCs check owner/admin again and require an aal2 session to turn the API on or issue a
 * credential (turning it off and revoking work without MFA). The token of a
 * new credential is returned once by `issueRecruitingApiCredentialFn` and never stored in
 * plain text.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";
import type { Session } from "@/server/auth/session";

export const RECRUITING_API_SCOPES = [
  "jobs:read",
  "applications:read",
  "applications:write",
  "candidates:read",
] as const;
export type RecruitingApiScope = (typeof RECRUITING_API_SCOPES)[number];
export const RECRUITING_API_EXPIRY_DAYS = [30, 90, 180, 365] as const;

const credential = z.object({
  id: z.guid(),
  label: z.string(),
  scopes: z.array(z.enum(RECRUITING_API_SCOPES)),
  createdAt: z.string(),
  createdBy: z.string().nullable(),
  /** False when the creator is no longer an active owner/admin (the credential still works). */
  creatorActive: z.boolean(),
  expiresAt: z.string(),
  revokedAt: z.string().nullable(),
  lastUsedAt: z.string().nullable(),
});
export type RecruitingApiCredential = z.infer<typeof credential>;

const overview = z.object({
  pilotEnabled: z.boolean(),
  apiEnabled: z.boolean(),
  mfa: z.boolean(),
  credentials: z.array(credential),
});
export type RecruitingApiOverview = z.infer<typeof overview> & {
  /** The deployment serves /api/v1 (RECRUITING_API_ENABLED). */
  deployed: boolean;
};

export type RecruitingApiError =
  | "mfa_required"
  | "pilot_disabled"
  | "api_disabled"
  | "credential_limit"
  | "not_found"
  | "failed";
type Result<T> = { ok: true; value: T } | { ok: false; error: RecruitingApiError };

const KNOWN: RecruitingApiError[] = ["pilot_disabled", "api_disabled", "credential_limit"];
function mapError(error: { code?: string; message?: string }): RecruitingApiError {
  if (error.code === "42501" && error.message === "mfa_required") return "mfa_required";
  if (error.code === "P0002") return "not_found";
  if (error.code === "P0001") {
    const hit = KNOWN.find((code) => code === error.message);
    if (hit) return hit;
  }
  return "failed";
}

async function deployed(): Promise<boolean> {
  const { serverEnv } = await import("@/server/env");
  return serverEnv.recruitingApiEnabled;
}

const scope = z.object({ orgId: z.guid() });

async function scopedDb(session: Session, orgId: string) {
  const { requireModule, PeopleError } = await import("@/server/people/context");
  const ctx = await requireModule(session, ["recruiting"], "view");
  if (ctx.orgId !== orgId.toLowerCase()) throw new PeopleError("forbidden");
  return ctx;
}

/** Owners and admins only (checked again by the RPC). Null for everyone else. */
export const getRecruitingApiFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context: { session }, data }): Promise<RecruitingApiOverview | null> => {
    const { db, orgId } = await scopedDb(session, data.orgId);
    const { data: raw, error } = await db.rpc("recruiting_api_overview", { p_org: orgId });
    if (error?.code === "42501") return null;
    if (error) {
      const { failDb } = await import("@/server/people/context");
      failDb(error, "recruiting api overview");
    }
    return { ...overview.parse(raw), deployed: await deployed() };
  });

export const setRecruitingApiEnabledFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope.extend({ enabled: z.boolean() })))
  .handler(async ({ context: { session }, data }): Promise<Result<null>> => {
    const { db, orgId } = await scopedDb(session, data.orgId);
    const { error } = await db.rpc("recruiting_api_set_enabled", {
      p_org: orgId,
      p_enabled: data.enabled,
    });
    return error ? { ok: false, error: mapError(error) } : { ok: true, value: null };
  });

const issueInput = scope.extend({
  label: z.string().trim().min(1).max(60),
  scopes: z
    .array(z.enum(RECRUITING_API_SCOPES))
    .min(1)
    .max(4)
    .refine((list) => new Set(list).size === list.length),
  expiresInDays: z
    .number()
    .int()
    .refine((days) => (RECRUITING_API_EXPIRY_DAYS as readonly number[]).includes(days)),
});

/** The token is in this answer only: the screen shows it once and drops it. */
export const issueRecruitingApiCredentialFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(issueInput))
  .handler(
    async ({
      context: { session },
      data,
    }): Promise<Result<{ id: string; token: string; expiresAt: string }>> => {
      const { db, orgId } = await scopedDb(session, data.orgId);
      const { data: rows, error } = await db.rpc("recruiting_api_issue_credential", {
        p_org: orgId,
        p_label: data.label,
        p_scopes: data.scopes,
        p_expires_in_days: data.expiresInDays,
      });
      if (error) return { ok: false, error: mapError(error) };
      const row = z
        .array(z.object({ credential_id: z.guid(), token: z.string(), expires_at: z.string() }))
        .length(1)
        .parse(rows)[0];
      return {
        ok: true,
        value: { id: row.credential_id, token: row.token, expiresAt: row.expires_at },
      };
    },
  );

export const revokeRecruitingApiCredentialFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope.extend({ credentialId: z.guid() })))
  .handler(async ({ context: { session }, data }): Promise<Result<null>> => {
    const { db, orgId } = await scopedDb(session, data.orgId);
    const { error } = await db.rpc("recruiting_api_revoke_credential", {
      p_org: orgId,
      p_credential: data.credentialId,
    });
    return error ? { ok: false, error: mapError(error) } : { ok: true, value: null };
  });

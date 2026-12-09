/**
 * B21 part C (T9): server functions of the organization's SSO settings. Only the active
 * organization; the RPCs check owner/admin and aal2 again.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { failAuth, type Session } from "@/server/auth/session";
import * as sso from "@/server/auth/sso-connections";
import { resolveEntraTenant } from "@/server/auth/entra-tenant";
import { tokenAal } from "@/server/auth/mfa";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { createAdminClient } from "@/server/supabase";

const provider = z.enum(["google", "microsoft"]);

function activeOrg(session: Session, owner = false): string {
  const m = session.memberships.find((x) => x.organizationId === session.activeOrganizationId);
  if (!m || !(owner ? m.role === "owner" : m.role === "owner" || m.role === "admin")) {
    failAuth("FORBIDDEN");
  }
  return m.organizationId;
}

export const getSsoSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => sso.readSettings(context.session, activeOrg(context.session)));

export const getSsoReadinessFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => sso.readiness(context.session, activeOrg(context.session)));

export const saveSsoConnectionFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) =>
    z
      .object({
        provider,
        googleDomains: z.array(z.string().trim().toLowerCase().max(253)).max(10).default([]),
        microsoftTenantId: z.string().uuid().nullable().default(null),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    sso.saveConnection(context.session, { org: activeOrg(context.session, true), ...data }),
  );

export const disableSsoConnectionFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ provider }).parse(d))
  .handler(async ({ data, context }) =>
    sso.disableConnection(context.session, activeOrg(context.session, true), data.provider),
  );

export const setSsoEnforcementFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) =>
    z
      .object({
        enabled: z.boolean(),
        immediate: z.boolean().default(false),
        sessionMaxHours: z.number().int().min(1).max(168).nullable().default(null),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) =>
    sso.setEnforcement(context.session, { org: activeOrg(context.session, true), ...data }),
  );

export const resetSsoIdentityFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ userId: z.string().uuid() }).parse(d))
  .handler(async ({ data, context }) =>
    sso.resetIdentity(context.session, activeOrg(context.session, true), data.userId),
  );

/**
 * Owner only, from an aal2 session and 20 per hour per user (decision 23): it makes an outbound
 * request to Microsoft and has no RPC behind it, so it cannot be used as an open resolver.
 */
export const resolveEntraTenantFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ domain: z.string().max(253) }).parse(d))
  .handler(async ({ data, context }) => {
    activeOrg(context.session, true);
    if (tokenAal(context.session.accessToken) !== "aal2") failAuth("FORBIDDEN");
    let allowed: boolean;
    try {
      allowed = await consumeRateLimit(
        createAdminClient(),
        "sso-entra-resolve",
        context.session.user.id,
        [{ max: 20, windowSeconds: 3600 }],
      );
    } catch {
      console.error("auth.sso.resolve_rate_limit_error");
      return { ok: false as const, error: "not_found" as const };
    }
    if (!allowed) return { ok: false as const, error: "rate_limited" as const };
    return resolveEntraTenant(data.domain);
  });

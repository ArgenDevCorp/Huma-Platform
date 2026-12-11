/**
 * Employee portal server functions (B14 part A). `authMiddleware` injects the session (MFA
 * step done); `requirePortal` answers 403 without a portal account. Server modules load
 * inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import type { PortalAccount } from "@/lib/portal/types";

export const getPortalAccountsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<PortalAccount[]> => {
    const { logoPublicUrl } = await import("@/server/admin/branding");
    const { data } = await (await import("@/server/auth/clients"))
      .createUserClient(context.session.accessToken)
      .rpc("portal_accounts");
    const logos = new Map(
      ((data ?? []) as { organization_id: string; logo_path: string | null }[]).map((r) => [
        r.organization_id,
        r.logo_path,
      ]),
    );
    return context.session.employeeAccounts.map((a) => ({
      organizationId: a.organizationId,
      organizationName: a.organizationName,
      organizationTimezone: a.organizationTimezone,
      employeeId: a.employeeId,
      logoUrl: logoPublicUrl(logos.get(a.organizationId) ?? null),
    }));
  });

export const getPortalMeFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const [{ requirePortal }, service] = await Promise.all([
      import("@/server/portal/context"),
      import("@/server/portal/service"),
    ]);
    return service.getPortalMe(requirePortal(context.session));
  });

/** Switches the portal organization; only to one with a live portal account. */
export const switchPortalOrganizationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) => z.object({ organizationId: z.guid() }).parse(d))
  .handler(async ({ data, context }) => {
    if (!context.session.employeeAccounts.some((a) => a.organizationId === data.organizationId)) {
      return { ok: false as const };
    }
    const { readPortalOrg, writePortalOrg } = await import("@/server/auth/cookies");
    if (readPortalOrg() !== data.organizationId) writePortalOrg(data.organizationId);
    return { ok: true as const };
  });

/** "Mis pendientes": onboarding steps whose responsible is the caller. */
export const getMyOnboardingTasksFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const [{ requirePortal }, tasks] = await Promise.all([
      import("@/server/portal/context"),
      import("@/server/portal/tasks"),
    ]);
    return tasks.listMyOnboardingTasks(requirePortal(context.session));
  });

/** Marks one of my onboarding steps done (the database checks it is mine). */
export const completeMyOnboardingTaskFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((d: unknown) =>
    z
      .object({
        employeeId: z.guid(),
        stepId: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const [{ requirePortal }, tasks] = await Promise.all([
      import("@/server/portal/context"),
      import("@/server/portal/tasks"),
    ]);
    return tasks.completeMyOnboardingTask(requirePortal(context.session), data);
  });

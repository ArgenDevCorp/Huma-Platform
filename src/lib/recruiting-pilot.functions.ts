import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

const pilotInput = z.object({ orgId: z.string().uuid() }).strict();

export const getRecruitingPilotEnabledFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(pilotInput))
  .handler(async ({ data, context }): Promise<boolean> => {
    const { session } = context;
    // The cookie-selected company is authoritative. A stale browser may submit another ID.
    if (
      session.activeOrganizationId !== data.orgId.toLowerCase() ||
      !session.memberships.some((member) => member.organizationId === session.activeOrganizationId)
    ) {
      return false;
    }

    const { requireModule } = await import("@/server/people/context");
    const scope = await requireModule(session, "member", "view");
    if (scope.access.recruiting !== "view" && scope.access.recruiting !== "edit") return false;

    // Use the caller's token so the RPC also verifies the current database permission.
    const { data: enabled, error } = await scope.db.rpc("recruiting_pilot_enabled", {
      p_org: scope.orgId,
    });
    return !error && enabled === true;
  });

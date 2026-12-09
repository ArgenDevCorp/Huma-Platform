import type { Session } from "@/server/auth/session";
import { PeopleError, requireModule } from "@/server/people/context";

export async function requireRecruiting(
  session: Session,
  expectedOrgId: string,
  level: "view" | "edit",
) {
  const context = await requireModule(session, ["recruiting"], level);
  // The request's organization only detects a stale browser context during a switch.
  if (context.orgId !== expectedOrgId.toLowerCase()) throw new PeopleError("forbidden");
  const { data: enabled, error } = await context.db.rpc("recruiting_pilot_enabled", {
    p_org: context.orgId,
  });
  if (error || enabled !== true) throw new PeopleError("forbidden");
  return context;
}

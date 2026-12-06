/** Employee portal reads (B14 part A). RPCs bind everything to auth.uid() in the database. */
import type { PortalMe } from "@/lib/portal/types";
import { logoPublicUrl } from "../admin/branding";
import { failDb } from "../people/context";
import type { PortalContext } from "./context";

type Raw = Record<string, unknown>;
const str = (v: unknown) => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);

export function toPortalMe(r: Raw): PortalMe {
  const org = (r.organization ?? {}) as Raw;
  return {
    employeeId: str(r.employeeId),
    firstName: str(r.firstName),
    lastName: str(r.lastName),
    position: strOrNull(r.position),
    department: strOrNull(r.department),
    hireDate: str(r.hireDate),
    stage: str(r.stage),
    managerName: strOrNull(r.managerName),
    hasReports: r.hasReports === true,
    pendingApprovals: Number(r.pendingApprovals ?? 0) || 0,
    delegatedToMe: r.delegatedToMe === true,
    organization: {
      id: str(org.id),
      name: str(org.name),
      timezone: str(org.timezone),
      locale: org.locale === "en" ? "en" : "es",
      logoUrl: logoPublicUrl(strOrNull(org.logoPath)),
    },
  };
}

export async function getPortalMe(ctx: PortalContext): Promise<PortalMe> {
  const { data, error } = await ctx.db.rpc("portal_me", { p_org: ctx.orgId });
  if (error) failDb(error, "portal_me");
  return toPortalMe((data ?? {}) as Raw);
}

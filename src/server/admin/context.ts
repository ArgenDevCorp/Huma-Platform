/**
 * Admin guards (B9). Administration depends only on the role (decision 2): owners and admins
 * pass, everyone else gets 403 before any read. Module-based guards reuse `requireModule`.
 */
import type { AppModule } from "@/lib/people/types";
import type { Session } from "../auth/session";
import { requireModule, type PeopleContext } from "../people/context";
import { AdminError } from "./errors";

export type AdminCtx = PeopleContext;

export function isOrgAdmin(ctx: Pick<PeopleContext, "role">): boolean {
  return ctx.role === "owner" || ctx.role === "admin";
}

/** Active owner/admin of the active organization. */
export async function requireOrgAdminRole(session: Session): Promise<AdminCtx> {
  const membership = session.memberships.find(
    (m) => m.organizationId === session.activeOrganizationId,
  );
  if (!membership || (membership.role !== "owner" && membership.role !== "admin")) {
    throw new AdminError("forbidden");
  }
  return requireModule(session, "member", "view");
}

/** Any active member, or `level` on one of `modules`. */
export function requireAdminModule(
  session: Session,
  modules: readonly AppModule[] | "member",
  level: "view" | "edit",
): Promise<AdminCtx> {
  return requireModule(session, modules, level);
}

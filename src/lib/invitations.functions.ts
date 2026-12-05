import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { permissionMatrix } from "@/lib/admin/schemas";
import type { AdminContext } from "@/server/invitations/context";

const role = z.enum(["owner", "admin", "leader", "member"]);
const membershipId = z.string().uuid();

type Service = typeof import("@/server/invitations/service");

/** Loads the server modules inside handlers so nothing under src/server reaches the client. */
async function withAdmin<T>(run: (s: Service, ctx: AdminContext) => Promise<T>): Promise<T> {
  const [{ requireOrgAdmin }, service] = await Promise.all([
    import("@/server/invitations/context"),
    import("@/server/invitations/service"),
  ]);
  return run(service, await requireOrgAdmin());
}

/** Kept for compatibility: delegates to `list_org_members` (see `listOrgMembersFn`). */
export const listMembers = createServerFn({ method: "GET" }).handler(() =>
  withAdmin((s, ctx) => s.listMembers(ctx)),
);

export const listInvitations = createServerFn({ method: "GET" }).handler(() =>
  withAdmin((s, ctx) => s.listInvitations(ctx)),
);

export const createInvitation = createServerFn({ method: "POST" })
  .validator((d) =>
    z
      .object({
        email: z.string().trim().email().max(254),
        role,
        // Initial matrix, only for leader/member (ignored for owner/admin).
        permissions: permissionMatrix.optional(),
      })
      .parse(d),
  )
  .handler(({ data }) => withAdmin((s, ctx) => s.createInvitation(ctx, data)));

export const revokeInvitation = createServerFn({ method: "POST" })
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(({ data }) => withAdmin((s, ctx) => s.revokeInvitation(ctx, data.id)));

/** Re-sends the mail of a pending invitation (rate limited in the database). */
export const resendInvitation = createServerFn({ method: "POST" })
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(({ data }) => withAdmin((s, ctx) => s.resendInvitation(ctx, data.id)));

/** Recomputes the link of a pending invitation so the admin can copy it again. */
export const getInvitationLink = createServerFn({ method: "POST" })
  .validator((d) => z.object({ id: z.string().uuid() }).parse(d))
  .handler(({ data }) => withAdmin((s, ctx) => s.getInvitationLink(ctx, data.id)));

export const changeMemberRole = createServerFn({ method: "POST" })
  .validator((d) => z.object({ membershipId, role }).parse(d))
  .handler(({ data }) =>
    withAdmin((s, ctx) => s.changeMemberRole(ctx, data.membershipId, data.role)),
  );

export const suspendMember = createServerFn({ method: "POST" })
  .validator((d) => z.object({ membershipId, suspended: z.boolean().default(true) }).parse(d))
  .handler(({ data }) =>
    withAdmin((s, ctx) =>
      s.setMemberStatus(ctx, data.membershipId, data.suspended ? "suspended" : "active"),
    ),
  );

export type { MemberRole } from "@/server/invitations/roles";
export type { InvitationRow, MemberRow } from "@/server/invitations/service";

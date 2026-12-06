/**
 * HR and admin server functions of the employee portal (B14 part A). Invitations need
 * `records:edit` (state: `records:view`); member links are owner/admin only (checked again
 * by the RPCs). Server modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { BULK_MAX } from "@/lib/portal/admin-types";
import type { Session } from "@/server/auth/session";
import type { PeopleContext } from "@/server/people/context";

type Service = typeof import("@/server/portal/invitations");

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withRecords<T>(
  session: Session,
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/portal/invitations"),
  ]);
  return run(service, await requireModule(session, ["records"], level));
}

async function withAdmin<T>(
  session: Session,
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule, PeopleError }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/portal/invitations"),
  ]);
  const ctx = await requireModule(session, "member", "view");
  if (ctx.role !== "owner" && ctx.role !== "admin") throw new PeopleError("forbidden");
  return run(service, ctx);
}

const uuid = z.string().uuid();
const email = z.string().trim().toLowerCase().email().max(254);

export const listPortalAccessFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ employeeId: uuid.optional() })))
  .handler(({ data, context }) =>
    withRecords(context.session, "view", (s, c) => s.listPortalAccess(c, data.employeeId)),
  );

export const getPortalInviteAddressesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ employeeId: uuid })))
  .handler(({ data, context }) =>
    withRecords(context.session, "edit", (s, c) => s.getInviteAddresses(c, data.employeeId)),
  );

export const getBulkInviteCandidatesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withRecords(context.session, "edit", (s, c) => s.getBulkInviteCandidates(c)),
  );

export const createPortalInvitationsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(
      z.object({
        items: z
          .array(z.object({ employeeId: uuid, email }))
          .min(1)
          .max(BULK_MAX),
      }),
    ),
  )
  .handler(({ data, context }) =>
    withRecords(context.session, "edit", (s, c) => s.createPortalInvitations(c, data.items)),
  );

export const resendPortalInvitationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ invitationId: uuid })))
  .handler(({ data, context }) =>
    withRecords(context.session, "edit", (s, c) => s.resendPortalInvitation(c, data.invitationId)),
  );

export const revokePortalInvitationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ invitationId: uuid })))
  .handler(({ data, context }) =>
    withRecords(context.session, "edit", (s, c) => s.revokePortalInvitation(c, data.invitationId)),
  );

export const revokeEmployeeAccountFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ employeeId: uuid })))
  .handler(({ data, context }) =>
    withRecords(context.session, "edit", (s, c) => s.revokeEmployeeAccount(c, data.employeeId)),
  );

export const listMemberEmployeeLinksFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withAdmin(context.session, (s, c) => s.listMemberEmployeeLinks(c)));

export const linkMemberEmployeeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ membershipId: uuid, employeeId: uuid })))
  .handler(({ data, context }) =>
    withAdmin(context.session, (s, c) =>
      s.linkMemberEmployee(c, data.membershipId, data.employeeId),
    ),
  );

export const unlinkMemberEmployeeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ membershipId: uuid })))
  .handler(({ data, context }) =>
    withAdmin(context.session, (s, c) => s.unlinkMemberEmployee(c, data.membershipId)),
  );

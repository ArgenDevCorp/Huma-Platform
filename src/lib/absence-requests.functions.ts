/**
 * Absence request server functions (B14 part B). Employee and approver functions need a portal
 * account (`requirePortal`, 403 otherwise); HR functions need the absences module
 * (`requireModule`, 403 otherwise). Server modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  candidatesInput,
  decideInput,
  delegationInput,
  hrFiltersInput,
  overviewInput,
  previewInput,
  reassignInput,
  requestIdInput,
  settingsInput,
  submitInput,
  teamRangeInput,
  updateInput,
} from "@/lib/absence-requests/schemas";
import type { PeopleContext } from "@/server/people/context";
import type { PortalContext } from "@/server/portal/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/absence-requests/service");

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withPortal<T>(
  session: Session,
  run: (s: Service, ctx: PortalContext) => Promise<T>,
): Promise<T> {
  const [{ requirePortal }, service] = await Promise.all([
    import("@/server/portal/context"),
    import("@/server/absence-requests/service"),
  ]);
  return run(service, requirePortal(session));
}

async function withHr<T>(
  session: Session,
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/absence-requests/service"),
  ]);
  return run(service, await requireModule(session, ["absences"], level));
}

// ---------------------------------------------------------------------------
// Employee
// ---------------------------------------------------------------------------
export const getPortalAbsenceOverviewFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(overviewInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.getPortalOverview(ctx, data.year)),
  );

export const previewMyRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(previewInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) =>
      s.previewMyRequest(ctx, data.request, data.requestId ?? null),
    ),
  );

export const submitAbsenceRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(submitInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.submitRequest(ctx, data.request)),
  );

export const updateAbsenceRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(updateInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) =>
      s.updateRequest(ctx, data.id, data.version, data.request),
    ),
  );

export const withdrawAbsenceRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(requestIdInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.withdrawRequest(ctx, data.id)),
  );

export const cancelApprovedAbsenceRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(requestIdInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.cancelApprovedRequest(ctx, data.id)),
  );

// ---------------------------------------------------------------------------
// Approver
// ---------------------------------------------------------------------------
export const listMyApprovalsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withPortal(context.session, (s, ctx) => s.listMyApprovals(ctx)));

export const getApprovalContextFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(requestIdInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.getRequestContext(ctx, data.id)),
  );

export const decideAsApproverFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(decideInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.decideRequest(ctx, data)),
  );

export const listMyDelegationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withPortal(context.session, (s, ctx) => s.listMyDelegations(ctx)));

export const setMyDelegationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(delegationInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.setDelegation(ctx, ctx.employeeId, data)),
  );

export const endMyDelegationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(requestIdInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.endDelegation(ctx, data.id)),
  );

export const delegateCandidatesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(candidatesInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.delegateCandidates(ctx, data)),
  );

export const myTeamAbsencesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(teamRangeInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.myTeamAbsences(ctx, data)),
  );

// ---------------------------------------------------------------------------
// HR
// ---------------------------------------------------------------------------
export const hrListAbsenceRequestsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(hrFiltersInput))
  .handler(({ data, context }) =>
    withHr(context.session, "view", (s, ctx) => s.hrListRequests(ctx, data)),
  );

export const hrAbsenceRequestContextFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(requestIdInput))
  .handler(({ data, context }) =>
    withHr(context.session, "view", (s, ctx) => s.getRequestContext(ctx, data.id)),
  );

export const hrDecideAbsenceRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(decideInput))
  .handler(({ data, context }) =>
    withHr(context.session, "edit", (s, ctx) => s.decideRequest(ctx, data)),
  );

export const hrReassignAbsenceRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(reassignInput))
  .handler(({ data, context }) =>
    withHr(context.session, "edit", (s, ctx) =>
      s.hrReassign(ctx, data.id, data.approverEmployeeId),
    ),
  );

export const hrCancelAbsenceRequestFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(requestIdInput))
  .handler(({ data, context }) =>
    withHr(context.session, "edit", (s, ctx) => s.hrCancel(ctx, data.id)),
  );

export const getAbsenceRequestSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withHr(context.session, "view", (s, ctx) => s.getRequestSettings(ctx)));

export const saveAbsenceRequestSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(settingsInput))
  .handler(({ data, context }) =>
    withHr(context.session, "edit", (s, ctx) => s.saveRequestSettings(ctx, data)),
  );

export const hrListDelegationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withHr(context.session, "view", (s, ctx) => s.hrListDelegations(ctx)));

export const hrSetDelegationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(delegationInput))
  .handler(async ({ data, context }) => {
    if (!data.delegatorEmployeeId) {
      const { PeopleError } = await import("@/server/people/context");
      throw new PeopleError("invalid");
    }
    const delegator = data.delegatorEmployeeId;
    return withHr(context.session, "edit", (s, ctx) => s.setDelegation(ctx, delegator, data));
  });

export const hrEndDelegationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(requestIdInput))
  .handler(({ data, context }) =>
    withHr(context.session, "edit", (s, ctx) => s.endDelegation(ctx, data.id)),
  );

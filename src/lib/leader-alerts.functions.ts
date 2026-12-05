/**
 * Leader alerts server functions (B13 part C). Guards run in `requireModule` with the session
 * that `authMiddleware` injected; the service checks owner/admin and the RPCs check again.
 * Server modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { LEADER_MILESTONES, MAX_LEAD_DAYS, MAX_PROBATION_MONTHS } from "@/lib/leader-alerts/model";
import type { AppModule } from "@/lib/people/types";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/leader-alerts/service");

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withLeaderAlerts<T>(
  session: Session,
  modules: readonly AppModule[] | "member",
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/leader-alerts/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

const RECORD_READERS: readonly AppModule[] = ["records", "payroll"];
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

const saveLeaderAlertInput = z
  .object({
    milestone: z.enum(LEADER_MILESTONES),
    enabled: z.boolean().optional(),
    leadDays: z.number().int().min(0).max(MAX_LEAD_DAYS).optional(),
    sendHourLocal: z.number().int().min(0).max(23).optional(),
    template: z
      .union([
        z.object({ templateId: z.string().uuid() }).strict(),
        z.object({ sourceKey: z.string().regex(/^leader_[a-z_]{1,40}$/) }).strict(),
        z.null(),
      ])
      .optional(),
  })
  .strict();

/** Owner/admin only (checked in the service; RLS and the RPCs check again). */
export const getLeaderAlertsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withLeaderAlerts(context.session, "member", "view", (s, ctx) => s.getLeaderAlerts(ctx)),
  );

export const saveLeaderAlertFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(saveLeaderAlertInput))
  .handler(({ data, context }) =>
    withLeaderAlerts(context.session, "member", "view", (s, ctx) => s.saveLeaderAlert(ctx, data)),
  );

export const setProbationMonthsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(z.object({ months: z.number().int().min(0).max(MAX_PROBATION_MONTHS) }).strict()),
  )
  .handler(({ data, context }) =>
    withLeaderAlerts(context.session, "member", "view", (s, ctx) =>
      s.setProbationMonths(ctx, data.months),
    ),
  );

export const getEmployeeProbationFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ employeeId: z.string().uuid() }).strict()))
  .handler(({ data, context }) =>
    withLeaderAlerts(context.session, RECORD_READERS, "view", (s, ctx) =>
      s.getEmployeeProbation(ctx, data.employeeId),
    ),
  );

export const setEmployeeProbationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(
    validate(z.object({ employeeId: z.string().uuid(), date: isoDate.nullable() }).strict()),
  )
  .handler(({ data, context }) =>
    withLeaderAlerts(context.session, RECORD_READERS, "edit", (s, ctx) =>
      s.setEmployeeProbation(ctx, data.employeeId, data.date),
    ),
  );

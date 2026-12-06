/**
 * Timeline server functions (B19 parts C and D). Base guard records or payroll view (403
 * otherwise); each source is filtered again by its own permission and by RLS.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { isoDate, uuid } from "@/lib/people/schemas";
import { TIMELINE_MODULES } from "@/lib/timeline/permissions";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/timeline/service");

const timelineInput = z.object({ employeeId: uuid }).strict();
const snapshotInput = z.object({ employeeId: uuid, on: isoDate }).strict();

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withPeople<T>(
  session: Session,
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/timeline/service"),
  ]);
  return run(service, await requireModule(session, TIMELINE_MODULES, "view"));
}

export const getEmployeeTimelineFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(timelineInput))
  .handler(({ data, context }) =>
    withPeople(context.session, (s, ctx) => s.getEmployeeTimeline(ctx, data.employeeId)),
  );

export const getEmployeeSnapshotFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(snapshotInput))
  .handler(({ data, context }) =>
    withPeople(context.session, (s, ctx) => s.getEmployeeSnapshot(ctx, data.employeeId, data.on)),
  );

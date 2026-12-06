/**
 * Compensation server functions (B19 part B). Every function needs payroll:edit: the guard
 * answers 403 before reading anything; RLS and the RPCs check again.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  listCompensationsInput,
  recordCompensationInput,
  voidCompensationInput,
} from "@/lib/compensation/schemas";
import { COMPENSATION_MODULES } from "@/lib/timeline/permissions";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/compensation/service");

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
    import("@/server/compensation/service"),
  ]);
  return run(service, await requireModule(session, COMPENSATION_MODULES, "edit"));
}

export const listCompensationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(listCompensationsInput))
  .handler(({ data, context }) =>
    withPeople(context.session, (s, ctx) => s.listCompensations(ctx, data.employeeId)),
  );

export const recordCompensationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(recordCompensationInput))
  .handler(({ data, context }) =>
    withPeople(context.session, (s, ctx) => s.recordCompensation(ctx, data.employeeId, data.entry)),
  );

export const voidCompensationFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(voidCompensationInput))
  .handler(({ data, context }) =>
    withPeople(context.session, (s, ctx) => s.voidCompensation(ctx, data.id, data.reason)),
  );

/**
 * Job history server functions (B19 part A). Guards run in `requireModule` (403 before
 * anything else); RLS and the RPCs check again. Server modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  addJobEntryInput,
  listJobHistoryInput,
  voidJobEntryInput,
} from "@/lib/job-history/schemas";
import type { AppModule } from "@/lib/people/types";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/job-history/service");

const HR: readonly AppModule[] = ["records", "payroll"];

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
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/job-history/service"),
  ]);
  return run(service, await requireModule(session, HR, level));
}

export const listJobHistoryFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(listJobHistoryInput))
  .handler(({ data, context }) =>
    withPeople(context.session, "view", (s, ctx) => s.listJobHistory(ctx, data.employeeId)),
  );

export const addJobHistoryEntryFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(addJobEntryInput))
  .handler(({ data, context }) =>
    withPeople(context.session, "edit", (s, ctx) =>
      s.addJobHistoryEntry(ctx, data.employeeId, data.entry),
    ),
  );

export const voidJobHistoryEntryFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(voidJobEntryInput))
  .handler(({ data, context }) =>
    withPeople(context.session, "edit", (s, ctx) =>
      s.voidJobHistoryEntry(ctx, data.entryId, data.reason),
    ),
  );

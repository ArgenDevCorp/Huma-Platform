/**
 * Calendar server functions (company events) and Inicio's weekly news. Guards run in
 * `requireModule` with the session that `authMiddleware` injected (403 before anything else);
 * the RPCs check calendar edit again. Server modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  createCompanyEventInput,
  deleteCompanyEventInput,
  importCompanyEventsInput,
  updateCompanyEventInput,
} from "@/lib/calendar/schemas";
import type { AppModule } from "@/lib/people/types";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/calendar/service");

/** zod validation that answers 400 `invalid`. */
function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withCalendar<T>(
  session: Session,
  modules: readonly AppModule[],
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/calendar/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

export const listCompanyEventsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withCalendar(context.session, ["calendar"], "view", (s, ctx) => s.listCompanyEvents(ctx)),
  );

export const createCompanyEventFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(createCompanyEventInput))
  .handler(({ data, context }) =>
    withCalendar(context.session, ["calendar"], "edit", (s, ctx) =>
      s.createCompanyEvent(ctx, data.event),
    ),
  );

export const updateCompanyEventFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(updateCompanyEventInput))
  .handler(({ data, context }) =>
    withCalendar(context.session, ["calendar"], "edit", (s, ctx) =>
      s.updateCompanyEvent(ctx, data.id, data.event),
    ),
  );

export const deleteCompanyEventFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(deleteCompanyEventInput))
  .handler(({ data, context }) =>
    withCalendar(context.session, ["calendar"], "edit", (s, ctx) =>
      s.deleteCompanyEvent(ctx, data.id),
    ),
  );

export const importCompanyEventsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(importCompanyEventsInput))
  .handler(({ data, context }) =>
    withCalendar(context.session, ["calendar"], "edit", (s, ctx) =>
      s.importCompanyEvents(ctx, data.events),
    ),
  );

/** Inicio's week: computed here with the organization's timezone and the caller's access. */
export const getHomeNewsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ lang: z.enum(["es", "en"]).optional() }).default({})))
  .handler(({ data, context }) =>
    withCalendar(context.session, ["home"], "view", (s, ctx) => s.getHomeNews(ctx, data.lang)),
  );

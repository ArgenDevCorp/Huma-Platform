/**
 * Holidays server functions (B17 T6). Guards run in `requireModule` with the session that
 * `authMiddleware` injected (403 before anything else); the RPCs and RLS check again. Server
 * modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  calendarHolidaysInput,
  catalogInput,
  holidayOverrideInput,
  idInput,
  locationRegionInput,
  orgHolidayInput,
  timeOffSettingsInput,
} from "@/lib/holidays/schemas";
import type { AppModule } from "@/lib/people/types";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/holidays/service");

/** Writers of company days and exceptions (decision 21). */
const DAY_WRITERS: readonly AppModule[] = ["absences", "calendar"];
/** Readers of the catalog screen. */
const CATALOG_READERS: readonly AppModule[] = ["calendar", "absences"];
/** Readers of the calendar / Inicio source. */
const CALENDAR_READERS: readonly AppModule[] = ["calendar", "home", "absences"];
/** Who may set the region of a location. */
const REGION_WRITERS: readonly AppModule[] = ["payroll", "absences"];

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withHolidays<T>(
  session: Session,
  modules: readonly AppModule[] | "member",
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/holidays/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

export const listHolidayRegionsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withHolidays(context.session, "member", "view", (s, ctx) => s.listHolidayRegions(ctx)),
  );

export const getTimeOffSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withHolidays(context.session, "member", "view", (s, ctx) => s.getTimeOffSettings(ctx)),
  );

/** Locations with their region; RLS of `locations` (people readers) applies. */
export const listLocationRegionsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withHolidays(context.session, "member", "view", (s, ctx) => s.listLocationRegions(ctx)),
  );

export const getHolidayCatalogFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(catalogInput))
  .handler(({ data, context }) =>
    withHolidays(context.session, CATALOG_READERS, "view", (s, ctx) =>
      s.getHolidayCatalog(ctx, data),
    ),
  );

export const listCalendarHolidaysFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(calendarHolidaysInput))
  .handler(({ data, context }) =>
    withHolidays(context.session, CALENDAR_READERS, "view", (s, ctx) =>
      s.listCalendarHolidays(ctx, data),
    ),
  );

export const saveTimeOffSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(timeOffSettingsInput))
  .handler(({ data, context }) =>
    withHolidays(context.session, DAY_WRITERS, "edit", (s, ctx) =>
      s.saveTimeOffSettings(ctx, data),
    ),
  );

export const upsertOrgHolidayFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(orgHolidayInput))
  .handler(({ data, context }) =>
    withHolidays(context.session, DAY_WRITERS, "edit", (s, ctx) => s.upsertOrgHoliday(ctx, data)),
  );

export const deleteOrgHolidayFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(idInput))
  .handler(({ data, context }) =>
    withHolidays(context.session, DAY_WRITERS, "edit", (s, ctx) =>
      s.deleteOrgHoliday(ctx, data.id),
    ),
  );

export const setHolidayOverrideFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(holidayOverrideInput))
  .handler(({ data, context }) =>
    withHolidays(context.session, DAY_WRITERS, "edit", (s, ctx) => s.setHolidayOverride(ctx, data)),
  );

export const setLocationRegionFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(locationRegionInput))
  .handler(({ data, context }) =>
    withHolidays(context.session, REGION_WRITERS, "edit", (s, ctx) =>
      s.setLocationRegion(ctx, data),
    ),
  );

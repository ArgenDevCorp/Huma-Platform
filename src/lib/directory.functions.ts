/**
 * Portal directory, calendar and news (portal accounts), company directory settings
 * (owner/admin) and the HR directory contact (records). Server modules load inside handlers.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  calendarInput,
  contactInput,
  directorySettingsInput,
  employeeIdInput,
  profilePatchInput,
} from "@/lib/directory/schemas";
import type { PeopleContext } from "@/server/people/context";
import type { PortalContext } from "@/server/portal/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/directory/service");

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
) {
  const [{ requirePortal }, service] = await Promise.all([
    import("@/server/portal/context"),
    import("@/server/directory/service"),
  ]);
  return run(service, requirePortal(session));
}

async function withMember<T>(
  session: Session,
  modules: readonly ("records" | "home")[] | "member",
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
) {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/directory/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

async function withOrgAdmin<T>(
  session: Session,
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
) {
  return withMember(session, "member", "view", async (s, ctx) => {
    if (ctx.role !== "owner" && ctx.role !== "admin") {
      const { PeopleError } = await import("@/server/people/context");
      throw new PeopleError("forbidden");
    }
    return run(s, ctx);
  });
}

// Portal ---------------------------------------------------------------------------------------

export const getPortalDirectoryFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withPortal(context.session, (s, ctx) => s.getPortalDirectory(ctx)));

export const getDirectoryProfileFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withPortal(context.session, (s, ctx) => s.getDirectoryProfile(ctx)));

export const saveDirectoryProfileFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(profilePatchInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.saveDirectoryProfile(ctx, data)),
  );

export const getPortalCalendarFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(calendarInput))
  .handler(({ data, context }) =>
    withPortal(context.session, (s, ctx) => s.getPortalCalendar(ctx, data.from, data.to)),
  );

export const getPortalPostsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withPortal(context.session, (s, ctx) => s.getPortalPosts(ctx)));

// Dashboard ------------------------------------------------------------------------------------

export const getDirectorySettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) => withOrgAdmin(context.session, (s, ctx) => s.getDirectorySettings(ctx)));

export const saveDirectorySettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(directorySettingsInput))
  .handler(({ data, context }) =>
    withOrgAdmin(context.session, (s, ctx) => s.saveDirectorySettings(ctx, data)),
  );

export const getDirectoryContactFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(employeeIdInput))
  .handler(({ data, context }) =>
    withMember(context.session, ["records"], "view", (s, ctx) =>
      s.getDirectoryContact(ctx, data.employeeId),
    ),
  );

export const updateDirectoryContactFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(contactInput))
  .handler(({ data, context }) =>
    withMember(context.session, ["records"], "edit", (s, ctx) =>
      s.updateDirectoryContact(ctx, data.employeeId, data.whatsapp),
    ),
  );

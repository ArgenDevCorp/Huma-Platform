/**
 * People analytics server function. The guard runs in `requireModule` (403 without
 * analytics:view); `public.analytics_people` checks the permission again and reads through RLS
 * with the user's token. Server modules load inside the handler only.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth.functions";
import { analyticsPeopleInput } from "@/lib/analytics/schemas";
import type { AnalyticsPeopleRaw } from "@/lib/analytics/people";

export const getAnalyticsPeopleFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(async (input: unknown) => {
    const parsed = analyticsPeopleInput.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  })
  .handler(async ({ data, context }): Promise<AnalyticsPeopleRaw> => {
    const { requireModule, failDb } = await import("@/server/people/context");
    const ctx = await requireModule(context.session, ["analytics"], "view");
    const { data: raw, error } = await ctx.db.rpc("analytics_people", {
      p_org: ctx.orgId,
      p_from: data.from,
      p_to: data.to,
      p_area: data.area,
    });
    if (error) failDb(error, "analytics_people");
    return raw as AnalyticsPeopleRaw;
  });

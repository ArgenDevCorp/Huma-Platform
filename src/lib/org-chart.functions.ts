/**
 * Org chart server function (B13 part A). Readable with payroll:view or records:view (the
 * same roster read); `requireModule` answers 403 before anything else.
 */
import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth.functions";

export const getOrgChartFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const [{ requireModule }, service] = await Promise.all([
      import("@/server/people/context"),
      import("@/server/org-chart/service"),
    ]);
    const ctx = await requireModule(context.session, ["payroll", "records"], "view");
    return service.getOrgChart(ctx);
  });

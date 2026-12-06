/**
 * Team coverage server functions (B18). Guards run in `requireModule` with the session that
 * `authMiddleware` injected (403 before anything else); the RPCs and RLS check again. Server
 * modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  coverageCheckInput,
  coverageDayInput,
  coverageGridInput,
  coverageNoticeInput,
  deleteCoverageBlackoutInput,
  deleteCoverageRuleInput,
  listCoverageBlackoutsInput,
  requestCoverageInput,
  saveCoverageBlackoutInput,
  saveCoverageRuleInput,
} from "@/lib/coverage/schemas";
import type { AppModule } from "@/lib/people/types";
import type { PeopleContext } from "@/server/people/context";
import type { PortalContext } from "@/server/portal/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/coverage/service");

/** Writers of absences (B13 decision 17): they may simulate an absence. */
const WRITERS: readonly AppModule[] = ["absences", "records", "payroll"];
/** Readers of coverage (decision 25). */
const READERS: readonly AppModule[] = ["calendar", "absences"];

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function withCoverage<T>(
  session: Session,
  modules: readonly AppModule[] | "member",
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/coverage/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

export const getCoverageGridFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(coverageGridInput))
  .handler(({ data, context }) =>
    withCoverage(context.session, READERS, "view", (s, ctx) => s.getCoverageGrid(ctx, data)),
  );

export const getCoverageDayDetailFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(coverageDayInput))
  .handler(({ data, context }) =>
    withCoverage(context.session, READERS, "view", (s, ctx) => s.getCoverageDayDetail(ctx, data)),
  );

export const checkAbsenceCoverageFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(coverageCheckInput))
  .handler(({ data, context }) =>
    withCoverage(context.session, "member", "view", async (s, ctx) => {
      const { meets, PeopleError } = await import("@/server/people/context");
      if (!meets(ctx.access, WRITERS, "edit") && !meets(ctx.access, READERS, "view")) {
        throw new PeopleError("forbidden");
      }
      return s.checkAbsenceCoverage(ctx, data);
    }),
  );

export const listCoverageRulesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withCoverage(context.session, ["absences", "calendar"], "view", (s, ctx) =>
      s.listCoverageRules(ctx),
    ),
  );

export const saveCoverageRuleFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(saveCoverageRuleInput))
  .handler(({ data, context }) =>
    withCoverage(context.session, ["absences"], "edit", (s, ctx) =>
      s.saveCoverageRule(ctx, data.departmentId, data.rule),
    ),
  );

export const deleteCoverageRuleFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(deleteCoverageRuleInput))
  .handler(({ data, context }) =>
    withCoverage(context.session, ["absences"], "edit", (s, ctx) =>
      s.deleteCoverageRule(ctx, data.departmentId),
    ),
  );

export const listCoverageBlackoutsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(listCoverageBlackoutsInput))
  .handler(({ data, context }) =>
    withCoverage(context.session, ["absences", "calendar"], "view", (s, ctx) =>
      s.listCoverageBlackouts(ctx, data),
    ),
  );

export const saveCoverageBlackoutFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(saveCoverageBlackoutInput))
  .handler(({ data, context }) =>
    withCoverage(context.session, ["absences"], "edit", (s, ctx) =>
      s.saveCoverageBlackout(ctx, data.id, data.blackout),
    ),
  );

export const deleteCoverageBlackoutFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(deleteCoverageBlackoutInput))
  .handler(({ data, context }) =>
    withCoverage(context.session, ["absences"], "edit", (s, ctx) =>
      s.deleteCoverageBlackout(ctx, data.id),
    ),
  );

// ---------------------------------------------------------------------------
// B14 requests (T6b)
// ---------------------------------------------------------------------------
async function withPortalCoverage<T>(
  session: Session,
  run: (s: Service, ctx: PortalContext) => Promise<T>,
): Promise<T> {
  const [{ requirePortal }, service] = await Promise.all([
    import("@/server/portal/context"),
    import("@/server/coverage/service"),
  ]);
  return run(service, requirePortal(session));
}

/** Approver (portal account): the RPC checks that it is the open assignment of the request. */
export const getRequestCoverageFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(requestCoverageInput))
  .handler(({ data, context }) =>
    withPortalCoverage(context.session, (s, ctx) => s.getRequestCoverage(ctx, data.id)),
  );

/** HR in the "Solicitudes" tab (absences:view, same guard as the tab). */
export const hrGetRequestCoverageFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(requestCoverageInput))
  .handler(({ data, context }) =>
    withCoverage(context.session, ["absences"], "view", (s, ctx) =>
      s.getRequestCoverage(ctx, data.id),
    ),
  );

/** Self-service notice while asking (portal account; no numbers nor names). */
export const getRequestCoverageNoticeFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(coverageNoticeInput))
  .handler(({ data, context }) =>
    withPortalCoverage(context.session, (s, ctx) => s.getRequestCoverageNotice(ctx, data)),
  );

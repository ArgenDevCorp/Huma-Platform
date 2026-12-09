import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  recruitingJobCommandSchema,
  recruitingJobInputSchema,
  recruitingJobsInputSchema,
} from "@/lib/recruiting/job-schemas";
import type { Session } from "@/server/auth/session";

function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { PeopleError } = await import("@/server/people/context");
    throw new PeopleError("invalid");
  };
}

async function requireRecruiting(session: Session, expectedOrgId: string, level: "view" | "edit") {
  const { PeopleError, requireModule } = await import("@/server/people/context");
  const context = await requireModule(session, ["recruiting"], level);
  // The request's organization only detects a stale browser context during a switch.
  if (context.orgId !== expectedOrgId.toLowerCase()) throw new PeopleError("forbidden");
  const { data: enabled, error } = await context.db.rpc("recruiting_pilot_enabled", {
    p_org: context.orgId,
  });
  if (error || enabled !== true) throw new PeopleError("forbidden");
  return context;
}

export const listRecruitingJobsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(recruitingJobsInputSchema))
  .handler(async ({ data, context }) => {
    const scope = await requireRecruiting(context.session, data.orgId, "view");
    const { listJobs } = await import("@/server/recruiting/jobs");
    return listJobs(scope, data);
  });

export const getRecruitingJobFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(recruitingJobInputSchema))
  .handler(async ({ data, context }) => {
    const scope = await requireRecruiting(context.session, data.orgId, "view");
    const { getJob } = await import("@/server/recruiting/jobs");
    return getJob(scope, data.jobId);
  });

export const commandRecruitingJobFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(recruitingJobCommandSchema))
  .handler(async ({ data, context }) => {
    const scope = await requireRecruiting(context.session, data.orgId, "edit");
    const { commandJob } = await import("@/server/recruiting/jobs");
    return commandJob(scope, data);
  });

import { createServerFn } from "@tanstack/react-start";
import type { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import {
  recruitingJobCommandSchema,
  recruitingJobsDepartmentsInputSchema,
  recruitingJobInputSchema,
  recruitingJobsInputSchema,
  recruitingJobsLocationsInputSchema,
} from "@/lib/recruiting/job-schemas";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

export const listRecruitingJobsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingJobsInputSchema))
  .handler(async ({ data, context }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const scope = await requireRecruiting(context.session, data.orgId, "view");
    const { listJobs } = await import("@/server/recruiting/jobs");
    return listJobs(scope, data);
  });

export const getRecruitingJobFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingJobInputSchema))
  .handler(async ({ data, context }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const scope = await requireRecruiting(context.session, data.orgId, "view");
    const { getJob } = await import("@/server/recruiting/jobs");
    return getJob(scope, data.jobId);
  });

export const commandRecruitingJobFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingJobCommandSchema))
  .handler(async ({ data, context }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const scope = await requireRecruiting(context.session, data.orgId, "edit");
    const { commandJob } = await import("@/server/recruiting/jobs");
    return commandJob(scope, data);
  });

export const listRecruitingLocationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingJobsLocationsInputSchema))
  .handler(async ({ data, context }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const scope = await requireRecruiting(context.session, data.orgId, "view");
    const { listJobLocations } = await import("@/server/recruiting/jobs");
    return listJobLocations(scope);
  });

export const listRecruitingDepartmentsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(recruitingJobsDepartmentsInputSchema))
  .handler(async ({ data, context }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const scope = await requireRecruiting(context.session, data.orgId, "view");
    const { listJobDepartments } = await import("@/server/recruiting/jobs");
    return listJobDepartments(scope);
  });

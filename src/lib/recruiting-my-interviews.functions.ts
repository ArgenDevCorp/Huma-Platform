import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

const row = z.object({
  interview_id: z.string(),
  job_id: z.string(),
  application_id: z.string(),
  job_title: z.string(),
  candidate_name: z.string(),
  starts_at: z.string(),
  duration_minutes: z.number().int(),
  timezone: z.string(),
  cancelled_at: z.string().nullable(),
  evaluated: z.boolean(),
  can_open: z.boolean(),
});

/** Interviews assigned to the caller ("Mis entrevistas"): last 14 days and upcoming. */
export const listMyInterviewsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(z.object({ orgId: z.guid() })))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "view");
    const { data: rows, error } = await db.rpc("recruiting_my_interviews", { p_org: orgId });
    if (error) failDb(error, "recruiting my interviews");
    return row
      .array()
      .parse(rows ?? [])
      .map((entry) => ({
        interviewId: entry.interview_id,
        jobId: entry.job_id,
        applicationId: entry.application_id,
        jobTitle: entry.job_title,
        candidateName: entry.candidate_name,
        startsAt: entry.starts_at,
        durationMinutes: entry.duration_minutes,
        timezone: entry.timezone,
        cancelledAt: entry.cancelled_at,
        evaluated: entry.evaluated,
        canOpen: entry.can_open,
      }));
  });

import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

export const recruitingSettingsSchema = z.object({
  enabled: z.boolean(),
  publicCareersEnabled: z.boolean(),
  publicApplyEnabled: z.boolean(),
  /** Set while the abuse protection keeps public applications paused. */
  publicApplyPausedUntil: z.string().nullable().default(null),
  /** Why: an unusual volume ("rolling") or the daily mail cap, which reopens at 00:00 UTC. */
  publicApplyPauseReason: z.enum(["rolling", "daily_cap"]).nullable().catch(null).default(null),
  /** Company time zone (IANA), to show when the pause ends. */
  timezone: z.string().nullable().default(null),
  rejectionMailEnabled: z.boolean(),
  retentionDays: z.number().int().nullable(),
  defaultRetentionDays: z.number().int(),
  orgSlug: z.string(),
  /** The company has Selección data (candidates or pending public applications). */
  hasData: z.boolean().default(false),
  interviewMailOrganizer: z.string().nullable().default(null),
  emailSandbox: z.boolean().default(false),
});
/** View for the screen: whether interview mails are on and saved with the current sender. */
function toView(raw: unknown, organizer: string) {
  const { interviewMailOrganizer, ...rest } = recruitingSettingsSchema.parse(raw);
  return {
    ...rest,
    interviewMailEnabled: interviewMailOrganizer !== null,
    /** Saved with another sending domain: the worker would refuse those mails. */
    interviewMailStale: interviewMailOrganizer !== null && interviewMailOrganizer !== organizer,
  };
}
export type RecruitingSettings = ReturnType<typeof toView>;

/** The platform sender, as the worker sends every interview mail (never chosen by the form). */
async function interviewOrganizer(): Promise<string> {
  const { serverEnv } = await import("@/server/env");
  return `no-reply@${serverEnv.emailFromDomain ?? "mail.localhost"}`;
}

const scope = z.object({ orgId: z.guid() });
const saveInput = scope.extend({
  publicCareersEnabled: z.boolean(),
  publicApplyEnabled: z.boolean(),
  rejectionMailEnabled: z.boolean(),
  interviewMailEnabled: z.boolean(),
  retentionDays: z.number().int().min(30).max(3650).nullable(),
});

/** Owners and admins only (checked again by the RPC). Null for everyone else. */
export const getRecruitingSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context, data }) => {
    const { requireModule, PeopleError, failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireModule(context.session, ["recruiting"], "view");
    if (orgId !== data.orgId.toLowerCase()) throw new PeopleError("forbidden");
    const { data: settings, error } = await db.rpc("recruiting_settings_view", { p_org: orgId });
    if (error?.code === "42501") return null;
    if (error) failDb(error, "recruiting settings");
    return toView(settings, await interviewOrganizer());
  });

export const saveRecruitingSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(saveInput))
  .handler(async ({ context, data }) => {
    const { requireModule, PeopleError, failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireModule(context.session, ["recruiting"], "view");
    if (orgId !== data.orgId.toLowerCase()) throw new PeopleError("forbidden");
    const { data: settings, error } = await db.rpc("recruiting_save_settings", {
      p_org: orgId,
      p_public_careers: data.publicCareersEnabled,
      p_public_apply: data.publicApplyEnabled,
      p_rejection_mail: data.rejectionMailEnabled,
      p_retention_days: data.retentionDays,
    });
    if (error) failDb(error, "save recruiting settings");
    const organizer = await interviewOrganizer();
    const current = toView(settings, organizer);
    if (
      current.interviewMailEnabled === data.interviewMailEnabled &&
      !(data.interviewMailEnabled && current.interviewMailStale)
    ) {
      return current;
    }
    const { data: updated, error: mailError } = await db.rpc("recruiting_save_interview_mail", {
      p_org: orgId,
      p_enabled: data.interviewMailEnabled,
      p_organizer: data.interviewMailEnabled ? organizer : null,
    });
    if (mailError) failDb(mailError, "save recruiting interview mail");
    return toView(updated, organizer);
  });

/** Owners and admins resume public applications paused by the abuse protection. */
export const resumePublicApplyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context, data }) => {
    const { requireModule, PeopleError, failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireModule(context.session, ["recruiting"], "view");
    if (orgId !== data.orgId.toLowerCase()) throw new PeopleError("forbidden");
    const { data: settings, error } = await db.rpc("recruiting_resume_public_apply", {
      p_org: orgId,
    });
    if (error) failDb(error, "resume public apply");
    return toView(settings, await interviewOrganizer());
  });

const subjectInput = scope.extend({ email: z.string().trim().toLowerCase().email().max(254) });

/** Access request (Ley 25.326 art. 14): everything Selección holds about an address. */
export const exportRecruitingSubjectFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(subjectInput))
  .handler(async ({ context, data }) => {
    const { requireModule, PeopleError, failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireModule(context.session, ["recruiting"], "view");
    if (orgId !== data.orgId.toLowerCase()) throw new PeopleError("forbidden");
    const { data: report, error } = await db.rpc("recruiting_subject_export", {
      p_org: orgId,
      p_email: data.email,
    });
    if (error) failDb(error, "recruiting subject export");
    // Returned as JSON text: the browser saves it as the answer to the request.
    return JSON.stringify(report, null, 2);
  });

/** Deletion request (art. 16): removes every candidate row of the address and its data. */
export const deleteRecruitingSubjectFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(subjectInput))
  .handler(async ({ context, data }) => {
    const { requireModule, PeopleError, failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireModule(context.session, ["recruiting"], "view");
    if (orgId !== data.orgId.toLowerCase()) throw new PeopleError("forbidden");
    const { data: result, error } = await db.rpc("recruiting_subject_delete", {
      p_org: orgId,
      p_email: data.email,
    });
    if (error) failDb(error, "recruiting subject delete");
    return z
      .object({
        candidates: z.number().int(),
        files: z.number().int(),
        pendingApplications: z.number().int(),
      })
      .parse(result);
  });

/**
 * ATS-13 company default privacy notice. Read by whoever edits vacancies (it prefills a new
 * application form); null when the company has not written one.
 */
export const getDefaultPrivacyNoticeFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "edit");
    const { data: notice, error } = await db.rpc("recruiting_default_privacy_notice", {
      p_org: orgId,
    });
    if (error) failDb(error, "recruiting default privacy notice");
    return z
      .string()
      .nullable()
      .parse(notice ?? null);
  });

/** Owners and admins save it (blank clears it); checked again by the RPC. */
export const saveDefaultPrivacyNoticeFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope.extend({ notice: z.string().max(20000) })))
  .handler(async ({ context, data }) => {
    const { requireModule, PeopleError, failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireModule(context.session, ["recruiting"], "view");
    if (orgId !== data.orgId.toLowerCase()) throw new PeopleError("forbidden");
    const { data: notice, error } = await db.rpc("recruiting_save_default_privacy_notice", {
      p_org: orgId,
      p_notice: data.notice,
    });
    if (error) failDb(error, "save recruiting default privacy notice");
    return z
      .string()
      .nullable()
      .parse(notice ?? null);
  });

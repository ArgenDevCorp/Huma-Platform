import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

export const recruitingSettingsSchema = z.object({
  enabled: z.boolean(),
  publicCareersEnabled: z.boolean(),
  publicApplyEnabled: z.boolean(),
  rejectionMailEnabled: z.boolean(),
  retentionDays: z.number().int().nullable(),
  defaultRetentionDays: z.number().int(),
  orgSlug: z.string(),
  /** The company has Selección data (candidates or pending public applications). */
  hasData: z.boolean().default(false),
});
export type RecruitingSettings = z.infer<typeof recruitingSettingsSchema>;

const scope = z.object({ orgId: z.guid() });
const saveInput = scope.extend({
  publicCareersEnabled: z.boolean(),
  publicApplyEnabled: z.boolean(),
  rejectionMailEnabled: z.boolean(),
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
    return recruitingSettingsSchema.parse(settings);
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
    return recruitingSettingsSchema.parse(settings);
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

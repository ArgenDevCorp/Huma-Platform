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

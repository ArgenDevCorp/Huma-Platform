import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { formDataValidator } from "@/lib/files/form-data";
import { validateRecruitingInput } from "@/lib/recruiting/validate";
import {
  portalScope as scope,
  portalSettingsInput as saveInput,
} from "@/lib/recruiting/portal-settings-schema";

/** Settings → Selección → Portal (P1.3, P1.7, P1.8). Owners and admins (checked by the RPCs). */
const view = z.object({
  enabled: z.boolean(),
  publicCareersEnabled: z.boolean(),
  orgSlug: z.string(),
  coverPath: z.string().nullable(),
  accentColor: z.string().nullable(),
  welcome: z.string().nullable(),
  about: z.string().nullable(),
  websiteUrl: z.string().nullable(),
  linkedinUrl: z.string().nullable(),
  responseDays: z.number().int().nullable(),
  contactEmail: z.string().nullable(),
});

async function toView(raw: unknown) {
  const { logoPublicUrl } = await import("@/server/admin/branding");
  const { coverPath, ...rest } = view.parse(raw);
  return { ...rest, coverUrl: logoPublicUrl(coverPath) };
}
export type PortalSettings = Awaited<ReturnType<typeof toView>>;

async function context(
  session: Parameters<typeof import("@/server/people/context").requireModule>[0],
  orgId: string,
) {
  const { requireModule, PeopleError } = await import("@/server/people/context");
  const ctx = await requireModule(session, ["recruiting"], "view");
  if (ctx.orgId !== orgId.toLowerCase()) throw new PeopleError("forbidden");
  return ctx;
}

/** Null for everyone but owners and admins. */
export const getPortalSettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context: { session }, data }) => {
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await context(session, data.orgId);
    const { data: settings, error } = await db.rpc("recruiting_portal_settings_view", {
      p_org: orgId,
    });
    if (error?.code === "42501") return null;
    if (error) failDb(error, "recruiting portal settings");
    return toView(settings);
  });

export const savePortalSettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(saveInput))
  .handler(async ({ context: { session }, data }) => {
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await context(session, data.orgId);
    const { data: settings, error } = await db.rpc("recruiting_save_portal_settings", {
      p_org: orgId,
      p_accent_color: data.accentColor,
      p_welcome: data.welcome,
      p_about: data.about,
      p_website_url: data.websiteUrl,
      p_linkedin_url: data.linkedinUrl,
      p_response_days: data.responseDays,
    });
    if (error) failDb(error, "save recruiting portal settings");
    return toView(settings);
  });

/** FormData: `orgId` and the image under `file` (PNG, JPEG or WEBP, max 512 KB, like the logo). */
export const uploadPortalCoverFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(formDataValidator(scope, "required"))
  .handler(async ({ context: { session }, data }) => {
    const { failDb, PeopleError } = await import("@/server/people/context");
    const { validateLogo, coverObjectPath, uploadLogo, removeCover, logoPublicUrl } =
      await import("@/server/admin/branding");
    const { db, orgId } = await context(session, data.orgId);
    // Owner/admin and Selección on, checked before anything is written to the public bucket (the
    // RPC below checks again under lock). The same rule as the logo (requireOrgAdminRole).
    const { data: current, error: viewError } = await db.rpc("recruiting_portal_settings_view", {
      p_org: orgId,
    });
    if (viewError) failDb(viewError, "recruiting portal settings");
    if (!view.parse(current).enabled) throw new PeopleError("invalid");
    let image: Awaited<ReturnType<typeof validateLogo>>;
    try {
      image = await validateLogo(data.file);
    } catch {
      throw new PeopleError("invalid");
    }
    const path = coverObjectPath(orgId, image.ext);
    await uploadLogo(path, image);
    const { data: previous, error } = await db.rpc("recruiting_set_portal_cover", {
      p_org: orgId,
      p_object_path: path,
    });
    if (error) {
      await removeCover(orgId, path);
      failDb(error, "set recruiting portal cover");
    }
    if (typeof previous === "string" && previous !== path) await removeCover(orgId, previous);
    return { coverUrl: logoPublicUrl(path) };
  });

export const removePortalCoverFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context: { session }, data }) => {
    const { failDb } = await import("@/server/people/context");
    const { removeCover } = await import("@/server/admin/branding");
    const { db, orgId } = await context(session, data.orgId);
    const { data: previous, error } = await db.rpc("recruiting_set_portal_cover", {
      p_org: orgId,
      p_object_path: null,
    });
    if (error) failDb(error, "remove recruiting portal cover");
    if (typeof previous === "string") await removeCover(orgId, previous);
    return { coverUrl: null };
  });

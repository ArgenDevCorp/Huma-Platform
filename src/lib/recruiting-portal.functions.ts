import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { formDataValidator } from "@/lib/files/form-data";
import { validateRecruitingInput } from "@/lib/recruiting/validate";
import {
  ABOUT_MAX,
  accentPassesAA,
  isValidLinkedin,
  isValidWebsite,
  normalizeHex,
  RESPONSE_DAYS_MAX,
  WELCOME_MAX,
} from "@/lib/recruiting/portal-branding";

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

/** Control characters (the database refuses them too); Sobre nosotros keeps its line breaks. */
function hasControlChars(text: string, allowNewline: boolean): boolean {
  for (const char of text) {
    const code = char.charCodeAt(0);
    if ((code < 32 && !(allowNewline && code === 10)) || code === 127) return true;
  }
  return false;
}

const scope = z.object({ orgId: z.guid() });
const blank = (max: number) =>
  z
    .string()
    .max(max * 2)
    .transform((value) => value.trim())
    .pipe(z.string().max(max));
const saveInput = scope.extend({
  accentColor: z
    .string()
    .nullable()
    .transform((value) => (value ? normalizeHex(value) : null))
    // Server-side WCAG AA check: a colour that fails is refused (the portal keeps the HUMA one).
    .refine((value) => value === null || accentPassesAA(value)),
  welcome: blank(WELCOME_MAX).refine((value) => !hasControlChars(value, false)),
  about: z
    .string()
    .max(ABOUT_MAX * 2)
    .transform((value) => value.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().max(ABOUT_MAX))
    .refine((value) => !hasControlChars(value, true)),
  websiteUrl: blank(500).refine((value) => value === "" || isValidWebsite(value)),
  linkedinUrl: blank(500).refine((value) => value === "" || isValidLinkedin(value)),
  responseDays: z.number().int().min(1).max(RESPONSE_DAYS_MAX).nullable(),
});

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

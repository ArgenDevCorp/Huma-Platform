import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

/**
 * HUMA platform admin (HUMA staff). Every call uses the caller's token: the database decides
 * who is a platform admin (private.platform_admins), never this server.
 */
async function userDb(accessToken: string) {
  const { createUserClient } = await import("@/server/auth/clients");
  return createUserClient(accessToken);
}

export type PlatformAdminStatus = "none" | "mfa_required" | "ok";

/** "none" for everyone who is not a platform admin. Throws on errors (the page shows a retry). */
export const getPlatformAdminFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<PlatformAdminStatus> => {
    const { failDb } = await import("@/server/people/context");
    const db = await userDb(context.session.accessToken);
    const { data, error } = await db.rpc("platform_admin_status");
    if (error) failDb(error, "platform admin status");
    return z.enum(["none", "mfa_required", "ok"]).parse(data);
  });

export const platformOrganizationSchema = z.object({
  id: z.string(),
  name: z.string(),
  slug: z.string(),
  recruiting_enabled: z.boolean(),
});
export type PlatformOrganization = z.infer<typeof platformOrganizationSchema>;

export const listPlatformOrganizationsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }) => {
    const { failDb } = await import("@/server/people/context");
    const db = await userDb(context.session.accessToken);
    const { data, error } = await db.rpc("platform_list_organizations");
    if (error) failDb(error, "platform organizations");
    return z.array(platformOrganizationSchema).parse(data ?? []);
  });

const setInput = z.object({ orgId: z.guid(), enabled: z.boolean() }).strict();

export const setPlatformRecruitingEnabledFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(setInput))
  .handler(async ({ context, data }) => {
    const { failDb } = await import("@/server/people/context");
    const db = await userDb(context.session.accessToken);
    const { data: enabled, error } = await db.rpc("platform_set_recruiting_enabled", {
      p_org: data.orgId,
      p_enabled: data.enabled,
    });
    if (error) failDb(error, "platform recruiting switch");
    return enabled === true;
  });

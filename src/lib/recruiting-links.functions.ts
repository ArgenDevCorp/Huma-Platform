import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

const linksSchema = z.object({
  enabled: z.boolean(),
  publicCareersEnabled: z.boolean(),
  /** The portal takes applications (portal on and public apply on). */
  publicApplyEnabled: z.boolean(),
  /** End of an abuse pause in force (applications stopped until then). */
  publicApplyPausedUntil: z.string().nullable(),
  orgSlug: z.string(),
});
export type RecruitingPublicLinks = z.infer<typeof linksSchema>;

const postingSchema = z.object({
  job_id: z.string(),
  slug: z.string(),
  published: z.boolean(),
  published_at: z.string().nullable(),
  closes_at: z.string().nullable(),
});
export type RecruitingPostingLink = {
  jobId: string;
  slug: string;
  published: boolean;
  closesAt: string | null;
};

const scope = z.object({ orgId: z.guid() });
const listInput = scope.extend({ jobIds: z.array(z.guid()).max(200) });

/**
 * Whether the careers portal is on and takes applications, and the company slug for its URL
 * (any Selección viewer).
 */
export const getRecruitingPublicLinksFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "view");
    const { data: links, error } = await db.rpc("recruiting_public_links", { p_org: orgId });
    if (error) failDb(error, "recruiting public links");
    return linksSchema.parse(links);
  });

/** Postings of the given vacancies the caller can see (RLS: vacancy scope). POST: long ID list. */
export const listRecruitingPostingLinksFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(listInput))
  .handler(async ({ context, data }): Promise<RecruitingPostingLink[]> => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "view");
    if (data.jobIds.length === 0) return [];
    const { data: rows, error } = await db
      .from("recruiting_job_postings")
      .select("job_id,slug,published,published_at,closes_at")
      .eq("organization_id", orgId)
      .in("job_id", data.jobIds);
    if (error) failDb(error, "recruiting posting links");
    return z
      .array(postingSchema)
      .parse(rows ?? [])
      .map((row) => ({
        jobId: row.job_id,
        slug: row.slug,
        published: row.published,
        closesAt: row.closes_at,
      }));
  });

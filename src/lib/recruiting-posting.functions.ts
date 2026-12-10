import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";

const scope = z.object({ orgId: z.guid(), jobId: z.guid() });
const draft = scope.extend({
  slug: z
    .string()
    .max(120)
    .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/),
  title: z.string().trim().min(1).max(120),
  description: z.string().trim().min(1).max(20000),
  published: z.boolean(),
  /** End of the last day that accepts applications (org time zone); null = no expiry. */
  closesAt: z.string().datetime({ offset: true }).nullable(),
  expectedVersion: z.number().int().min(0),
});
const posting = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  published: z.boolean(),
  version: z.number().int(),
  closes_at: z.string().nullable(),
});
const columns = "slug,title,description,published,version,closes_at";

export const getRecruitingPostingFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "view");
    const { data: row, error } = await db
      .from("recruiting_job_postings")
      .select(columns)
      .eq("organization_id", orgId)
      .eq("job_id", data.jobId)
      .maybeSingle();
    if (error) failDb(error, "recruiting posting");
    return row ? posting.parse(row) : null;
  });

export const saveRecruitingPostingFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(draft))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "edit");
    const { data: row, error } = await db
      .rpc("recruiting_save_job_posting", {
        p_org: orgId,
        p_job: data.jobId,
        p_expected_version: data.expectedVersion,
        p_slug: data.slug,
        p_title: data.title,
        p_description: data.description,
        p_published: data.published,
        p_closes_at: data.closesAt,
      })
      .select(columns)
      .single();
    if (error?.code === "40001") return { kind: "conflict" } as const;
    // Only published postings hold a slug (round 3): drafts never collide, so a hidden vacancy's
    // slug is not observable. Publishing with a slug in use gets this generic answer.
    if (error?.code === "23505") return { kind: "slug_taken" } as const;
    // Publishing with a closing date already past, or a vacancy no longer open (the UI tells which).
    if (error?.code === "22023" && data.published) return { kind: "invalid" } as const;
    if (error) failDb(error, "save recruiting posting");
    return { kind: "ok", posting: posting.parse(row) } as const;
  });

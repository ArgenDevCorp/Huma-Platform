import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const input = z.object({ orgSlug: slug, jobSlug: slug.optional() });

const posting = z.object({
  org_name: z.string(),
  job_slug: slug,
  title: z.string(),
  description: z.string().nullable(),
  published_at: z.string(),
  closes_at: z.string().nullable(),
});

export const getCareerPostings = createServerFn({ method: "GET" })
  .validator((raw: z.input<typeof input>) => input.parse(raw))
  .handler(async ({ data }) => {
    if (data.orgSlug === "confirm") return [];
    const { createAdminClient } = await import("@/server/supabase");
    const { data: rows, error } = await createAdminClient().rpc("recruiting_public_postings", {
      p_org_slug: data.orgSlug,
      p_job_slug: data.jobSlug ?? null,
    });
    if (error) throw new Error("Unable to load career postings");
    return posting.array().parse(rows ?? []);
  });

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
  /** "City, Country" of the vacancy's location. */
  location: z.string().nullable(),
  org_timezone: z.string(),
});

type PostingsInput = z.infer<typeof input>;

/**
 * Rate limit (review L3) plus the postings of an enabled portal. With `withPortal`, a listing
 * without postings also says whether the company's portal is enabled (only a boolean), so the
 * route can answer 200 with the empty state and keep 404 for unknown or disabled companies.
 */
async function loadPostings(data: PostingsInput, withPortal: boolean) {
  const [{ createAdminClient }, { serverEnv }, { clientIp }, { consumeRateLimit, hashIp }] =
    await Promise.all([
      import("@/server/supabase"),
      import("@/server/env"),
      import("@/server/request-ip"),
      import("@/server/security/rate-limit"),
    ]);
  const db = createAdminClient();
  const subject = await hashIp(clientIp(), serverEnv.linkSigningSecret);
  if (!(await consumeRateLimit(db, "careers.read", subject, [{ max: 120, windowSeconds: 60 }]))) {
    const { setResponseStatus, setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseStatus(429);
    setResponseHeader("Retry-After", "60");
    throw new Error("rate_limited");
  }
  const { data: rows, error } = await db.rpc("recruiting_public_postings", {
    p_org_slug: data.orgSlug,
    p_job_slug: data.jobSlug ?? null,
  });
  if (error) throw new Error("Unable to load career postings");
  const jobs = posting.array().parse(rows ?? []);
  if (!withPortal || jobs.length)
    return { enabled: jobs.length > 0, company: jobs[0]?.org_name ?? null, jobs };
  // Enabled portal without postings: the company name (null when unknown or disabled).
  const portal = await db.rpc("recruiting_public_portal_enabled", { p_org_slug: data.orgSlug });
  if (portal.error) throw new Error("Unable to load career postings");
  const company = typeof portal.data === "string" ? portal.data : null;
  return { enabled: company !== null, company, jobs };
}

/**
 * Public careers portal. A malformed slug is just "not found" (the route answers 404 instead
 * of a 500 with the validation detail), and reads are rate limited per IP (review L3).
 */
export const getCareerPostings = createServerFn({ method: "GET" })
  .validator((raw: unknown) => {
    const parsed = input.safeParse(raw);
    return parsed.success ? parsed.data : null;
  })
  .handler(async ({ data }) => {
    if (!data || data.orgSlug === "confirm") return [];
    return (await loadPostings(data, false)).jobs;
  });

/** Company listing: postings plus whether the portal is enabled (for the empty state). */
export const getCareersPortal = createServerFn({ method: "GET" })
  .validator((raw: unknown) => {
    const parsed = input.omit({ jobSlug: true }).safeParse(raw);
    return parsed.success ? parsed.data : null;
  })
  .handler(async ({ data }) => {
    if (!data || data.orgSlug === "confirm") return { enabled: false, company: null, jobs: [] };
    return loadPostings(data, true);
  });

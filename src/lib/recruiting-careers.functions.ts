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
    return posting.array().parse(rows ?? []);
  });

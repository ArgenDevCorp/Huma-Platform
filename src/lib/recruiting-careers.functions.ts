import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import {
  EMPLOYMENT_TYPES,
  readEnum,
  SALARY_PERIODS,
  SENIORITIES,
  WORK_MODES,
  type PublicSalary,
} from "@/lib/recruiting/posting-facts";

const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
const input = z.object({ orgSlug: slug, jobSlug: slug.optional() });

const amount = z
  .union([z.number(), z.string()])
  .nullable()
  .transform((value) => (value === null ? null : Number(value)))
  .transform((value) => (value !== null && Number.isFinite(value) && value > 0 ? value : null));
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
  /** Object in the public org-branding bucket (B9); turned into a URL on the server. */
  org_logo_path: z.string().nullable(),
  /** Area (department name) of the vacancy. */
  department: z.string().nullable(),
  city: z.string().nullable(),
  country: z.string().nullable(),
  /** P1.1 facts; an unknown value (newer database) is dropped, never shown raw. */
  work_mode: z.unknown().transform((raw) => readEnum(WORK_MODES, raw)),
  employment_type: z.unknown().transform((raw) => readEnum(EMPLOYMENT_TYPES, raw)),
  seniority: z.unknown().transform((raw) => readEnum(SENIORITIES, raw)),
  /** P1.4 sections, only for one posting. */
  requirements: z.string().nullable(),
  benefits: z.string().nullable(),
  /** P1.5 salary: the database returns it only for one posting and only when published. */
  salary_min: amount,
  salary_max: amount,
  salary_currency: z
    .string()
    .regex(/^[A-Z]{3}$/)
    .nullable()
    .catch(null),
  salary_period: z.unknown().transform((raw) => readEnum(SALARY_PERIODS, raw)),
});
type PostingRow = z.infer<typeof posting>;
function salaryOf(row: PostingRow): PublicSalary | null {
  if (row.salary_min === null || !row.salary_currency || !row.salary_period) return null;
  return {
    min: row.salary_min,
    max: row.salary_max !== null && row.salary_max >= row.salary_min ? row.salary_max : null,
    currency: row.salary_currency,
    period: row.salary_period,
  };
}
const profile = z.object({ name: z.string(), logoPath: z.string().nullable() }).nullable();

export type CareerPosting = Omit<
  PostingRow,
  "org_logo_path" | "salary_min" | "salary_max" | "salary_currency" | "salary_period"
> & {
  /** Published salary of the posting (detail only), or null. */
  salary: PublicSalary | null;
};
export type CareersPage = {
  enabled: boolean;
  company: string | null;
  /** Public URL of the company logo, or null (the initial is shown instead). */
  logoUrl: string | null;
  /** Absolute base of this deployment (APP_URL; the request origin only locally). */
  origin: string;
  /** Server time when the page was read: relative dates render the same on server and client. */
  now: number;
  jobs: CareerPosting[];
};

type PostingsInput = z.infer<typeof input>;

/**
 * Rate limit (review L3) plus the postings of an enabled portal. With `withPortal`, a listing
 * without postings also says whether the company's portal is enabled (only a boolean), so the
 * route can answer 200 with the empty state and keep 404 for unknown or disabled companies.
 */
async function loadPostings(data: PostingsInput, withPortal: boolean): Promise<CareersPage> {
  const [
    { createAdminClient },
    { serverEnv },
    { clientIp },
    { consumeRateLimit, hashIp },
    { logoPublicUrl },
    { getRequestUrl },
  ] = await Promise.all([
    import("@/server/supabase"),
    import("@/server/env"),
    import("@/server/request-ip"),
    import("@/server/security/rate-limit"),
    import("@/server/admin/branding"),
    import("@tanstack/react-start/server"),
  ]);
  const db = createAdminClient();
  const subject = await hashIp(clientIp(), serverEnv.linkSigningSecret);
  if (!(await consumeRateLimit(db, "careers.read", subject, [{ max: 120, windowSeconds: 60 }]))) {
    const { setResponseStatus, setResponseHeader } = await import("@tanstack/react-start/server");
    setResponseStatus(429);
    setResponseHeader("Retry-After", "60");
    throw new Error("rate_limited");
  }
  const page = (company: string | null, logoPath: string | null, jobs: CareerPosting[]) => ({
    enabled: company !== null,
    company,
    logoUrl: logoPublicUrl(logoPath),
    origin: serverEnv.appUrl ?? getRequestUrl().origin,
    now: Date.now(),
    jobs,
  });
  const { data: rows, error } = await db.rpc("recruiting_public_postings", {
    p_org_slug: data.orgSlug,
    p_job_slug: data.jobSlug ?? null,
  });
  if (error) throw new Error("Unable to load career postings");
  const parsed = posting.array().parse(rows ?? []);
  const jobs = parsed.map((row): CareerPosting => {
    const {
      org_logo_path: _logo,
      salary_min: _min,
      salary_max: _max,
      salary_currency: _currency,
      salary_period: _period,
      ...job
    } = row;
    return { ...job, salary: salaryOf(row) };
  });
  if (!withPortal || jobs.length)
    return page(jobs[0]?.org_name ?? null, parsed[0]?.org_logo_path ?? null, jobs);
  // Enabled portal without postings: name and logo (null when unknown or disabled, the same
  // answer for both).
  const portal = await db.rpc("recruiting_public_portal_profile", { p_org_slug: data.orgSlug });
  if (portal.error) throw new Error("Unable to load career postings");
  const found = profile.safeParse(portal.data);
  const org = found.success ? found.data : null;
  return page(org?.name ?? null, org?.logoPath ?? null, []);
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
    if (!data || data.orgSlug === "confirm") return null;
    const page = await loadPostings(data, false);
    return page.jobs.length ? page : null;
  });

/** Company listing (null when unknown or disabled); an enabled portal may have no postings. */
export const getCareersPortal = createServerFn({ method: "GET" })
  .validator((raw: unknown) => {
    const parsed = input.omit({ jobSlug: true }).safeParse(raw);
    return parsed.success ? parsed.data : null;
  })
  .handler(async ({ data }) => {
    if (!data || data.orgSlug === "confirm") return null;
    const page = await loadPostings(data, true);
    return page.enabled ? page : null;
  });

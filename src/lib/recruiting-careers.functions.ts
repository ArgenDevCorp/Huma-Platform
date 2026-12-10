import { createServerFn } from "@tanstack/react-start";
import type { PublicSalary } from "@/lib/recruiting/posting-facts";
import type { PortalBranding } from "@/lib/recruiting/portal-branding";
import type { EmploymentType, Seniority, WorkMode } from "@/lib/recruiting/posting-facts";

export type CareerPosting = {
  org_name: string;
  job_slug: string;
  title: string;
  description: string | null;
  published_at: string;
  closes_at: string | null;
  /** "City, Country" of the vacancy's location. */
  location: string | null;
  org_timezone: string;
  /** Area (department name) of the vacancy. */
  department: string | null;
  city: string | null;
  country: string | null;
  work_mode: WorkMode | null;
  employment_type: EmploymentType | null;
  seniority: Seniority | null;
  requirements: string | null;
  benefits: string | null;
  /** Published salary of the posting (detail only), or null. */
  salary: PublicSalary | null;
};
export type CareersPage = {
  enabled: boolean;
  company: string | null;
  /** Public URL of the company logo, or null (the initial is shown instead). */
  logoUrl: string | null;
  /** P1.3 branding, P1.7 response time and P1.9 contact of the portal. */
  branding: PortalBranding;
  /** Absolute base of this deployment (APP_URL; the request origin only locally). */
  origin: string;
  /** Server time when the page was read: relative dates render the same on server and client. */
  now: number;
  jobs: CareerPosting[];
};

async function load(raw: unknown, withJob: boolean): Promise<CareersPage | null> {
  const { careersInput, loadCareersPage } = await import("@/server/recruiting/careers-read");
  const parsed = (withJob ? careersInput : careersInput.omit({ jobSlug: true })).safeParse(raw);
  if (!parsed.success || parsed.data.orgSlug === "confirm") return null;
  const [{ serverEnv }, { getRequestUrl, setResponseHeader, setResponseStatus }] =
    await Promise.all([import("@/server/env"), import("@tanstack/react-start/server")]);
  const page = await loadCareersPage(parsed.data, serverEnv.appUrl ?? getRequestUrl().origin);
  if (page === "rate_limited") {
    setResponseStatus(429);
    setResponseHeader("Retry-After", "60");
    throw new Error("rate_limited");
  }
  return page;
}

/**
 * Public careers portal. A malformed slug is just "not found" (the route answers 404 instead
 * of a 500 with the validation detail), and reads are rate limited per IP (review L3).
 */
export const getCareerPostings = createServerFn({ method: "GET" })
  .validator((raw: unknown) => raw)
  .handler(async ({ data }) => {
    const page = await load(data, true);
    return page?.jobs.length ? page : null;
  });

/** Company listing (null when unknown or disabled); an enabled portal may have no postings. */
export const getCareersPortal = createServerFn({ method: "GET" })
  .validator((raw: unknown) => raw)
  .handler(async ({ data }) => {
    const page = await load(data, false);
    return page?.enabled ? page : null;
  });

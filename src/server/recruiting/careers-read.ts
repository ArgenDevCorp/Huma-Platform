/**
 * Public reads of the careers portal, shared by the page server functions and the per-company
 * sitemap (P1.8). Every read consumes the same `careers.read` limit (120 per minute per IP,
 * review L3) once, then reads the postings and the portal profile (branding, response time and
 * contact, P1.3/P1.7/P1.9). Unknown companies and disabled portals give the same answer.
 */
import { z } from "zod";
import { createAdminClient } from "@/server/supabase";
import { serverEnv } from "@/server/env";
import { clientIp } from "@/server/request-ip";
import { consumeRateLimit, hashIp } from "@/server/security/rate-limit";
import { logoPublicUrl } from "@/server/admin/branding";
import {
  EMPLOYMENT_TYPES,
  readEnum,
  SALARY_PERIODS,
  SENIORITIES,
  WORK_MODES,
  type PublicSalary,
} from "@/lib/recruiting/posting-facts";
import {
  EMPTY_BRANDING,
  RESPONSE_DAYS_MAX,
  safeLink,
  usableAccent,
  type PortalBranding,
} from "@/lib/recruiting/portal-branding";
import type { CareerPosting, CareersPage } from "@/lib/recruiting-careers.functions";

const slug = z
  .string()
  .max(120)
  .regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
export const careersInput = z.object({ orgSlug: slug, jobSlug: slug.optional() });
export type CareersInput = z.infer<typeof careersInput>;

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

const optionalText = z.string().nullish().catch(null);
const profile = z
  .object({
    name: z.string(),
    logoPath: optionalText,
    coverPath: z
      .string()
      .regex(/^[0-9a-f-]{36}\/cover-[0-9a-f-]{36}\.(png|jpg|webp)$/)
      .nullish()
      .catch(null),
    accentColor: optionalText,
    welcome: optionalText,
    about: optionalText,
    websiteUrl: z.unknown().optional(),
    linkedinUrl: z.unknown().optional(),
    responseDays: z.number().int().min(1).max(RESPONSE_DAYS_MAX).nullish().catch(null),
    contactEmail: z.string().email().max(254).nullish().catch(null),
  })
  .nullable();
export type PortalProfile = { name: string; logoUrl: string | null; branding: PortalBranding };

/** The profile row as the public pages use it: URLs, an accent that passed AA, checked links. */
export function readPortalProfile(raw: unknown): PortalProfile | null {
  const parsed = profile.safeParse(raw);
  if (!parsed.success || !parsed.data) return null;
  const row = parsed.data;
  return {
    name: row.name,
    logoUrl: logoPublicUrl(row.logoPath ?? null),
    branding: {
      ...EMPTY_BRANDING,
      coverUrl: logoPublicUrl(row.coverPath ?? null),
      accent: usableAccent(row.accentColor),
      welcome: row.welcome?.trim() || null,
      about: row.about?.trim() || null,
      websiteUrl: safeLink(row.websiteUrl, "website"),
      linkedinUrl: safeLink(row.linkedinUrl, "linkedin"),
      responseDays: row.responseDays ?? null,
      contactEmail: row.contactEmail ?? null,
    },
  };
}

/** One `careers.read` hit for the client IP; false when over the limit. */
export async function consumeCareersRead(): Promise<boolean> {
  const db = createAdminClient();
  const subject = await hashIp(clientIp(), serverEnv.linkSigningSecret);
  return consumeRateLimit(db, "careers.read", subject, [{ max: 120, windowSeconds: 60 }]);
}

/** Profile of an enabled portal (null when unknown or disabled). Does not count a read. */
export async function fetchPortalProfile(orgSlug: string): Promise<PortalProfile | null> {
  const { data, error } = await createAdminClient().rpc("recruiting_public_portal_profile", {
    p_org_slug: orgSlug,
  });
  if (error) throw new Error("Unable to load career postings");
  return readPortalProfile(data);
}

/**
 * Postings and profile of a company's portal, after the rate limit. `origin` is the absolute
 * base of this deployment (APP_URL; the request origin only locally).
 */
export async function loadCareersPage(
  data: CareersInput,
  origin: string,
): Promise<CareersPage | "rate_limited"> {
  if (!(await consumeCareersRead())) return "rate_limited";
  const db = createAdminClient();
  const [rows, portal] = await Promise.all([
    db.rpc("recruiting_public_postings", {
      p_org_slug: data.orgSlug,
      p_job_slug: data.jobSlug ?? null,
    }),
    fetchPortalProfile(data.orgSlug),
  ]);
  if (rows.error) throw new Error("Unable to load career postings");
  const parsed = portal ? posting.array().parse(rows.data ?? []) : [];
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
  return {
    enabled: portal !== null,
    company: portal?.name ?? null,
    logoUrl: portal?.logoUrl ?? null,
    branding: portal?.branding ?? EMPTY_BRANDING,
    origin,
    now: Date.now(),
    jobs,
  };
}

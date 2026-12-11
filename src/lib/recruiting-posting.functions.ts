import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import { validateRecruitingInput } from "@/lib/recruiting/validate";
import {
  EMPLOYMENT_TYPES,
  SALARY_PERIODS,
  SENIORITIES,
  WORK_MODES,
} from "@/lib/recruiting/posting-facts";

const scope = z.object({ orgId: z.guid(), jobId: z.guid() });
const amount = z.number().positive().lt(1e12);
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
  /** P1.1 facts of the posting (chips, JSON-LD). */
  workMode: z.enum(WORK_MODES).nullable(),
  employmentType: z.enum(EMPLOYMENT_TYPES).nullable(),
  seniority: z.enum(SENIORITIES).nullable(),
  /** P1.4 optional sections, same plain-text format as the description. */
  requirements: z.string().trim().max(10000),
  benefits: z.string().trim().max(10000),
  /** P1.5 optional salary: all or nothing; shown only when salaryPublished. */
  salary: z
    .object({
      min: amount,
      max: amount.nullable(),
      currency: z.string().regex(/^[A-Z]{3}$/),
      period: z.enum(SALARY_PERIODS),
      published: z.boolean(),
    })
    .refine((salary) => salary.max === null || salary.max >= salary.min, { path: ["max"] })
    .nullable(),
});
const numeric = z.union([z.number(), z.string()]).transform(Number);
const posting = z.object({
  slug: z.string(),
  title: z.string(),
  description: z.string(),
  published: z.boolean(),
  version: z.number().int(),
  closes_at: z.string().nullable(),
  work_mode: z.enum(WORK_MODES).nullable(),
  employment_type: z.enum(EMPLOYMENT_TYPES).nullable(),
  seniority: z.enum(SENIORITIES).nullable(),
  requirements: z.string().nullable(),
  benefits: z.string().nullable(),
  salary_min: numeric.nullable(),
  salary_max: numeric.nullable(),
  salary_currency: z.string().nullable(),
  salary_period: z.enum(SALARY_PERIODS).nullable(),
  salary_published: z.boolean(),
});
export type SavedPosting = z.infer<typeof posting>;
const columns =
  "slug,title,description,published,version,closes_at,work_mode,employment_type,seniority," +
  "requirements,benefits,salary_min,salary_max,salary_currency,salary_period,salary_published";

export const getRecruitingPostingFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "edit");
    // The salary columns are not granted to the vacancy's team; the editor reads the row through
    // this RPC, which answers only to who can edit the posting.
    const { data: row, error } = await db
      .rpc("recruiting_job_posting_for_edit", { p_org: orgId, p_job: data.jobId })
      .select(columns)
      .maybeSingle();
    if (error) failDb(error, "recruiting posting");
    return row ? posting.parse(row) : null;
  });

/**
 * ATS-16 read-only view of the posting for the vacancy's readers. Without the salary: those
 * columns are granted only to who can edit the posting (recruiting_job_posting_for_edit); this
 * reads the team-readable columns under RLS.
 */
const viewColumns =
  "slug,title,description,published,version,closes_at,work_mode,employment_type,seniority," +
  "requirements,benefits";
export const getRecruitingPostingViewFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validateRecruitingInput(scope))
  .handler(async ({ context, data }) => {
    const { requireRecruiting } = await import("@/server/recruiting/context");
    const { failDb } = await import("@/server/people/context");
    const { db, orgId } = await requireRecruiting(context.session, data.orgId, "view");
    const { data: row, error } = await db
      .from("recruiting_job_postings")
      .select(viewColumns)
      .eq("organization_id", orgId)
      .eq("job_id", data.jobId)
      .maybeSingle();
    if (error) failDb(error, "recruiting posting view");
    return row
      ? posting.parse({
          ...(row as unknown as Record<string, unknown>),
          salary_min: null,
          salary_max: null,
          salary_currency: null,
          salary_period: null,
          salary_published: false,
        })
      : null;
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
        p_work_mode: data.workMode,
        p_employment_type: data.employmentType,
        p_seniority: data.seniority,
        p_requirements: data.requirements || null,
        p_benefits: data.benefits || null,
        p_salary_min: data.salary?.min ?? null,
        p_salary_max: data.salary?.max ?? null,
        p_salary_currency: data.salary?.currency ?? null,
        p_salary_period: data.salary?.period ?? null,
        p_salary_published: data.salary?.published ?? false,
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

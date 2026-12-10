/**
 * ATS public API v1: request schemas, operations and the opaque cursor. Strict on purpose:
 * unknown query parameters or body fields are a 422, never silently ignored.
 */
import { z } from "zod";

export const API_SCOPES = [
  "jobs:read",
  "applications:read",
  "applications:write",
  "candidates:read",
] as const;
export type ApiScope = (typeof API_SCOPES)[number];

export const API_OPERATIONS = {
  "jobs.list": { method: "GET", scope: "jobs:read", write: false },
  "jobs.get": { method: "GET", scope: "jobs:read", write: false },
  "applications.list": { method: "GET", scope: "applications:read", write: false },
  "applications.get": { method: "GET", scope: "applications:read", write: false },
  "applications.create": { method: "POST", scope: "applications:write", write: true },
  "applications.move": { method: "POST", scope: "applications:write", write: true },
  "applications.reject": { method: "POST", scope: "applications:write", write: true },
  "candidates.get": { method: "GET", scope: "candidates:read", write: false },
  "rejection_reasons.list": { method: "GET", scope: "applications:read", write: false },
} as const satisfies Record<string, { method: "GET" | "POST"; scope: ApiScope; write: boolean }>;
export type ApiOperation = keyof typeof API_OPERATIONS;

export const uuid = z.guid();

const limit = z
  .string()
  .regex(/^[1-9]\d{0,2}$/)
  .transform(Number)
  .pipe(z.number().int().min(1).max(100));

export const cursorSchema = z.object({ c: z.iso.datetime({ offset: true }), i: uuid }).strict();
export type Cursor = z.infer<typeof cursorSchema>;

export function encodeCursor(next: { created_at: string; id: string }): string {
  const json = JSON.stringify({ c: next.created_at, i: next.id });
  return btoa(json).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeCursor(value: string): Cursor | null {
  if (!/^[A-Za-z0-9_-]{1,200}$/.test(value)) return null;
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/");
    const parsed = cursorSchema.safeParse(JSON.parse(atob(padded)));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

const cursor = z
  .string()
  .transform((value, ctx) => {
    const decoded = decodeCursor(value);
    if (!decoded) {
      ctx.addIssue({ code: "custom", message: "invalid cursor" });
      return z.NEVER;
    }
    return decoded;
  })
  .optional();

export const listJobsQuery = z
  .object({
    limit: limit.default(25),
    cursor,
    status: z.enum(["draft", "open", "paused", "closed", "archived"]).optional(),
  })
  .strict();

export const listApplicationsQuery = z
  .object({
    limit: limit.default(25),
    cursor,
    job_id: uuid.optional(),
    status: z.enum(["active", "rejected", "hired"]).optional(),
    updated_since: z.iso.datetime({ offset: true }).optional(),
  })
  .strict();

export const emptyQuery = z.object({}).strict();

const name = z.string().trim().min(1).max(120);

export const createApplicationBody = z
  .object({
    job_id: uuid,
    first_name: name,
    last_name: name,
    email: z.string().trim().toLowerCase().max(254).pipe(z.email()),
    source: z.string().trim().min(1).max(120).optional(),
  })
  .strict();

export const moveApplicationBody = z
  .object({
    expected_version: z.number().int().min(1).max(2_147_483_647),
    stage_id: uuid,
  })
  .strict();

export const rejectApplicationBody = z
  .object({
    expected_version: z.number().int().min(1).max(2_147_483_647),
    reason_code: z
      .string()
      .trim()
      .regex(/^[a-z0-9_]{1,60}$/),
    note: z.string().trim().max(500).optional(),
    stage_id: uuid.optional(),
  })
  .strict();

/** Idempotency-Key header: 8 to 128 characters, letters, digits and `_ . : -`. */
export const idempotencyKey = z.string().regex(/^[A-Za-z0-9_.:-]{8,128}$/);

/** zod schemas of document templates (decisions 13 and 19). Mirror the SQL validators. */
import { z } from "zod";
import { DOC_CATEGORY_SLUGS } from "@/lib/doc-categories";
import type { CustomField } from "./types";
import { CUSTOM_FIELD_KEY } from "./variables";

const blockKey = z
  .string()
  .regex(/^[a-z][a-z_]{1,39}$/)
  .nullable();

export const pageSettingsSchema = z
  .object({
    pageSize: z.enum(["A4", "LETTER", "LEGAL"]),
    margins: z.enum(["normal", "narrow", "wide"]),
    font: z.enum(["sans", "serif"]),
    fontSize: z.union([z.literal(10), z.literal(11), z.literal(12)]),
    header: z.object({ logo: z.boolean(), blockKey, firstPageOnly: z.boolean() }).strict(),
    footer: z
      .object({
        blockKey,
        pageNumbers: z.enum(["left", "center", "right", "none"]),
        reference: z.boolean(),
      })
      .strict(),
    acknowledgementNotice: z.boolean(),
  })
  .strict();

export const customFieldSchema = z
  .object({
    key: z.string().regex(CUSTOM_FIELD_KEY),
    label: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^\r\n]*$/),
    type: z.enum(["text", "long_text", "date", "number", "money"]),
    required: z.boolean(),
    currency: z
      .string()
      .regex(/^[A-Z]{3}$/)
      .optional(),
  })
  .strict()
  .refine((f) => (f.type === "money") === Boolean(f.currency), { message: "currency" });

export const customFieldsSchema = z
  .array(customFieldSchema)
  .max(20)
  .refine((list) => new Set(list.map((f) => f.key)).size === list.length, { message: "duplicate" });

export const docLocaleSchema = z.enum(["es", "en"]);

export const docContentSchema = z
  .object({
    locale: docLocaleSchema,
    title: z
      .string()
      .trim()
      .min(1)
      .max(200)
      .regex(/^[^\r\n]*$/),
    body: z.string().max(50_000),
  })
  .strict();

export const docDraftSchema = z
  .object({
    settings: pageSettingsSchema,
    customFields: customFieldsSchema,
    contents: z
      .array(docContentSchema)
      .min(1)
      .max(2)
      .refine((l) => new Set(l.map((c) => c.locale)).size === l.length, { message: "duplicate" }),
  })
  .strict();

export const docTemplateMetaSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(1)
      .max(120)
      .regex(/^[^\r\n]*$/),
    description: z.string().trim().max(500).optional(),
    category: z.enum(DOC_CATEGORY_SLUGS),
    defaultLocale: docLocaleSchema,
  })
  .strict();

export const blockPayloadSchema = z
  .object({
    key: z.string().regex(/^[a-z][a-z_]{1,39}$/),
    kind: z.enum(["signature", "legal_footer", "header", "custom"]),
    name: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .regex(/^[^\r\n]*$/),
    body: z.string().min(1).max(10_000),
  })
  .strict();

export const signOptionsSchema = z
  .object({
    expiresInDays: z.number().int().min(2).max(90),
    dueDate: z
      .string()
      .regex(/^\d{4}-\d{2}-\d{2}$/)
      .nullable()
      .optional(),
    message: z.string().max(2000).nullable().optional(),
  })
  .strict();

/** Accepts "1.234,56", "1234.56", "1234,5" → number. */
export function parseDecimal(raw: string): number | null {
  const s = raw.trim().replace(/\s/g, "");
  if (!s) return null;
  let normalized = s;
  if (s.includes(",") && s.includes(".")) {
    normalized =
      s.lastIndexOf(",") > s.lastIndexOf(".")
        ? s.replace(/\./g, "").replace(",", ".")
        : s.replace(/,/g, "");
  } else if (s.includes(",")) normalized = s.replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/** Field values at generation time: string, or number for number/money (never stored). */
export type FieldValues = Record<string, string | number>;

/**
 * Validates the values of `fields`. Returns the error keys (field key + reason), never the
 * values. Missing required fields are reported as `missing`.
 */
export function validateFieldValues(
  fields: readonly CustomField[],
  values: Readonly<Record<string, unknown>>,
): { ok: true; values: FieldValues } | { ok: false; errors: { key: string; reason: string }[] } {
  const errors: { key: string; reason: string }[] = [];
  const out: FieldValues = {};
  const known = new Set(fields.map((f) => f.key));
  for (const key of Object.keys(values)) {
    if (!known.has(key)) errors.push({ key: key.slice(0, 40), reason: "unknown" });
  }
  for (const f of fields) {
    const raw = values[f.key];
    const empty = raw === undefined || raw === null || (typeof raw === "string" && !raw.trim());
    if (empty) {
      if (f.required) errors.push({ key: f.key, reason: "missing" });
      continue;
    }
    if (f.type === "number" || f.type === "money") {
      const n = typeof raw === "number" ? raw : typeof raw === "string" ? parseDecimal(raw) : null;
      if (n === null || !Number.isFinite(n) || Math.abs(n) > 1e12) {
        errors.push({ key: f.key, reason: "type" });
      } else out[f.key] = n;
      continue;
    }
    if (typeof raw !== "string") {
      errors.push({ key: f.key, reason: "type" });
      continue;
    }
    const value = raw.trim();
    if (f.type === "date") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value) || Number.isNaN(Date.parse(`${value}T00:00:00Z`))) {
        errors.push({ key: f.key, reason: "type" });
      } else out[f.key] = value;
      continue;
    }
    const max = f.type === "long_text" ? 2000 : 200;
    if (value.length > max) errors.push({ key: f.key, reason: "too_long" });
    else if (f.type === "text" && /[\r\n]/.test(value)) errors.push({ key: f.key, reason: "type" });
    else out[f.key] = value;
  }
  return errors.length ? { ok: false, errors } : { ok: true, values: out };
}

export const fieldValuesSchema = z
  .record(z.string().max(40), z.union([z.string().max(2000), z.number()]))
  .refine((r) => Object.keys(r).length <= 20, { message: "too_many" });

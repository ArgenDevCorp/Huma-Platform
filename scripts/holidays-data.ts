/**
 * Holiday catalog source of truth (supabase/holidays/<CC>.json): schema, loading and validation.
 * Shared by scripts/holidays-sql.ts (migration generator) and scripts/holidays-check.ts (watcher).
 * docs/plan/B17-feriados-convenios.md, decisions 1 to 3; schema in docs/B17-DESIGN.md §4.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

// No control characters in names and references (they end up in SQL and in issue bodies).
// eslint-disable-next-line no-control-regex
const noControl = (s: string) => !/[\u0000-\u001f\u007f]/.test(s);
const text = (max: number) =>
  z
    .string()
    .min(1)
    .max(max)
    .refine((s) => s.trim() === s && s.length > 0, "untrimmed")
    .refine(noControl, "control characters");

const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((s) => {
    const d = new Date(`${s}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
  }, "not a real date");

export const holidayDataSchema = z
  .object({
    key: z.string().regex(/^[0-9]{4}-[a-z0-9_-]{1,60}$/),
    date: isoDate,
    kind: z.enum(["holiday", "non_working"]),
    category: z.enum(["fixed", "movable", "tourist", "religious", "provincial", "extraordinary"]),
    subdivisionCode: z
      .string()
      .regex(/^[A-Z]{2}-[A-Z0-9]{1,3}$/)
      .nullable(),
    nameEs: text(120),
    nameEn: text(120),
    originalDate: isoDate.nullable(),
    religion: z.enum(["jewish", "islamic"]).nullable().optional(),
    status: z.enum(["provisional", "confirmed"]),
    source: z.enum([
      "law",
      "decree",
      "resolution",
      "provincial_law",
      "rule",
      "argentinadatos",
      "nager",
    ]),
    sourceRef: text(200).nullable(),
    /** Known difference with the watcher's source, with the reason (decision 3). */
    checkIgnore: text(200).optional(),
  })
  .strict()
  .superRefine((h, ctx) => {
    if (h.key.slice(0, 4) !== h.date.slice(0, 4)) {
      ctx.addIssue({ code: "custom", message: `${h.key}: key must start with the year of date` });
    }
    if (h.status === "confirmed" && !h.sourceRef) {
      ctx.addIssue({ code: "custom", message: `${h.key}: confirmed dates need sourceRef` });
    }
    if ((h.category === "religious") !== Boolean(h.religion)) {
      ctx.addIssue({ code: "custom", message: `${h.key}: religion only for religious dates` });
    }
  });

export type HolidayData = z.infer<typeof holidayDataSchema>;

export const catalogFileSchema = z
  .object({
    country: z.string().regex(/^[A-Z]{2}$/),
    holidays: z.array(holidayDataSchema).max(2000),
  })
  .strict()
  .superRefine((f, ctx) => {
    const seen = new Set<string>();
    for (const h of f.holidays) {
      const id = `${h.subdivisionCode ?? ""}|${h.key}`;
      if (seen.has(id)) ctx.addIssue({ code: "custom", message: `duplicate key ${id}` });
      seen.add(id);
      if (h.subdivisionCode && h.subdivisionCode.slice(0, 2) !== f.country) {
        ctx.addIssue({ code: "custom", message: `${h.key}: subdivision of another country` });
      }
    }
  });

export type CatalogFile = z.infer<typeof catalogFileSchema>;

export const HOLIDAYS_DIR = join(import.meta.dirname, "..", "supabase", "holidays");

/** Reads and validates supabase/holidays/<country>.json (throws on any invalid entry). */
export function loadCatalog(country: string, dir = HOLIDAYS_DIR): CatalogFile {
  if (!/^[A-Z]{2}$/.test(country)) throw new Error(`invalid country: ${country}`);
  const raw = JSON.parse(readFileSync(join(dir, `${country}.json`), "utf8"));
  const file = catalogFileSchema.parse(raw);
  if (file.country !== country) throw new Error(`${country}.json declares ${file.country}`);
  return file;
}

/** Years present in the catalog, ascending. */
export function catalogYears(file: CatalogFile): number[] {
  return [...new Set(file.holidays.map((h) => Number(h.date.slice(0, 4))))].sort((a, b) => a - b);
}

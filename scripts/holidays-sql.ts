/**
 * Generates a migration that SYNCS the holiday catalog of one country and some years from
 * supabase/holidays/<CC>.json (docs/plan/B17-feriados-convenios.md, decision 3).
 *
 *   bun run holidays:sql -- --country AR --years 2026,2027,2028 [--out supabase/migrations/<ts>_x.sql]
 *
 * - Upsert by (country_code, coalesce(subdivision_code, ''), key): a moved date updates the row
 *   and keeps its company exceptions; plus a delete of the rows of that country and those years
 *   whose key is no longer in the JSON (their exceptions cascade).
 * - Strings are single-quoted with doubled quotes; the zod schema rejects control characters.
 * - Without --out the file is named `<ts>_holidays_<cc>_<years>.sql` with ts = max(UTC now, last
 *   migration + 1 s), so a correction always sorts after every existing migration.
 * - With --out the timestamp must be later than the migration that creates the table
 *   (20270104000000_holidays.sql); docs/B17-DESIGN.md §4 explains why this differs from the plan.
 * Never edit a generated migration that was already applied: generate a new one.
 */
import { existsSync, readdirSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { type HolidayData, loadCatalog } from "./holidays-data";

export const TABLE_MIGRATION_TS = "20270104000000";
const MIGRATIONS_DIR = join(import.meta.dirname, "..", "supabase", "migrations");

const q = (v: string | null | undefined) => (v == null ? "null" : `'${v.replace(/'/g, "''")}'`);

/** The migration body for `country` and `years` (deterministic: same input, same output). */
export function buildHolidaySql(
  country: string,
  years: readonly number[],
  holidays: readonly HolidayData[],
): string {
  if (!/^[A-Z]{2}$/.test(country)) throw new Error("invalid country");
  if (years.length === 0 || years.some((y) => !Number.isInteger(y) || y < 2000 || y > 2100)) {
    throw new Error("invalid years");
  }
  const ys = [...new Set(years)].sort((a, b) => a - b);
  const rows = holidays
    .filter((h) => ys.includes(Number(h.date.slice(0, 4))))
    .slice()
    .sort((a, b) =>
      a.date === b.date
        ? `${a.key}|${a.subdivisionCode ?? ""}`.localeCompare(`${b.key}|${b.subdivisionCode ?? ""}`)
        : a.date < b.date
          ? -1
          : 1,
    );
  const lines: string[] = [
    "-- generado por scripts/holidays-sql.ts; no editar a mano.",
    `-- Sincroniza el catálogo de feriados de ${country} para ${ys.join(", ")} desde supabase/holidays/${country}.json.`,
    "",
  ];
  if (rows.length > 0) {
    lines.push(
      "insert into public.holidays (country_code, subdivision_code, on_date, key, kind, category, name_es, name_en,",
      "  original_date, religion, status, source, source_ref)",
      "values",
    );
    rows.forEach((h, i) => {
      const values = [
        q(country),
        q(h.subdivisionCode),
        `${q(h.date)}::date`,
        q(h.key),
        `${q(h.kind)}::public.holiday_kind`,
        `${q(h.category)}::public.holiday_category`,
        q(h.nameEs),
        q(h.nameEn),
        h.originalDate ? `${q(h.originalDate)}::date` : "null",
        q(h.religion ?? null),
        `${q(h.status)}::public.holiday_status`,
        q(h.source),
        q(h.sourceRef),
      ].join(", ");
      lines.push(`  (${values})${i === rows.length - 1 ? "" : ","}`);
    });
    lines.push(
      "on conflict (country_code, coalesce(subdivision_code, ''), key) do update set",
      "  on_date = excluded.on_date, kind = excluded.kind, category = excluded.category,",
      "  name_es = excluded.name_es, name_en = excluded.name_en, original_date = excluded.original_date,",
      "  religion = excluded.religion, status = excluded.status, source = excluded.source,",
      "  source_ref = excluded.source_ref;",
      "",
    );
  }
  const keep = rows.map((h) => `(${q(h.subdivisionCode ?? "")}, ${q(h.key)})`);
  lines.push(
    `delete from public.holidays h`,
    ` where h.country_code = ${q(country)}`,
    `   and extract(year from h.on_date)::int in (${ys.join(", ")})`,
  );
  if (keep.length > 0) {
    lines.push(`   and (coalesce(h.subdivision_code, ''), h.key) not in (${keep.join(", ")});`);
  } else {
    lines[lines.length - 1] += ";";
  }
  return `${lines.join("\n")}\n`;
}

/** `YYYYMMDDhhmmss` of a UTC date. */
export function utcStamp(d: Date): string {
  return d.toISOString().replace(/[-:T]/g, "").slice(0, 14);
}

function stampToDate(ts: string): Date {
  return new Date(
    Date.UTC(
      Number(ts.slice(0, 4)),
      Number(ts.slice(4, 6)) - 1,
      Number(ts.slice(6, 8)),
      Number(ts.slice(8, 10)),
      Number(ts.slice(10, 12)),
      Number(ts.slice(12, 14)),
    ),
  );
}

/** Latest migration timestamp among file names (`<14 digits>_*.sql`). */
export function lastMigrationStamp(files: readonly string[]): string | null {
  const stamps = files
    .map((f) => /^(\d{14})_.+\.sql$/.exec(basename(f))?.[1])
    .filter((s): s is string => Boolean(s))
    .sort();
  return stamps.at(-1) ?? null;
}

/** Timestamp for a new migration: max(now, last migration + 1 s). */
export function nextMigrationStamp(now: Date, files: readonly string[]): string {
  const last = lastMigrationStamp(files);
  const nowTs = utcStamp(now);
  if (!last || nowTs > last) return nowTs;
  return utcStamp(new Date(stampToDate(last).getTime() + 1000));
}

/** Validates an explicit --out name: its timestamp must be later than the table migration. */
export function checkOutName(out: string): void {
  const ts = /^(\d{14})_.+\.sql$/.exec(basename(out))?.[1];
  if (!ts) throw new Error("--out must be <14 digits>_<name>.sql");
  if (ts <= TABLE_MIGRATION_TS) {
    throw new Error(`--out timestamp must be later than ${TABLE_MIGRATION_TS} (holidays table)`);
  }
}

function parseArgs(argv: string[]) {
  const get = (name: string) => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  const country = get("--country") ?? "AR";
  const years = (get("--years") ?? "")
    .split(",")
    .filter(Boolean)
    .map((y) => Number(y));
  return { country, years, out: get("--out") };
}

if (import.meta.main) {
  const { country, years, out } = parseArgs(process.argv.slice(2));
  const file = loadCatalog(country);
  const sql = buildHolidaySql(country, years, file.holidays);
  let target: string;
  if (out) {
    checkOutName(out);
    target = out;
  } else {
    const stamp = nextMigrationStamp(new Date(), readdirSync(MIGRATIONS_DIR));
    target = join(
      MIGRATIONS_DIR,
      `${stamp}_holidays_${country.toLowerCase()}_${years.join("_")}.sql`,
    );
  }
  if (existsSync(target)) console.log(`regenerating ${target}`);
  writeFileSync(target, sql);
  console.log(`wrote ${target}`);
}

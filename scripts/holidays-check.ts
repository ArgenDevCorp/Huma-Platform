/**
 * Compares supabase/holidays/<CC>.json with a public source and prints the differences as
 * markdown (docs/plan/B17-feriados-convenios.md, decision 3). AR is compared only with
 * ArgentinaDatos; other countries with Nager. NEVER writes to the database.
 *
 *   bun run holidays:check -- --country AR --years 2026,2027
 *
 * Exit code: 0 no differences, 2 differences, 1 the query failed (the workflow then touches no
 * issue). Known differences are not counted: entries with `checkIgnore`, subdivision entries,
 * and provisional movable dates whose `originalDate` is the date the source reports. Missing the
 * year after the current one in the AR JSON counts as a difference (horizon, decision 2).
 */
import { z } from "zod";
import { type CatalogFile, catalogYears, loadCatalog } from "./holidays-data";

const TIMEOUT_MS = 10_000;
const MAX_BYTES = 256 * 1024;

const argentinaDatosSchema = z
  .array(
    z.object({
      fecha: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      tipo: z.string().max(60),
      nombre: z.string().max(300),
    }),
  )
  .max(200);

const nagerSchema = z
  .array(
    z.object({
      date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      localName: z.string().max(300).optional(),
      name: z.string().max(300).optional(),
      nationalHoliday: z.boolean().optional(),
      global: z.boolean().optional(),
    }),
  )
  .max(200);

export type SourceDay = { date: string; name: string };
export type Fetcher = (url: string, init: { signal: AbortSignal }) => Promise<Response>;

/** Reads a response body with a hard size cap (no streaming parser, nothing is evaluated). */
async function readCapped(res: Response): Promise<string> {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_BYTES) {
      await reader.cancel();
      throw new Error("response too large");
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

export async function fetchSource(
  country: string,
  year: number,
  fetcher: Fetcher = fetch,
): Promise<SourceDay[]> {
  const url =
    country === "AR"
      ? `https://api.argentinadatos.com/v1/feriados/${year}`
      : `https://nagerholidays.com/api/v4/Holidays/${country}/${year}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const res = await fetcher(url, { signal: controller.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const json: unknown = JSON.parse(await readCapped(res));
    if (country === "AR") {
      return argentinaDatosSchema.parse(json).map((d) => ({ date: d.fecha, name: d.nombre }));
    }
    return nagerSchema
      .parse(json)
      .filter((d) => d.global !== false && d.nationalHoliday !== false)
      .map((d) => ({ date: d.date, name: d.localName ?? d.name ?? "" }));
  } finally {
    clearTimeout(timer);
  }
}

export type Difference = {
  year: number;
  date: string;
  issue: "missing_in_json" | "missing_in_source" | "horizon";
  name: string;
};

/** Differences between the JSON and the source for one year, ignoring the known ones. */
export function compareYear(
  file: CatalogFile,
  year: number,
  source: readonly SourceDay[],
): Difference[] {
  const national = file.holidays.filter(
    (h) => h.date.startsWith(`${year}-`) && !h.subdivisionCode && !h.checkIgnore,
  );
  const jsonDates = new Set<string>();
  for (const h of national) {
    jsonDates.add(h.date);
    if (h.status === "provisional" && h.originalDate) jsonDates.add(h.originalDate);
  }
  const sourceDates = new Set(source.map((s) => s.date));
  const diffs: Difference[] = [];
  for (const s of source) {
    if (!jsonDates.has(s.date))
      diffs.push({ year, date: s.date, issue: "missing_in_json", name: s.name });
  }
  for (const h of national) {
    const ok =
      sourceDates.has(h.date) ||
      (h.status === "provisional" && h.originalDate && sourceDates.has(h.originalDate));
    if (!ok) diffs.push({ year, date: h.date, issue: "missing_in_source", name: h.nameEs });
  }
  return diffs.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** The AR JSON must contain the year after the current one (decision 2). */
export function horizonDifference(file: CatalogFile, today: Date): Difference | null {
  if (file.country !== "AR") return null;
  const next = today.getUTCFullYear() + 1;
  if (catalogYears(file).includes(next)) return null;
  return { year: next, date: `${next}-01-01`, issue: "horizon", name: "" };
}

/** Escapes text from the API for a markdown table cell (no HTML, links nor mentions). */
export function escapeCell(s: string): string {
  const ZWSP = String.fromCharCode(0x200b);
  return [...s]
    .map((c) => (c.charCodeAt(0) < 32 || c.charCodeAt(0) === 127 ? " " : c))
    .join("")
    .replace(/[\\`*_{}[\]()#+!|<>~]/g, (c) => `\\${c}`)
    .replace(/@/g, `@${ZWSP}`)
    .replace(/https?:\/\//gi, (m) => m.replace("://", `:${ZWSP}//`))
    .slice(0, 200);
}

export function toMarkdown(country: string, diffs: readonly Difference[]): string {
  if (diffs.length === 0) return `Sin diferencias para ${country}.\n`;
  const label: Record<Difference["issue"], string> = {
    missing_in_json: "Está en la fuente y no en el JSON",
    missing_in_source: "Está en el JSON y no en la fuente",
    horizon: "Falta el año siguiente en el JSON",
  };
  const rows = diffs.map(
    (d) => `| ${d.year} | ${d.date} | ${label[d.issue]} | ${escapeCell(d.name)} |`,
  );
  return [
    `### Diferencias de feriados (${country})`,
    "",
    "| Año | Fecha | Diferencia | Nombre en la fuente o el JSON |",
    "| --- | --- | --- | --- |",
    ...rows,
    "",
    "Verificar en el Boletín Oficial, editar `supabase/holidays/*.json` y generar una migración nueva con `bun run holidays:sql`.",
    "",
  ].join("\n");
}

export async function runCheck(opts: {
  country: string;
  years: readonly number[];
  today?: Date;
  fetcher?: Fetcher;
  file?: CatalogFile;
}): Promise<{ code: 0 | 1 | 2; markdown: string }> {
  const file = opts.file ?? loadCatalog(opts.country);
  const diffs: Difference[] = [];
  try {
    for (const year of opts.years) {
      diffs.push(...compareYear(file, year, await fetchSource(opts.country, year, opts.fetcher)));
    }
  } catch (e) {
    return {
      code: 1,
      markdown: `La consulta falló: ${escapeCell(String((e as Error).message))}\n`,
    };
  }
  const horizon = horizonDifference(file, opts.today ?? new Date());
  if (horizon) diffs.push(horizon);
  return { code: diffs.length > 0 ? 2 : 0, markdown: toMarkdown(opts.country, diffs) };
}

if (import.meta.main) {
  const argv = process.argv.slice(2);
  const get = (n: string) => (argv.includes(n) ? argv[argv.indexOf(n) + 1] : undefined);
  const country = get("--country") ?? "AR";
  const thisYear = new Date().getUTCFullYear();
  const years = (get("--years") ?? `${thisYear},${thisYear + 1}`).split(",").map(Number);
  const { code, markdown } = await runCheck({ country, years });
  process.stdout.write(markdown);
  process.exit(code);
}

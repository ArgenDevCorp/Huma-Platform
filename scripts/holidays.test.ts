import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { argentinaRuleHolidays } from "../src/lib/holidays/ar-rules";
import { AR_REGIONS } from "../src/lib/holidays/regions";
import {
  compareYear,
  escapeCell,
  horizonDifference,
  runCheck,
  type Fetcher,
} from "./holidays-check";
import { type CatalogFile, catalogFileSchema, catalogYears, loadCatalog } from "./holidays-data";
import { buildHolidaySql, checkOutName, nextMigrationStamp } from "./holidays-sql";

const AR = loadCatalog("AR");

describe("supabase/holidays/AR.json", () => {
  it("is valid: real dates, unique keys with the year, names and sourceRef on confirmed", () => {
    expect(() => catalogFileSchema.parse(AR)).not.toThrow();
    for (const h of AR.holidays) {
      expect(h.key.slice(0, 4)).toBe(h.date.slice(0, 4));
      if (h.status === "confirmed") expect(h.sourceRef).toBeTruthy();
    }
  });

  it("covers 2026 to 2028", () => {
    expect(catalogYears(AR)).toEqual([2026, 2027, 2028]);
  });

  it("2027 and 2028 provisional entries match argentinaRuleHolidays", () => {
    for (const year of [2027, 2028]) {
      const rules = argentinaRuleHolidays(year).map((h) => `${h.key}|${h.date}|${h.kind}`);
      const json = AR.holidays
        .filter((h) => h.date.startsWith(`${year}-`))
        .map((h) => `${h.key}|${h.date}|${h.kind}`);
      expect(json.sort()).toEqual(rules.sort());
      expect(
        AR.holidays
          .filter((h) => h.date.startsWith(`${year}-`))
          .every((h) => h.status === "provisional"),
      ).toBe(true);
    }
  });

  it("rejects control characters and duplicate keys", () => {
    const bad = structuredClone(AR) as CatalogFile;
    bad.holidays[0] = { ...bad.holidays[0], nameEs: "x\u0007y" };
    expect(() => catalogFileSchema.parse(bad)).toThrow();
    const dup = structuredClone(AR) as CatalogFile;
    dup.holidays.push(dup.holidays[0]);
    expect(() => catalogFileSchema.parse(dup)).toThrow();
  });
});

describe("holidays-sql", () => {
  const sample = AR.holidays.filter(
    (h) => h.key === "2026-ano-nuevo" || h.key === "2026-visita-papa",
  );

  it("is deterministic and syncs with a delete scoped to country and years", () => {
    const sql = buildHolidaySql("AR", [2026], sample);
    expect(buildHolidaySql("AR", [2026], [...sample].reverse())).toBe(sql);
    expect(sql).toMatchInlineSnapshot(`
      "-- generado por scripts/holidays-sql.ts; no editar a mano.
      -- Sincroniza el catálogo de feriados de AR para 2026 desde supabase/holidays/AR.json.

      insert into public.holidays (country_code, subdivision_code, on_date, key, kind, category, name_es, name_en,
        original_date, religion, status, source, source_ref)
      values
        ('AR', null, '2026-01-01'::date, '2026-ano-nuevo', 'holiday'::public.holiday_kind, 'fixed'::public.holiday_category, 'Año Nuevo', 'New Year', null, null, 'confirmed'::public.holiday_status, 'law', 'Ley 27.399'),
        ('AR', null, '2026-11-09'::date, '2026-visita-papa', 'holiday'::public.holiday_kind, 'extraordinary'::public.holiday_category, 'Visita del papa León XIV', 'Visit of Pope Leo XIV', null, null, 'provisional'::public.holiday_status, 'decree', 'DNU 1103/2026'),
        ('AR', 'AR-C', '2026-11-10'::date, '2026-visita-papa', 'holiday'::public.holiday_kind, 'extraordinary'::public.holiday_category, 'Visita del papa León XIV', 'Visit of Pope Leo XIV', null, null, 'provisional'::public.holiday_status, 'decree', 'DNU 1103/2026'),
        ('AR', 'AR-X', '2026-11-10'::date, '2026-visita-papa', 'holiday'::public.holiday_kind, 'extraordinary'::public.holiday_category, 'Visita del papa León XIV', 'Visit of Pope Leo XIV', null, null, 'provisional'::public.holiday_status, 'decree', 'DNU 1103/2026'),
        ('AR', 'AR-B', '2026-11-11'::date, '2026-visita-papa', 'holiday'::public.holiday_kind, 'extraordinary'::public.holiday_category, 'Visita del papa León XIV', 'Visit of Pope Leo XIV', null, null, 'provisional'::public.holiday_status, 'decree', 'DNU 1103/2026')
      on conflict (country_code, coalesce(subdivision_code, ''), key) do update set
        on_date = excluded.on_date, kind = excluded.kind, category = excluded.category,
        name_es = excluded.name_es, name_en = excluded.name_en, original_date = excluded.original_date,
        religion = excluded.religion, status = excluded.status, source = excluded.source,
        source_ref = excluded.source_ref;

      delete from public.holidays h
       where h.country_code = 'AR'
         and extract(year from h.on_date)::int in (2026)
         and (coalesce(h.subdivision_code, ''), h.key) not in (('', '2026-ano-nuevo'), ('', '2026-visita-papa'), ('AR-C', '2026-visita-papa'), ('AR-X', '2026-visita-papa'), ('AR-B', '2026-visita-papa'));
      "
    `);
  });

  it("escapes quotes so a name cannot inject SQL", () => {
    const sql = buildHolidaySql(
      "AR",
      [2026],
      [{ ...sample[0], nameEs: "O'Higgins'); drop table x; --" }],
    );
    expect(sql).toContain("'O''Higgins''); drop table x; --'");
  });

  it("the committed seed migration is up to date", () => {
    const committed = readFileSync(
      join(
        import.meta.dirname,
        "..",
        "supabase",
        "migrations",
        "20270104000100_holidays_seed_ar.sql",
      ),
      "utf8",
    );
    expect(committed).toBe(buildHolidaySql("AR", [2026, 2027, 2028], AR.holidays));
  });

  it("names migrations after the last one and validates --out", () => {
    const files = ["20270104000000_holidays.sql", "20270109000000_people_visibility.sql"];
    expect(nextMigrationStamp(new Date(Date.UTC(2026, 11, 6, 12, 0, 0)), files)).toBe(
      "20270109000001",
    );
    expect(nextMigrationStamp(new Date(Date.UTC(2027, 5, 1, 10, 0, 0)), files)).toBe(
      "20270601100000",
    );
    expect(() => checkOutName("supabase/migrations/20270104000000_x.sql")).toThrow();
    expect(() => checkOutName("supabase/migrations/20261231000000_x.sql")).toThrow();
    expect(() =>
      checkOutName("supabase/migrations/20270104000100_holidays_seed_ar.sql"),
    ).not.toThrow();
  });
});

describe("regions", () => {
  it("src/lib/holidays/regions.ts matches the seed of the holidays migration", () => {
    const sql = readFileSync(
      join(import.meta.dirname, "..", "supabase", "migrations", "20270104000000_holidays.sql"),
      "utf8",
    );
    const seeded = [...sql.matchAll(/\('(AR-[A-Z])', 'AR', '([^']+)', \d+\)/g)].map(
      (m) => `${m[1]}|${m[2]}`,
    );
    expect(seeded).toEqual(AR_REGIONS.map((r) => `${r.code}|${r.name}`));
    expect(seeded).toHaveLength(24);
  });
});

describe("holidays-check", () => {
  const fake =
    (byYear: Record<number, unknown>): Fetcher =>
    async (url) => {
      const year = Number(/(\d{4})$/.exec(url)?.[1]);
      return new Response(JSON.stringify(byYear[year] ?? []), { status: 200 });
    };
  const ad = (dates: string[]) =>
    dates.map((fecha) => ({ fecha, tipo: "inamovible", nombre: "x" }));
  const nationalDates = (year: number) =>
    AR.holidays
      .filter((h) => h.date.startsWith(`${year}-`) && !h.subdivisionCode && !h.checkIgnore)
      .map((h) => (h.status === "provisional" && h.originalDate ? h.originalDate : h.date));

  it("Jueves Santo with checkIgnore and rule-moved movables give 0", async () => {
    const r = await runCheck({
      country: "AR",
      years: [2026, 2027],
      today: new Date(Date.UTC(2026, 11, 6)),
      fetcher: fake({ 2026: ad(nationalDates(2026)), 2027: ad(nationalDates(2027)) }),
    });
    expect(r.code).toBe(0);
  });

  it("a real difference gives 2 with an escaped table", async () => {
    const r = await runCheck({
      country: "AR",
      years: [2027],
      today: new Date(Date.UTC(2026, 11, 6)),
      fetcher: fake({
        2027: [
          ...ad(nationalDates(2027)),
          { fecha: "2027-03-22", tipo: "puente", nombre: "@team <b>[x](http://evil)</b>" },
        ],
      }),
    });
    expect(r.code).toBe(2);
    expect(r.markdown).toContain("2027-03-22");
    expect(r.markdown).not.toContain("@team");
    expect(r.markdown).not.toContain("<b>");
  });

  it("a failed query gives 1", async () => {
    const r = await runCheck({
      country: "AR",
      years: [2027],
      fetcher: async () => new Response("nope", { status: 500 }),
    });
    expect(r.code).toBe(1);
  });

  it("rejects responses over 256 KB", async () => {
    const r = await runCheck({
      country: "AR",
      years: [2027],
      fetcher: async () => new Response("x".repeat(300 * 1024), { status: 200 }),
    });
    expect(r.code).toBe(1);
  });

  it("horizon: in 2028 with the JSON up to 2028 gives a difference; in 2027 none", () => {
    expect(horizonDifference(AR, new Date(Date.UTC(2028, 0, 10)))).not.toBeNull();
    expect(horizonDifference(AR, new Date(Date.UTC(2027, 0, 10)))).toBeNull();
  });

  it("compareYear lists both directions", () => {
    const d = compareYear(AR, 2026, [{ date: "2026-01-01", name: "Año Nuevo" }]);
    expect(d.some((x) => x.issue === "missing_in_source")).toBe(true);
    expect(escapeCell("a|b")).toBe("a\\|b");
  });
});

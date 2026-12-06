import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { agreementRulesSchema, monthDaySchema } from "./schemas";
import { AGREEMENT_TEMPLATES, findTemplate } from "./templates";

describe("templates", () => {
  it("all validate with the zod schema", () => {
    for (const t of AGREEMENT_TEMPLATES) {
      expect(() => agreementRulesSchema.parse(t.rules)).not.toThrow();
      for (const d of t.days) expect(() => monthDaySchema.parse(d.monthDay)).not.toThrow();
    }
  });

  it("unverified templates are marked and carry sources", () => {
    for (const key of ["ar_cct_130_75", "ar_cct_18_75", "ar_cct_260_75"]) {
      const t = findTemplate(key)!;
      expect(t.needsReview).toBe(true);
      expect(t.sources.length).toBeGreaterThan(0);
    }
  });

  it("ar_lct matches the SQL seed field by field", () => {
    const sql = readFileSync(
      join(
        import.meta.dirname,
        "..",
        "..",
        "..",
        "supabase",
        "migrations",
        "20270104001000_labor_agreements.sql",
      ),
      "utf8",
    );
    const lct = findTemplate("ar_lct")!;
    const seedTiers = /'(\[\{"minYears":0,"days":14.*?)'::jsonb/s
      .exec(sql)?.[1]
      .replace(/'\s*'/g, "");
    expect(JSON.parse(seedTiers!)).toEqual(lct.rules.tiers);
    const defaults: Record<string, string> = {
      seniority_cutoff: `'${lct.rules.seniorityCutoff}'`,
      proportional_divisor: String(lct.rules.proportionalDivisor),
      start_rule: `'${lct.rules.startRule}'`,
      notice_days: String(lct.rules.noticeDays),
      window_start: `'${lct.rules.windowStart}'`,
      window_end: `'${lct.rules.windowEnd}'`,
      min_fraction_days: String(lct.rules.minFractionDays),
      expires: String(lct.rules.expires),
      expiry_month_day: `'${lct.rules.expiryMonthDay}'`,
      carryover_max_ratio: String(lct.rules.carryoverMaxRatio),
      business_weekdays: `'{${lct.rules.businessWeekdays.join(",")}}'`,
    };
    for (const [col, value] of Object.entries(defaults)) {
      expect(sql).toMatch(
        new RegExp(`\\n  ${col} [^\\n]*default ${value.replace(/[{}.]/g, "\\$&")}`),
      );
    }
    expect(lct.name).toBe("Ley de Contrato de Trabajo (régimen general)");
    expect(sql).toContain("'Ley de Contrato de Trabajo (régimen general)', 'LCT', 'ar_lct'");
  });
});

import { describe, expect, it } from "vitest";
import { HUMA_CATALOG, LIFECYCLE_TEMPLATE_KEYS, catalogTemplates } from "./catalog";
import { DIMENSION_KEYS } from "./dimensions";
import { HUMA_KEY, QUESTION_ID, surveyQuestions } from "./schemas";

describe("HUMA survey catalog", () => {
  it("has the 16 templates of before plus the two lifecycle ones", () => {
    expect(HUMA_CATALOG).toHaveLength(18);
    expect(HUMA_CATALOG.map((e) => e.humaKey)).toEqual(
      expect.arrayContaining(Object.values(LIFECYCLE_TEMPLATE_KEYS)),
    );
    const keys = HUMA_CATALOG.map((e) => e.humaKey);
    expect(new Set(keys).size).toBe(keys.length);
    for (const k of keys) expect(k).toMatch(HUMA_KEY);
  });

  it("uses stable, unique ids that pass the database regex", () => {
    const ids = HUMA_CATALOG.flatMap((e) => e.questions.map((q) => q.id));
    expect(new Set(ids).size).toBe(ids.length);
    for (const e of HUMA_CATALOG) {
      for (const q of e.questions) {
        expect(q.id).toMatch(QUESTION_ID);
        expect(q.id.startsWith(`${e.humaKey}-`)).toBe(true);
      }
    }
  });

  it("only uses dimensions of the closed list and analyzes every closed question", () => {
    for (const e of HUMA_CATALOG) {
      for (const q of e.questions) {
        if (q.dimension) expect(DIMENSION_KEYS).toContain(q.dimension);
        if (q.type === "scale") expect(q.dimension).toBeTruthy();
      }
    }
  });

  it.each(["es", "en"] as const)("passes the same validator as the database (%s)", (lang) => {
    for (const tpl of catalogTemplates(lang)) {
      expect(surveyQuestions.safeParse(tpl.questions).success).toBe(true);
      expect(tpl.name).not.toContain("surveys.catalog");
      for (const q of tpl.questions) expect(q.text).not.toContain("surveys.catalog");
    }
  });

  it("lifecycle templates have 6 scale, 1 NPS and 1 text question", () => {
    for (const key of Object.values(LIFECYCLE_TEMPLATE_KEYS)) {
      const e = HUMA_CATALOG.find((x) => x.humaKey === key)!;
      expect(e.categoryKey).toBe("lifecycle");
      const count = (t: string) => e.questions.filter((q) => q.type === t).length;
      expect([count("scale"), count("nps"), count("text")]).toEqual([6, 1, 1]);
    }
  });
});

import { describe, expect, it } from "vitest";
import { catalogs } from "@/locales";
import { MODULES } from "./module-cards";

describe("landing product modules", () => {
  it("lists the current screens, the employee portal included", () => {
    expect(MODULES.map((m) => m.id)).toEqual([
      "recruiting",
      "onboarding",
      "people",
      "documents",
      "payslips",
      "absences",
      "portal",
      "offboarding",
      "calendars",
      "surveys",
      "analytics",
      "templates",
    ]);
  });

  it("every card has its texts in both languages", () => {
    for (const m of MODULES) {
      const fields = ["name", "question", m.auto ? "solutionAuto" : "solution"];
      if (m.highlight) fields.push(m.auto ? "highlightAuto" : "highlight");
      for (const lang of ["es", "en"] as const)
        for (const f of fields)
          expect(
            catalogs[lang][`landing.modules.${m.id}.${f}`],
            `${lang} ${m.id}.${f}`,
          ).toBeTruthy();
    }
  });

  it("never promises AI or a certified signature", () => {
    for (const lang of ["es", "en"] as const) {
      const text = Object.entries(catalogs[lang])
        .filter(([k]) => /^landing\.modules\.(?!surveys\.(solution|highlight)$)/.test(k))
        .map(([, v]) => v)
        .join(" ");
      expect(text).not.toMatch(/\bIA\b|\bAI\b|firma digital|digital signature|certificad/i);
    }
  });
});

import { describe, expect, it } from "vitest";
import { EN_DICT, EN_PATTERNS } from "@/lib/i18n-dict";

const translate = (s: string) => {
  const pattern = EN_PATTERNS.find(([re]) => re.test(s));
  return EN_DICT[s] ?? (pattern ? s.replace(pattern[0], pattern[1]) : s);
};

describe("English dictionary", () => {
  it("covers the lifecycle states shown in Nómina and Legajos", () => {
    for (const k of ["Activo", "En proceso de baja", "Baja", "Próximo ingreso"])
      expect(EN_DICT[k]).toBeTruthy();
  });

  it("translates text that includes numbers", () => {
    expect(translate("4 en onboarding")).toBe("4 in onboarding");
    expect(translate("0 de 11 pasos completados")).toBe("0 of 11 steps completed");
    expect(translate("Último día: 10/11/2026")).toBe("Last day: 10/11/2026");
  });

  it("only matches patterns against the whole text", () => {
    expect(EN_PATTERNS.some(([re]) => re.test("Hay 4 en onboarding hoy"))).toBe(false);
  });
});

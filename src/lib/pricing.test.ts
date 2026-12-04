import { describe, expect, it } from "vitest";
import { INTEREST_OPTIONS, PRICING_PLANS, annualTotal, monthlyTotal, usd } from "@/lib/pricing";

const plan = (id: string) => PRICING_PLANS.find((p) => p.id === id)!;

describe("pricing", () => {
  it("charges per collaborator with a monthly minimum", () => {
    expect(monthlyTotal(plan("essential"), 10)).toBe(150); // 10 × 3.50 = 35 → minimum 150
    expect(monthlyTotal(plan("pro"), 50)).toBe(275); // 50 × 5.50
    expect(monthlyTotal(plan("humaplus"), 200)).toBe(1600); // 200 × 8
  });
  it("annual is ten months", () => {
    expect(annualTotal(plan("pro"), 50)).toBe(2750);
  });
  it("formats with comma decimals and dot thousands", () => {
    expect(usd(5.5)).toBe("USD 5,50");
    expect(usd(275)).toBe("USD 275");
    expect(usd(1600)).toBe("USD 1.600");
  });
  it("offers every plan in the contact form", () => {
    expect(INTEREST_OPTIONS).toEqual([
      "Esencial",
      "Pro",
      "HUMA+",
      "Empresas (+200)",
      "Clientes Fundadores",
      "Todavía no sé",
    ]);
    for (const p of PRICING_PLANS) expect(INTEREST_OPTIONS).toContain(p.name);
  });
});

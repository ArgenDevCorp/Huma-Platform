import { describe, expect, it } from "vitest";
import { formatMoney, percentChange } from "./money";

describe("percentChange", () => {
  const base = { amount: "1000.00", currency: "ARS", period: "monthly" };
  it("rounds to one decimal", () => {
    expect(percentChange(base, { ...base, amount: "1123.45" })).toBe(12.3);
    expect(percentChange(base, { ...base, amount: "900" })).toBe(-10);
  });
  it("is null across currencies, periods or without a previous row", () => {
    expect(percentChange(base, { ...base, currency: "USD" })).toBeNull();
    expect(percentChange(base, { ...base, period: "annual" })).toBeNull();
    expect(percentChange(null, base)).toBeNull();
  });
});

describe("formatMoney", () => {
  it("formats with the language", () => {
    expect(formatMoney("1500000.00", "ARS", "es")).toContain("1.500.000");
    expect(formatMoney("1500000.00", "USD", "en")).toContain("1,500,000");
  });
});

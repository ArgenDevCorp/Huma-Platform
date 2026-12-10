import { describe, expect, it } from "vitest";
import {
  accentContrast,
  accentPassesAA,
  contrastRatio,
  isValidLinkedin,
  isValidWebsite,
  normalizeHex,
  responseTimeParts,
  safeLink,
  usableAccent,
} from "./portal-branding";

describe("accent contrast (WCAG AA)", () => {
  it("computes the WCAG ratio", () => {
    expect(contrastRatio("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrastRatio("#ffffff", "#ffffff")).toBeCloseTo(1, 5);
    expect(contrastRatio("#767676", "#ffffff")).toBeCloseTo(4.54, 2);
  });

  it("takes the HUMA primary and dark brand colours", () => {
    expect(accentPassesAA("#3a1747")).toBe(true);
    expect(accentPassesAA("#0b5cad")).toBe(true);
    expect(accentPassesAA("#1D4ED8")).toBe(true);
  });

  it("refuses light colours, which fail with white text or on the cream page", () => {
    expect(accentPassesAA("#e8fd65")).toBe(false);
    expect(accentPassesAA("#ff9ec7")).toBe(false);
    expect(accentPassesAA("#ffffff")).toBe(false);
    // 4.54:1 on white, but less on the cream page and the 10 % tint.
    expect(accentPassesAA("#767676")).toBe(false);
  });

  it("counts the hovered button (accent at 90 %) with white text", () => {
    // 4.58:1 at rest, about 4.46:1 when hovered: refused.
    expect(contrastRatio("#0b6bcb", "#fffbf5")).toBeGreaterThan(4.5);
    expect(accentContrast("#0b6bcb")).toBeLessThan(4.5);
    expect(accentPassesAA("#0b6bcb")).toBe(false);
  });

  it("is the lowest ratio over every surface", () => {
    expect(accentContrast("#767676")).toBeLessThan(contrastRatio("#767676", "#ffffff"));
  });

  it("only accepts hex values", () => {
    expect(normalizeHex("#ABC")).toBe("#aabbcc");
    expect(normalizeHex(" #3A1747 ")).toBe("#3a1747");
    expect(normalizeHex("red")).toBeNull();
    expect(normalizeHex("#3a1747; background:url(x)")).toBeNull();
    expect(usableAccent("url(javascript:alert(1))")).toBeNull();
    expect(usableAccent("#e8fd65")).toBeNull();
    expect(usableAccent("#3A1747")).toBe("#3a1747");
  });
});

describe("company links", () => {
  it("takes https websites only", () => {
    expect(isValidWebsite("https://acme.example")).toBe(true);
    expect(isValidWebsite("https://acme.example/careers?x=1#top")).toBe(true);
    expect(isValidWebsite("http://acme.example")).toBe(false);
    expect(isValidWebsite("javascript:alert(1)")).toBe(false);
    expect(isValidWebsite("https://acme")).toBe(false);
    expect(isValidWebsite('https://acme.example/"><script>')).toBe(false);
    expect(isValidWebsite(`https://acme.example/${"a".repeat(500)}`)).toBe(false);
  });

  it("takes linkedin.com links only", () => {
    expect(isValidLinkedin("https://www.linkedin.com/company/acme")).toBe(true);
    expect(isValidLinkedin("https://linkedin.com/company/acme")).toBe(true);
    expect(isValidLinkedin("https://evil.example/linkedin.com/acme")).toBe(false);
    expect(isValidLinkedin("https://linkedin.com.evil.example/x")).toBe(false);
    expect(isValidLinkedin("http://www.linkedin.com/company/acme")).toBe(false);
  });

  it("drops a stored link that no longer passes", () => {
    expect(safeLink("https://acme.example", "website")).toBe("https://acme.example");
    expect(safeLink("javascript:alert(1)", "website")).toBeNull();
    expect(safeLink(42, "linkedin")).toBeNull();
  });
});

describe("response time", () => {
  it("says whole weeks as weeks", () => {
    expect(responseTimeParts(14)).toEqual({ unit: "weeks", count: 2 });
    expect(responseTimeParts(7)).toEqual({ unit: "weeks", count: 1 });
    expect(responseTimeParts(10)).toEqual({ unit: "days", count: 10 });
  });
});

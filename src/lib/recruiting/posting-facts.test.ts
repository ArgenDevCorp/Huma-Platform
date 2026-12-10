import { describe, expect, it } from "vitest";
import {
  composePhone,
  factsLine,
  formatSalaryRange,
  isValidContactUrl,
  parseSalaryAmount,
  readContactFields,
  readEnum,
  salaryText,
  WORK_MODES,
} from "./posting-facts";

describe("posting facts", () => {
  it("reads only known values", () => {
    expect(readEnum(WORK_MODES, "remote")).toBe("remote");
    expect(readEnum(WORK_MODES, "office")).toBeNull();
    expect(readEnum(WORK_MODES, null)).toBeNull();
  });

  it("joins area, location and work mode", () => {
    const t = (key: string) => (key === "atsUi.facts.workMode.hybrid" ? "Híbrido" : key);
    expect(
      factsLine(
        {
          department: "Tecnología",
          location: "Rosario, Argentina",
          work_mode: "hybrid",
          employment_type: null,
          seniority: null,
        },
        t,
      ),
    ).toBe("Tecnología · Rosario, Argentina · Híbrido");
    expect(
      factsLine(
        {
          department: null,
          location: null,
          work_mode: null,
          employment_type: null,
          seniority: null,
        },
        t,
      ),
    ).toBe("");
  });

  it("formats a salary range or a single amount", () => {
    const range = formatSalaryRange(
      { min: 900000, max: 1200000, currency: "ARS", period: "month" },
      "es",
    );
    expect(range).toMatch(/900\.000/);
    expect(range).toMatch(/1\.200\.000/);
    expect(range).toContain("–");
    expect(
      formatSalaryRange({ min: 20.5, max: null, currency: "USD", period: "hour" }, "en"),
    ).toMatch(/20\.50/);
  });

  it("reads a floor without a top as «Desde», not as a fixed salary", () => {
    const t = (key: string, vars?: Record<string, string>) =>
      key === "atsUi.facts.period.month"
        ? "por mes"
        : `${key === "atsUi.careers.salaryFrom" ? "Desde " : ""}${vars?.amount} ${vars?.period}`;
    const from = salaryText({ min: 900000, max: null, currency: "ARS", period: "month" }, "es", t);
    expect(from).toMatch(/^Desde ARS\s900\.000 por mes$/);
    const exact = salaryText(
      { min: 900000, max: 900000, currency: "ARS", period: "month" },
      "es",
      t,
    );
    expect(exact).toMatch(/^ARS\s900\.000 por mes$/);
  });
});

describe("salary amounts typed in the editor", () => {
  it("reads separators by language", () => {
    expect(parseSalaryAmount("1.200.000", "es")).toBe(1200000);
    expect(parseSalaryAmount("1200000,50", "es")).toBe(1200000.5);
    expect(parseSalaryAmount("1,200,000", "en")).toBe(1200000);
    expect(parseSalaryAmount("1,200,000.50", "en")).toBe(1200000.5);
    expect(parseSalaryAmount("1200000.5", "en")).toBe(1200000.5);
    expect(parseSalaryAmount("1200000.5", "es")).toBe(1200000.5);
    expect(parseSalaryAmount("1,2", "en")).toBeNaN();
    expect(parseSalaryAmount("", "es")).toBeNaN();
  });
});

describe("contact fields (P1.6)", () => {
  it("keeps only known fields and modes", () => {
    expect(
      readContactFields({
        phone: "required",
        linkedin: "optional",
        portfolio: "hidden",
        dni: "required",
      }),
    ).toEqual({ phone: "required", linkedin: "optional" });
    expect(readContactFields(null)).toEqual({});
    expect(readContactFields(["phone"])).toEqual({});
  });

  it("composes the phone with the country prefix", () => {
    expect(composePhone("AR", "(341) 555-0000")).toBe("+54 3415550000");
    expect(composePhone("US", "202 555 0000")).toBe("+1 2025550000");
    expect(composePhone("AR", "12345")).toBeNull();
    expect(composePhone("AR", "341 555 0000 ext 2")).toBeNull();
    expect(composePhone("XX", "3415550000")).toBeNull();
    // E.164: at most 15 digits with the prefix.
    expect(composePhone("UY", "123456789012345")).toBeNull();
  });

  it("takes a typed prefix for a country outside the list («Otro»)", () => {
    expect(composePhone("OTHER", "6 12 34 56 78", "+33")).toBe("+33 612345678");
    expect(composePhone("OTHER", "912345678", "351")).toBe("+351 912345678");
    expect(composePhone("OTHER", "612345678", "")).toBeNull();
    expect(composePhone("OTHER", "612345678", "0")).toBeNull();
    expect(composePhone("OTHER", "612345678", "1234")).toBeNull();
    expect(composePhone("OTHER", "1234567890123", "351")).toBeNull();
  });

  it("accepts https URLs only, with a host name and without user info", () => {
    expect(isValidContactUrl("portfolio", "https://ada.example.com/work?x=1#top")).toBe(true);
    expect(isValidContactUrl("portfolio", "http://ada.example.com")).toBe(false);
    expect(isValidContactUrl("portfolio", "https://user:pw@ada.example.com")).toBe(false);
    expect(isValidContactUrl("portfolio", "https://ada.example.com/a b")).toBe(false);
    expect(isValidContactUrl("portfolio", "javascript:alert(1)")).toBe(false);
    expect(isValidContactUrl("portfolio", "https://localhost")).toBe(false);
    expect(isValidContactUrl("portfolio", `https://a.com/${"x".repeat(300)}`)).toBe(false);
  });

  it("refuses invisible format characters after the host and keeps percent-encoding", () => {
    expect(isValidContactUrl("portfolio", "https://evil.example/\u202emoc.nideknil")).toBe(false);
    expect(isValidContactUrl("portfolio", "https://evil.example/a\u200bb")).toBe(false);
    expect(isValidContactUrl("linkedin", "https://www.linkedin.com/in/ada\u202e")).toBe(false);
    expect(isValidContactUrl("portfolio", "https://ada.example.com/dise%C3%B1o?q=1#x")).toBe(true);
  });

  it("requires linkedin.com for the LinkedIn field", () => {
    expect(isValidContactUrl("linkedin", "https://www.linkedin.com/in/ada")).toBe(true);
    expect(isValidContactUrl("linkedin", "https://ar.linkedin.com/in/ada")).toBe(true);
    expect(isValidContactUrl("linkedin", "https://evil.example.com/linkedin.com")).toBe(false);
    expect(isValidContactUrl("linkedin", "https://linkedin.com.evil.example")).toBe(false);
    expect(isValidContactUrl("linkedin", "https://notlinkedin.com/in/ada")).toBe(false);
  });
});

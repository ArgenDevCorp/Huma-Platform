import { describe, expect, it } from "vitest";
import { analyticsLocale, formatDay, formatDecimal, labelPillWidth } from "./format";

describe("analytics formats", () => {
  it("maps the UI language to a number locale", () => {
    expect(analyticsLocale("es")).toBe("es-AR");
    expect(analyticsLocale("en")).toBe("en-US");
  });

  it("formats decimals with the locale separator", () => {
    expect(formatDecimal(1.4, "es-AR")).toBe("1,4");
    expect(formatDecimal(1.4, "en-US")).toBe("1.4");
    expect(formatDecimal(-0.25, "en-US")).toBe("-0.3");
    expect(formatDecimal(12, "es-AR")).toBe("12");
  });

  it("formats report days like the generated date of the same language", () => {
    expect(formatDay("2026-08-31", "es-AR")).toBe("31/08/2026");
    expect(formatDay("2026-08-31", "en-US")).toBe("08/31/2026");
    expect(formatDay("2026-01-01", "es-AR")).toBe("01/01/2026");
  });

  it("sizes the label pill to the text", () => {
    expect(labelPillWidth("286")).toBeGreaterThan(labelPillWidth("6"));
    expect(labelPillWidth("")).toBe(8);
  });
});

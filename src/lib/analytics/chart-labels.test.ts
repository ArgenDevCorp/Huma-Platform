import { describe, expect, it } from "vitest";
import { chartLabel } from "./chart-labels";

describe("chartLabel", () => {
  it("leaves missing values empty", () => {
    expect(chartLabel(null, "es-AR")).toBe("");
    expect(chartLabel(undefined, "es-AR")).toBe("");
    expect(chartLabel("", "es-AR")).toBe("");
    expect(chartLabel("abc", "es-AR")).toBe("");
  });

  it("formats in the reader's locale with one decimal and the unit", () => {
    expect(chartLabel(0, "es-AR")).toBe("0");
    expect(chartLabel(12.34, "es-AR", "%")).toBe("12,3%");
    expect(chartLabel(12.34, "en-US", "%")).toBe("12.3%");
    expect(chartLabel(1234, "es-AR")).toBe("1.234");
    expect(chartLabel("7", "en-US")).toBe("7");
  });

  it("can skip zeros", () => {
    expect(chartLabel(0, "es-AR", "%", true)).toBe("");
    expect(chartLabel(2, "es-AR", "%", true)).toBe("2%");
  });
});

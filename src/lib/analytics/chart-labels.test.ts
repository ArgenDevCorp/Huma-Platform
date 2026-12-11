import { describe, expect, it } from "vitest";
import { chartLabel, isLabelledPoint, pairedLabelSide, payrollLabelPlan } from "./chart-labels";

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

describe("pairedLabelSide", () => {
  it("puts the higher point's label above and the lower one below", () => {
    expect(pairedLabelSide(2.6, 4.3, true)).toBe("below");
    expect(pairedLabelSide(4.3, 2.6, false)).toBe("above");
    expect(pairedLabelSide(0.9, 0, false)).toBe("above");
    expect(pairedLabelSide(0, 0.9, true)).toBe("below");
  });

  it("splits ties and missing values by series", () => {
    expect(pairedLabelSide(1, 1, true)).toBe("above");
    expect(pairedLabelSide(1, 1, false)).toBe("below");
    expect(pairedLabelSide(1, null, true)).toBe("above");
    expect(pairedLabelSide(null, 1, false)).toBe("below");
  });
});

describe("payrollLabelPlan / isLabelledPoint", () => {
  it("labels everything on a wide chart (screen 1440, PDF page)", () => {
    expect(payrollLabelPlan(1060, 12)).toEqual({ bars: true, lineStep: 1 });
    expect(payrollLabelPlan(640, 12)).toEqual({ bars: true, lineStep: 1 });
  });

  it("drops bar labels and thins the pills on a phone", () => {
    expect(payrollLabelPlan(285, 12)).toEqual({ bars: false, lineStep: 3 });
  });

  it("shows nothing before the chart is measured", () => {
    expect(payrollLabelPlan(0, 12)).toEqual({ bars: false, lineStep: 0 });
    expect(payrollLabelPlan(100, 12)).toEqual({ bars: false, lineStep: 0 });
  });

  it("counts back from the latest month with data", () => {
    const shown = Array.from({ length: 12 }, (_, i) => i).filter((i) => isLabelledPoint(i, 11, 3));
    expect(shown).toEqual([2, 5, 8, 11]);
    expect(isLabelledPoint(11, 10, 1)).toBe(false);
    expect(isLabelledPoint(4, 10, 0)).toBe(false);
  });
});

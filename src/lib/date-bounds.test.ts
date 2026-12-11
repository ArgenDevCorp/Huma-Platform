import { describe, expect, it } from "vitest";
import { clampDate, dateBoundsError, dateBoundsMessage } from "./date-bounds";

describe("dateBoundsError", () => {
  const b = { min: "2024-03-01", max: "2026-12-10" };
  it("accepts dates inside the range, bounds included", () => {
    expect(dateBoundsError("2024-03-01", b)).toBeNull();
    expect(dateBoundsError("2026-12-10", b)).toBeNull();
    expect(dateBoundsError("2025-06-15", b)).toBeNull();
  });
  it("flags typed dates outside the range", () => {
    expect(dateBoundsError("2024-02-29", b)).toBe("beforeMin");
    expect(dateBoundsError("2026-12-11", b)).toBe("afterMax");
  });
  it("flags empty (required by default) and impossible dates", () => {
    expect(dateBoundsError("", b)).toBe("required");
    expect(dateBoundsError("  ", { required: false })).toBeNull();
    expect(dateBoundsError("2026-02-30", b)).toBe("invalid");
    expect(dateBoundsError("10/12/2026", b)).toBe("invalid");
  });
  it("works with one bound or none", () => {
    expect(dateBoundsError("2030-01-01", { max: null })).toBeNull();
    expect(dateBoundsError("2020-01-01", { min: "2026-12-11" })).toBe("beforeMin");
  });
});

describe("dateBoundsMessage", () => {
  const fmt = (iso: string) => iso.split("-").reverse().join("/");
  it("names the whole range when both bounds exist", () => {
    expect(dateBoundsMessage("afterMax", { min: "2024-03-01", max: "2026-12-10" }, fmt)).toEqual({
      key: "forms.dateBounds.range",
      vars: { min: "01/03/2024", max: "10/12/2026" },
    });
  });
  it("names the side that was missed otherwise", () => {
    expect(dateBoundsMessage("afterMax", { max: "2026-12-10" }, fmt)).toEqual({
      key: "forms.dateBounds.afterMax",
      vars: { max: "10/12/2026" },
    });
    expect(dateBoundsMessage("beforeMin", { min: "2026-12-11" }, fmt).key).toBe(
      "forms.dateBounds.beforeMin",
    );
    expect(dateBoundsMessage("required", {}, fmt)).toEqual({ key: "forms.dateBounds.required" });
  });
});

describe("clampDate", () => {
  it("moves the value into the range", () => {
    const b = { min: "2026-12-26", max: "2027-01-31" };
    expect(clampDate("2026-12-11", b)).toBe("2026-12-26");
    expect(clampDate("2027-03-01", b)).toBe("2027-01-31");
    expect(clampDate("2027-01-02", b)).toBe("2027-01-02");
    expect(clampDate("2027-01-02", { min: null, max: null })).toBe("2027-01-02");
  });

  it("a compensation for someone who already left defaults to the exit date", () => {
    // today 2026-12-11, hired 2020-01-01, left 2026-06-30
    expect(clampDate("2026-12-11", { min: "2020-01-01", max: "2026-06-30" })).toBe("2026-06-30");
  });
});

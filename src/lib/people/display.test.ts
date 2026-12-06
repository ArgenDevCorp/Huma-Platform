import { describe, expect, it } from "vitest";
import { formatDate, tenureDays, valueLabel } from "./display";

describe("display helpers", () => {
  it("formats dates in UTC and shows a dash when empty", () => {
    expect(formatDate("2026-03-01", "es-AR")).toBe("01/03/2026");
    expect(formatDate("", "es-AR")).toBe("—");
    expect(formatDate(null, "en-US")).toBe("—");
  });
  it("computes tenure until exit or today, never negative", () => {
    expect(tenureDays({ joined: "2026-01-01", exitDate: "2026-01-11" }, "2027-01-01")).toBe(10);
    expect(tenureDays({ joined: "2026-01-01", exitDate: "" }, "2026-01-03")).toBe(2);
    expect(tenureDays({ joined: "2026-02-01", exitDate: "" }, "2026-01-01")).toBe(0);
  });
  it("translates known values and keeps unknown ones", () => {
    const t = (k: string) => `T:${k}`;
    expect(valueLabel("Remoto", t)).toBe("T:payroll.modality.remote");
    expect(valueLabel("Algo", t)).toBe("Algo");
  });
});

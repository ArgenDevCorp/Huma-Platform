import { describe, expect, it } from "vitest";
import { absenceEndMax, absenceEndWindow, portalRequestWindow } from "./date-window";

describe("absenceEndMax / absenceEndWindow", () => {
  it("allows at most 366 days after the start", () => {
    expect(absenceEndMax("2026-03-01")).toBe("2027-03-02");
    expect(absenceEndWindow("2026-03-01")).toEqual({ min: "2026-03-01", max: "2027-03-02" });
  });

  it("has no bounds while the start is empty or half typed", () => {
    expect(absenceEndMax("")).toBeNull();
    expect(absenceEndMax("2026-02-30")).toBeNull();
    expect(absenceEndWindow("")).toEqual({ min: null, max: null });
  });
});

describe("portalRequestWindow", () => {
  const base = {
    today: "2026-12-11",
    minNoticeDays: 0,
    hireDate: "2020-01-01",
    exitDate: null,
    startOn: "2026-12-20",
  };

  it("a request starts from today + min notice up to today + 366", () => {
    const w = portalRequestWindow({ ...base, kind: "request", minNoticeDays: 15 });
    expect(w.start).toEqual({ min: "2026-12-26", max: "2027-12-12" });
  });

  it("a notice can start up to 7 days back", () => {
    const w = portalRequestWindow({ ...base, kind: "notice", minNoticeDays: 15 });
    expect(w.start).toEqual({ min: "2026-12-04", max: "2027-12-12" });
  });

  it("never before the hire date nor after the exit date", () => {
    const w = portalRequestWindow({
      ...base,
      kind: "notice",
      hireDate: "2026-12-08",
      exitDate: "2027-01-31",
    });
    expect(w.start).toEqual({ min: "2026-12-08", max: "2027-01-31" });
    expect(w.end).toEqual({ min: "2026-12-20", max: "2027-01-31" });
  });

  it("the end spans at most 366 days from the start", () => {
    const w = portalRequestWindow({ ...base, kind: "request" });
    expect(w.end).toEqual({ min: "2026-12-20", max: "2027-12-21" });
  });

  it("an empty start leaves the end unbounded instead of throwing", () => {
    const w = portalRequestWindow({ ...base, kind: "request", startOn: "" });
    expect(w.end).toEqual({ min: null, max: null });
  });
});

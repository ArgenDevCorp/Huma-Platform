import { describe, expect, it } from "vitest";
import { LCT_RULES } from "../labor-agreements/templates";
import { availableWithPending, exceedsAvailable, requestWarnings } from "./vacation-rules";

const none = new Set<number>();
const base = { rules: LCT_RULES, daysOff: none, minRequestDays: 0, today: "2026-09-01" };

describe("requestWarnings", () => {
  it("accepts a Monday start inside the window with enough notice and 7 days", () => {
    // 2026-11-02 is a Monday.
    expect(
      requestWarnings({
        ...base,
        request: { startOn: "2026-11-02", endOn: "2026-11-08", halfDay: "none" },
      }),
    ).toEqual([]);
  });

  it("warns on a start that is not Monday", () => {
    expect(
      requestWarnings({
        ...base,
        request: { startOn: "2026-11-03", endOn: "2026-11-09", halfDay: "none" },
      }),
    ).toContain("start_not_monday");
  });

  it("warns on a fraction of 6 days and not on 7", () => {
    const six = requestWarnings({
      ...base,
      request: { startOn: "2026-11-02", endOn: "2026-11-07", halfDay: "none" },
    });
    expect(six).toContain("fraction_short");
    const seven = requestWarnings({
      ...base,
      request: { startOn: "2026-11-02", endOn: "2026-11-08", halfDay: "none" },
    });
    expect(seven).not.toContain("fraction_short");
  });

  it("hides the short fraction when the type minimum already blocks it", () => {
    expect(
      requestWarnings({
        ...base,
        minRequestDays: 7,
        request: { startOn: "2026-11-02", endOn: "2026-11-07", halfDay: "none" },
      }),
    ).not.toContain("fraction_short");
  });

  it("warns on less than 30 days of notice", () => {
    expect(
      requestWarnings({
        ...base,
        request: { startOn: "2026-09-14", endOn: "2026-09-20", halfDay: "none" },
      }),
    ).toContain("notice_short");
  });

  it("does not warn on a period that crosses the year inside the window", () => {
    // 2026-12-28 is a Monday.
    expect(
      requestWarnings({
        ...base,
        request: { startOn: "2026-12-28", endOn: "2027-01-10", halfDay: "none" },
      }),
    ).toEqual([]);
  });

  it("warns outside the October-April window", () => {
    expect(
      requestWarnings({
        ...base,
        today: "2026-01-01",
        request: { startOn: "2026-07-06", endOn: "2026-07-19", halfDay: "end" },
      }),
    ).toContain("outside_window");
  });
});

describe("availableWithPending and exceedsAvailable", () => {
  it("takes the pending days out, half days included", () => {
    expect(availableWithPending(14, 3.5)).toBe(10.5);
    expect(availableWithPending(2, 5)).toBe(-3);
  });

  it("refuses more than available unless negative balance is allowed", () => {
    const available = availableWithPending(14, 7);
    expect(exceedsAvailable({ requested: 8, available, allowNegative: false })).toBe(true);
    expect(exceedsAvailable({ requested: 7, available, allowNegative: false })).toBe(false);
    expect(exceedsAvailable({ requested: 8, available, allowNegative: true })).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { toDaySet } from "../holidays/day-set";
import { vacationWarnings } from "./rules";
import { LCT_RULES } from "./templates";

const none = toDaySet([]);

describe("vacationWarnings", () => {
  it("a start that is not a Monday warns", () => {
    expect(
      vacationWarnings({
        rules: LCT_RULES,
        request: { startOn: "2026-12-02", endOn: "2026-12-15" },
        today: "2026-10-01",
        daysOff: none,
      }),
    ).toEqual(["start_not_monday"]);
  });
  it("Monday holiday with a Tuesday start: no warning", () => {
    expect(
      vacationWarnings({
        rules: LCT_RULES,
        request: { startOn: "2026-12-08", endOn: "2026-12-21" },
        today: "2026-10-01",
        daysOff: toDaySet([{ date: "2026-12-07" }]),
      }),
    ).toEqual([]);
  });
  it("notice shorter than 30 days", () => {
    expect(
      vacationWarnings({
        rules: LCT_RULES,
        request: { startOn: "2026-12-14", endOn: "2026-12-27" },
        today: "2026-12-01",
        daysOff: none,
      }),
    ).toEqual(["notice_short"]);
  });
  it("outside the window", () => {
    expect(
      vacationWarnings({
        rules: LCT_RULES,
        request: { startOn: "2027-07-05", endOn: "2027-07-18" },
        today: "2027-01-01",
        daysOff: none,
      }),
    ).toEqual(["outside_window"]);
  });
  it("a fraction shorter than 7 days", () => {
    expect(
      vacationWarnings({
        rules: LCT_RULES,
        request: { startOn: "2026-12-14", endOn: "2026-12-18" },
        today: "2026-10-01",
        daysOff: none,
      }),
    ).toEqual(["fraction_short"]);
  });
  it("start_rule any: no start warning", () => {
    expect(
      vacationWarnings({
        rules: { ...LCT_RULES, startRule: "any" },
        request: { startOn: "2026-12-02", endOn: "2026-12-15" },
        today: "2026-10-01",
        daysOff: none,
      }),
    ).toEqual([]);
  });
});

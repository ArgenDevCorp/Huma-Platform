import { describe, expect, it } from "vitest";
import { needsApprovalConfirmation, needsCoverageConfirmation, summarizeImpact } from "./impact";
import type { CoverageImpact, CoverageImpactDay } from "./types";

const day = (d: string, breach: CoverageImpactDay["breach"] = null): CoverageImpactDay => ({
  day: d,
  scheduled: 10,
  before: 9,
  after: 8,
  pctBefore: 90,
  pctAfter: 80,
  pending: 0,
  nonWorking: null,
  own: "working",
  ruleApplies: true,
  breach,
});

const impact = (
  days: CoverageImpactDay[],
  blackouts: CoverageImpact["blackouts"] = [],
): CoverageImpact => ({
  departmentId: "11111111-1111-4111-8111-111111111111",
  departmentName: "Soporte",
  rule: null,
  days,
  causedDays: days.filter((d) => d.breach === "caused").length,
  worsenedDays: days.filter((d) => d.breach === "worsened").length,
  team: null,
  blackouts,
  blocked: false,
});

describe("summarizeImpact", () => {
  it("groups consecutive days; worsened apart", () => {
    const s = summarizeImpact(
      impact([
        day("2027-01-12", "caused"),
        day("2027-01-13", "caused"),
        day("2027-01-14", "worsened"),
        day("2027-01-16", "caused"),
      ]),
    );
    expect(s.causedRanges).toEqual([
      { from: "2027-01-12", to: "2027-01-13" },
      { from: "2027-01-16", to: "2027-01-16" },
    ]);
    expect(s.worsenedRanges).toEqual([{ from: "2027-01-14", to: "2027-01-14" }]);
  });
});

describe("needsCoverageConfirmation", () => {
  const blackout = {
    id: "b",
    name: "Cierre",
    startOn: "2027-01-12",
    endOn: "2027-01-12",
    mode: "warn" as const,
    blocksThisType: false,
  };
  it("is false for sick leave even with caused days", () => {
    expect(
      needsCoverageConfirmation(impact([day("2027-01-12", "caused")]), {
        countsAgainstBalance: false,
      }),
    ).toBe(false);
  });
  it("is true for vacation with a key date and no caused days", () => {
    expect(
      needsCoverageConfirmation(impact([day("2027-01-12")], [blackout]), {
        countsAgainstBalance: true,
      }),
    ).toBe(true);
  });
  it("is false without anything", () => {
    expect(
      needsCoverageConfirmation(impact([day("2027-01-12")]), { countsAgainstBalance: true }),
    ).toBe(false);
    expect(needsCoverageConfirmation(null, { countsAgainstBalance: true })).toBe(false);
  });
});

describe("needsApprovalConfirmation", () => {
  it("asks with caused or worsened days or a key date", () => {
    expect(needsApprovalConfirmation(impact([day("2027-01-12", "caused")]))).toBe(true);
    expect(needsApprovalConfirmation(impact([day("2027-01-12", "worsened")]))).toBe(true);
    expect(
      needsApprovalConfirmation(
        impact(
          [day("2027-01-12")],
          [
            {
              id: "b",
              name: "Cierre",
              startOn: "2027-01-12",
              endOn: "2027-01-12",
              mode: "warn",
              blocksThisType: false,
            },
          ],
        ),
      ),
    ).toBe(true);
  });
  it("does not ask without breaches nor key dates, or without data", () => {
    expect(needsApprovalConfirmation(impact([day("2027-01-12")]))).toBe(false);
    expect(needsApprovalConfirmation(null)).toBe(false);
  });
});

import { describe, expect, it } from "vitest";
import { COVERAGE_NOTICE_MAX_DAYS, coverageNoticeInput, dayDiff } from "./schemas";

const typeId = "00000000-0000-4000-8000-000000000001";

describe("coverageNoticeInput (B18 security fixes)", () => {
  it("accepts up to 62 days, like the RPC", () => {
    expect(COVERAGE_NOTICE_MAX_DAYS).toBe(62);
    expect(
      coverageNoticeInput.safeParse({ typeId, startOn: "2027-03-01", endOn: "2027-05-01" }).success,
    ).toBe(true);
    expect(dayDiff("2027-03-01", "2027-05-01")).toBe(61);
  });

  it("rejects longer ranges (no year-wide probes)", () => {
    expect(
      coverageNoticeInput.safeParse({ typeId, startOn: "2027-03-01", endOn: "2027-05-02" }).success,
    ).toBe(false);
    expect(
      coverageNoticeInput.safeParse({ typeId, startOn: "2027-01-01", endOn: "2027-12-31" }).success,
    ).toBe(false);
  });

  it("rejects reversed ranges", () => {
    expect(
      coverageNoticeInput.safeParse({ typeId, startOn: "2027-03-02", endOn: "2027-03-01" }).success,
    ).toBe(false);
  });
});

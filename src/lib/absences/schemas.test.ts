import { describe, expect, it } from "vitest";
import { previewAbsenceInput } from "./schemas";

const base = {
  employeeId: "50000000-0000-0000-0000-0000000000a1",
  startOn: "2026-11-30",
  endOn: "2026-12-11",
};

describe("previewAbsenceInput", () => {
  it("accepts a normal range", () => {
    expect(previewAbsenceInput.safeParse(base).success).toBe(true);
  });

  it("rejects years outside 2000–2100 (the ledger would run thousands of periods)", () => {
    for (const [startOn, endOn] of [
      ["9999-01-01", "9999-12-31"],
      ["0000-01-01", "0000-01-02"],
      ["1999-12-31", "2000-01-05"],
      ["2100-12-31", "2101-01-02"],
    ]) {
      expect(previewAbsenceInput.safeParse({ ...base, startOn, endOn }).success).toBe(false);
    }
  });

  it("rejects ranges longer than 366 days and reversed ranges", () => {
    expect(
      previewAbsenceInput.safeParse({ ...base, startOn: "2026-01-01", endOn: "2027-01-03" })
        .success,
    ).toBe(false);
    expect(
      previewAbsenceInput.safeParse({ ...base, startOn: "2026-12-11", endOn: "2026-11-30" })
        .success,
    ).toBe(false);
  });
});

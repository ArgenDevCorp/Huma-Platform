import { describe, expect, it } from "vitest";
import { addMonths } from "./iso-date";

describe("addMonths", () => {
  it("clamps to the month end", () => {
    expect(addMonths("2027-03-31", -1)).toBe("2027-02-28");
    expect(addMonths("2028-02-29", -12)).toBe("2027-02-28");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
    expect(addMonths("2026-12-04", -12)).toBe("2025-12-04");
  });
});

import { describe, expect, it } from "vitest";
import {
  addMonths,
  derivedMilestones,
  isLegacyJobEvent,
  probationEnd,
  sortTimeline,
} from "./merge";
import type { TimelineItem } from "./types";

function item(id: string, on: string, at: string | null = null): TimelineItem {
  return {
    id,
    kind: "probation_end",
    on,
    at,
    actorName: null,
    actor: null,
    upcoming: false,
    data: { kind: "probation_end" },
  };
}

describe("sortTimeline", () => {
  it("upcoming first, then effective date desc, then load time desc", () => {
    const out = sortTimeline(
      [
        item("a", "2024-01-01", "2024-01-01T10:00:00Z"),
        item("b", "2024-01-01", "2024-01-02T10:00:00Z"),
        item("c", "2026-12-31"),
        item("d", "2025-01-01"),
      ],
      "2026-01-01",
    );
    expect(out.map((i) => i.id)).toEqual(["c", "d", "b", "a"]);
    expect(out[0].upcoming).toBe(true);
    expect(out[1].upcoming).toBe(false);
  });
});

describe("isLegacyJobEvent (decision 18)", () => {
  it("only events before the baseline are legacy", () => {
    expect(isLegacyJobEvent("2026-01-01T00:00:00Z", "2026-06-01T00:00:00Z")).toBe(true);
    expect(isLegacyJobEvent("2026-07-01T00:00:00Z", "2026-06-01T00:00:00Z")).toBe(false);
    expect(isLegacyJobEvent("2026-07-01T00:00:00Z", null)).toBe(true);
  });
});

describe("derived milestones", () => {
  const e = {
    id: "e1",
    hireDate: "2024-02-29",
    exitDate: null,
    probationEndOn: null,
    probationMonths: 6,
    contractType: "employee",
  };
  it("probation end follows the leader_milestone_on rule", () => {
    expect(probationEnd(e)).toBe("2024-08-29");
    expect(probationEnd({ ...e, probationEndOn: "2024-05-01" })).toBe("2024-05-01");
    expect(probationEnd({ ...e, probationMonths: 0 })).toBeNull();
    expect(probationEnd({ ...e, contractType: "contractor" })).toBeNull();
    expect(probationEnd({ ...e, contractType: null })).toBe("2024-08-29");
  });
  it("adds months clamped to the month end", () => {
    expect(addMonths("2024-01-31", 1)).toBe("2024-02-29");
    expect(addMonths("2024-11-30", 3)).toBe("2025-02-28");
  });
  it("anniversaries up to today with the Feb 29 rule", () => {
    const items = derivedMilestones(e, "2026-03-01");
    const anniversaries = items.filter((i) => i.kind === "work_anniversary").map((i) => i.on);
    expect(anniversaries).toEqual(["2025-02-28", "2026-02-28"]);
    expect(items.some((i) => i.kind === "probation_end")).toBe(true);
  });
  it("nothing in the future", () => {
    expect(derivedMilestones(e, "2024-03-01")).toEqual([]);
  });
});

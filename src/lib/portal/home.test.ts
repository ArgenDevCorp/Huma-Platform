import { describe, expect, it } from "vitest";
import type { MyRequest } from "@/lib/absence-requests/types";
import {
  actionItems,
  dayPart,
  dayInYear,
  daysBetween,
  initials,
  longDate,
  orgHour,
  orgDay,
  orgInitials,
  returnDay,
  shortDay,
  tenure,
} from "./home";
import type { PortalOnboardingTask } from "./tasks";

const task = (
  title: string,
  due: string | null,
  hireDate = "2026-12-20",
): PortalOnboardingTask => ({
  employeeId: "e1",
  hireName: "Ana",
  hireDate,
  stepId: title.length,
  title,
  due,
  phase: "first_day",
  via: "person",
  area: null,
});

const req = (id: string, status: MyRequest["status"], submittedAt: string) =>
  ({ id, status, submittedAt }) as MyRequest;

describe("portal home helpers", () => {
  it("greets by the org's local hour", () => {
    const noonUtc = new Date("2026-12-11T15:00:00Z");
    expect(orgHour("America/Argentina/Buenos_Aires", noonUtc)).toBe(12);
    expect(orgHour("UTC", new Date("2026-12-11T00:30:00Z"))).toBe(0);
    expect(dayPart(6)).toBe("morning");
    expect(dayPart(12)).toBe("afternoon");
    expect(dayPart(19)).toBe("afternoon");
    expect(dayPart(20)).toBe("evening");
    expect(dayPart(3)).toBe("evening");
  });

  it("formats the long date in both languages", () => {
    expect(longDate("2026-12-10", "es")).toMatch(/jueves.*10.*diciembre/);
    expect(longDate("2026-12-10", "en")).toMatch(/Thursday.*December 10/);
    expect(longDate("bad", "es")).toBe("bad");
  });

  it("counts days and tenure", () => {
    expect(daysBetween("2026-12-01", "2026-12-11")).toBe(10);
    expect(daysBetween("2026-12-11", "2026-12-01")).toBe(-10);
    expect(tenure("2023-01-08", "2026-12-11")).toEqual({ years: 3, months: 11 });
    expect(tenure("2026-12-12", "2026-12-11")).toBeNull();
    expect(tenure("2026-11-12", "2026-12-11")).toEqual({ years: 0, months: 0 });
  });

  it("builds initials", () => {
    expect(initials("ignacio", "Morales")).toBe("IM");
    expect(initials("", "")).toBe("?");
    expect(orgInitials("Acme Demo SA")).toBe("AD");
  });

  it("orders the actions: approvals, tasks by due date, then my pending requests", () => {
    const items = actionItems(
      {
        pendingApprovals: 2,
        tasks: [
          task("sin fecha", null),
          task("después", "2026-12-20"),
          task("vencida", "2026-12-01"),
        ],
        requests: [
          req("r2", "pending", "2026-12-09T10:00:00Z"),
          req("r1", "pending", "2026-12-01T10:00:00Z"),
          req("r3", "approved", "2026-11-01T10:00:00Z"),
        ],
      },
      "2026-12-11",
    );
    expect(items.map((i) => i.kind)).toEqual([
      "approvals",
      "task",
      "task",
      "task",
      "request",
      "request",
    ]);
    expect(items[1]).toMatchObject({ kind: "task", days: -10 });
    expect(items[3]).toMatchObject({ kind: "task", days: null });
    expect(items[4]).toMatchObject({ kind: "request", days: 10 });
    expect(actionItems({ pendingApprovals: 0, tasks: [], requests: [] }, "2026-12-11")).toEqual([]);
  });
});

describe("orgDay / returnDay / dayInYear", () => {
  it("keeps a late-evening Argentine timestamp on its local day", () => {
    expect(orgDay("2026-12-11T01:30:00Z", "America/Argentina/Buenos_Aires")).toBe("2026-12-10");
    expect(orgDay("2026-12-11T13:00:00Z", "America/Argentina/Buenos_Aires")).toBe("2026-12-11");
  });

  it("counts request age by the org's day", () => {
    const [item] = actionItems(
      {
        pendingApprovals: 0,
        tasks: [],
        requests: [
          {
            id: "r",
            typeId: "t",
            status: "pending",
            startOn: "2026-12-20",
            endOn: "2026-12-20",
            submittedAt: "2026-12-11T01:30:00Z",
          } as never,
        ],
      },
      "2026-12-11",
      "America/Argentina/Buenos_Aires",
    );
    expect(item).toMatchObject({ kind: "request", days: 1 });
  });

  it("returns on the next working day", () => {
    expect(returnDay("2026-12-14")).toBe("2026-12-15"); // Monday → Tuesday
    expect(returnDay("2026-12-11")).toBe("2026-12-14"); // Friday → Monday
    expect(returnDay("2026-12-24", new Set(["2026-12-25"]))).toBe("2026-12-28");
  });

  it("omits the year only in the current year", () => {
    expect(dayInYear("2026-12-25", "es", 2026)).toBe(shortDay("2026-12-25", "es"));
    expect(dayInYear("2027-01-04", "es", 2026)).toMatch(/2027/);
  });
});

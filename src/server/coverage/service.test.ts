import { describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));
vi.mock("../auth/clients", () => ({ createUserClient: vi.fn() }));
vi.mock("../request-ip", () => ({ clientIp: () => null }));

const { parseGridPayload, parseImpactPayload } = await import("./service");
const { PeopleError } = await import("../people/context");

const G = "11111111-1111-4111-8111-111111111111";
const tuple = [10, 10, 0, 0, 1, 0, 9, 90, null, true, false];

function payload(groups: number, days: number) {
  return {
    from: "2027-03-01",
    to: new Date(Date.UTC(2027, 2, days)).toISOString().slice(0, 10),
    kind: "department",
    tooLarge: false,
    cellCount: groups * days,
    groups: Array.from({ length: groups }, (_, i) => ({
      id: `${String(i).padStart(8, "0")}-1111-4111-8111-111111111111`,
      name: `Area ${i}`,
      ruleId: null,
      cells: Array.from({ length: days }, () => tuple),
    })),
  };
}

describe("parseGridPayload", () => {
  it("accepts a compact payload", () => {
    expect(parseGridPayload(payload(2, 31)).groups).toHaveLength(2);
  });
  it("accepts tooLarge with empty groups", () => {
    const out = parseGridPayload({
      from: "2027-03-01",
      to: "2027-04-30",
      kind: "manager",
      tooLarge: true,
      cellCount: 15500,
      groups: [],
    });
    expect(out.tooLarge).toBe(true);
  });
  it("rejects a wrong structure", () => {
    const noGroups: Record<string, unknown> = payload(1, 2);
    delete noGroups.groups;
    expect(() => parseGridPayload(noGroups)).toThrow(PeopleError);
    const bad = payload(1, 3);
    bad.groups[0].cells.pop();
    expect(() => parseGridPayload(bad)).toThrow(PeopleError);
  });
  it("measures parse + validate + stringify of the maximum payload (6,000 cells)", () => {
    const text = JSON.stringify(payload(194, 31));
    const t0 = performance.now();
    const out = parseGridPayload(JSON.parse(text));
    JSON.stringify(out);
    const ms = performance.now() - t0;
    console.info(
      `coverage: 6,000-cell payload parse+validate+stringify ${ms.toFixed(1)} ms (${text.length} bytes)`,
    );
    expect(out.groups).toHaveLength(194);
  });
});

describe("parseImpactPayload", () => {
  it("rejects an invalid impact", () => {
    expect(() => parseImpactPayload({ departmentId: G, days: "x" })).toThrow(PeopleError);
  });
  it("accepts a valid impact", () => {
    const impact = parseImpactPayload({
      departmentId: G,
      departmentName: "Soporte",
      rule: {
        minAvailablePct: 90,
        minAvailableCount: null,
        weekdays: [1, 2, 3, 4, 5],
        enabled: true,
      },
      days: [
        {
          day: "2027-03-02",
          scheduled: 10,
          before: 9,
          after: 8,
          pctBefore: 90,
          pctAfter: 80,
          pending: 0,
          nonWorking: null,
          own: "working",
          ruleApplies: true,
          breach: "caused",
        },
      ],
      causedDays: 1,
      worsenedDays: 0,
      team: null,
      blackouts: [],
      blocked: false,
    });
    expect(impact.causedDays).toBe(1);
  });
});

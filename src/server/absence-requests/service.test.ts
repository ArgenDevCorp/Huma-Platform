import { beforeEach, describe, expect, it, vi } from "vitest";

const notify = vi.fn(async () => undefined);
vi.mock("./job", () => ({ notifyAssignmentSafe: notify }));

const { submitRequest } = await import("./service");

const ORG = "10000000-0000-0000-0000-000000000001";
const EMP = "50000000-0000-0000-0000-0000000000e1";
const VAC = "60000000-0000-0000-0000-000000000001";

function ctx(opts: { allowNegative?: boolean; adjustment?: number }) {
  const calls: [string, Record<string, unknown>][] = [];
  const rpc = vi.fn(async (fn: string, args: Record<string, unknown>) => {
    calls.push([fn, args]);
    if (fn === "portal_absence_overview") {
      return {
        data: {
          today: "2027-03-01",
          settings: { enabled: true, allowNegativeBalance: opts.allowNegative === true },
          employee: { id: EMP, stage: "active", hireDate: "2020-01-01" },
          types: [
            {
              id: VAC,
              key: "vacation",
              name: "Vacaciones",
              selfService: "request",
              countsAgainstBalance: true,
              minRequestDays: 0,
            },
          ],
          requests: [],
          upcoming: [],
        },
        error: null,
      };
    }
    if (fn === "vacation_balance_inputs") {
      return {
        data: {
          employeeId: EMP,
          hireDate: "2027-01-01",
          ledgerStartYear: 2027,
          agreements: [],
          defaults: [],
          assignments: [],
          daysOff: [],
          catalogYears: [2027, 2028],
          absences: [],
          adjustments: opts.adjustment
            ? [{ year: 2027, days: opts.adjustment, kind: "opening" }]
            : [],
          pending: [],
        },
        error: null,
      };
    }
    if (fn === "submit_absence_request") {
      return {
        data: { requestId: "r1", assignmentId: "a1", kind: "request", status: "pending" },
        error: null,
      };
    }
    return { data: null, error: null };
  });
  return {
    calls,
    c: {
      db: { rpc } as never,
      orgId: ORG,
      employeeId: EMP,
      userId: "u1",
      timezone: "America/Argentina/Buenos_Aires",
      ip: "203.0.113.9",
    },
  };
}

const body = (endOn: string) => ({
  typeId: VAC,
  startOn: "2027-11-01",
  endOn,
  halfDay: "none" as const,
});

describe("submitRequest", () => {
  beforeEach(() => notify.mockClear());

  it("notifies the new assignment through the admin path with its id only", async () => {
    const { c, calls } = ctx({ adjustment: 30 });
    await submitRequest(c, body("2027-11-07"));
    expect(notify).toHaveBeenCalledWith("a1", "203.0.113.9");
    const submit = calls.find(([fn]) => fn === "submit_absence_request");
    expect(submit?.[1].p_request).not.toHaveProperty("employeeId");
    expect(calls.map(([fn]) => fn)).not.toContain("absence_assignment_notify");
  });

  it("refuses above the available days unless negative balance is allowed", async () => {
    // Hired in 2027: a proportional entitlement far below 60 days.
    const a = ctx({});
    await expect(submitRequest(a.c, body("2027-12-30"))).rejects.toThrow("over_balance");
    expect(a.calls.map(([fn]) => fn)).not.toContain("submit_absence_request");
    const b = ctx({ allowNegative: true });
    await expect(submitRequest(b.c, body("2027-12-30"))).resolves.toMatchObject({
      requestId: "r1",
    });
  });
});

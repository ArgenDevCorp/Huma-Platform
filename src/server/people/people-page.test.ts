import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));
const writeAudit = vi.fn(async (_entry: unknown) => {});
// Data-exposing reads use the fail-closed variant; both land in the same spy.
vi.mock("../auth/audit", () => ({
  writeAudit: (entry: unknown) => writeAudit(entry),
  writeAuditOrFail: (entry: unknown) => writeAudit(entry),
}));
const getOrgKeyring = vi.fn(async () => null);
vi.mock("../crypto/org-keys", () => ({
  getOrgKeyring: () => getOrgKeyring(),
  encryptionStatus: vi.fn(),
}));
vi.mock("../supabase", () => ({ createAdminClient: vi.fn(() => ({})) }));

import { APP_MODULES, type AppModule, type ModuleAccess } from "@/lib/people/types";
import type { PeopleContext } from "./context";
import {
  exportPeople,
  getEmployeeDetail,
  getEmployeeOverview,
  listPeoplePage,
  listRoster,
} from "./service";

function accessOf(partial: Partial<Record<AppModule, "view" | "edit">>): ModuleAccess {
  const base = Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess;
  return { ...base, ...partial };
}

const RAW = {
  id: "11111111-1111-4111-8111-111111111111",
  file_number: 7,
  first_name: "Ana",
  last_name: "Gómez",
  full_name: "Ana Gómez",
  department_id: "d1",
  department_name: "RRHH",
  modality: "remote",
  hire_date: "2024-03-01",
  exit_date: "2026-01-10",
  stage: "offboarded",
  personal_email: "ana@personal.test",
  exit_type: "voluntary",
  exit_reason: "Mudanza",
  rehire_eligible: true,
  exit_status: "completed",
};

type Call = { table: string; ops: [string, unknown[]][] };
const CHAIN = [
  "select",
  "eq",
  "neq",
  "in",
  "not",
  "ilike",
  "gte",
  "lte",
  "order",
  "range",
  "limit",
  "returns",
];

/** Chainable PostgREST stand-in that records every call per table. */
function fakeDb(data: Record<string, unknown[]>) {
  const calls: Call[] = [];
  const db = {
    from(table: string) {
      const call: Call = { table, ops: [] };
      calls.push(call);
      const rows = data[table] ?? [];
      const builder: Record<string, unknown> = {};
      for (const op of CHAIN) {
        builder[op] = (...args: unknown[]) => {
          call.ops.push([op, args]);
          return builder;
        };
      }
      builder.maybeSingle = async () => ({ data: rows[0] ?? null, error: null });
      builder.then = (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
        Promise.resolve({ data: rows, error: null, count: rows.length }).then(ok, ko);
      return builder;
    },
  };
  return { db, calls };
}

function ctxFor(access: ModuleAccess, data: Record<string, unknown[]>) {
  const { db, calls } = fakeDb(data);
  const ctx = {
    db,
    userId: "u1",
    orgId: "org-a",
    role: "member",
    timezone: "America/Argentina/Buenos_Aires",
    ip: null,
    access,
  } as unknown as PeopleContext;
  return { ctx, calls };
}

const tables = (calls: Call[]) => calls.map((c) => c.table);
const pageInput = (over: object = {}) =>
  ({
    view: "all",
    q: "",
    filters: {},
    sort: { key: "name", asc: true },
    page: 1,
    pageSize: 25,
    ...over,
  }) as never;

beforeEach(() => {
  writeAudit.mockReset();
  writeAudit.mockImplementation(async () => {});
  getOrgKeyring.mockClear();
});

describe("getEmployeeOverview", () => {
  it("never reads sensitive data, keys or audit, and filters by the active org", async () => {
    const { ctx, calls } = ctxFor(accessOf({ records: "edit" }), {
      employee_roster: [RAW],
      employee_personal: [{ phone: "1" }],
    });
    const out = await getEmployeeOverview(ctx, RAW.id);
    expect(tables(calls)).not.toContain("employee_sensitive");
    expect(getOrgKeyring).not.toHaveBeenCalled();
    expect(writeAudit).not.toHaveBeenCalled();
    const roster = calls.find((c) => c.table === "employee_roster");
    expect(roster?.ops).toContainEqual(["eq", ["organization_id", "org-a"]]);
    expect(out.personal?.phone).toBe("1");
    expect(out.canEditSensitive).toBe(true);
  });

  it("returns personal = null with payroll:view only, without querying it", async () => {
    const { ctx, calls } = ctxFor(accessOf({ payroll: "view" }), {
      employee_roster: [RAW],
      employee_personal: [{ phone: "1" }],
    });
    const out = await getEmployeeOverview(ctx, RAW.id);
    expect(out.personal).toBeNull();
    expect(tables(calls)).not.toContain("employee_personal");
    expect(out.employee.exitReason).toBe("Mudanza");
  });

  it("answers not_found without a row", async () => {
    const { ctx } = ctxFor(accessOf({ payroll: "view" }), { employee_roster: [] });
    await expect(getEmployeeOverview(ctx, RAW.id)).rejects.toThrow("not_found");
  });

  it("redacts exit details for records:view only", async () => {
    const { ctx } = ctxFor(accessOf({ records: "view" }), { employee_roster: [RAW] });
    const out = await getEmployeeOverview(ctx, RAW.id);
    expect(out.employee.exitReason).toBeNull();
    expect(out.employee.exitType).toBeNull();
    expect(out.employee.exitDate).toBe("2026-01-10");
  });
});

describe("getEmployeeDetail", () => {
  it("returns personal = null with payroll:view only and no events", async () => {
    const { ctx, calls } = ctxFor(accessOf({ payroll: "view" }), {
      employee_roster: [RAW],
      employee_personal: [{ phone: "1" }],
    });
    const out = await getEmployeeDetail(ctx, RAW.id);
    expect(out.personal).toBeNull();
    expect(out).not.toHaveProperty("events");
    expect(tables(calls)).not.toContain("employment_lifecycle_events");
    expect(tables(calls)).not.toContain("employee_personal");
  });
});

describe("listRoster", () => {
  it("redacts exit details without exitDetails", async () => {
    const { ctx } = ctxFor(accessOf({ records: "view" }), { employee_roster: [RAW] });
    const out = await listRoster(ctx);
    expect(out.rows[0].exitReason).toBeNull();
    expect(out.rows[0].rehireEligible).toBeNull();
  });
});

describe("listPeoplePage", () => {
  it("rejects hidden exit filters before reading", async () => {
    const { ctx, calls } = ctxFor(accessOf({ records: "view" }), { employee_roster: [RAW] });
    await expect(
      listPeoplePage(ctx, pageInput({ view: "exits", filters: { reason: "Mudanza" } })),
    ).rejects.toThrow("forbidden");
    expect(calls).toHaveLength(0);
  });

  it("view all has no lifecycle filter and joinedYear is a hire_date range", async () => {
    const { ctx, calls } = ctxFor(accessOf({ payroll: "view" }), { employee_roster: [RAW] });
    const out = await listPeoplePage(ctx, pageInput({ filters: { joinedYear: 2024 } }));
    const ops = calls[0].ops;
    expect(ops.some(([, a]) => a[0] === "lifecycle" || a[0] === "exit_date")).toBe(false);
    expect(ops).toContainEqual(["gte", ["hire_date", "2024-01-01"]]);
    expect(ops).toContainEqual(["lte", ["hire_date", "2024-12-31"]]);
    expect(out.rows[0].exitReason).toBe("Mudanza");
  });

  it("redacts rows for records:view", async () => {
    const { ctx } = ctxFor(accessOf({ records: "view" }), { employee_roster: [RAW] });
    const out = await listPeoplePage(ctx, pageInput());
    expect(out.rows[0].exitType).toBeNull();
  });
});

describe("exportPeople", () => {
  it("audits people.exported without personal data", async () => {
    const { ctx } = ctxFor(accessOf({ payroll: "view" }), { employee_roster: [RAW] });
    await exportPeople(ctx, {
      view: "exits",
      q: "ana",
      filters: { departmentName: "RRHH" },
      sort: { key: "name", asc: true },
    } as never);
    expect(writeAudit).toHaveBeenCalledTimes(1);
    const entry = writeAudit.mock.calls[0][0] as { action: string; metadata: object };
    expect(entry.action).toBe("people.exported");
    expect(entry.metadata).toEqual({
      view: "exits",
      rows: 1,
      search: true,
      sort: "name",
      filters: ["departmentName"],
    });
    const text = JSON.stringify(entry).toLowerCase();
    expect(text).not.toContain("ana");
    expect(text).not.toContain("rrhh");
  });

  it("returns no rows when the audit entry cannot be written (fail closed)", async () => {
    writeAudit.mockImplementation(async () => {
      throw new Error("audit: insert failed");
    });
    const { ctx } = ctxFor(accessOf({ payroll: "view" }), { employee_roster: [RAW] });
    await expect(
      exportPeople(ctx, {
        view: "all",
        q: "",
        filters: {},
        sort: { key: "name", asc: true },
      } as never),
    ).rejects.toThrow("failed");
  });
});

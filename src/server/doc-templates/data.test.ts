import { describe, expect, it, vi } from "vitest";
import type { PeopleContext } from "../people/context";
import {
  ORG_COLUMNS,
  PERSONAL_COLUMNS,
  ROSTER_COLUMNS,
  SENSITIVE_COLUMNS,
  loadEmployees,
  type DataDeps,
} from "./data";

const FORBIDDEN = [
  "bank_",
  "tax_id",
  "emergency_contacts",
  "gender",
  "exit_type",
  "exit_reason",
  "rehire_eligible",
  "has_children",
  "children_count",
];

function fakeCtx(rows: Record<string, Record<string, unknown>[]>) {
  const selects: { table: string; cols: string }[] = [];
  const from = (table: string) => {
    const b: Record<string, unknown> = {};
    b.select = (cols: string) => {
      selects.push({ table, cols });
      return b;
    };
    for (const m of ["eq", "in", "returns"]) b[m] = () => b;
    b.then = (res: (v: unknown) => unknown) =>
      Promise.resolve({ data: rows[table] ?? [], error: null }).then(res);
    return b;
  };
  const ctx = { db: { from }, orgId: "o1" } as unknown as PeopleContext;
  return { ctx, selects };
}

const EMP = {
  id: "e1",
  first_name: "Ana",
  last_name: "G",
  full_name: "Ana G",
  stage: "active",
  work_email: "a@x.com",
};

describe("doc-templates data", () => {
  it("never selects excluded columns", () => {
    for (const cols of [ROSTER_COLUMNS, PERSONAL_COLUMNS, SENSITIVE_COLUMNS]) {
      for (const bad of FORBIDDEN) expect(cols).not.toContain(bad);
    }
    // The company tax id (CUIT) is company data, not the employee's.
    expect(ORG_COLUMNS).not.toContain("logo_url");
  });

  it("without uses_sensitive: no employee_sensitive query and no keyring", async () => {
    const { ctx, selects } = fakeCtx({ employee_roster: [EMP] });
    const deps: DataDeps = { openRow: vi.fn(), keyring: vi.fn() };
    const out = await loadEmployees(ctx, ["e1"], { personal: false, sensitive: "none" }, deps);
    expect(out.get("e1")?.data.firstName).toBe("Ana");
    expect(selects.map((s) => s.table)).toEqual(["employee_roster"]);
    expect(deps.keyring).not.toHaveBeenCalled();
    expect(deps.openRow).not.toHaveBeenCalled();
  });

  it("precheck (presence) never decrypts nor loads keys", async () => {
    const { ctx } = fakeCtx({
      employee_roster: [EMP],
      employee_sensitive: [
        { employee_id: "e1", document_type: "dni", document_number: { v: 1 }, cuil: null },
      ],
    });
    const deps: DataDeps = { openRow: vi.fn(), keyring: vi.fn() };
    const out = await loadEmployees(ctx, ["e1"], { personal: false, sensitive: "presence" }, deps);
    expect(out.get("e1")?.data.documentNumber).toBe("0");
    expect(out.get("e1")?.data.cuil).toBeNull();
    expect(out.get("e1")?.decrypted).toBe(false);
    expect(deps.openRow).not.toHaveBeenCalled();
    expect(deps.keyring).not.toHaveBeenCalled();
  });

  it("decrypt loads keys only when RLS returned a sensitive row", async () => {
    const { ctx } = fakeCtx({ employee_roster: [EMP], employee_sensitive: [] });
    const deps: DataDeps = { openRow: vi.fn(), keyring: vi.fn() };
    await loadEmployees(ctx, ["e1"], { personal: false, sensitive: "decrypt" }, deps);
    expect(deps.keyring).not.toHaveBeenCalled();
  });

  it("decrypt errors are reported per employee", async () => {
    const { ctx } = fakeCtx({
      employee_roster: [EMP],
      employee_sensitive: [
        { employee_id: "e1", document_type: "dni", document_number: "x", cuil: "y" },
      ],
    });
    const deps: DataDeps = {
      keyring: vi.fn(async () => null),
      openRow: vi.fn(async () => ({
        values: {
          documentNumber: "1",
          cuil: null,
          taxId: null,
          bankAccount: null,
          bankAlias: null,
          emergencyContacts: null,
        },
        errors: ["cuil"],
      })),
    };
    const out = await loadEmployees(ctx, ["e1"], { personal: true, sensitive: "decrypt" }, deps);
    expect(out.get("e1")?.decryptErrors).toEqual(["cuil"]);
    // The row was opened: generation owes an audit event (decision 11).
    expect(out.get("e1")?.decrypted).toBe(true);
  });
});

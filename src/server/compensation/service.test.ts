import { beforeEach, describe, expect, it, vi } from "vitest";
import { sealAmount } from "../crypto/compensation";
import { keyAad, masterWrappersFrom } from "../crypto/keys";
import { keyringFromRows, type OrgKeyring, type OrgKeyRow } from "../crypto/org-keys";
import type { PeopleContext } from "../people/context";

const admin = { rpc: vi.fn() };
const keyring = vi.fn();
vi.mock("../supabase", () => ({ createAdminClient: () => admin }));
vi.mock("../crypto/org-keys", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../crypto/org-keys")>()),
  getOrgKeyring: (...args: unknown[]) => keyring(...args),
}));
vi.mock("../auth/audit", () => ({ writeAudit: vi.fn() }));

const { listCompensations, recordCompensation } = await import("./service");

const ORG = "10000000-0000-4000-8000-000000000001";
const EMP = "50000000-0000-4000-8000-000000000001";
const USER = "00000000-0000-4000-8000-0000000000a3";
const KEK = Buffer.from(new Uint8Array(32).fill(3)).toString("base64");

async function ring(): Promise<OrgKeyring> {
  const wrappers = await masterWrappersFrom({ key: KEK });
  const rows: OrgKeyRow[] = [];
  for (const purpose of ["data", "index"] as const) {
    rows.push({
      purpose,
      version: 1,
      kek_id: "k1",
      wrapped_key: await wrappers.current.wrap(
        new Uint8Array(32).fill(purpose === "data" ? 5 : 7),
        keyAad(ORG, purpose, 1),
      ),
      status: "active",
    });
  }
  return (await keyringFromRows(wrappers, ORG, rows))!;
}

/** Chainable stand-in for the user's client: every builder call returns itself. */
function userDb(tables: Record<string, unknown>, rpc = vi.fn()) {
  return {
    rpc,
    from(table: string) {
      const result = { data: tables[table] ?? null, error: null };
      const builder: Record<string, unknown> = {};
      for (const m of ["select", "eq", "order", "limit"]) builder[m] = () => builder;
      builder.maybeSingle = async () => result;
      builder.returns = async () => result;
      return builder;
    },
  };
}

function ctx(db: unknown): PeopleContext {
  return {
    db: db as PeopleContext["db"],
    userId: USER,
    orgId: ORG,
    role: "member",
    timezone: "America/Argentina/Buenos_Aires",
    ip: "198.51.100.7",
    access: {} as PeopleContext["access"],
  };
}

const row = (id: string, amount: string, voided: boolean) => ({
  id,
  effective_from: "2026-01-01",
  amount,
  currency: "ARS",
  period: "monthly",
  reason: "raise",
  recorded_by: USER,
  recorded_at: "2026-01-01T12:00:00Z",
  voided_at: voided ? "2026-01-02T12:00:00Z" : null,
});

beforeEach(() => {
  admin.rpc.mockReset();
  keyring.mockReset();
});

describe("listCompensations", () => {
  it("never decrypts voided rows, so voiding an unreadable row gives the panel back", async () => {
    const r = await ring();
    keyring.mockResolvedValue(r);
    const good = "60000000-0000-4000-8000-000000000001";
    const junk = "60000000-0000-4000-8000-000000000002";
    const db = userDb({
      employees: { hire_date: "2020-01-01", exit_date: null },
      employee_compensations: [
        row(junk, "v1.1.AAAAAAAAAAAAAAAA.ZZZZZZZZZZZZZZZZZZZZZZ", true),
        row(good, await sealAmount(r, ORG, good, "1500000"), false),
      ],
    });
    const out = await listCompensations(ctx(db), EMP);
    expect(out.rows.map((c) => [c.id, c.amount])).toEqual([[good, "1500000.00"]]);
  });

  it("a live unreadable row still fails closed (amounts are never guessed)", async () => {
    keyring.mockResolvedValue(await ring());
    const db = userDb({
      employees: { hire_date: "2020-01-01", exit_date: null },
      employee_compensations: [
        row(
          "60000000-0000-4000-8000-000000000003",
          "v1.1.AAAAAAAAAAAAAAAA.ZZZZZZZZZZZZZZZZZZZZZZ",
          false,
        ),
      ],
    });
    await expect(listCompensations(ctx(db), EMP)).rejects.toThrow("encryption_unavailable");
  });
});

describe("recordCompensation", () => {
  const entry = {
    effectiveOn: "2026-02-01",
    amount: "1500000",
    currency: "ARS",
    period: "monthly" as const,
    reason: "raise" as const,
  };

  it("passes the user's gate, then inserts with service_role and an explicit actor", async () => {
    keyring.mockResolvedValue(await ring());
    const gate = vi.fn().mockResolvedValue({ data: null, error: null });
    admin.rpc.mockResolvedValue({ data: null, error: null });
    const { id } = await recordCompensation(ctx(userDb({}, gate)), EMP, entry);
    expect(gate).toHaveBeenCalledWith("authorize_compensation_write", { p_org: ORG });
    expect(gate).toHaveBeenCalledTimes(1);
    expect(admin.rpc).toHaveBeenCalledTimes(1);
    const [fn, args] = admin.rpc.mock.calls[0];
    expect(fn).toBe("record_compensation");
    expect(args).toMatchObject({ p_org: ORG, p_employee: EMP, p_id: id, p_actor: USER });
    expect(args.p_entry.amount).toMatch(/^v1\.1\./);
  });

  it("stops at the gate without sealing or inserting", async () => {
    const gate = vi
      .fn()
      .mockResolvedValue({ data: null, error: { code: "42501", message: "forbidden" } });
    await expect(recordCompensation(ctx(userDb({}, gate)), EMP, entry)).rejects.toThrow(
      "forbidden",
    );
    expect(keyring).not.toHaveBeenCalled();
    expect(admin.rpc).not.toHaveBeenCalled();
  });
});

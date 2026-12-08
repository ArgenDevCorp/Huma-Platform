import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@tanstack/react-start/server", () => ({ setResponseStatus: vi.fn() }));
const writeAudit = vi.fn(async (_entry: unknown) => {});
const writeAuditOrFail = vi.fn(async (_entry: unknown) => {});
vi.mock("../auth/audit", () => ({
  writeAudit: (entry: unknown) => writeAudit(entry),
  writeAuditOrFail: (entry: unknown) => writeAuditOrFail(entry),
}));
const getOrgKeyring = vi.fn(async (): Promise<unknown> => ({ organizationId: "org-a" }));
vi.mock("../crypto/org-keys", () => ({
  getOrgKeyring: () => getOrgKeyring(),
  encryptionStatus: vi.fn(),
}));
vi.mock("../supabase", () => ({ createAdminClient: vi.fn(() => ({})) }));
// Fake envelopes: strings starting with "env:"; opening drops the prefix.
const openDraft = vi.fn(async (_org: string, _id: string, payload: Record<string, unknown>) => {
  const out: Record<string, unknown> = { ...payload };
  for (const [k, v] of Object.entries(out)) {
    if (typeof v === "string" && v.startsWith("env:")) {
      out[k] = k === "emergency" ? JSON.parse(v.slice(4)) : v.slice(4);
    }
  }
  return out;
});
vi.mock("../crypto/sensitive", async (importOriginal) => {
  const real = await importOriginal<typeof import("../crypto/sensitive")>();
  return {
    ...real,
    draftHasEnvelopes: (p: Record<string, unknown>) =>
      real.ENCRYPTED_DRAFT_KEYS.some(
        (k) => typeof p[k] === "string" && String(p[k]).startsWith("env:"),
      ),
    openDraft: (org: string, id: string, payload: Record<string, unknown>) =>
      openDraft(org, id, payload),
    keyLookup: vi.fn(() => vi.fn()),
  };
});

import { EncryptionUnavailableError } from "../crypto/errors";
import { APP_MODULES, type AppModule, type ModuleAccess } from "@/lib/people/types";
import type { PeopleContext } from "./context";
import { getDraft, listDrafts } from "./service";

function accessOf(partial: Partial<Record<AppModule, "view" | "edit">>): ModuleAccess {
  const base = Object.fromEntries(APP_MODULES.map((m) => [m, "none"])) as ModuleAccess;
  return { ...base, ...partial };
}

const DRAFT_ID = "22222222-2222-4222-8222-222222222222";
const STORED = {
  id: DRAFT_ID,
  created_at: "2026-12-01T00:00:00Z",
  updated_at: "2026-12-02T00:00:00Z",
  payload: {
    firstName: "Ana",
    lastName: "Gómez",
    role: "Analista",
    personalEmail: "ana@personal.test",
    docType: "DNI",
    docNumber: "env:30111222",
    cuil: "env:27301112224",
    emergency: 'env:[{"name":"Luis","relation":"Padre","phone":"1"}]',
  },
};
const LEGACY = {
  ...STORED,
  id: "33333333-3333-4333-8333-333333333333",
  payload: { firstName: "Eva", docNumber: "20999888", cuil: "20209998887" },
};

/** `list_employee_drafts` stand-in: records the ops and honours `.eq("id")`. */
function ctxFor(access: ModuleAccess, rows: Record<string, unknown>[]) {
  const ops: [string, unknown[]][] = [];
  const db = {
    rpc(name: string, args: unknown) {
      ops.push(["rpc", [name, args]]);
      let filtered = rows;
      const builder: Record<string, unknown> = {
        range: (...a: unknown[]) => {
          ops.push(["range", a]);
          return builder;
        },
        eq: (col: string, value: unknown) => {
          ops.push(["eq", [col, value]]);
          filtered = filtered.filter((r) => r[col] === value);
          return builder;
        },
        maybeSingle: async () => ({ data: filtered[0] ?? null, error: null }),
        then: (ok: (v: unknown) => unknown, ko: (e: unknown) => unknown) =>
          Promise.resolve({ data: filtered, error: null }).then(ok, ko),
      };
      return builder;
    },
  };
  const ctx = {
    db,
    userId: "u1",
    orgId: "org-a",
    role: "member",
    timezone: "America/Argentina/Buenos_Aires",
    ip: null,
    access,
  } as unknown as PeopleContext;
  return { ctx, ops };
}

beforeEach(() => {
  writeAudit.mockClear();
  writeAuditOrFail.mockReset();
  writeAuditOrFail.mockImplementation(async () => {});
  getOrgKeyring.mockClear();
  openDraft.mockClear();
});

describe("listDrafts (B22 security fixes)", () => {
  it("returns only name and role: no keyring, no decrypt, no audit, no legacy plaintext", async () => {
    const { ctx } = ctxFor(accessOf({ records: "edit" }), [STORED, LEGACY]);
    const { drafts } = await listDrafts(ctx);
    expect(getOrgKeyring).not.toHaveBeenCalled();
    expect(openDraft).not.toHaveBeenCalled();
    expect(writeAudit).not.toHaveBeenCalled();
    expect(writeAuditOrFail).not.toHaveBeenCalled();
    expect(drafts.map((d) => d.payload)).toEqual([
      { firstName: "Ana", lastName: "Gómez", role: "Analista" },
      { firstName: "Eva" },
    ]);
    const text = JSON.stringify(drafts);
    for (const secret of ["30111222", "27301112224", "Luis", "20999888", "DNI", "personal.test"]) {
      expect(text).not.toContain(secret);
    }
  });
});

describe("getDraft (B22 security fixes)", () => {
  it("opens one draft for records:edit and audits field names only", async () => {
    const { ctx, ops } = ctxFor(accessOf({ records: "edit" }), [LEGACY, STORED]);
    const out = await getDraft(ctx, DRAFT_ID);
    expect(ops).toContainEqual(["rpc", ["list_employee_drafts", { p_org: "org-a" }]]);
    expect(ops).toContainEqual(["eq", ["id", DRAFT_ID]]);
    expect(openDraft).toHaveBeenCalledTimes(1);
    expect(out.payload.docNumber).toBe("30111222");
    expect(out.payload.emergency).toEqual([{ name: "Luis", relation: "Padre", phone: "1" }]);
    expect(writeAuditOrFail).toHaveBeenCalledTimes(1);
    const entry = writeAuditOrFail.mock.calls[0][0] as Record<string, unknown>;
    expect(entry).toMatchObject({
      action: "employee_draft.viewed",
      targetType: "employee_draft",
      targetId: DRAFT_ID,
      metadata: { fields: ["docNumber", "cuil", "emergency"] },
    });
    const text = JSON.stringify(entry);
    for (const secret of ["30111222", "27301112224", "Luis", "Ana"]) {
      expect(text).not.toContain(secret);
    }
  });

  it("returns nothing when the audit entry cannot be written", async () => {
    writeAuditOrFail.mockImplementation(async () => {
      throw new Error("audit: insert failed");
    });
    const { ctx } = ctxFor(accessOf({ records: "edit" }), [STORED]);
    await expect(getDraft(ctx, DRAFT_ID)).rejects.toThrow("failed");
  });

  it("payroll editors get no sensitive keys, no decrypt and no audit", async () => {
    const { ctx } = ctxFor(accessOf({ payroll: "edit" }), [STORED]);
    const out = await getDraft(ctx, DRAFT_ID);
    expect(openDraft).not.toHaveBeenCalled();
    expect(getOrgKeyring).not.toHaveBeenCalled();
    expect(writeAuditOrFail).not.toHaveBeenCalled();
    for (const k of ["docNumber", "cuil", "emergency", "docType"]) {
      expect(out.payload).not.toHaveProperty(k);
    }
    expect(out.payload.firstName).toBe("Ana");
  });

  it("without keys drops the envelopes and does not audit", async () => {
    openDraft.mockRejectedValueOnce(new EncryptionUnavailableError());
    const { ctx } = ctxFor(accessOf({ records: "edit" }), [STORED]);
    const out = await getDraft(ctx, DRAFT_ID);
    expect(out.payload).not.toHaveProperty("docNumber");
    expect(out.payload).not.toHaveProperty("emergency");
    expect(writeAuditOrFail).not.toHaveBeenCalled();
  });

  it("audits legacy plaintext too (sensitive data leaving the server)", async () => {
    const { ctx } = ctxFor(accessOf({ records: "edit" }), [LEGACY]);
    const out = await getDraft(ctx, LEGACY.id);
    expect(out.payload.cuil).toBe("20209998887");
    expect(writeAuditOrFail).toHaveBeenCalledTimes(1);
    expect(writeAuditOrFail.mock.calls[0][0]).toMatchObject({
      metadata: { fields: ["docNumber", "cuil"] },
    });
  });

  it("answers not_found for a draft of another org or a missing id", async () => {
    const { ctx } = ctxFor(accessOf({ records: "edit" }), []);
    await expect(getDraft(ctx, DRAFT_ID)).rejects.toThrow("not_found");
  });
});

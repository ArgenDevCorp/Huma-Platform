import { describe, expect, it } from "vitest";
import { openAmount, sealAmount } from "../src/server/crypto/compensation";
import { envelopeVersion, isEnvelope } from "../src/server/crypto/envelope";
import { keyAad, secretKeyWrapper, type MasterWrappers } from "../src/server/crypto/keys";
import { keyringFromRows, type OrgKeyring, type OrgKeyRow } from "../src/server/crypto/org-keys";
import { openDraft, openSensitiveRow } from "../src/server/crypto/sensitive";
import {
  documentCollisions,
  pinnedKeyVersions,
  planCompensationRotation,
  planDataRotation,
  planDraft,
  planReindex,
  planSensitiveRow,
  plaintextDrafts,
  plaintextSensitiveRows,
  wrappersFromEnv,
  type SensitiveRow,
} from "./sensitive-plan";

const ORG = "11111111-1111-4111-8111-111111111111";
const ORG2 = "22222222-2222-4222-8222-222222222222";
const EMP = "33333333-3333-4333-8333-333333333333";
const EMP2 = "44444444-4444-4444-8444-444444444444";
const bytes = (n: number) => new Uint8Array(32).fill(n);

async function ring(
  org: string,
  versions: { data: number[]; index: number[] } = { data: [1], index: [1] },
) {
  const kek = await secretKeyWrapper(bytes(7), "k1");
  const wrappers: MasterWrappers = { current: kek, previous: null };
  const rows: OrgKeyRow[] = [];
  for (const purpose of ["data", "index"] as const) {
    const list = versions[purpose];
    for (const version of list) {
      rows.push({
        purpose,
        version,
        kek_id: "k1",
        wrapped_key: await kek.wrap(
          bytes(version * 10 + (purpose === "data" ? 1 : 2) + (org === ORG ? 0 : 100)),
          keyAad(org, purpose, version),
        ),
        status: version === Math.max(...list) ? "active" : "retired",
      });
    }
  }
  return (await keyringFromRows(wrappers, org, rows)) as OrgKeyring;
}

const legacy = (over: Partial<SensitiveRow> = {}): SensitiveRow => ({
  employee_id: EMP,
  document_type: "dni",
  document_number: "12.345.678",
  document_hmac: null,
  cuil: "20-12345678-6",
  tax_id: null,
  bank_account: "0110599520000001234567",
  bank_alias: "mi.alias.x",
  emergency_contacts: '[{"name":"Ana","phone":"1"}]',
  ...over,
});

describe("planSensitiveRow", () => {
  it("encrypts every legacy value, normalizes the CUIL and computes the blind index", async () => {
    const r = await ring(ORG);
    const { plan, issues } = await planSensitiveRow(r, legacy());
    expect(issues).toEqual([]);
    expect(plan?.expected).toEqual({
      document_number: "12.345.678",
      cuil: "20-12345678-6",
      bank_account: "0110599520000001234567",
      bank_alias: "mi.alias.x",
      emergency_contacts: '[{"name":"Ana","phone":"1"}]',
    });
    for (const [k, v] of Object.entries(plan!.values)) {
      expect(k === "document_hmac" ? /^[0-9a-f]{64}$/.test(v) : isEnvelope(v)).toBe(true);
    }
    const opened = await openSensitiveRow(ORG, EMP, plan!.values, (v) => r.dataKey(v));
    expect(opened.values.cuil).toBe("20123456786");
    expect(opened.values.documentNumber).toBe("12.345.678");
    expect(opened.values.emergencyContacts).toEqual([{ name: "Ana", phone: "1" }]);
  });

  it("encrypts values that fail the new zod rules instead of dropping them", async () => {
    const { plan } = await planSensitiveRow(await ring(ORG), legacy({ cuil: "20-12345678-0" }));
    expect(plan?.expected.cuil).toBe("20-12345678-0");
  });

  it("skips envelopes (idempotent) and reports values it cannot encrypt", async () => {
    const r = await ring(ORG);
    const first = await planSensitiveRow(r, legacy());
    const done = { ...legacy(), ...first.plan!.values } as SensitiveRow;
    expect((await planSensitiveRow(r, done)).plan).toBeNull();
    const bad = await planSensitiveRow(r, legacy({ emergency_contacts: "[", tax_id: " " }));
    expect(bad.issues.map((i) => i.reason).sort()).toEqual(["empty_value", "unparseable_json"]);
  });

  it("same normalized document → same index in one org, different across orgs", async () => {
    const a = await planSensitiveRow(await ring(ORG), legacy());
    const b = await planSensitiveRow(
      await ring(ORG),
      legacy({ employee_id: EMP2, document_number: "12345678" }),
    );
    const c = await planSensitiveRow(await ring(ORG2), legacy());
    expect(a.plan!.documentHmac).toBe(b.plan!.documentHmac);
    expect(c.plan!.documentHmac).not.toBe(a.plan!.documentHmac);
    expect(
      documentCollisions([
        { employeeId: EMP2, documentHmac: b.plan!.documentHmac },
        { employeeId: EMP, documentHmac: a.plan!.documentHmac },
        { employeeId: "x", documentHmac: null },
        { employeeId: "y", documentHmac: null },
      ]),
    ).toEqual([[EMP, EMP2].sort()]);
  });

  it("a document without type uses the empty type", async () => {
    const { plan } = await planSensitiveRow(await ring(ORG), legacy({ document_type: null }));
    expect(plan?.values.document_hmac).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("planDraft", () => {
  it("encrypts only legacy sensitive keys and keeps the rest", async () => {
    const r = await ring(ORG);
    const draft = {
      id: "d1",
      payload: {
        docType: "dni",
        docNumber: "30111222",
        cuil: "",
        emergency: [{ name: "Y" }],
        firstName: "Z",
      },
    };
    const { plan } = await planDraft(r, draft);
    expect(Object.keys(plan!.values).sort()).toEqual(["docNumber", "emergency"]);
    const opened = await openDraft(ORG, "d1", plan!.values, (v) => r.dataKey(v));
    expect(opened).toEqual({ docNumber: "30111222", emergency: [{ name: "Y" }] });
    const done = { id: "d1", payload: { ...draft.payload, ...plan!.values } };
    expect((await planDraft(r, done)).plan).toBeNull();
    expect(plaintextDrafts([draft, done])).toEqual(["d1"]);
  });
});

describe("control query", () => {
  it("flags plaintext and documents without index", async () => {
    const r = await ring(ORG);
    const { plan } = await planSensitiveRow(r, legacy());
    const ok = { ...legacy(), ...plan!.values } as SensitiveRow;
    const noHmac = { ...ok, employee_id: EMP2, document_hmac: null };
    expect(plaintextSensitiveRows([legacy(), ok, noHmac])).toEqual([EMP, EMP2]);
  });
});

describe("rotation", () => {
  it("re-encrypts older DEK versions and leaves the active ones", async () => {
    const v1 = await ring(ORG);
    const sealed = {
      ...legacy(),
      ...(await planSensitiveRow(v1, legacy())).plan!.values,
    } as SensitiveRow;
    const v2 = await ring(ORG, { data: [1, 2], index: [1] });
    const plan = await planDataRotation(v2, sealed);
    expect(plan!.values.cuil.startsWith("v1.2.")).toBe(true);
    expect(plan!.values.document_hmac).toBe(sealed.document_hmac);
    const rotated = { ...sealed, ...plan!.values } as SensitiveRow;
    expect(await planDataRotation(v2, rotated)).toBeNull();
    const opened = await openSensitiveRow(ORG, EMP, rotated, (v) => v2.dataKey(v));
    expect(opened.values.cuil).toBe("20123456786");
  });

  it("recomputes the blind index with a new IK, once", async () => {
    const v1 = await ring(ORG);
    const sealed = {
      ...legacy(),
      ...(await planSensitiveRow(v1, legacy())).plan!.values,
    } as SensitiveRow;
    expect(await planReindex(v1, sealed)).toBeNull();
    const ik2 = await ring(ORG, { data: [1], index: [1, 2] });
    const plan = await planReindex(ik2, sealed);
    expect(plan!.values.document_hmac).not.toBe(sealed.document_hmac);
    expect(await planReindex(ik2, { ...sealed, ...plan!.values } as SensitiveRow)).toBeNull();
  });
});

describe("wrappersFromEnv", () => {
  it("fails closed without a master key", async () => {
    await expect(wrappersFromEnv({})).rejects.toThrow("encryption_unavailable");
    const w = await wrappersFromEnv({ DATA_MASTER_KEY: btoa(String.fromCharCode(...bytes(1))) });
    expect(w.current.id).toBe("k1");
  });
});

describe("planCompensationRotation", () => {
  it("re-seals old amounts, skips current ones and reports the unreadable ones", async () => {
    const old = await ring(ORG, { data: [1], index: [1] });
    const now = await ring(ORG, { data: [1, 2], index: [1] });
    const ID1 = "60000000-0000-4000-8000-000000000001";
    const ID2 = "60000000-0000-4000-8000-000000000002";
    const ID3 = "60000000-0000-4000-8000-000000000003";
    const ID4 = "60000000-0000-4000-8000-000000000004";
    const rows = [
      { id: ID1, amount: await sealAmount(old, ORG, ID1, "1500000") },
      { id: ID2, amount: await sealAmount(now, ORG, ID2, "2000000") },
      // Forged: valid shape, unknown key version / wrong tag on an existing one.
      { id: ID3, amount: "v1.999.AAAAAAAAAAAAAAAA.ZZZZZZZZZZZZZZZZZZZZZZ" },
      { id: ID4, amount: "v1.1.AAAAAAAAAAAAAAAA.ZZZZZZZZZZZZZZZZZZZZZZ" },
    ];
    const { plans, unreadable } = await planCompensationRotation(now, rows);
    expect(unreadable).toEqual([ID3, ID4]);
    expect(plans.map((p) => p.id)).toEqual([ID1]);
    expect(plans[0].expected).toBe(rows[0].amount);
    expect(envelopeVersion(plans[0].amount)).toBe(2);
    expect(await openAmount((v) => now.dataKey(v), ORG, ID1, plans[0].amount)).toBe("1500000.00");

    // After re-sealing ID1 nothing readable is pending; the unreadable rows pin only the
    // versions they name (999 and 1), so other retired keys can still be deleted.
    const after = [{ ...rows[0], amount: plans[0].amount }, ...rows.slice(1)];
    const again = await planCompensationRotation(now, after);
    expect(again.plans).toEqual([]);
    expect([...pinnedKeyVersions(after, again.unreadable)].sort((a, b) => a - b)).toEqual([1, 999]);
    expect(pinnedKeyVersions(after, [ID3])).toEqual(new Set([999]));
  });
});

import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { documentHmac, normalizeDocument } from "./blind-index";
import { fromBase64, toBase64Url } from "./encoding";
import {
  ENVELOPE_PATTERN_SOURCE,
  envelopeVersion,
  isEnvelope,
  open,
  seal,
  sealWithIv,
  valueAad,
} from "./envelope";
import { DecryptError, EncryptionUnavailableError } from "./errors";
import {
  importOrgKey,
  keyAad,
  masterWrappersFrom,
  parseMasterKey,
  secretKeyWrapper,
  wrapperFor,
} from "./keys";
import { keyringFromRows, type OrgKeyRow } from "./org-keys";
import {
  assertSealed,
  keyLookup,
  openDraft,
  openSensitiveRow,
  sealDraft,
  sealSensitive,
} from "./sensitive";

// Fixed test keys: never used outside these tests.
const DEK_BYTES = Uint8Array.from({ length: 32 }, (_, i) => i);
const IV = Uint8Array.from({ length: 12 }, (_, i) => 0xa0 + i);
const ORG = "11111111-1111-4111-8111-111111111111";
const ORG_B = "33333333-3333-4333-8333-333333333333";
const EMP = "22222222-2222-4222-8222-222222222222";
const EMP_B = "44444444-4444-4444-8444-444444444444";
const KEK_A = toBase64Url(new Uint8Array(32).fill(1));
const KEK_B = toBase64Url(new Uint8Array(32).fill(2));

const dek = () => importOrgKey(DEK_BYTES, "data");
const ik = () => importOrgKey(new Uint8Array(32).fill(7), "index");

describe("envelope v1", () => {
  it("matches the fixed vector (key, IV and AAD fixed; computed with node:crypto)", async () => {
    const aad = valueAad(ORG, "employee_sensitive", "cuil", EMP);
    expect(aad).toBe(`huma:v1:${ORG}:employee_sensitive.cuil:${EMP}`);
    expect(await sealWithIv(await dek(), 3, "20123456786", aad, IV)).toBe(
      "v1.3.oKGio6Slpqeoqaqr.1ChNH3b_N4lVXbGgLSWH824RcIECiCB-whj5",
    );
  });

  it("round-trips and draws a fresh IV every time", async () => {
    const key = await dek();
    const aad = valueAad(ORG, "employee_sensitive", "bank_alias", EMP);
    const a = await seal(key, 1, "mi.alias.01", aad);
    const b = await seal(key, 1, "mi.alias.01", aad);
    expect(a).not.toBe(b);
    expect(isEnvelope(a)).toBe(true);
    expect(envelopeVersion(a)).toBe(1);
    expect(await open(a, aad, () => key)).toBe("mi.alias.01");
    expect(
      await open(
        "v1.3.oKGio6Slpqeoqaqr.1ChNH3b_N4lVXbGgLSWH824RcIECiCB-whj5",
        valueAad(ORG, "employee_sensitive", "cuil", EMP),
        () => key,
      ),
    ).toBe("20123456786");
  });

  it("fails on a tampered tag, another row/column/org, a missing version or an unknown prefix", async () => {
    const key = await dek();
    const aad = valueAad(ORG, "employee_sensitive", "cuil", EMP);
    const env = await seal(key, 1, "20123456786", aad);
    const last = env.at(-1) === "A" ? "B" : "A";
    const tampered = env.slice(0, -1) + last;
    const reasons = async (p: Promise<unknown>) =>
      p.then(
        () => "ok",
        (e: unknown) => (e instanceof DecryptError ? e.reason : "other"),
      );
    expect(await reasons(open(tampered, aad, () => key))).toBe("tag");
    expect(
      await reasons(open(env, valueAad(ORG, "employee_sensitive", "cuil", EMP_B), () => key)),
    ).toBe("tag");
    expect(
      await reasons(open(env, valueAad(ORG, "employee_sensitive", "tax_id", EMP), () => key)),
    ).toBe("tag");
    expect(
      await reasons(open(env, valueAad(ORG_B, "employee_sensitive", "cuil", EMP), () => key)),
    ).toBe("tag");
    expect(await reasons(open(env, aad, () => null))).toBe("version");
    expect(await reasons(open(`v2${env.slice(2)}`, aad, () => key))).toBe("format");
    expect(await reasons(open("20123456786", aad, () => key))).toBe("format");
  });

  it("uses exactly the envelope pattern of the SQL checks", () => {
    const dir = join(process.cwd(), "supabase", "migrations");
    const file = readdirSync(dir).find((f) => f.endsWith("_encryption.sql"));
    expect(file).toBeDefined();
    const sql = readFileSync(join(dir, file!), "utf8");
    const sqlPattern = ENVELOPE_PATTERN_SOURCE;
    const occurrences = sql.split(`~ '${sqlPattern}'`).length - 1;
    // document_number, cuil, tax_id, bank_account, bank_alias, emergency_contacts.
    expect(occurrences).toBe(6);
  });
});

describe("blind index", () => {
  it("normalizes dots, dashes, spaces and case", () => {
    expect(normalizeDocument("12.345.678")).toBe("12345678");
    expect(normalizeDocument(" ab-12 3 ")).toBe("AB123");
  });

  it("matches the fixed HMAC vector and treats 12.345.678 = 12345678", async () => {
    const key = await ik();
    const expected = "077b2c313c9a365132d5a97c8602aa150d928ec84fd8996daaca29c712ef3eec";
    expect(await documentHmac(key, "dni", "12345678")).toBe(expected);
    expect(await documentHmac(key, "dni", "12.345.678")).toBe(expected);
    expect(await documentHmac(key, "passport", "12345678")).not.toBe(expected);
  });
});

describe("master key and wrapping", () => {
  it("parses base64 and base64url of exactly 32 bytes", () => {
    expect(parseMasterKey(KEK_A)).toHaveLength(32);
    expect(parseMasterKey(btoa(String.fromCharCode(...new Uint8Array(32).fill(255))))).toHaveLength(
      32,
    );
    expect(parseMasterKey(toBase64Url(new Uint8Array(16)))).toBeUndefined();
    expect(parseMasterKey("not base64!")).toBeUndefined();
    expect(parseMasterKey(undefined)).toBeUndefined();
  });

  it("without a master key fails closed with EncryptionUnavailableError", async () => {
    await expect(masterWrappersFrom({})).rejects.toBeInstanceOf(EncryptionUnavailableError);
    await expect(masterWrappersFrom({ key: "short" })).rejects.toBeInstanceOf(
      EncryptionUnavailableError,
    );
  });

  it("wraps with the current KEK and unwraps with the current or the previous one", async () => {
    const old = await masterWrappersFrom({ key: KEK_A, keyId: "k2026a" });
    const aad = keyAad(ORG, "data", 1);
    const wrapped = await old.current.wrap(DEK_BYTES, aad);
    expect(wrapped).toMatch(/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]{64}$/);

    const rotated = await masterWrappersFrom({
      key: KEK_B,
      keyId: "k2027a",
      previousKey: KEK_A,
      previousKeyId: "k2026a",
    });
    const key = await wrapperFor(rotated, "k2026a").unwrap(wrapped, aad, "data");
    const aadV = valueAad(ORG, "employee_sensitive", "cuil", EMP);
    expect(await open(await seal(key, 1, "x1", aadV), aadV, () => dek())).toBe("x1");
    expect(() => wrapperFor(rotated, "k2025a")).toThrow(EncryptionUnavailableError);

    // Re-wrap for the KEK rotation script: raw bytes under the old KEK, wrapped with the new.
    const raw = await rotated.previous!.unwrapRaw(wrapped, aad);
    const rewrapped = await rotated.current.wrap(raw, aad);
    raw.fill(0);
    await expect(rotated.current.unwrap(rewrapped, aad, "data")).resolves.toBeDefined();
  });

  it("a wrong KEK, a wrong AAD or a tampered row is unavailable, never 'no keys'", async () => {
    const a = await secretKeyWrapper(fromBase64(KEK_A), "k1");
    const b = await secretKeyWrapper(fromBase64(KEK_B), "k1");
    const wrapped = await a.wrap(DEK_BYTES, keyAad(ORG, "data", 1));
    await expect(b.unwrap(wrapped, keyAad(ORG, "data", 1), "data")).rejects.toBeInstanceOf(
      EncryptionUnavailableError,
    );
    await expect(a.unwrap(wrapped, keyAad(ORG_B, "data", 1), "data")).rejects.toBeInstanceOf(
      EncryptionUnavailableError,
    );
    await expect(a.unwrap(wrapped, keyAad(ORG, "index", 1), "index")).rejects.toBeInstanceOf(
      EncryptionUnavailableError,
    );
  });

  it("unwrapped keys are not extractable", async () => {
    const a = await secretKeyWrapper(fromBase64(KEK_A), "k1");
    const key = await a.unwrap(await a.wrap(DEK_BYTES, "x"), "x", "data");
    expect(key.extractable).toBe(false);
    await expect(crypto.subtle.exportKey("raw", key)).rejects.toBeDefined();
  });
});

async function ringFor(org = ORG) {
  const wrappers = await masterWrappersFrom({ key: KEK_A });
  const rows: OrgKeyRow[] = [
    {
      purpose: "data",
      version: 1,
      kek_id: "k1",
      wrapped_key: await wrappers.current.wrap(DEK_BYTES, keyAad(org, "data", 1)),
      status: "active",
    },
    {
      purpose: "index",
      version: 1,
      kek_id: "k1",
      wrapped_key: await wrappers.current.wrap(new Uint8Array(32).fill(7), keyAad(org, "index", 1)),
      status: "active",
    },
  ];
  return { wrappers, rows, ring: (await keyringFromRows(wrappers, org, rows))! };
}

describe("keyring", () => {
  it("returns null without active rows and fails closed with another KEK", async () => {
    const { rows } = await ringFor();
    const wrappers = await masterWrappersFrom({ key: KEK_A });
    expect(await keyringFromRows(wrappers, ORG, [])).toBeNull();
    const other = await masterWrappersFrom({ key: KEK_B });
    await expect(keyringFromRows(other, ORG, rows)).rejects.toBeInstanceOf(
      EncryptionUnavailableError,
    );
  });
});

describe("sensitive fields", () => {
  it("seals only the present fields, computes the blind index and opens them back", async () => {
    const { ring } = await ringFor();
    const sealed = await sealSensitive(
      ring,
      EMP,
      {
        documentNumber: "12.345.678",
        cuil: "20123456786",
        bankAlias: "",
        emergencyContacts: [{ name: "Marta", relation: "mother", phone: "1" }],
      },
      "dni",
    );
    expect(Object.keys(sealed).sort()).toEqual(
      ["bankAlias", "cuil", "documentHmac", "documentNumber", "emergencyContacts"].sort(),
    );
    expect(sealed.bankAlias).toBeNull();
    expect(sealed.documentHmac).toBe(
      "077b2c313c9a365132d5a97c8602aa150d928ec84fd8996daaca29c712ef3eec",
    );
    for (const v of [sealed.documentNumber, sealed.cuil, sealed.emergencyContacts]) {
      expect(isEnvelope(v)).toBe(true);
    }
    const row = {
      document_type: "dni",
      document_number: sealed.documentNumber,
      cuil: sealed.cuil,
      tax_id: "20-1",
      bank_account: null,
      bank_alias: null,
      emergency_contacts: sealed.emergencyContacts,
    };
    const opened = await openSensitiveRow(ORG, EMP, row, keyLookup(ring));
    expect(opened.errors).toEqual([]);
    expect(opened.values).toEqual({
      documentNumber: "12.345.678",
      cuil: "20123456786",
      taxId: "20-1", // legacy plaintext passes through (phase 1)
      bankAccount: null,
      bankAlias: null,
      emergencyContacts: [{ name: "Marta", relation: "mother", phone: "1" }],
    });
  });

  it("a value copied to another employee does not decrypt: null plus an error, no crash", async () => {
    const { ring } = await ringFor();
    const sealed = await sealSensitive(ring, EMP, { cuil: "20123456786" }, null);
    const opened = await openSensitiveRow(ORG, EMP_B, { cuil: sealed.cuil }, keyLookup(ring));
    expect(opened.values.cuil).toBeNull();
    expect(opened.errors).toEqual(["cuil"]);
  });

  it("reloads the keyring once for an unknown version", async () => {
    const { ring } = await ringFor();
    let reloads = 0;
    const lookup = keyLookup(null, async () => {
      reloads++;
      return ring;
    });
    expect(await lookup(1)).toBe(ring.data.key);
    expect(await lookup(9)).toBeNull();
    expect(reloads).toBe(1);
  });

  it("never lets a plain value reach an RPC", () => {
    expect(() => assertSealed({ cuil: "20123456786" })).toThrow("plaintext_sensitive_value");
    expect(() => assertSealed({ cuil: null, bankName: "Banco" })).not.toThrow();
  });

  it("seals and opens the sensitive keys of a draft", async () => {
    const { ring } = await ringFor();
    const sealed = await sealDraft(ring, {
      firstName: "Ana",
      docType: "DNI",
      docNumber: "30111222",
      cuil: "",
      emergency: [{ name: "M" }],
    });
    expect(sealed.firstName).toBe("Ana");
    expect(sealed.docType).toBe("DNI");
    expect("cuil" in sealed).toBe(false);
    expect(isEnvelope(sealed.docNumber)).toBe(true);
    expect(isEnvelope(sealed.emergency)).toBe(true);
    const opened = await openDraft(ORG, "d1", sealed, keyLookup(ring));
    expect(opened.docNumber).toBe("30111222");
    expect(opened.emergency).toEqual([{ name: "M" }]);
    // Another org's keys cannot open it: the key is dropped.
    const other = await ringFor(ORG_B);
    const foreign = await openDraft(ORG_B, "d1", sealed, keyLookup(other.ring));
    expect("docNumber" in foreign).toBe(false);
  });
});

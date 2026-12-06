import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { fixedWidthAmount, normalizeAmount, openAmount, sealAmount } from "./compensation";
import { ENVELOPE_PATTERN_SOURCE } from "./envelope";
import { keyAad, masterWrappersFrom } from "./keys";
import { keyringFromRows, type OrgKeyRow } from "./org-keys";
import { keyLookup } from "./sensitive";

const ORG = "10000000-0000-0000-0000-000000000001";
const OTHER_ORG = "10000000-0000-0000-0000-000000000002";
const ID = "60000000-0000-0000-0000-000000000001";
const KEK = Buffer.from(new Uint8Array(32).fill(3)).toString("base64");

async function ringFor(org: string) {
  const wrappers = await masterWrappersFrom({ key: KEK });
  const rows: OrgKeyRow[] = [
    {
      purpose: "data",
      version: 1,
      kek_id: "k1",
      wrapped_key: await wrappers.current.wrap(new Uint8Array(32).fill(5), keyAad(org, "data", 1)),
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
  return (await keyringFromRows(wrappers, org, rows))!;
}

describe("normalizeAmount", () => {
  it("accepts up to 2 decimals and 12 integer digits", () => {
    expect(normalizeAmount("1500000")).toBe("1500000.00");
    expect(normalizeAmount("1500000.5")).toBe("1500000.50");
    expect(normalizeAmount("0001.25")).toBe("1.25");
    expect(normalizeAmount("999999999999.99")).toBe("999999999999.99");
    expect(normalizeAmount("0.01")).toBe("0.01");
  });
  it("rejects invalid amounts", () => {
    for (const bad of ["0", "0.00", "-5", "1.234", "1e6", "1000000000000", "", "abc", "1,5"]) {
      expect(normalizeAmount(bad)).toBeNull();
    }
  });
  it("fixed width is always 15 characters", () => {
    expect(fixedWidthAmount("1500000.00")).toBe("000001500000.00");
    expect(fixedWidthAmount("1.00")).toHaveLength(15);
  });
});

describe("sealAmount / openAmount", () => {
  it("round-trips", async () => {
    const ring = await ringFor(ORG);
    const env = await sealAmount(ring, ORG, ID, "1500000");
    expect(await openAmount(keyLookup(ring), ORG, ID, env)).toBe("1500000.00");
  });
  it("fails with another row id or organization", async () => {
    const ring = await ringFor(ORG);
    const env = await sealAmount(ring, ORG, ID, "1500000");
    await expect(
      openAmount(keyLookup(ring), ORG, "60000000-0000-0000-0000-000000000002", env),
    ).rejects.toThrow();
    const other = await ringFor(OTHER_ORG);
    await expect(openAmount(keyLookup(other), OTHER_ORG, ID, env)).rejects.toThrow();
  });
  it("rejects invalid amounts before sealing", async () => {
    const ring = await ringFor(ORG);
    for (const bad of ["0", "-1", "1.234", "1e6", "1000000000000"]) {
      await expect(sealAmount(ring, ORG, ID, bad)).rejects.toThrow("invalid_amount");
    }
  });
  it("every envelope has the same length", async () => {
    const ring = await ringFor(ORG);
    const small = await sealAmount(ring, ORG, ID, "1.00");
    const big = await sealAmount(ring, ORG, ID, "999999999999.99");
    expect(small.length).toBe(big.length);
  });
  it("the SQL check uses exactly ENVELOPE_PATTERN_SOURCE", () => {
    const sql = readFileSync(
      join(process.cwd(), "supabase", "migrations", "20270106000100_compensation.sql"),
      "utf8",
    );
    // The table check and the reseal_compensation_row argument check.
    expect(sql.split(`~ '${ENVELOPE_PATTERN_SOURCE}'`).length - 1).toBe(2);
  });
});

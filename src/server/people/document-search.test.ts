import { describe, expect, it } from "vitest";
import { documentHmac } from "../crypto/blind-index";
import { documentHashes, findEmployeesByDocument } from "./document-search";
import type { PeopleContext } from "./context";

const ik = () =>
  crypto.subtle.importKey(
    "raw",
    new Uint8Array(32).fill(3),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );

describe("documentHashes", () => {
  it("covers the empty type and every document type, and normalizes the number", async () => {
    const key = await ik();
    const hashes = await documentHashes(key, "12.345.678");
    expect(hashes).toHaveLength(4);
    expect(new Set(hashes).size).toBe(4);
    expect(hashes).toContain(await documentHmac(key, "dni", "12345678"));
    expect(hashes).toContain(await documentHmac(key, "", "12345678"));
  });
});

describe("findEmployeesByDocument", () => {
  it("is forbidden without records:edit, before touching keys or the database", async () => {
    const ctx = {
      access: { records: "view", payroll: "edit" },
      get db(): never {
        throw new Error("db used");
      },
    } as unknown as PeopleContext;
    await expect(findEmployeesByDocument(ctx, "12345678")).rejects.toThrow("forbidden");
  });
});

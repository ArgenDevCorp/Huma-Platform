import { describe, expect, it } from "vitest";
import { isMasterKeyValue } from "../env";
import { mapFileDbError } from "../files/errors";
import { mapDbError } from "../people/errors";
import { toBase64Url } from "./encoding";

describe("DATA_MASTER_KEY validation", () => {
  it("accepts base64 / base64url of exactly 32 bytes, with or without padding", () => {
    const url = toBase64Url(new Uint8Array(32).fill(250));
    const std = btoa(String.fromCharCode(...new Uint8Array(32).fill(250)));
    expect(isMasterKeyValue(url)).toBe(true);
    expect(isMasterKeyValue(std)).toBe(true);
    expect(isMasterKeyValue(std.replace(/=+$/, ""))).toBe(true);
  });
  it.each([
    ["16 bytes", toBase64Url(new Uint8Array(16))],
    ["33 bytes", toBase64Url(new Uint8Array(33))],
    ["not base64", "x".repeat(42) + "!"],
    ["a passphrase", "correct horse battery staple"],
  ])("rejects %s", (_label, value) => {
    expect(isMasterKeyValue(value)).toBe(false);
  });
});

describe("duplicate document on the blind index", () => {
  it.each(["employee_sensitive_org_document_hmac_key", "employee_sensitive_org_document_key"])(
    "%s → duplicate_document",
    (constraint) => {
      const error = {
        code: "23505",
        message: `duplicate key value violates unique constraint "${constraint}"`,
      };
      expect(mapDbError(error)).toBe("duplicate_document");
      expect(mapFileDbError(error)).toBe("duplicate_document");
    },
  );
});

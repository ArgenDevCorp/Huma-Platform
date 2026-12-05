import { describe, expect, it } from "vitest";
import { checkRecipient, isAllowlisted, isDemoAddress, isReservedAddress } from "./guards";

describe("isReservedAddress", () => {
  it.each([
    ["a@example.com", true],
    ["a@EXAMPLE.org", true],
    ["a@foo.test", true],
    ["a@foo.invalid", true],
    ["a@foo.example", true],
    ["a@app.localhost", true],
    ["a@localhost", true],
    ["nodomain", true],
    ["a@sekai.com.ar", false],
    ["a@example.com.ar", false],
  ])("%s -> %s", (addr, expected) => expect(isReservedAddress(addr)).toBe(expected));
});

describe("isDemoAddress", () => {
  it("blocks the demo domains and exact demo addresses only", () => {
    expect(isDemoAddress("anyone@huma.com")).toBe(true);
    expect(isDemoAddress("x@HUMA.APP")).toBe(true);
    expect(isDemoAddress("ana.mtz@gmail.com")).toBe(true);
    expect(isDemoAddress("someone.real@gmail.com")).toBe(false);
  });
});

describe("isAllowlisted", () => {
  const list = ["*@sekai.com.ar", "me@gmail.com"];
  it.each([
    ["a@sekai.com.ar", true],
    ["A@Sekai.com.ar", true],
    ["a@sub.sekai.com.ar", false],
    ["a@evilsekai.com.ar", false],
    ["me@gmail.com", true],
    ["other@gmail.com", false],
    ["a@sekai.com.ar.evil.io", false],
  ])("%s -> %s", (addr, expected) => expect(isAllowlisted(addr, list)).toBe(expected));
});

describe("checkRecipient", () => {
  const staging = { appEnv: "staging" as const, allowlist: ["*@sekai.com.ar"] };
  it("applies the design §5 order", () => {
    expect(checkRecipient(null, staging)).toMatchObject({ status: "failed", code: "no_address" });
    expect(checkRecipient("x@example.com", staging)).toMatchObject({ code: "reserved_domain" });
    expect(checkRecipient("x@huma.com", staging)).toMatchObject({ code: "demo_address" });
    expect(checkRecipient("x@real.io", staging)).toMatchObject({ code: "not_allowlisted" });
    expect(checkRecipient(" X@sekai.com.ar ", staging)).toEqual({
      ok: true,
      address: "x@sekai.com.ar",
    });
  });
  it("fails closed with an empty allowlist outside production", () => {
    expect(checkRecipient("x@real.io", { appEnv: "local", allowlist: [] })).toMatchObject({
      code: "not_allowlisted",
    });
  });
  it("skips the allowlist in production but not the demo/reserved checks", () => {
    const prod = { appEnv: "production" as const, allowlist: [] };
    expect(checkRecipient("x@real.io", prod)).toEqual({ ok: true, address: "x@real.io" });
    expect(checkRecipient("x@huma.app", prod)).toMatchObject({ code: "demo_address" });
  });
});

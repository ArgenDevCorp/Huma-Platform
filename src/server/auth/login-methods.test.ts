import { describe, expect, it } from "vitest";
import { isMethodEnabled, parseAuthMethods } from "./login-methods";

describe("parseAuthMethods", () => {
  it("defaults to password only", () => {
    expect(parseAuthMethods(undefined)).toEqual(["password"]);
    expect(parseAuthMethods("")).toEqual(["password"]);
    expect(parseAuthMethods(" , ,")).toEqual(["password"]);
  });

  it("always includes password and ignores unknown values", () => {
    expect(parseAuthMethods("passkey,saml,garbage")).toEqual(["password", "passkey"]);
    expect(parseAuthMethods(" Google , PASSKEY ")).toEqual(["password", "passkey", "google"]);
  });

  it("keeps a stable order without duplicates", () => {
    expect(parseAuthMethods("email_code,microsoft,passkey,passkey,password")).toEqual([
      "password",
      "passkey",
      "microsoft",
      "email_code",
    ]);
  });

  it("checks membership", () => {
    expect(isMethodEnabled(parseAuthMethods("passkey"), "passkey")).toBe(true);
    expect(isMethodEnabled(parseAuthMethods(""), "passkey")).toBe(false);
  });
});

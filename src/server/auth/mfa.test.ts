import { describe, expect, it } from "vitest";
import { isPrivilegedRole, isTotpCode, mfaStep, qrDataUri, tokenAal } from "./mfa";

function jwt(payload: Record<string, unknown>): string {
  const b64 = (o: unknown) =>
    btoa(JSON.stringify(o)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `${b64({ alg: "HS256" })}.${b64(payload)}.sig`;
}

describe("tokenAal", () => {
  it("reads aal2", () => expect(tokenAal(jwt({ aal: "aal2" }))).toBe("aal2"));
  it("treats aal1, a missing claim and garbage as aal1", () => {
    expect(tokenAal(jwt({ aal: "aal1" }))).toBe("aal1");
    expect(tokenAal(jwt({ sub: "x" }))).toBe("aal1");
    expect(tokenAal("not-a-jwt")).toBe("aal1");
    expect(tokenAal(jwt({ aal: "AAL2" }))).toBe("aal1");
  });
});

describe("mfaStep", () => {
  it("aal2 is always done", () => {
    expect(mfaStep({ aal: "aal2", hasVerifiedFactor: true, requirementInForce: true })).toBe("ok");
    expect(mfaStep({ aal: "aal2", hasVerifiedFactor: false, requirementInForce: false })).toBe(
      "ok",
    );
  });
  it("a user with a verified factor must pass the challenge, required or not", () => {
    expect(mfaStep({ aal: "aal1", hasVerifiedFactor: true, requirementInForce: false })).toBe(
      "challenge",
    );
    expect(mfaStep({ aal: "aal1", hasVerifiedFactor: true, requirementInForce: true })).toBe(
      "challenge",
    );
  });
  it("owner/admin without a factor must enroll once the requirement is in force", () => {
    expect(mfaStep({ aal: "aal1", hasVerifiedFactor: false, requirementInForce: true })).toBe(
      "enroll",
    );
  });
  it("optional MFA: no factor and no requirement is fine", () => {
    expect(mfaStep({ aal: "aal1", hasVerifiedFactor: false, requirementInForce: false })).toBe(
      "ok",
    );
  });
});

describe("helpers", () => {
  it("privileged roles", () => {
    expect(isPrivilegedRole("owner")).toBe(true);
    expect(isPrivilegedRole("admin")).toBe(true);
    expect(isPrivilegedRole("leader")).toBe(false);
    expect(isPrivilegedRole("member")).toBe(false);
    expect(isPrivilegedRole(null)).toBe(false);
  });
  it("TOTP codes are exactly 6 digits", () => {
    expect(isTotpCode("123456")).toBe(true);
    expect(isTotpCode("12345")).toBe(false);
    expect(isTotpCode("1234567")).toBe(false);
    expect(isTotpCode("12a456")).toBe(false);
  });
});

describe("qrDataUri", () => {
  const svg =
    '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>';
  it("encodes raw SVG markup", () => {
    expect(qrDataUri(svg)).toBe(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`);
  });
  it("re-encodes an unencoded data URI", () => {
    expect(qrDataUri(`data:image/svg+xml;utf-8,${svg}`)).toBe(
      `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`,
    );
  });
  it("rejects anything that is not SVG", () => {
    expect(qrDataUri("https://evil.test/x.png")).toBeNull();
  });
});

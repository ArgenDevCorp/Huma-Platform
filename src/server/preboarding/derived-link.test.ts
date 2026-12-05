/**
 * Derived preboarding links (B4 T4): the link shown to copy again is rebuilt from the stored
 * nonce and only trusted if it hashes to the stored `token_hash`.
 */
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mayCopyLiveLink, preboardingMailError, rebuildPreboardingUrl } from "../people/service";

const SECRET = "huma-test-link-signing-secret-0123456789";
// Fixed vector from docs/B4-DESIGN.md §3.
const NONCE = "AAECAwQFBgcICQoLDA0ODw";
const TOKEN = "q2mONSIi7PGucidNKkEVMGlddKUaj6tFVHWWZw-hdk4"; // gitleaks:allow (fixed test vector)
const HASH = "f129c06cd583b87068cfb9addd916dddf51c2ca2416e9daead60a945ee7fc104";

describe("rebuildPreboardingUrl", () => {
  const prev = process.env.APP_URL;
  beforeEach(() => {
    process.env.APP_URL = "https://app.example.test/";
  });
  afterEach(() => {
    if (prev === undefined) delete process.env.APP_URL;
    else process.env.APP_URL = prev;
  });

  it("rebuilds the fixed vector into the public URL", async () => {
    await expect(
      rebuildPreboardingUrl({ token_hash: HASH, token_nonce: NONCE }, SECRET),
    ).resolves.toBe(`https://app.example.test/preboarding/${TOKEN}`);
  });

  it("refuses a link whose hash does not match (rotated secret)", async () => {
    await expect(
      rebuildPreboardingUrl({ token_hash: HASH, token_nonce: NONCE }, `${SECRET}-rotated`),
    ).resolves.toBeNull();
  });

  it("refuses B3 links without nonce and a missing secret", async () => {
    await expect(
      rebuildPreboardingUrl({ token_hash: HASH, token_nonce: null }, SECRET),
    ).resolves.toBeNull();
    await expect(
      rebuildPreboardingUrl({ token_hash: HASH, token_nonce: NONCE }, null),
    ).resolves.toBeNull();
  });
});

describe("preboardingMailError", () => {
  it("maps the RPC messages the screen explains", () => {
    expect(preboardingMailError({ code: "P0001", message: "no_personal_email" })).toBe(
      "no_personal_email",
    );
    expect(preboardingMailError({ code: "P0001", message: "rate_limited" })).toBe("rate_limited");
    expect(preboardingMailError({ code: "P0001", message: "link_invalid" })).toBe("link_invalid");
  });

  it("leaves everything else to the generic mapping", () => {
    expect(preboardingMailError(null)).toBeNull();
    expect(preboardingMailError({ code: "P0001", message: "invalid_transition" })).toBeNull();
    expect(preboardingMailError({ code: "42501", message: "rate_limited" })).toBeNull();
  });
});

describe("mayCopyLiveLink", () => {
  it("hands out a sensitive link only to records:edit", () => {
    expect(mayCopyLiveLink({ collect_sensitive: true }, { records: "edit" })).toBe(true);
    expect(mayCopyLiveLink({ collect_sensitive: true }, { records: "view" })).toBe(false);
    expect(mayCopyLiveLink({ collect_sensitive: true }, { records: "none" })).toBe(false);
  });
  it("hands out a non-sensitive link to anyone who reached the dialog", () => {
    expect(mayCopyLiveLink({ collect_sensitive: false }, { records: "none" })).toBe(true);
  });
});

import { describe, expect, it } from "vitest";
import { deriveLinkToken, hashLinkToken } from ".";
import { deriveSignatureOtp, hashSignatureOtp, isSignatureOtp, newSignatureOtp } from "./otp";

// Same secret and nonce as the B4 §3 vectors. Expected values computed independently with
// Node's crypto (createHmac / createHash), not with these functions.
const SECRET = "huma-test-link-signing-secret-0123456789";
const NONCE = "AAECAwQFBgcICQoLDA0ODw";
const TOKEN = "st1IcolmuLwOovyzKJctYqalC95FvT9qQnChPxAlXw4"; // gitleaks:allow (fixed test vector)
const TOKEN_HASH = "3eee187c20fe5797a7972937908aca982c60050a9c1dd64556b30cf00cffcb8f"; // gitleaks:allow (fixed test vector)
const CODE = "304739";
const CODE_HASH = "0c032d0c8d8d45482da9447d1c6a262be51b0c45f8d2560901c9924ab18b2687";

describe("signature link and code (docs/B6-DESIGN.md §3 fixed vectors)", () => {
  it("derives the signature link token", async () => {
    const token = await deriveLinkToken(SECRET, "signature", NONCE);
    expect(token).toBe(TOKEN);
    expect(await hashLinkToken(token)).toBe(TOKEN_HASH);
  });

  it("derives the 6-digit code and its hash", async () => {
    expect(await deriveSignatureOtp(SECRET, NONCE)).toBe(CODE);
    expect(await hashSignatureOtp(TOKEN_HASH, CODE)).toBe(CODE_HASH);
  });

  it("rejects bad inputs", async () => {
    await expect(deriveSignatureOtp("", NONCE)).rejects.toThrow("link_secret_missing");
    await expect(deriveSignatureOtp(SECRET, "short")).rejects.toThrow("invalid_nonce");
    await expect(hashSignatureOtp("abc", CODE)).rejects.toThrow("invalid_token_hash");
    await expect(hashSignatureOtp(TOKEN_HASH, "12345")).rejects.toThrow("invalid_code");
    expect(isSignatureOtp("012345")).toBe(true);
    expect(isSignatureOtp("12345a")).toBe(false);
  });

  it("new codes are 6 digits and match their hash", async () => {
    const otp = await newSignatureOtp(SECRET, TOKEN_HASH);
    const code = await deriveSignatureOtp(SECRET, otp.nonce);
    expect(code).toMatch(/^[0-9]{6}$/);
    expect(otp.hash).toBe(await hashSignatureOtp(TOKEN_HASH, code));
  });
});

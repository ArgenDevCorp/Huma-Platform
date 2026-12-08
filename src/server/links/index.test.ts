import { describe, expect, it } from "vitest";
import {
  checkIssuedLink,
  deriveLinkToken,
  generateLinkNonce,
  hashLinkToken,
  isIssuedLinkHash,
  isLinkNonce,
  newDerivedLink,
} from "./index";

const SECRET = "huma-test-link-signing-secret-0123456789";
const NONCE = "AAECAwQFBgcICQoLDA0ODw"; // bytes 00..0f

describe("derived links (design §3 fixed vectors)", () => {
  it.each([
    [
      "invitation",
      "cxwEUNyO7SqfxuEqsSf0PDrsPu4y4tDf1LOK0XV8MV4",
      "f6272d9608c4f3399d98e3db2490f1bcbf182914ead58e16020665b58ba947c5",
    ],
    [
      "preboarding",
      "q2mONSIi7PGucidNKkEVMGlddKUaj6tFVHWWZw-hdk4",
      "f129c06cd583b87068cfb9addd916dddf51c2ca2416e9daead60a945ee7fc104",
    ],
  ] as const)("%s", async (purpose, token, hash) => {
    const derived = await deriveLinkToken(SECRET, purpose, NONCE);
    expect(derived).toBe(token);
    expect(await hashLinkToken(derived)).toBe(hash);
  });

  it("separates purposes and nonces", async () => {
    const a = await deriveLinkToken(SECRET, "invitation", NONCE);
    const b = await deriveLinkToken(SECRET, "survey", NONCE);
    const c = await deriveLinkToken(SECRET, "invitation", generateLinkNonce());
    expect(new Set([a, b, c]).size).toBe(3);
  });

  it("rejects a missing secret and malformed nonces", async () => {
    await expect(deriveLinkToken("", "invitation", NONCE)).rejects.toThrow("link_secret_missing");
    await expect(deriveLinkToken(SECRET, "invitation", "short")).rejects.toThrow("invalid_nonce");
    await expect(deriveLinkToken(SECRET, "invitation", `${NONCE.slice(0, 21)}+`)).rejects.toThrow(
      "invalid_nonce",
    );
  });

  it("generates 22-char base64url nonces and consistent new links", async () => {
    const nonce = generateLinkNonce();
    expect(isLinkNonce(nonce)).toBe(true);
    const link = await newDerivedLink("preboarding", SECRET);
    expect(link.token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(link.token).toBe(await deriveLinkToken(SECRET, "preboarding", link.nonce));
    expect(link.tokenHash).toBe(await hashLinkToken(link.token));
  });
});

describe("isIssuedLinkHash (a caller-chosen hash never passes)", () => {
  it("accepts the hash the server derives for the nonce", async () => {
    const hash = await hashLinkToken(await deriveLinkToken(SECRET, "portal_invite", NONCE));
    expect(await isIssuedLinkHash("portal_invite", NONCE, hash, SECRET)).toBe(true);
  });

  it("rejects a planted token hash, another purpose, a bad nonce or no secret", async () => {
    const planted = await hashLinkToken("AttackerChosenToken_0123456789abcdefghijklm");
    expect(await isIssuedLinkHash("portal_invite", NONCE, planted, SECRET)).toBe(false);
    const other = await hashLinkToken(await deriveLinkToken(SECRET, "survey", NONCE));
    expect(await isIssuedLinkHash("portal_invite", NONCE, other, SECRET)).toBe(false);
    const hash = await hashLinkToken(await deriveLinkToken(SECRET, "portal_invite", NONCE));
    expect(await isIssuedLinkHash("portal_invite", "short", hash, SECRET)).toBe(false);
    expect(await isIssuedLinkHash("portal_invite", undefined, hash, SECRET)).toBe(false);
    expect(await isIssuedLinkHash("portal_invite", NONCE, hash, "")).toBe(false);
    expect(await isIssuedLinkHash("portal_invite", NONCE, "x".repeat(64), SECRET)).toBe(false);
  });
});

describe("checkIssuedLink (use-time check before the public RPCs)", () => {
  const lookup = (data: unknown, error: { code?: string } | null = null) => {
    const calls: [string, Record<string, unknown>][] = [];
    const rpc = async (fn: string, args: Record<string, unknown>) => {
      calls.push([fn, args]);
      return { data, error };
    };
    return { rpc, calls };
  };

  it("is issued only when the stored nonce re-derives the hash", async () => {
    const token = await deriveLinkToken(SECRET, "signature", NONCE);
    const hash = await hashLinkToken(token);
    const ok = lookup({ found: true, nonce: NONCE });
    expect(await checkIssuedLink(ok.rpc, "signature", hash, () => SECRET)).toBe("issued");
    expect(ok.calls).toEqual([
      ["link_token_nonce", { p_purpose: "signature", p_token_hash: hash }],
    ]);
    // Planted: the hash of a caller-chosen token stored next to any nonce.
    const planted = await hashLinkToken("AttackerChosenToken_0123456789abcdefghijklm");
    expect(await checkIssuedLink(ok.rpc, "signature", planted, () => SECRET)).toBe("rejected");
    // Same nonce, other purpose (survey token used on a signature link).
    const survey = await hashLinkToken(await deriveLinkToken(SECRET, "survey", NONCE));
    expect(await checkIssuedLink(ok.rpc, "signature", survey, () => SECRET)).toBe("rejected");
  });

  it("fails closed: unknown hash, null nonce, missing secret; failed on a database error", async () => {
    const hash = await hashLinkToken(await deriveLinkToken(SECRET, "buddy_kit", NONCE));
    const secret = () => SECRET;
    expect(await checkIssuedLink(lookup({ found: false }).rpc, "buddy_kit", hash, secret)).toBe(
      "rejected",
    );
    expect(await checkIssuedLink(lookup(null).rpc, "buddy_kit", hash, secret)).toBe("rejected");
    expect(
      await checkIssuedLink(lookup({ found: true, nonce: null }).rpc, "buddy_kit", hash, secret),
    ).toBe("rejected");
    const missing = () => {
      throw new Error("link_secret_missing");
    };
    expect(
      await checkIssuedLink(lookup({ found: true, nonce: NONCE }).rpc, "buddy_kit", hash, missing),
    ).toBe("rejected");
    expect(
      await checkIssuedLink(lookup(null, { code: "XX000" }).rpc, "buddy_kit", hash, secret),
    ).toBe("failed");
  });
});

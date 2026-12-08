/**
 * Derived links (B4, decision 3; design §3). Links that travel by mail are not random: the
 * token is `base64url(HMAC-SHA256(LINK_SIGNING_SECRET, "<purpose>:<nonce>"))`, and the
 * database keeps only the nonce and `sha256(token)`. Without the Worker secret, whoever reads
 * the database or a backup cannot build a valid link. Web Crypto only (no dependencies).
 */
import { serverEnv } from "../env";

export type LinkPurpose =
  | "invitation"
  | "preboarding"
  | "survey"
  | "signature"
  | "buddy_kit"
  | "portal_invite"
  | "absence_action"
  | "pulse";

const NONCE = /^[A-Za-z0-9_-]{22}$/;

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (const b of bytes) bin += String.fromCharCode(b);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

/** 16 random bytes → base64url without padding (22 chars). */
export function generateLinkNonce(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(16)));
}

export function isLinkNonce(value: unknown): value is string {
  return typeof value === "string" && NONCE.test(value);
}

/** base64url(HMAC-SHA256(key = utf8(secret), msg = utf8(`${purpose}:${nonce}`))), 43 chars. */
export async function deriveLinkToken(
  secret: string,
  purpose: LinkPurpose,
  nonce: string,
): Promise<string> {
  if (!secret) throw new Error("link_secret_missing");
  if (!isLinkNonce(nonce)) throw new Error("invalid_nonce");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`${purpose}:${nonce}`));
  return toBase64Url(new Uint8Array(mac));
}

/** sha256(utf8(token)) in lower-case hex (64), identical to the B2/B3 `token_hash`. */
export async function hashLinkToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}

/**
 * True only if `tokenHash` is the hash of the token the server derives for `nonce`. RPCs that
 * an authenticated caller can reach store whatever nonce and hash they are given; without
 * LINK_SIGNING_SECRET a caller cannot produce a pair that passes, so a link is honoured only
 * if this server issued it.
 */
export async function isIssuedLinkHash(
  purpose: LinkPurpose,
  nonce: unknown,
  tokenHash: string,
  secret: string,
): Promise<boolean> {
  if (!secret || !isLinkNonce(nonce) || !/^[0-9a-f]{64}$/.test(tokenHash)) return false;
  const expected = await hashLinkToken(await deriveLinkToken(secret, purpose, nonce));
  let diff = 0;
  for (let i = 0; i < expected.length; i++)
    diff |= expected.charCodeAt(i) ^ tokenHash.charCodeAt(i);
  return diff === 0;
}

/** New nonce, its token (with LINK_SIGNING_SECRET) and the hash the RPC stores. */
export async function newDerivedLink(
  purpose: LinkPurpose,
  secret: string = serverEnv.linkSigningSecret,
): Promise<{ nonce: string; token: string; tokenHash: string }> {
  const nonce = generateLinkNonce();
  const token = await deriveLinkToken(secret, purpose, nonce);
  return { nonce, token, tokenHash: await hashLinkToken(token) };
}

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
  | "pulse"
  | "recruiting_public_apply";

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

/** Purposes whose stored nonce `link_token_nonce` can read. */
export type CheckedLinkPurpose = Extract<LinkPurpose, "signature" | "buddy_kit">;

export type LinkRpc = (
  fn: string,
  args: Record<string, unknown>,
) => Promise<{ data: unknown; error: { code?: string } | null }>;

/**
 * Use-time check of a derived link, before any public RPC of its flow. The issuing RPCs
 * (send_document_for_signature, issue_signature_link, send_generated_document_for_signature,
 * dispatch_payslip_items, reissue_payslip_links, assign_onboarding_buddy) are callable by
 * `authenticated` and store whatever pair they are given, so a member could plant the hash of a
 * token of their choosing. Only a stored nonce that
 * re-derives this hash with LINK_SIGNING_SECRET is `issued`; an unknown hash, a mismatch or a
 * missing secret is `rejected` (fail closed, the public RPC is never called). `failed` is a
 * database error.
 */
export async function checkIssuedLink(
  rpc: LinkRpc,
  purpose: CheckedLinkPurpose,
  tokenHash: string,
  linkSecret: () => string,
): Promise<"issued" | "rejected" | "failed"> {
  const { data, error } = await rpc("link_token_nonce", {
    p_purpose: purpose,
    p_token_hash: tokenHash,
  });
  if (error) {
    console.error("links.nonce_lookup_failed", error.code);
    return "failed";
  }
  const r = (data && typeof data === "object" ? data : {}) as Record<string, unknown>;
  if (r.found !== true) return "rejected";
  let secret: string;
  try {
    secret = linkSecret();
  } catch {
    console.error("links.link_secret_missing");
    return "rejected";
  }
  return (await isIssuedLinkHash(purpose, r.nonce, tokenHash, secret)) ? "issued" : "rejected";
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

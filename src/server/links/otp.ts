/**
 * One-time signing code (docs/B6-DESIGN.md §3.2). The 6-digit code is derived, never stored
 * nor queued: the database keeps `otp_nonce` and `sha256(token_hash:code)`, and the mail
 * worker derives the code again from the nonce with LINK_SIGNING_SECRET when it renders the
 * mail. Web Crypto only.
 */
import { generateLinkNonce, isLinkNonce } from ".";

const CODE = /^[0-9]{6}$/;
const HEX64 = /^[0-9a-f]{64}$/;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

export function isSignatureOtp(value: unknown): value is string {
  return typeof value === "string" && CODE.test(value);
}

/** HMAC-SHA256(secret, `signature-otp:${nonce}`) → first 4 bytes big-endian → mod 10^6. */
export async function deriveSignatureOtp(secret: string, otpNonce: string): Promise<string> {
  if (!secret) throw new Error("link_secret_missing");
  if (!isLinkNonce(otpNonce)) throw new Error("invalid_nonce");
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey(
    "raw",
    enc.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  const mac = await crypto.subtle.sign("HMAC", key, enc.encode(`signature-otp:${otpNonce}`));
  const n = new DataView(mac).getUint32(0, false) % 1_000_000;
  return String(n).padStart(6, "0");
}

/** sha256(utf8(`${tokenHash}:${code}`)) in lower-case hex; what the RPCs store and compare. */
export async function hashSignatureOtp(tokenHash: string, code: string): Promise<string> {
  if (!HEX64.test(tokenHash)) throw new Error("invalid_token_hash");
  if (!isSignatureOtp(code)) throw new Error("invalid_code");
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(`${tokenHash}:${code}`),
  );
  return toHex(new Uint8Array(digest));
}

/** New code for a link: the nonce to store, its hash, and the code (never returned to a client). */
export async function newSignatureOtp(
  secret: string,
  tokenHash: string,
): Promise<{ nonce: string; hash: string }> {
  const nonce = generateLinkNonce();
  const code = await deriveSignatureOtp(secret, nonce);
  return { nonce, hash: await hashSignatureOtp(tokenHash, code) };
}

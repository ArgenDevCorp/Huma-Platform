/**
 * Step logic of the public signing page (docs/B6-DESIGN.md §8). Pure, so it is unit tested:
 * the document has to be opened before asking for the code, and the code has to be verified
 * before the consent and the decline become available.
 */
import type { OpenSignature } from "./types";

export type SigningStep = "open_document" | "request_code" | "verify_code" | "consent" | "final";

export function currentStep(
  s: Pick<OpenSignature, "status" | "viewed" | "otp">,
  local: { viewed?: boolean; codeSent?: boolean; verified?: boolean } = {},
): SigningStep {
  if (s.status !== "pending") return "final";
  if (local.verified || s.otp.verified) return "consent";
  if (!(local.viewed || s.viewed)) return "open_document";
  if (local.codeSent || s.otp.expiresAt) return "verify_code";
  return "request_code";
}

/** First and last 8 hex characters, for the compact display of a SHA-256. */
export function shortSha(sha256: string): string {
  return sha256.length > 20 ? `${sha256.slice(0, 8)}…${sha256.slice(-8)}` : sha256;
}

/** Splits a SHA-256 in two lines of 32 characters (constancia, detail panels). */
export function shaLines(sha256: string): [string, string] {
  return [sha256.slice(0, 32), sha256.slice(32)];
}

/**
 * es-AR time formats end in "p. m." / "a. m.": drop that final period when the formatted date
 * is interpolated before a sentence's own period (avoids "4:21 p. m..").
 */
export function withoutTrailingPeriod(text: string): string {
  return text.replace(/\.+$/, "");
}

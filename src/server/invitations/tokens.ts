/** Invitation tokens: the raw token travels only in the link; the database keeps its sha256. */
import { serverEnv } from "../env";
import { deriveLinkToken, newDerivedLink } from "../links";

export const INVITE_TTL_DAYS = 7;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function toBase64Url(bytes: Uint8Array): string {
  return btoa(String.fromCharCode(...bytes))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
}

/** 32 random bytes, base64url encoded. */
export function generateInviteToken(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** Lower-case sha256 hex (64 chars), matching invitations.token_hash. */
export async function hashInviteToken(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return toHex(new Uint8Array(digest));
}

export function inviteExpiry(now = new Date()): string {
  return new Date(now.getTime() + INVITE_TTL_DAYS * 24 * 60 * 60 * 1000).toISOString();
}

export function acceptInviteLink(appUrl: string, token: string): string {
  const url = new URL("/auth/accept-invite", appUrl);
  url.searchParams.set("token", token);
  return url.toString();
}

/**
 * Derived invitation links (B4, decision 3): the token is HMAC(LINK_SIGNING_SECRET,
 * "invitation:<nonce>") and the database keeps only the nonce and the hash, so the link can be
 * recomputed for "copy" / "resend" without ever storing it.
 */
export async function newInviteLink(
  secret?: string,
): Promise<{ nonce: string; token: string; tokenHash: string }> {
  return newDerivedLink("invitation", secret ?? serverEnv.linkSigningSecret);
}

/** Recomputes the acceptance link of an invitation from its stored nonce. */
export async function inviteLinkFromNonce(
  appUrl: string,
  nonce: string,
  secret?: string,
): Promise<string> {
  const token = await deriveLinkToken(secret ?? serverEnv.linkSigningSecret, "invitation", nonce);
  return acceptInviteLink(appUrl, token);
}

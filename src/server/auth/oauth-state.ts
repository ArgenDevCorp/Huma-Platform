/**
 * B21 T6 (decision 16): PKCE and the signed `huma-oauth` cookie. The cookie is signed (HMAC with
 * LINK_SIGNING_SECRET), not encrypted: it holds the verifier and ids the browser may see, never
 * the invitation token. Scoped to `/auth/callback`, 10 minutes.
 */
import { clearCookie, readSignedCookie, writeSignedCookie } from "./cookies";

export const OAUTH_COOKIE = "huma-oauth";
export const OAUTH_COOKIE_PURPOSE = "oauth-state:v1:";
export const OAUTH_COOKIE_PATH = "/auth/callback";
export const OAUTH_TTL_SECONDS = 600;

export type OAuthProvider = "google" | "microsoft";
export type OAuthIntent = "login" | "accept" | "accept_portal" | "test";

export type OAuthState = {
  verifier: string;
  provider: OAuthProvider;
  intent: OAuthIntent;
  /** `accept`: invitation id. */
  invitationId?: string;
  /** `accept_portal`: sha256 of the portal link token (the RPCs take the hash, never the token). */
  portalTokenHash?: string;
  /** User pre-created for this flow (decision 20), to clean up on `email_mismatch`. */
  placeholderUserId?: string;
  redirect: string;
  initiatorUserId: string | null;
  /** Epoch ms; decision 21 bis compares identity and user creation against it. */
  startedAt: number;
};

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/** 32 random bytes, base64url (43 characters, within RFC 7636's 43..128). */
export function createCodeVerifier(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

/** S256 challenge: base64url(SHA-256(verifier)). */
export async function codeChallengeS256(verifier: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  return toBase64Url(new Uint8Array(digest));
}

export async function writeOAuthState(state: OAuthState, key: string): Promise<void> {
  await writeSignedCookie(OAUTH_COOKIE, OAUTH_COOKIE_PURPOSE, state, {
    ttlSeconds: OAUTH_TTL_SECONDS,
    key,
    path: OAUTH_COOKIE_PATH,
  });
}

const PROVIDERS = new Set(["google", "microsoft"]);
const INTENTS = new Set(["login", "accept", "accept_portal", "test"]);

/** Reads and always deletes the cookie (one use). Null if absent, tampered or expired. */
export async function takeOAuthState(key: string): Promise<OAuthState | null> {
  const state = await readSignedCookie<OAuthState>(OAUTH_COOKIE, OAUTH_COOKIE_PURPOSE, key);
  clearCookie(OAUTH_COOKIE, OAUTH_COOKIE_PATH);
  if (
    !state ||
    typeof state.verifier !== "string" ||
    !PROVIDERS.has(state.provider) ||
    !INTENTS.has(state.intent) ||
    typeof state.startedAt !== "number" ||
    typeof state.redirect !== "string"
  ) {
    return null;
  }
  return state;
}

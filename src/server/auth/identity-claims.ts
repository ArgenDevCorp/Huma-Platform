/**
 * B21 T6 (decision 17): provider claims, read only from `auth.admin.getUserById` →
 * `identities[]` (secret key), never from `user_metadata`, which the user can edit.
 *
 * PROVISIONAL (P4/P5 of T1b are pending, they need the real Google and Entra apps): the claim
 * keys (`identity_data.custom_claims.hd`, `.tid`, `.oid`, `.xms_edov`) follow Supabase's
 * oidc.go. Everything fails closed: a missing email, an unverified one or, for Microsoft, a
 * missing `tid` / `oid` / `xms_edov` rejects the sign-in.
 */
import type { OAuthProvider } from "./oauth-state";

/** Supabase provider names. */
export const SUPABASE_PROVIDER: Record<OAuthProvider, "google" | "azure"> = {
  google: "google",
  microsoft: "azure",
};

/** Tenant of personal Microsoft accounts (decision 15: work accounts only in v1). */
export const MSA_TENANT_ID = "9188040d-6c67-4c5b-b112-36a304b66dad";

export type RawIdentity = {
  provider?: string;
  id?: string;
  identity_id?: string;
  created_at?: string | null;
  updated_at?: string | null;
  last_sign_in_at?: string | null;
  identity_data?: Record<string, unknown> | null;
};

export type ProviderClaims = {
  provider: OAuthProvider;
  /** Google `sub`; Microsoft `oid` (stable per tenant). */
  subject: string;
  /** Google `hd` (null for consumer accounts); Microsoft `tid`. */
  tenant: string | null;
  email: string;
  emailVerified: boolean;
  identityCreatedAt: string | null;
};

export type ClaimsError =
  | "no_identity"
  | "stale_identity"
  | "email_mismatch"
  | "email_unverified"
  | "personal_account";

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 && v.length <= 320 ? v : null;
}

function truthy(v: unknown): boolean {
  return v === true || v === "true" || v === 1 || v === "1";
}

/**
 * When an identity was last used. GoTrue (v2.199) bumps only `updated_at` when an existing
 * identity signs in again (it rewrites `last_sign_in_at` with its old value), and sets both on
 * a new one, so the newest of the three is the real last use.
 */
export function identityLastUsed(identity: RawIdentity): number {
  const times = [identity.last_sign_in_at, identity.updated_at, identity.created_at]
    .map((t) => Date.parse(t ?? ""))
    .filter((t) => !Number.isNaN(t));
  return times.length ? Math.max(...times) : Number.NaN;
}

/** The provider's identity used most recently. */
export function pickIdentity(
  identities: RawIdentity[] | null | undefined,
  provider: OAuthProvider,
): RawIdentity | null {
  const name = SUPABASE_PROVIDER[provider];
  const own = (identities ?? []).filter((i) => i.provider === name);
  if (own.length === 0) return null;
  return own.reduce((best, i) => (identityLastUsed(i) > identityLastUsed(best) ? i : best));
}

/** Clock skew tolerated between the Worker (`startedAt`) and Supabase Auth (identity times). */
export const FLOW_SKEW_MS = 60_000;

/**
 * The identity this flow actually used: the most recently used identity of the user across
 * every provider. It must belong to the provider of the state cookie and have been used after
 * the flow started. Otherwise the authorize URL was edited (`provider=azure` → `google`) and the
 * claims of an old identity of the expected provider would be read: null (fail closed).
 */
export function flowIdentity(
  identities: RawIdentity[] | null | undefined,
  provider: OAuthProvider,
  startedAt: number,
): RawIdentity | null {
  const all = (identities ?? []).filter((i) => !Number.isNaN(identityLastUsed(i)));
  if (all.length === 0) return null;
  const newest = all.reduce((best, i) => (identityLastUsed(i) > identityLastUsed(best) ? i : best));
  if (newest.provider !== SUPABASE_PROVIDER[provider]) return null;
  if (identityLastUsed(newest) < startedAt - FLOW_SKEW_MS) return null;
  return newest;
}

export function readClaims(
  identities: RawIdentity[] | null | undefined,
  provider: OAuthProvider,
  userEmail: string | null | undefined,
  startedAt: number,
): { ok: true; claims: ProviderClaims } | { ok: false; error: ClaimsError } {
  if (!pickIdentity(identities, provider)) return { ok: false, error: "no_identity" };
  const identity = flowIdentity(identities, provider, startedAt);
  if (!identity) return { ok: false, error: "stale_identity" };
  const data = identity.identity_data ?? {};
  const custom = (
    data.custom_claims && typeof data.custom_claims === "object" ? data.custom_claims : {}
  ) as Record<string, unknown>;
  const email = str(data.email)?.toLowerCase() ?? null;
  if (!email || !userEmail || email !== userEmail.toLowerCase()) {
    return { ok: false, error: "email_mismatch" };
  }
  if (provider === "google") {
    const subject = str(data.sub) ?? str(data.provider_id) ?? str(identity.id);
    if (!subject) return { ok: false, error: "no_identity" };
    if (!truthy(data.email_verified)) return { ok: false, error: "email_unverified" };
    const hd = str(custom.hd)?.toLowerCase() ?? null;
    return {
      ok: true,
      claims: {
        provider,
        subject,
        tenant: hd,
        email,
        emailVerified: true,
        identityCreatedAt: identity.created_at ?? null,
      },
    };
  }
  const tid = str(custom.tid)?.toLowerCase() ?? null;
  const oid = str(custom.oid);
  if (!tid || !oid) return { ok: false, error: "no_identity" };
  if (tid === MSA_TENANT_ID) return { ok: false, error: "personal_account" };
  // Without xms_edov Supabase treats any email as verified (decision 15): required.
  if (!truthy(custom.xms_edov)) return { ok: false, error: "email_unverified" };
  return {
    ok: true,
    claims: {
      provider,
      subject: oid,
      tenant: tid,
      email,
      emailVerified: true,
      identityCreatedAt: identity.created_at ?? null,
    },
  };
}

/**
 * Decision 21 bis (PROVISIONAL until P3d): the provider identity was created during this flow
 * on a user that already existed before it.
 */
export function linkedToExistingUser(input: {
  identityCreatedAt: string | null;
  userCreatedAt: string | null | undefined;
  startedAt: number;
}): boolean {
  const identity = Date.parse(input.identityCreatedAt ?? "");
  const user = Date.parse(input.userCreatedAt ?? "");
  if (Number.isNaN(identity) || Number.isNaN(user)) return false;
  return identity >= input.startedAt - 1000 && user < input.startedAt;
}

/** `app_metadata` key (only the secret key writes it) with the provider identities already reviewed. */
export const IDENTITIES_ACK_KEY = "huma_identities_acked";

/** Identities created this long after the user count as linked to an existing account. */
export const LINK_GAP_MS = 10_000;

const ACK_LIMIT = 50;

function identityKey(identity: RawIdentity): string | null {
  return (
    str(identity.identity_id) ??
    (identity.provider && str(identity.id) ? `${identity.provider}:${identity.id}` : null)
  );
}

function isProviderIdentity(identity: RawIdentity): boolean {
  return !!identity.provider && identity.provider !== "email" && identity.provider !== "phone";
}

export function acknowledgedIdentities(appMetadata: unknown): Set<string> {
  const raw =
    appMetadata && typeof appMetadata === "object"
      ? (appMetadata as Record<string, unknown>)[IDENTITIES_ACK_KEY]
      : null;
  return new Set(Array.isArray(raw) ? raw.filter((v): v is string => typeof v === "string") : []);
}

/**
 * Decision 21 bis, independent of the flow that linked the identity: a Google / Microsoft
 * identity linked to an account that existed before it and never reviewed by a successful
 * callback (Supabase links it in its own /callback, before HUMA sees anything, so a callback
 * that failed or never happened must not skip the reset). A HUMA placeholder (no credentials of
 * anyone) is not "an existing account".
 */
export function unacknowledgedLink(input: {
  identities: RawIdentity[] | null | undefined;
  appMetadata: unknown;
  userCreatedAt: string | null | undefined;
}): boolean {
  const meta = (input.appMetadata ?? {}) as Record<string, unknown>;
  if (meta.huma_placeholder === true) return false;
  const user = Date.parse(input.userCreatedAt ?? "");
  if (Number.isNaN(user)) return false;
  const acked = acknowledgedIdentities(input.appMetadata);
  return (input.identities ?? []).some((i) => {
    if (!isProviderIdentity(i)) return false;
    const key = identityKey(i);
    if (key && acked.has(key)) return false;
    const created = Date.parse(i.created_at ?? "");
    // Without a creation time it cannot be told apart from a planted link: treat it as one.
    return Number.isNaN(created) || created - user > LINK_GAP_MS;
  });
}

/** The acknowledgement list after a successful callback, or null when nothing changes. */
export function nextAcknowledged(
  identities: RawIdentity[] | null | undefined,
  appMetadata: unknown,
): string[] | null {
  const acked = acknowledgedIdentities(appMetadata);
  const keys = (identities ?? [])
    .filter(isProviderIdentity)
    .map(identityKey)
    .filter((k): k is string => !!k);
  if (keys.every((k) => acked.has(k))) return null;
  return [...new Set(keys)].slice(0, ACK_LIMIT);
}

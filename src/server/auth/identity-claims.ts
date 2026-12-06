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
  | "email_mismatch"
  | "email_unverified"
  | "personal_account";

function str(v: unknown): string | null {
  return typeof v === "string" && v.length > 0 && v.length <= 320 ? v : null;
}

function truthy(v: unknown): boolean {
  return v === true || v === "true" || v === 1 || v === "1";
}

/** The provider's identity with the newest `last_sign_in_at` (the one this flow just used). */
export function pickIdentity(
  identities: RawIdentity[] | null | undefined,
  provider: OAuthProvider,
): RawIdentity | null {
  const name = SUPABASE_PROVIDER[provider];
  const own = (identities ?? []).filter((i) => i.provider === name);
  if (own.length === 0) return null;
  return own.reduce((best, i) =>
    Date.parse(i.last_sign_in_at ?? "") > Date.parse(best.last_sign_in_at ?? "") ? i : best,
  );
}

export function readClaims(
  identities: RawIdentity[] | null | undefined,
  provider: OAuthProvider,
  userEmail: string | null | undefined,
): { ok: true; claims: ProviderClaims } | { ok: false; error: ClaimsError } {
  const identity = pickIdentity(identities, provider);
  if (!identity) return { ok: false, error: "no_identity" };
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

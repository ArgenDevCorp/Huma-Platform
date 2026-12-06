/**
 * Wiring of the OAuth callback hooks (B21 part C): `sso_record_login` before the access step,
 * the `sso` step, and the tenant check of decision 30 when accepting an invitation into an
 * organization that requires SSO.
 */
import { createAdminClient } from "../supabase";
import type { InvitationRow } from "./actions";
import type { ProviderClaims } from "./identity-claims";
import type { CallbackDeps } from "./oauth";
import { getAccessStep, recordSsoLogin } from "./sso-policy";

type ConnectionRow = {
  provider: "google" | "microsoft";
  google_hosted_domains: string[] | null;
  microsoft_tenant_id: string | null;
};

/** Pure: whether the claims match one of the active connections. */
export function claimsMatchConnections(claims: ProviderClaims, rows: ConnectionRow[]): boolean {
  const tenant = claims.tenant?.toLowerCase() ?? null;
  if (!tenant || !claims.emailVerified) return false;
  return rows.some((r) =>
    r.provider !== claims.provider
      ? false
      : r.provider === "google"
        ? (r.google_hosted_domains ?? []).includes(tenant)
        : r.microsoft_tenant_id?.toLowerCase() === tenant,
  );
}

export async function ssoAllowsInvitation(
  invitation: InvitationRow,
  claims: ProviderClaims,
): Promise<boolean> {
  if (invitation.role === "owner") return true;
  const admin = createAdminClient();
  const { data: org, error } = await admin
    .from("organizations")
    .select("sso_required_at")
    .eq("id", invitation.organization_id)
    .maybeSingle();
  if (error) {
    console.error("auth.sso.invitation_check_error", error.code);
    return false;
  }
  if (!org?.sso_required_at) return true;
  const { data: rows, error: connError } = await admin
    .from("org_sso_connections")
    .select("provider, google_hosted_domains, microsoft_tenant_id")
    .eq("organization_id", invitation.organization_id)
    .eq("status", "active");
  if (connError) {
    console.error("auth.sso.invitation_check_error", connError.code);
    return false;
  }
  return claimsMatchConnections(claims, (rows ?? []) as ConnectionRow[]);
}

export function defaultCallbackDeps(): CallbackDeps {
  return {
    recordSso: recordSsoLogin,
    accessStep: getAccessStep,
    ssoAllowsInvitation,
  };
}

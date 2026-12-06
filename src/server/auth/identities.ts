/**
 * B21 T7: the user's linked sign-in identities, for "Mi cuenta" (read-only in v1). Only the
 * provider and dates leave the server: never the subject, tenant or other claims.
 */
import { createAdminClient } from "../supabase";

export type MyIdentity = {
  provider: "email" | "google" | "microsoft" | "other";
  createdAt: string | null;
  lastSignInAt: string | null;
};

const NAMES: Record<string, MyIdentity["provider"]> = {
  email: "email",
  google: "google",
  azure: "microsoft",
};

export async function listMyIdentities(userId: string): Promise<MyIdentity[]> {
  const { data, error } = await createAdminClient().auth.admin.getUserById(userId);
  if (error || !data.user) {
    console.error("auth.identities.read_failed");
    return [];
  }
  return (data.user.identities ?? []).map((i) => ({
    provider: NAMES[i.provider] ?? "other",
    createdAt: i.created_at ?? null,
    lastSignInAt: i.last_sign_in_at ?? null,
  }));
}

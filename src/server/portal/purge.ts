/**
 * Daily purge of portal-only users left without access (B14 decision 5; Ley 25.326 art. 4
 * inc. 7). The RPC lists users with no membership (any status) and no live portal account anywhere
 * whose last account was revoked more than 90 days ago; each one is checked again right before
 * it is deleted from Supabase Auth. Audit rows carry ids only.
 */
import { writeAudit } from "../auth/audit";
import { createAdminClient } from "../supabase";

export const PURGE_AFTER_DAYS = 90;
export const PURGE_MAX_USERS = 20;

export type PurgeDeps = {
  orphans: (revokedBefore: string, limit: number) => Promise<string[]>;
  /** True if the user still has a membership (any status) or a live portal account. */
  stillLinked: (userId: string) => Promise<boolean>;
  deleteUser: (userId: string) => Promise<boolean>;
  audit: (userId: string) => Promise<void>;
};

export const defaultPurgeDeps = (): PurgeDeps => {
  const db = createAdminClient();
  return {
    orphans: async (revokedBefore, limit) => {
      const { data, error } = await db.rpc("portal_orphan_users", {
        p_revoked_before: revokedBefore,
        p_limit: limit,
      });
      if (error) throw new Error(`portal_orphan_users:${error.code}`);
      return ((data ?? []) as unknown[]).map(String);
    },
    stillLinked: async (userId) => {
      const [m, a] = await Promise.all([
        db
          .from("memberships")
          .select("id", { count: "exact", head: true })
          // Any membership keeps the user: a suspended one is reversible and would cascade.
          .eq("user_id", userId),
        db
          .from("employee_accounts")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId)
          .is("revoked_at", null),
      ]);
      if (m.error || a.error) return true; // fail closed: never delete on a read error
      return (m.count ?? 0) > 0 || (a.count ?? 0) > 0;
    },
    deleteUser: async (userId) => {
      const { error } = await db.auth.admin.deleteUser(userId);
      if (error) console.error("portal.purge.delete_failed", error.code);
      return !error;
    },
    audit: (userId) =>
      writeAudit({
        action: "employee_account.user_purged",
        targetType: "user",
        targetId: userId,
      }),
  };
};

export async function purgeOrphanPortalUsers(
  deps: PurgeDeps,
  now: Date,
): Promise<{ deleted: number; kept: number }> {
  const cut = new Date(now.getTime() - PURGE_AFTER_DAYS * 86_400_000).toISOString();
  const ids = await deps.orphans(cut, PURGE_MAX_USERS);
  let deleted = 0;
  let kept = 0;
  for (const id of ids.slice(0, PURGE_MAX_USERS)) {
    if (await deps.stillLinked(id)) {
      kept++;
      continue;
    }
    if (await deps.deleteUser(id)) {
      deleted++;
      await deps.audit(id);
    }
  }
  return { deleted, kept };
}

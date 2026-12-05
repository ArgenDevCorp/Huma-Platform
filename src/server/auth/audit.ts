import { getRequestIP } from "@tanstack/react-start/server";
import { createAdminClient } from "../supabase";

type AuditEntry = {
  organizationId?: string | null;
  actorUserId?: string | null;
  action: string;
  targetType?: string;
  targetId?: string;
  metadata?: Record<string, unknown>;
};

/**
 * Appends to audit_log with the service role (schema `private` is not exposed
 * through the Data API, so private.write_audit is not reachable from here).
 * Failures are logged, never thrown: auditing must not break the user flow.
 */
export async function writeAudit(entry: AuditEntry): Promise<void> {
  let ip: string | null = null;
  try {
    ip = getRequestIP({ xForwardedFor: true }) ?? null;
  } catch {
    ip = null;
  }
  const { error } = await createAdminClient()
    .from("audit_log")
    .insert({
      organization_id: entry.organizationId ?? null,
      actor_user_id: entry.actorUserId ?? null,
      action: entry.action,
      target_type: entry.targetType ?? null,
      target_id: entry.targetId ?? null,
      metadata: entry.metadata ?? {},
      // inet column: drop values Postgres would reject instead of failing the insert.
      ip: ip && /^[0-9a-fA-F:.]+$/.test(ip) ? ip : null,
    });
  if (error) console.error("audit: insert failed", entry.action, error.message);
}

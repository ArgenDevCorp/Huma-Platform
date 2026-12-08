import { clientIp } from "../request-ip";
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
  const error = await insertAudit(entry);
  if (error) console.error("audit: insert failed", entry.action, error);
}

/** Raised by writeAuditOrFail when the entry could not be stored. */
export class AuditWriteError extends Error {
  constructor(action: string) {
    super(`audit: insert failed (${action})`);
    this.name = "AuditWriteError";
  }
}

/**
 * Fail-closed variant for reads that expose data (decrypted sensitive values, exports): the
 * caller must write it before returning the data, so nothing leaves without its entry.
 */
export async function writeAuditOrFail(entry: AuditEntry): Promise<void> {
  const error = await insertAudit(entry);
  if (!error) return;
  console.error("audit: insert failed", entry.action, error);
  throw new AuditWriteError(entry.action);
}

/** Returns the error message, or null once the row is stored. Never throws. */
async function insertAudit(entry: AuditEntry): Promise<string | null> {
  try {
    const { error } = await createAdminClient()
      .from("audit_log")
      .insert({
        organization_id: entry.organizationId ?? null,
        actor_user_id: entry.actorUserId ?? null,
        action: entry.action,
        target_type: entry.targetType ?? null,
        target_id: entry.targetId ?? null,
        metadata: entry.metadata ?? {},
        ip: clientIp(),
      });
    return error ? error.message : null;
  } catch (error) {
    return error instanceof Error ? error.message : "unknown error";
  }
}

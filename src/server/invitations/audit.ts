import { writeAudit as appendAudit } from "../auth/audit";

/** Audit entry for invitation/membership changes; the actor is always the verified caller. */
export function writeAudit(entry: {
  orgId: string;
  actorUserId: string;
  action: string;
  targetType: string;
  targetId: string;
  metadata?: Record<string, unknown>;
}): Promise<void> {
  return appendAudit({
    organizationId: entry.orgId,
    actorUserId: entry.actorUserId,
    action: entry.action,
    targetType: entry.targetType,
    targetId: entry.targetId,
    metadata: entry.metadata,
  });
}

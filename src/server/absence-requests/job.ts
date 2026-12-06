/**
 * Approval mails and the request jobs (B14 decisions 19 and 23). Links are derived here, with
 * the Worker secret, and only `{assignmentId, tokenHash, tokenNonce}` reaches the
 * `service_role`-only `absence_assignment_notify`, which is idempotent per assignment.
 *
 * - `notifyAssignments`: right after submit / update / reassign (best effort) and from the sweep.
 * - `runAbsenceRequestsJob` (cron `absence_requests.run`, every minute, before `email.drain`):
 *   one read of up to 50 unnotified assignments and one notify call for all of them; at minute
 *   10 of each quarter, also `run_absence_request_jobs` (escalation, reminders, clean-up).
 * Tokens and hashes are never logged.
 */
import { newDerivedLink } from "../links";
import { createAdminClient } from "../supabase";

type RpcResult = { data: unknown; error: { code?: string; message?: string } | null };

export type AbsenceJobDeps = {
  rpc: (fn: string, args: Record<string, unknown>) => Promise<RpcResult>;
  newLink: () => Promise<{ nonce: string; tokenHash: string }>;
};

export const defaultAbsenceJobDeps = (): AbsenceJobDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  newLink: () => newDerivedLink("absence_action"),
});

export const MAX_NOTIFY_BATCH = 50;

export type NotifyResult = { assignmentId: string; status: string };

export async function notifyAssignments(
  ids: readonly string[],
  ip: string | null,
  deps: AbsenceJobDeps = defaultAbsenceJobDeps(),
): Promise<NotifyResult[]> {
  const unique = [...new Set(ids)].slice(0, MAX_NOTIFY_BATCH);
  if (unique.length === 0) return [];
  const items = await Promise.all(
    unique.map(async (assignmentId) => {
      const link = await deps.newLink();
      return { assignmentId, tokenHash: link.tokenHash, tokenNonce: link.nonce };
    }),
  );
  const { data, error } = await deps.rpc("absence_assignment_notify", {
    p_items: items,
    p_ip: ip,
  });
  if (error) {
    console.error("absence_requests.notify_failed", error.code);
    return [];
  }
  const out = Array.isArray(data) ? (data as NotifyResult[]) : [];
  // A failed item is marked notified (no retry): count it so a silent miss is visible.
  const failed = out.filter((r) => r.status === "failed").length;
  if (failed > 0) console.error("absence_requests.notify_item_failed", failed);
  return out;
}

/** Best effort after a portal write: a failure leaves the assignment to the cron sweep. */
export async function notifyAssignmentSafe(id: string | null | undefined, ip: string | null) {
  if (!id) return;
  try {
    await notifyAssignments([id], ip);
  } catch {
    console.error("absence_requests.notify_failed", "exception");
  }
}

export function shouldRunMaintenance(now: Date): boolean {
  return now.getUTCMinutes() % 15 === 10;
}

export async function runAbsenceRequestsJob(
  deps: AbsenceJobDeps,
  now: Date,
): Promise<{ notified: number; maintenance: unknown }> {
  let maintenance: unknown = null;
  if (shouldRunMaintenance(now)) {
    const { data, error } = await deps.rpc("run_absence_request_jobs", {
      p_now: now.toISOString(),
    });
    if (error) console.error("absence_requests.jobs_failed", error.code);
    else {
      maintenance = data;
      const failed = Number((data as { failed?: unknown } | null)?.failed ?? 0);
      if (failed > 0) console.error("absence_requests.jobs_rows_failed", failed);
    }
  }
  const { data, error } = await deps.rpc("absence_requests_pending_notifications", {
    p_limit: MAX_NOTIFY_BATCH,
  });
  if (error) {
    console.error("absence_requests.sweep_failed", error.code);
    return { notified: 0, maintenance };
  }
  const ids = (Array.isArray(data) ? data : [])
    .map((r) => (typeof r === "string" ? r : String((r as Record<string, unknown>)?.id ?? r)))
    .filter(Boolean);
  const out = await notifyAssignments(ids, null, deps);
  return { notified: out.length, maintenance };
}

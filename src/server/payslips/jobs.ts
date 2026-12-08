/**
 * B15 cron jobs (service role). Dispatch: picks items round robin (`payslip_dispatch_queue`),
 * derives one signature link per item and hands them to `payslip_dispatch_items_service`, which
 * enqueues the mails (the org mail sandbox applies in the worker). Reminders:
 * `run_payslip_reminders`. Purge: abandoned drafts plus the object trash, in rounds while the
 * budget lasts; a path leaves the trash only when Storage confirmed the removal (decision 48).
 * No PII in logs.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CronJob } from "../cron/jobs";
import { ORG_FILES_BUCKET } from "../files/storage";
import { newDerivedLink } from "../links";
import { serverEnv } from "../env";
import { createAdminClient } from "../supabase";

type QueueRow = { organization_id: string; batch_id: string; item_id: string };

export type PayslipJobDeps = {
  db: () => SupabaseClient;
  newLink: () => Promise<{ nonce: string; tokenHash: string }>;
  /** Removes objects and returns the paths Storage confirmed; never throws. */
  removeMany: (paths: string[]) => Promise<string[]>;
  enabled: () => boolean;
  now: () => number;
};

const TRASH_ROUND = 200;
const PURGE_BUDGET_MS = 15_000;

/** Storage removal that checks `{ error }` per chunk (not the best-effort `removeObject`). */
export async function removeStorageObjects(paths: string[]): Promise<string[]> {
  if (paths.length === 0) return [];
  const admin = createAdminClient() as unknown as SupabaseClient;
  const done: string[] = [];
  for (let i = 0; i < paths.length; i += 100) {
    const chunk = paths.slice(i, i + 100);
    try {
      const { error } = await admin.storage.from(ORG_FILES_BUCKET).remove(chunk);
      if (error) {
        console.warn("[payslips.purge] object remove failed", chunk.length);
        continue;
      }
      done.push(...chunk);
    } catch {
      console.warn("[payslips.purge] object remove failed", chunk.length);
    }
  }
  return done;
}

export function defaultPayslipJobDeps(): PayslipJobDeps {
  return {
    db: () => createAdminClient() as unknown as SupabaseClient,
    newLink: () => newDerivedLink("signature"),
    removeMany: removeStorageObjects,
    enabled: () => serverEnv.payslipsEnabled,
    now: () => Date.now(),
  };
}

export async function runPayslipDispatch(deps: PayslipJobDeps, limit = 40): Promise<number> {
  if (!deps.enabled()) return 0;
  const db = deps.db();
  const { data, error } = await db.rpc("payslip_dispatch_queue", { p_limit: limit });
  if (error) throw new Error(`payslip_dispatch_queue: ${error.code ?? "error"}`);
  const byBatch = new Map<string, string[]>();
  for (const row of (data ?? []) as QueueRow[]) {
    byBatch.set(row.batch_id, [...(byBatch.get(row.batch_id) ?? []), row.item_id]);
  }
  let sent = 0;
  for (const [batchId, items] of byBatch) {
    const links = [];
    for (const itemId of items) {
      const link = await deps.newLink();
      links.push({ itemId, tokenNonce: link.nonce, tokenHash: link.tokenHash });
    }
    const res = await db.rpc("payslip_dispatch_items_service", {
      p_batch: batchId,
      p_links: links,
    });
    if (res.error) {
      console.warn("[payslips.dispatch] batch failed", res.error.code ?? "error");
      continue;
    }
    // Only what the database actually dispatched (paused or skipped items do not count).
    const dispatched = (res.data as { dispatched?: unknown } | null)?.dispatched;
    sent += typeof dispatched === "number" ? dispatched : 0;
  }
  return sent;
}

export async function runPayslipReminders(deps: PayslipJobDeps, now: Date): Promise<number> {
  if (!deps.enabled()) return 0;
  const { data, error } = await deps
    .db()
    .rpc("run_payslip_reminders", { p_now: now.toISOString(), p_limit: 500 });
  if (error) throw new Error(`run_payslip_reminders: ${error.code ?? "error"}`);
  return typeof data === "number" ? data : 0;
}

/**
 * Drafts are purged even with the flag off: they hold payslip PDFs. The drafts' objects are
 * already queued in the trash, so the trash rounds below remove them in the same run. Rounds of
 * 200 until the trash is empty, a round removes nothing (Storage down: retried next run) or the
 * budget runs out.
 */
export async function runPayslipPurge(
  deps: PayslipJobDeps,
  budgetMs = PURGE_BUDGET_MS,
): Promise<number> {
  const db = deps.db();
  const deadline = deps.now() + budgetMs;
  const purge = await db.rpc("payslip_purge_drafts", {});
  if (purge.error) throw new Error(`payslip_purge_drafts: ${purge.error.code ?? "error"}`);
  let removed = 0;
  while (deps.now() < deadline) {
    const trash = await db.rpc("payslip_trash_pending", { p_limit: TRASH_ROUND });
    if (trash.error) throw new Error(`payslip_trash_pending: ${trash.error.code ?? "error"}`);
    const rows = (trash.data ?? []) as { object_path: string }[];
    if (rows.length === 0) break;
    const done = await deps.removeMany([...new Set(rows.map((r) => r.object_path))]);
    if (done.length > 0) {
      const res = await db.rpc("payslip_trash_done", { p_paths: done });
      if (res.error) throw new Error(`payslip_trash_done: ${res.error.code ?? "error"}`);
      removed += done.length;
    }
    if (done.length === 0 || rows.length < TRASH_ROUND) break;
  }
  return removed;
}

export const payslipJobs: CronJob[] = [
  {
    name: "payslips.dispatch",
    shouldRun: () => true,
    budgetMs: 15_000,
    run: () => runPayslipDispatch(defaultPayslipJobDeps()),
  },
  {
    name: "payslips.reminders",
    shouldRun: (now) => now.getUTCMinutes() % 10 === 7,
    budgetMs: 15_000,
    run: (now) => runPayslipReminders(defaultPayslipJobDeps(), now),
  },
  {
    name: "payslips.purge_drafts",
    // Hourly: drafts older than 14 days and the object trash (stale upload reservations too).
    shouldRun: (now) => now.getUTCMinutes() === 30,
    budgetMs: 20_000,
    run: () => runPayslipPurge(defaultPayslipJobDeps()),
  },
];

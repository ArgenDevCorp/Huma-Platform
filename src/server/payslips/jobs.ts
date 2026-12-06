/**
 * B15 cron jobs (service role). Dispatch: picks items round robin (`payslip_dispatch_queue`),
 * derives one signature link per item and hands them to `payslip_dispatch_items_service`, which
 * enqueues the mails (the org mail sandbox applies in the worker). Reminders:
 * `run_payslip_reminders`. Purge: abandoned drafts plus the object trash. No PII in logs.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import type { CronJob } from "../cron/jobs";
import { removeObject } from "../files/storage";
import { newDerivedLink } from "../links";
import { serverEnv } from "../env";
import { createAdminClient } from "../supabase";

type QueueRow = { organization_id: string; batch_id: string; item_id: string };

export type PayslipJobDeps = {
  db: () => SupabaseClient;
  newLink: () => Promise<{ nonce: string; tokenHash: string }>;
  remove: (path: string) => Promise<void>;
  enabled: () => boolean;
};

export function defaultPayslipJobDeps(): PayslipJobDeps {
  return {
    db: () => createAdminClient() as unknown as SupabaseClient,
    newLink: () => newDerivedLink("signature"),
    remove: removeObject,
    enabled: () => serverEnv.payslipsEnabled,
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

/** Drafts are purged even with the flag off: they hold payslip PDFs. */
export async function runPayslipPurge(deps: PayslipJobDeps): Promise<number> {
  const db = deps.db();
  const purge = await db.rpc("payslip_purge_drafts", {});
  if (purge.error) throw new Error(`payslip_purge_drafts: ${purge.error.code ?? "error"}`);
  const trash = await db.rpc("payslip_trash_pending", { p_limit: 200 });
  if (trash.error) throw new Error(`payslip_trash_pending: ${trash.error.code ?? "error"}`);
  const done: string[] = [];
  for (const row of (trash.data ?? []) as { object_path: string }[]) {
    try {
      await deps.remove(row.object_path);
      done.push(row.object_path);
    } catch {
      // retried on the next run (attempts counter in the trash table)
    }
  }
  if (done.length > 0) {
    const res = await db.rpc("payslip_trash_done", { p_paths: done });
    if (res.error) throw new Error(`payslip_trash_done: ${res.error.code ?? "error"}`);
  }
  return done.length;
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
    shouldRun: (now) => now.getUTCHours() === 3 && now.getUTCMinutes() === 30,
    budgetMs: 20_000,
    run: () => runPayslipPurge(defaultPayslipJobDeps()),
  },
];

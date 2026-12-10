/**
 * B12 cron jobs (appended to src/server/cron/jobs.ts). Times are UTC. Logs carry counts only.
 */
import type { CronJob } from "@/server/cron/jobs";
import { createAdminClient } from "@/server/supabase";

type Rpc = (
  fn: string,
  args: Record<string, unknown>,
) => PromiseLike<{
  data: unknown;
  error: { message: string } | null;
}>;

export type RecruitingCronDeps = {
  rpc: Rpc;
  /** Removes Storage objects; returns the paths Storage confirmed. */
  removeMany?: (paths: string[]) => Promise<string[]>;
};

export function defaultRecruitingCronDeps(): RecruitingCronDeps {
  const db = createAdminClient();
  return {
    rpc: (fn, args) => db.rpc(fn as never, args as never),
    removeMany: async (paths) => {
      const { removeStorageObjects } = await import("@/server/payslips/jobs");
      return removeStorageObjects(paths);
    },
  };
}

/**
 * Expired public captures (unconfirmed applications: name, email, answers) are deleted in
 * batches until none is left or the batch budget runs out.
 */
export async function purgePublicCaptures(deps: RecruitingCronDeps, maxBatches = 5) {
  let deleted = 0;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const { data, error } = await deps.rpc("recruiting_purge_public_captures", { p_limit: 200 });
    if (error) throw new Error("recruiting_purge_captures_failed");
    const count = typeof data === "number" ? data : 0;
    deleted += count;
    if (count < 200) break;
  }
  if (deleted > 0) console.info("recruiting.captures.purged", { deleted });
  return { deleted };
}

/**
 * Retention (B12 review): candidates with no active application and no hire are deleted after
 * the company's period (default 365 days) with everything hanging from them; their CV objects
 * go through a trash that only empties when Storage confirms the removal.
 */
export async function purgeExpiredCandidates(deps: RecruitingCronDeps, maxBatches = 5) {
  let candidates = 0;
  for (let batch = 0; batch < maxBatches; batch += 1) {
    const { data, error } = await deps.rpc("recruiting_purge_expired", { p_limit: 100 });
    if (error) throw new Error("recruiting_purge_expired_failed");
    const count = typeof data === "number" ? data : 0;
    candidates += count;
    if (count < 100) break;
  }
  let objects = 0;
  for (let round = 0; round < maxBatches && deps.removeMany; round += 1) {
    const { data, error } = await deps.rpc("recruiting_trash_pending", { p_limit: 200 });
    if (error) throw new Error("recruiting_trash_pending_failed");
    const rows = (Array.isArray(data) ? data : []) as { object_path: string }[];
    if (rows.length === 0) break;
    const done = await deps.removeMany([...new Set(rows.map((row) => row.object_path))]);
    if (done.length > 0) {
      const marked = await deps.rpc("recruiting_trash_done", { p_paths: done });
      if (marked.error) throw new Error("recruiting_trash_done_failed");
      objects += done.length;
    }
    if (done.length === 0 || rows.length < 200) break;
  }
  if (candidates > 0 || objects > 0)
    console.info("recruiting.retention.purged", { candidates, objects });
  return { candidates, objects };
}

/**
 * ATS API v1: Idempotency-Key replays expire after 24 hours (IDs and statuses only). Batches
 * until a short one so the hourly run keeps up with any write volume (the replay RPC also
 * ignores rows older than 24 hours, so a late purge never extends a replay).
 */
export async function purgeApiIdempotency(deps: RecruitingCronDeps, maxBatches = 20) {
  const batch = 5000;
  let deleted = 0;
  for (let i = 0; i < maxBatches; i++) {
    const { data, error } = await deps.rpc("recruiting_api_purge_idempotency", { p_limit: batch });
    if (error) throw new Error("recruiting_api_purge_idempotency_failed");
    const count = typeof data === "number" ? data : 0;
    deleted += count;
    if (count < batch) break;
  }
  if (deleted > 0) console.info("recruiting.api_idempotency.purged", { deleted });
  return { deleted };
}

export const recruitingCronJobs: CronJob[] = [
  {
    name: "recruiting.purge_expired",
    // Daily at 04:23 UTC.
    shouldRun: (now) => now.getUTCHours() === 4 && now.getUTCMinutes() === 23,
    budgetMs: 20_000,
    run: () => purgeExpiredCandidates(defaultRecruitingCronDeps()),
  },
  // B12 review M3: unconfirmed public captures expire after 48 h; delete them every 15 minutes.
  {
    name: "recruiting.purge_captures",
    shouldRun: (now) => now.getUTCMinutes() % 15 === 7,
    budgetMs: 10_000,
    run: () => purgePublicCaptures(defaultRecruitingCronDeps()),
  },
  {
    name: "recruiting.api_purge_idempotency",
    // Hourly at minute 41.
    shouldRun: (now) => now.getUTCMinutes() === 41,
    budgetMs: 10_000,
    run: () => purgeApiIdempotency(defaultRecruitingCronDeps()),
  },
];

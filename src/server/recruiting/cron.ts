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

export type RecruitingCronDeps = { rpc: Rpc };

export function defaultRecruitingCronDeps(): RecruitingCronDeps {
  const db = createAdminClient();
  return { rpc: (fn, args) => db.rpc(fn as never, args as never) };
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

export const recruitingCronJobs: CronJob[] = [
  // B12 review M3: unconfirmed public captures expire after 48 h; delete them every 15 minutes.
  {
    name: "recruiting.purge_captures",
    shouldRun: (now) => now.getUTCMinutes() % 15 === 7,
    budgetMs: 10_000,
    run: () => purgePublicCaptures(defaultRecruitingCronDeps()),
  },
];

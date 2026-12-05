/**
 * Cron dispatcher (design §7.2), independent of the runtime: Nitro's scheduled task, the
 * `cron:tick` script and a possible plan-B Worker all call `runCronTick`. Each job runs with
 * its own try/catch and time budget; one `cron.tick` log line, without PII.
 */
import { cronJobs, type CronJob } from "./jobs";

export type CronStatus = "ok" | "error" | "skipped" | "timeout";
export type CronReport = { at: string; jobs: Record<string, CronStatus> };

class JobTimeout extends Error {}

async function withBudget(job: CronJob, now: Date): Promise<void> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      job.run(now),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new JobTimeout()), job.budgetMs);
      }),
    ]);
  } finally {
    clearTimeout(timer);
  }
}

export async function runCronTick(now: Date, jobs: CronJob[] = cronJobs): Promise<CronReport> {
  const report: CronReport = { at: now.toISOString(), jobs: {} };
  for (const job of jobs) {
    if (!job.shouldRun(now)) {
      report.jobs[job.name] = "skipped";
      continue;
    }
    try {
      await withBudget(job, now);
      report.jobs[job.name] = "ok";
    } catch (err) {
      report.jobs[job.name] = err instanceof JobTimeout ? "timeout" : "error";
    }
  }
  console.info(`cron.tick ${JSON.stringify(report)}`);
  return report;
}

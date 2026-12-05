/**
 * Jobs of the per-minute cron tick (design §7.2). Later blocks append entries here
 * (T6: `email.automations`; B3 orphan files; B5 closings). Times are UTC.
 */
import { emailAutomationsJob } from "../email/automations/job";
import { supabaseQueue } from "../email/queue";
import { defaultWorkerDeps } from "../email/runtime";
import { drainOutbox } from "../email/worker";

export type CronJob = {
  name: string;
  shouldRun(now: Date): boolean;
  /** Soft time budget; the dispatcher stops waiting after it. */
  budgetMs: number;
  run(now: Date): Promise<unknown>;
};

export const cronJobs: CronJob[] = [
  // Before the drain, so what it enqueues goes out in the same tick.
  emailAutomationsJob,
  {
    name: "email.drain",
    shouldRun: () => true,
    budgetMs: 25_000,
    run: () => drainOutbox(defaultWorkerDeps(), { maxEmails: 50, budgetMs: 20_000 }),
  },
  {
    name: "email.purge",
    shouldRun: (now) => now.getUTCHours() === 3 && now.getUTCMinutes() === 0,
    budgetMs: 15_000,
    run: (now) => supabaseQueue().purge(now),
  },
];

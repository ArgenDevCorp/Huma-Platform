/**
 * Jobs of the per-minute cron tick (design §7.2). Later blocks append entries here
 * (T6: `email.automations`; B3 orphan files; B5 closings). Times are UTC.
 */
import { emailAutomationsJob } from "../email/automations/job";
import { leaderAlertsJob } from "../leader-alerts/job";
import { payslipJobs } from "../payslips/jobs";
import { supabaseQueue } from "../email/queue";
import { defaultWorkerDeps } from "../email/runtime";
import { drainOutbox } from "../email/worker";
import { filesBackupConfigured, runConfiguredFilesBackup } from "../backup/files-backup";
import { defaultScanJobDeps, scanPendingFiles } from "../files/scan-job";
import { getScanner } from "../files/scanner";
import { runEvidenceJob } from "../signatures/evidence";
import { defaultSurveyTickDeps, runSurveyTick } from "../surveys/tick";
import { defaultPurgeDeps, purgeOrphanPortalUsers } from "../portal/purge";
import { defaultAbsenceJobDeps, runAbsenceRequestsJob } from "../absence-requests/job";
import { onboardingTickJob } from "../onboarding-pulses/job";
import { defaultJanitorDeps, purgeStalePlaceholders } from "../auth/placeholder-janitor";
import { purgeStaleSsoSessions } from "../auth/sso-policy";
import { recruitingCronJobs } from "../recruiting/cron";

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
  // B13 part C: leader alerts (before the drain).
  leaderAlertsJob,
  // B5: closes expired surveys, enqueues reminders and lifecycle invitations (before the drain).
  {
    name: "surveys.tick",
    shouldRun: (now) => now.getUTCMinutes() % 15 === 5,
    budgetMs: 20_000,
    run: (now) => runSurveyTick(defaultSurveyTickDeps(), now),
  },
  // B15: payslip dispatch, reminders and draft purge (before the drain).
  ...payslipJobs,
  // B14 part B: approval mails of new assignments; escalation and reminders at minute 10.
  {
    name: "absence_requests.run",
    shouldRun: () => true,
    budgetMs: 15_000,
    run: (now) => runAbsenceRequestsJob(defaultAbsenceJobDeps(), now),
  },
  // B20: pulses, checklist materialization, onboarding signal and digest (minute % 15 === 9).
  onboardingTickJob,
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
  // B14: portal-only users without access for 90 days are deleted from Auth (decision 5).
  {
    name: "portal.purge_orphans",
    shouldRun: (now) => now.getUTCHours() === 5 && now.getUTCMinutes() === 10,
    budgetMs: 15_000,
    run: (now) => purgeOrphanPortalUsers(defaultPurgeDeps(), now),
  },
  // B6: constancias left pending after a signature (waitUntil missing or failed).
  {
    name: "signatures.evidence",
    shouldRun: (now) => now.getUTCMinutes() % 5 === 2,
    budgetMs: 20_000,
    run: () => runEvidenceJob(),
  },
  // B10 C3: re-scan files left `pending` by an unanswered inline scan. No-op without a scanner.
  {
    name: "files.scan_pending",
    shouldRun: (now) => now.getUTCMinutes() % 5 === 0 && getScanner().enabled,
    budgetMs: 45_000,
    run: () => scanPendingFiles(defaultScanJobDeps(), { maxFiles: 20, budgetMs: 40_000 }),
  },
  // B10 C4: daily Storage → R2 copy, 04:00–04:25 UTC every 5 min (resumable). No-op unconfigured.
  {
    name: "backup.files",
    shouldRun: (now) =>
      now.getUTCHours() === 4 &&
      now.getUTCMinutes() < 30 &&
      now.getUTCMinutes() % 5 === 0 &&
      filesBackupConfigured(),
    budgetMs: 55_000,
    run: () => runConfiguredFilesBackup(),
  },
  // B21 decision 20: users pre-created for an unfinished OAuth acceptance, hourly, 50 at most.
  {
    name: "auth.placeholders",
    shouldRun: (now) => now.getUTCMinutes() === 20,
    budgetMs: 15_000,
    run: () => purgeStalePlaceholders(defaultJanitorDeps()),
  },
  // B21 part C: SSO proofs of revoked or expired sessions, hourly.
  {
    name: "sso.purge",
    shouldRun: (now) => now.getUTCMinutes() === 25,
    budgetMs: 10_000,
    run: () => purgeStaleSsoSessions(),
  },
  // B12: expired public captures and candidate retention.
  ...recruitingCronJobs,
];

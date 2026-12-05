/** Cron entry of the leader alerts (B13 part C): every 15 minutes, UTC, before the drain. */
import type { CronJob } from "../cron/jobs";
import { leaderAlertsDue } from "@/lib/leader-alerts/model";
import { runLeaderAlerts } from "./service";

export const leaderAlertsJob: CronJob = {
  name: "leader_alerts.run",
  shouldRun: leaderAlertsDue,
  budgetMs: 15_000,
  run: (now) => runLeaderAlerts(now),
};

/** Cron entry of the automations (design §7.2): every 15 minutes, UTC. */
import type { CronJob } from "../../cron/jobs";
import { automationsDue } from "@/lib/email-automations/model";
import { runAutomations } from "./service";

export const emailAutomationsJob: CronJob = {
  name: "email.automations",
  shouldRun: automationsDue,
  budgetMs: 15_000,
  run: (now) => runAutomations(now),
};

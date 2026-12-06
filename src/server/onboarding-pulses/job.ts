/** B20: onboarding cron job (minute % 15 === 9 UTC, before `email.drain`). */
import type { CronJob } from "../cron/jobs";
import { defaultOnboardingTickDeps, runOnboardingTick } from "./tick";

export const onboardingTickJob: CronJob = {
  name: "onboarding.tick",
  shouldRun: (now) => now.getUTCMinutes() % 15 === 9,
  budgetMs: 20_000,
  run: (now) => runOnboardingTick(defaultOnboardingTickDeps(), now),
};

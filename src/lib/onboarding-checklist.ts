/**
 * Default onboarding checklist of one person (dates relative to the hire date). No i18n import:
 * the cron (B20 checklist materialization) loads it outside Vite. Re-exported by
 * `src/lib/onboarding-model.ts`.
 */
import { onboardingPhases, type OnbPhase } from "@/lib/sample-data";

export function checklistFor(joined: string): OnbPhase[] {
  const offsets: Record<number, number> = {
    101: -3,
    102: -2,
    103: -1,
    104: -1,
    201: 0,
    202: 0,
    203: 0,
    301: 4,
    302: 7,
    401: 30,
    402: 60,
  };
  return onboardingPhases.map((phase) => ({
    ...phase,
    steps: phase.steps.map((step) => {
      const d = new Date(`${joined}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + (offsets[step.id] ?? 0));
      // Each employee starts their own checklist with no completed tasks.
      return { ...step, area: step.owner, due: d.toISOString().slice(0, 10), done: false };
    }),
  }));
}

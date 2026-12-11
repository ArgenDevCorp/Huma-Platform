import type { OnbPhase, OnbStep, Next7Task } from "@/lib/sample-data";
import { translate } from "@/lib/i18n";

// B20: lives in its own module (no i18n) so the cron can import it outside Vite.
export { checklistFor, offboardingChecklistFor } from "@/lib/onboarding-checklist";

export function validIsoDate(value: string): boolean {
  return (
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value
  );
}
export function validTask(task: { title: string; area: string; due: string }) {
  return Boolean(task.title.trim() && task.area.trim() && validIsoDate(task.due));
}
export function markStepDone(phases: OnbPhase[], stepId: number): OnbPhase[] {
  return phases.map((p) => ({
    ...p,
    steps: p.steps.map((s) => (s.id === stepId ? { ...s, done: true } : s)),
  }));
}
/**
 * Pending tasks for several people at once. PendingTasks uses numeric ids, so each
 * row gets its own id and we store which person and step it belongs to.
 */
export function pendingAcross(
  people: { id: string; name: string; phases: OnbPhase[] }[],
  today: string,
) {
  return people
    .flatMap((p) =>
      checklistPending(p.phases, p.name, today).map((task) => ({
        task,
        personId: p.id,
        stepId: task.id,
        done: p.phases.some((ph) => ph.steps.some((s) => s.id === task.id && s.done)),
      })),
    )
    .sort((a, b) => a.task.due.localeCompare(b.task.due))
    .map((r, i) => ({ ...r, task: { ...r.task, id: i + 1 } }));
}
export function checklistStats(phases: OnbPhase[]) {
  const steps = phases.flatMap((p) => p.steps);
  const done = steps.filter((s) => s.done).length;
  return {
    done,
    total: steps.length,
    progress: steps.length ? Math.round((done / steps.length) * 100) : 0,
    next: steps.find((s) => !s.done),
  };
}
export function checklistPending(
  phases: OnbPhase[],
  person: string,
  today: string,
): (Next7Task & { due: string; days: number })[] {
  return phases
    .flatMap((p) => p.steps)
    .filter((s) => validIsoDate(s.due))
    .map((s: OnbStep) => {
      const days = Math.round((Date.parse(s.due) - Date.parse(today)) / 86400000);
      return {
        id: s.id,
        title: s.title,
        person,
        owner: s.owner,
        when:
          days <= 0
            ? days < 0
              ? translate("onboarding.when.overdueToday", {
                  date: s.due.split("-").reverse().join("/"),
                })
              : translate("onboarding.when.today")
            : days === 1
              ? translate("onboarding.when.tomorrow")
              : s.due.split("-").reverse().join("/"),
        bucket: (days <= 0 ? "today" : days === 1 ? "tomorrow" : "week") as Next7Task["bucket"],
        status: "Pendiente" as const,
        days,
        due: s.due,
      };
    })
    .filter((s) => s.days <= 7)
    .sort((a, b) => a.due.localeCompare(b.due));
}

/**
 * PL-01: steps still to do, as the screen shows them (hidden steps and hidden phases are "not
 * applicable" for that person, so they do not count).
 */
export function pendingStepCount(
  phases: OnbPhase[],
  hiddenStepIds: readonly number[] = [],
  hiddenPhaseIds: readonly string[] = [],
): number {
  const hiddenSteps = new Set(hiddenStepIds);
  const hiddenPhases = new Set(hiddenPhaseIds);
  return phases
    .filter((p) => !hiddenPhases.has(p.id))
    .flatMap((p) => p.steps)
    .filter((s) => !s.done && !hiddenSteps.has(s.id)).length;
}

/**
 * PL-01 / PL-02: the lifecycle button of a person in the Onboarding screen.
 * - `start`: upcoming hire whose onboarding was never started (any date, PL-02);
 * - `finish`: onboarding in progress from the hire date on;
 * - `finishLater`: onboarding in progress before the first day (finishing it would make the
 *   person active before they join, so the button waits for the hire date);
 * - null: the caller cannot edit Onboarding.
 */
export type OnboardingLifecycleButton = "start" | "finish" | "finishLater";
export function onboardingLifecycleButton(
  person: { stage: string; joinedIso: string },
  today: string,
  canEdit: boolean,
): OnboardingLifecycleButton | null {
  if (!canEdit) return null;
  if (person.stage === "upcoming_hire") return "start";
  if (person.stage !== "onboarding") return null;
  return person.joinedIso > today ? "finishLater" : "finish";
}

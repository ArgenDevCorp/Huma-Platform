import {
  onboardingPhases,
  offboardingPhases,
  type OnbPhase,
  type OnbStep,
  type Next7Task,
} from "@/lib/sample-data";
import { translate } from "@/lib/i18n";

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
/** Each person's own offboarding checklist, with dates relative to their last day. */
export function offboardingChecklistFor(exitDate: string): OnbPhase[] {
  const offsets: Record<number, number> = {
    501: -14,
    502: -13,
    511: -2,
    512: 0,
    513: 0,
    521: -1,
    522: 1,
    523: 3,
  };
  return offboardingPhases.map((phase) => ({
    ...phase,
    steps: phase.steps.map((step) => {
      const d = new Date(`${exitDate}T12:00:00Z`);
      d.setUTCDate(d.getUTCDate() + (offsets[step.id] ?? 0));
      return { ...step, area: step.owner, due: d.toISOString().slice(0, 10), done: false };
    }),
  }));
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

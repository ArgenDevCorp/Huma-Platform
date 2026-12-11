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
/**
 * Whether a free-text area is the "Líder de área" label (also without accents, or "Team lead" of
 * the English template): the whole text, any case. Mirror of private.onboarding_is_leader_area.
 */
export function isLeaderArea(area: string | null | undefined): boolean {
  const v = (area ?? "").trim().replace(/\s+/g, " ").toLowerCase();
  return LEADER_LABELS.has(v);
}
const LEADER_LABELS = new Set([
  "líder de área",
  "lider de area",
  "líder de area",
  "lider de área",
  "team lead",
]);

/**
 * Whether a step goes to the hire's direct manager (same order as the database,
 * private.onboarding_state_steps): not the referente's, no person picked or typed, and the area is
 * the leader label.
 */
export function isManagerStep(
  step: Pick<OnbStep, "owner" | "assignee" | "area" | "person" | "personId">,
): boolean {
  if (step.assignee === "buddy" || step.personId || step.person?.trim()) return false;
  // Only the area, like the database: a legacy step with just `owner` is not a manager step.
  return isLeaderArea(step.area);
}

/**
 * Who is shown as responsible of a step. A step assigned to the referente (buddy) shows that
 * hire's live referente, resolved per person; without one, "Referente (sin asignar)". A leader
 * step shows the hire's direct manager when `managerName` is given (null: "Jefe directo (sin
 * asignar)"). The stored owner (area / person) is kept untouched.
 */
export function stepResponsible(
  step: Pick<OnbStep, "owner" | "assignee"> &
    Partial<Pick<OnbStep, "area" | "person" | "personId">>,
  buddyName: string | null | undefined,
  managerName?: string | null,
): string {
  if (step.assignee === "buddy") {
    return buddyName?.trim() || translate("onboarding.buddy.unassignedResponsible");
  }
  if (managerName !== undefined && isManagerStep(step)) {
    return managerName?.trim() || translate("onboarding.manager.unassignedResponsible");
  }
  return step.owner;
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
  people: {
    id: string;
    name: string;
    phases: OnbPhase[];
    buddyName?: string | null;
    managerName?: string | null;
  }[],
  today: string,
) {
  return people
    .flatMap((p) =>
      checklistPending(p.phases, p.name, today, p.buddyName, p.managerName).map((task) => ({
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
  buddyName?: string | null,
  managerName?: string | null,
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
        owner: stepResponsible(s, buddyName, managerName),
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

/**
 * PL-01: the Onboarding screen after finishing `finishedId` (that person leaves the list).
 * - `select`: the hire to select now (the next one in the list, else the previous one, else ""
 *   = the first), or null to keep the current selection (someone else was finished).
 * - `clearLink`: the `?person=` link pointed at the finished person; it must be dropped, or the
 *   screen would say that person has no onboarding in progress and select nobody.
 */
export function selectionAfterFinish(
  list: readonly { id: string; name: string }[],
  finishedId: string,
  currentId: string,
  link: string | undefined,
): { select: string | null; clearLink: boolean } {
  const i = list.findIndex((p) => p.id === finishedId);
  const finished = i >= 0 ? list[i] : undefined;
  const clearLink = Boolean(link && (link === finishedId || link === finished?.name));
  if (currentId !== finishedId) return { select: null, clearLink };
  const next = list[i + 1] ?? (i > 0 ? list[i - 1] : undefined);
  return { select: next?.id ?? "", clearLink };
}

/** PL-01: finish errors meaning the screen is out of date (someone else changed the person). */
export const isStaleLifecycleError = (code: string) =>
  code === "invalid_transition" || code === "not_found";

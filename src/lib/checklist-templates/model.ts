/**
 * Company checklist templates (PL-07): one per organization and kind, optional. No row = the
 * built-in default in the organization's language. Pure and without i18n, so the cron can
 * import it outside Vite. The validation mirrors private.checklist_template_valid (SQL).
 */
import type { OnbPhase, OnbStep } from "@/lib/sample-data";
import { DEFAULT_TEMPLATES } from "./defaults";

export type ChecklistKind = "onboarding" | "offboarding";
export type TemplateLocale = "es" | "en";

export type TemplateStep = {
  id: number;
  title: string;
  owner: string;
  /** Days from the hire date (onboarding) or the exit date (offboarding). */
  offsetDays: number;
  automation?: string | null;
  assignee?: "buddy" | null;
};
export type TemplatePhase = { id: string; title: string; subtitle: string; steps: TemplateStep[] };
export type ChecklistTemplate = { phases: TemplatePhase[] };

export const TEMPLATE_LIMITS = {
  phases: 20,
  stepsPerPhase: 50,
  steps: 200,
  phaseTitle: 120,
  phaseSubtitle: 200,
  stepTitle: 200,
  owner: 120,
  automation: 80,
  minOffset: -365,
  maxOffset: 730,
} as const;

export const templateLocale = (value: unknown): TemplateLocale => (value === "en" ? "en" : "es");

/** A deep copy of the built-in template, so callers can edit it freely. */
export function defaultTemplate(kind: ChecklistKind, locale: unknown): ChecklistTemplate {
  return structuredClone(DEFAULT_TEMPLATES[kind][templateLocale(locale)]);
}

export type TemplateError =
  | "noPhases"
  | "tooManyPhases"
  | "phaseTitle"
  | "phaseSubtitle"
  | "phaseId"
  | "tooManySteps"
  | "stepTitle"
  | "stepOwner"
  | "stepOffset"
  | "stepId"
  | "automation"
  | "assignee";

const isInt = (n: unknown): n is number => typeof n === "number" && Number.isInteger(n);

/** First problem of a template (null = valid). Same limits as the database. */
export function templateError(kind: ChecklistKind, template: unknown): TemplateError | null {
  if (!template || typeof template !== "object") return "noPhases";
  const phases = (template as { phases?: unknown }).phases;
  if (!Array.isArray(phases) || phases.length === 0) return "noPhases";
  if (phases.length > TEMPLATE_LIMITS.phases) return "tooManyPhases";
  const phaseIds = new Set<string>();
  const stepIds = new Set<number>();
  for (const raw of phases) {
    const p = raw as Partial<TemplatePhase> | null;
    if (!p || typeof p !== "object") return "noPhases";
    if (typeof p.id !== "string" || !/^[A-Za-z0-9_-]{1,40}$/.test(p.id) || phaseIds.has(p.id))
      return "phaseId";
    phaseIds.add(p.id);
    const title = typeof p.title === "string" ? p.title.trim() : "";
    if (!title || title.length > TEMPLATE_LIMITS.phaseTitle) return "phaseTitle";
    if (
      p.subtitle !== undefined &&
      (typeof p.subtitle !== "string" || p.subtitle.length > TEMPLATE_LIMITS.phaseSubtitle)
    )
      return "phaseSubtitle";
    if (!Array.isArray(p.steps) || p.steps.length > TEMPLATE_LIMITS.stepsPerPhase)
      return "tooManySteps";
    for (const rawStep of p.steps) {
      const s = rawStep as Partial<TemplateStep> | null;
      if (!s || typeof s !== "object") return "stepTitle";
      if (!isInt(s.id) || s.id < 1 || s.id > Number.MAX_SAFE_INTEGER || stepIds.has(s.id))
        return "stepId";
      stepIds.add(s.id);
      const stepTitle = typeof s.title === "string" ? s.title.trim() : "";
      if (!stepTitle || stepTitle.length > TEMPLATE_LIMITS.stepTitle) return "stepTitle";
      // Required like a checklist task's area (validTask), so tasks made from it can be edited.
      if (
        typeof s.owner !== "string" ||
        !s.owner.trim() ||
        s.owner.trim().length > TEMPLATE_LIMITS.owner
      )
        return "stepOwner";
      if (
        !isInt(s.offsetDays) ||
        s.offsetDays < TEMPLATE_LIMITS.minOffset ||
        s.offsetDays > TEMPLATE_LIMITS.maxOffset
      )
        return "stepOffset";
      if (
        s.automation !== undefined &&
        s.automation !== null &&
        (typeof s.automation !== "string" || s.automation.length > TEMPLATE_LIMITS.automation)
      )
        return "automation";
      if (s.assignee !== undefined && s.assignee !== null && s.assignee !== "buddy")
        return "assignee";
      if (kind === "offboarding" && s.assignee === "buddy") return "assignee";
    }
  }
  if (stepIds.size > TEMPLATE_LIMITS.steps) return "tooManySteps";
  return null;
}

/** The company template when it is valid, otherwise the built-in one in the company language. */
export function effectiveTemplate(
  kind: ChecklistKind,
  stored: unknown,
  locale: unknown,
): ChecklistTemplate {
  return stored && templateError(kind, stored) === null
    ? (structuredClone(stored) as ChecklistTemplate)
    : defaultTemplate(kind, locale);
}

const addDays = (iso: string, days: number) => {
  const d = new Date(`${iso}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};

/** One person's checklist from a template: due dates from `anchor`, nothing done yet. */
export function materializeTemplate(template: ChecklistTemplate, anchor: string): OnbPhase[] {
  return template.phases.map((phase) => ({
    id: phase.id,
    title: phase.title,
    subtitle: phase.subtitle ?? "",
    steps: phase.steps.map((step) => {
      const out: OnbStep = {
        id: step.id,
        title: step.title,
        owner: step.owner,
        area: step.owner,
        due: addDays(anchor, step.offsetDays),
        done: false,
      };
      if (step.automation) out.automation = step.automation;
      if (step.assignee === "buddy") out.assignee = "buddy";
      return out;
    }),
  }));
}

/** A fresh id for a new step: above every id in use (and above the built-in 1xx-5xx ids). */
export function nextStepId(template: ChecklistTemplate): number {
  const ids = template.phases.flatMap((p) => p.steps.map((s) => s.id));
  return Math.max(1000, ...ids) + 1;
}

/** A fresh phase id that is not in use. */
export function nextPhaseId(template: ChecklistTemplate): string {
  const used = new Set(template.phases.map((p) => p.id));
  let n = template.phases.length + 1;
  while (used.has(`phase-${n}`)) n += 1;
  return `phase-${n}`;
}

/** Moves an item of a list one position up (-1) or down (+1); out of range = unchanged. */
export function moveItem<T>(list: readonly T[], index: number, delta: -1 | 1): T[] {
  const target = index + delta;
  if (index < 0 || index >= list.length || target < 0 || target >= list.length) return [...list];
  const out = [...list];
  [out[index], out[target]] = [out[target], out[index]];
  return out;
}

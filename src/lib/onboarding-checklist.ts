/**
 * Onboarding checklist of one person (dates relative to the hire date), from the company
 * template (PL-07) or, without one, the built-in default in the company language. No i18n
 * import: the cron (B20 checklist materialization) loads it outside Vite. Re-exported by
 * `src/lib/onboarding-model.ts`.
 */
import { effectiveTemplate, materializeTemplate } from "@/lib/checklist-templates/model";
import type { OnbPhase } from "@/lib/sample-data";

export function checklistFor(joined: string, template?: unknown, locale?: unknown): OnbPhase[] {
  return materializeTemplate(effectiveTemplate("onboarding", template, locale ?? "es"), joined);
}

/** Offboarding checklist of one person, with dates relative to their last day. */
export function offboardingChecklistFor(
  exitDate: string,
  template?: unknown,
  locale?: unknown,
): OnbPhase[] {
  return materializeTemplate(effectiveTemplate("offboarding", template, locale ?? "es"), exitDate);
}

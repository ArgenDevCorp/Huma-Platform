/**
 * Fixed question catalog of the onboarding pulses (docs/plan/B20-pulsos-onboarding-buddy.md,
 * decision 4). Ids are stable: the attention rules (`private.pulse_attention`) and the core
 * check (`private.pulse_core_ids`) depend on them. Each invitation stores a frozen copy, so a
 * text change is a new i18n key and a new `PULSE_CATALOG_VERSION`.
 *
 * Texts are read with an explicit locale (the company's default), never the browser's.
 */
import enPulses from "@/locales/en/onboardingPulses";
import esPulses from "@/locales/es/onboardingPulses";

export const PULSE_CATALOG_VERSION = "2027-01";

export const PULSE_AUDIENCES = ["new_hire", "buddy", "manager"] as const;
export type PulseAudience = (typeof PULSE_AUDIENCES)[number];

export const PULSE_STAGES = ["first_week", "first_month", "third_month"] as const;
export type PulseStage = (typeof PULSE_STAGES)[number];

export type PulseQuestion = {
  id: string;
  type: "scale" | "yes_no" | "text";
  text: string;
  required?: boolean;
};

/** Same thresholds as `private.pulse_stage_for`. */
export function pulseStage(offset: number): PulseStage {
  if (offset <= 14) return "first_week";
  if (offset <= 60) return "first_month";
  return "third_month";
}

/** Decision 4: no control characters, collapsed spaces, at most 60 characters. */
export function cleanFirstName(name: string | null | undefined): string {
  return (
    (name ?? "")
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u001f\u007f-\u009f]/g, " ")
      .replace(/\s+/g, " ")
      .trim()
      .slice(0, 60)
      .trim()
  );
}

type Spec = { id: string; type: PulseQuestion["type"]; key?: string };

function specsFor(audience: PulseAudience, stage: PulseStage, hasBuddy: boolean): Spec[] {
  if (audience === "new_hire") {
    if (stage === "first_week") {
      return [
        { id: "nh_setup", type: "scale" },
        { id: "nh_welcome", type: "scale" },
        { id: "nh_clarity", type: "scale" },
        ...(hasBuddy ? [{ id: "nh_buddy_contact", type: "yes_no" } as Spec] : []),
        { id: "nh_help", type: "yes_no" },
        { id: "nh_comment", type: "text" },
      ];
    }
    if (stage === "first_month") {
      return [
        { id: "nh_resources", type: "scale" },
        { id: "nh_expectations", type: "scale" },
        { id: "nh_leader_support", type: "scale" },
        { id: "nh_belonging", type: "scale" },
        { id: "nh_intent_stay", type: "scale" },
        { id: "nh_help", type: "yes_no" },
        { id: "nh_comment", type: "text" },
      ];
    }
    return [
      { id: "nh_autonomy", type: "scale" },
      { id: "nh_expectations", type: "scale" },
      { id: "nh_leader_support", type: "scale" },
      { id: "nh_intent_stay", type: "scale" },
      { id: "nh_onboarding_overall", type: "scale" },
      { id: "nh_help", type: "yes_no" },
      { id: "nh_comment", type: "text" },
    ];
  }
  if (audience === "buddy") {
    if (stage === "first_week") {
      return [
        { id: "bd_contact", type: "yes_no", key: "bd_contact_first_week" },
        { id: "bd_adaptation", type: "scale" },
        { id: "bd_concern", type: "yes_no" },
        { id: "bd_comment", type: "text" },
      ];
    }
    return [
      { id: "bd_contact", type: "yes_no" },
      { id: "bd_adaptation", type: "scale" },
      { id: "bd_autonomy", type: "scale" },
      { id: "bd_concern", type: "yes_no" },
      { id: "bd_comment", type: "text" },
    ];
  }
  return [
    { id: "mg_autonomy", type: "scale" },
    { id: "mg_on_track", type: "scale" },
    { id: "mg_concern", type: "yes_no" },
    { id: "mg_comment", type: "text" },
  ];
}

/** Frozen copy of one pulse: core questions are required, the comment is optional. */
export function buildPulseQuestions(input: {
  audience: PulseAudience;
  stage: PulseStage;
  locale: string | null | undefined;
  subjectFirstName?: string | null;
  hasBuddy: boolean;
}): PulseQuestion[] {
  const catalog = (input.locale ?? "es").toLowerCase().startsWith("en")
    ? enPulses.catalog
    : esPulses.catalog;
  const texts = catalog as Record<string, string>;
  const name = cleanFirstName(input.subjectFirstName) || catalog.nameFallback;
  return specsFor(input.audience, input.stage, input.hasBuddy).map((s) => {
    // Plain replacement (no HTML is ever built from these texts; the page renders them as text).
    // A function replacer, so `$&`, `$'` or `` $` `` in a name are not replacement patterns.
    const text = (texts[s.key ?? s.id] ?? "").replace(/\{name\}/g, () => name).slice(0, 300);
    return s.type === "text"
      ? { id: s.id, type: s.type, text }
      : { id: s.id, type: s.type, text, required: true };
  });
}

export const isPulseAudience = (v: unknown): v is PulseAudience =>
  (PULSE_AUDIENCES as readonly unknown[]).includes(v);
export const isPulseStage = (v: unknown): v is PulseStage =>
  (PULSE_STAGES as readonly unknown[]).includes(v);

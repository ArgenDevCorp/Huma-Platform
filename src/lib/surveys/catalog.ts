/**
 * HUMA survey catalog (docs/B5-DESIGN.md §5.2): read-only templates in code. Question ids are
 * written by hand and never depend on the position (`<humaKey>-<slug>`); texts come from i18n
 * (`surveys.catalog.<humaKey>.*`). Using or editing a template creates a company copy in
 * `survey_templates` with the texts in the organization's `default_locale`.
 *
 * Mapping from the old browser templates: "Seguridad psicológica" is not a dimension of the
 * closed list, so those questions use the closest one (wellbeing / leadership / inclusion);
 * the course NPS and the yes/no questions have no dimension.
 */
import { translate, type Lang } from "@/lib/i18n";
import type { CategoryKey, DimensionKey, QuestionType, SurveyQuestion } from "./types";

type CatalogQuestion = {
  id: string;
  type: QuestionType;
  dimension?: DimensionKey;
  tone?: "positive" | "negative";
  required?: boolean;
};

type CatalogEntry = { humaKey: string; categoryKey: CategoryKey; questions: CatalogQuestion[] };

export const HUMA_CATALOG: readonly CatalogEntry[] = [
  {
    humaKey: "pulse-semanal",
    categoryKey: "pulse",
    questions: [
      { id: "pulse-semanal-wellbeing", type: "scale", dimension: "wellbeing", required: true },
      { id: "pulse-semanal-workload", type: "scale", dimension: "workload", required: true },
      { id: "pulse-semanal-resources", type: "scale", dimension: "resources", required: true },
      { id: "pulse-semanal-recognition", type: "scale", dimension: "recognition", required: true },
      { id: "pulse-semanal-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "pulse-mensual",
    categoryKey: "pulse",
    questions: [
      { id: "pulse-mensual-engagement", type: "scale", dimension: "engagement", required: true },
      {
        id: "pulse-mensual-role-clarity",
        type: "scale",
        dimension: "role_clarity",
        required: true,
      },
      { id: "pulse-mensual-leadership", type: "scale", dimension: "leadership", required: true },
      { id: "pulse-mensual-development", type: "scale", dimension: "development", required: true },
      { id: "pulse-mensual-recognition", type: "scale", dimension: "recognition", required: true },
      { id: "pulse-mensual-enps", type: "nps", dimension: "enps", required: true },
      { id: "pulse-mensual-comment-value", type: "text", tone: "positive" },
    ],
  },
  {
    humaKey: "pulse-bienestar",
    categoryKey: "pulse",
    questions: [
      { id: "pulse-bienestar-wellbeing", type: "scale", dimension: "wellbeing", required: true },
      { id: "pulse-bienestar-balance", type: "scale", dimension: "balance", required: true },
      {
        id: "pulse-bienestar-flexibility",
        type: "scale",
        dimension: "flexibility",
        required: true,
      },
      { id: "pulse-bienestar-wellbeing-2", type: "scale", dimension: "wellbeing", required: true },
      { id: "pulse-bienestar-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "pulse-trimestral",
    categoryKey: "pulse",
    questions: [
      {
        id: "pulse-trimestral-satisfaction",
        type: "scale",
        dimension: "satisfaction",
        required: true,
      },
      { id: "pulse-trimestral-workload", type: "scale", dimension: "workload", required: true },
      {
        id: "pulse-trimestral-communication",
        type: "scale",
        dimension: "communication",
        required: true,
      },
      {
        id: "pulse-trimestral-collaboration",
        type: "scale",
        dimension: "collaboration",
        required: true,
      },
      { id: "pulse-trimestral-enps", type: "nps", dimension: "enps", required: true },
      { id: "pulse-trimestral-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "clima-anual",
    categoryKey: "climate",
    questions: [
      { id: "clima-anual-leadership", type: "scale", dimension: "leadership", required: true },
      { id: "clima-anual-leadership-2", type: "scale", dimension: "leadership", required: true },
      {
        id: "clima-anual-communication",
        type: "scale",
        dimension: "communication",
        required: true,
      },
      {
        id: "clima-anual-communication-2",
        type: "scale",
        dimension: "communication",
        required: true,
      },
      { id: "clima-anual-recognition", type: "scale", dimension: "recognition", required: true },
      { id: "clima-anual-compensation", type: "scale", dimension: "compensation", required: true },
      { id: "clima-anual-development", type: "scale", dimension: "development", required: true },
      {
        id: "clima-anual-work-conditions",
        type: "scale",
        dimension: "work_conditions",
        required: true,
      },
      { id: "clima-anual-balance", type: "scale", dimension: "balance", required: true },
      {
        id: "clima-anual-collaboration",
        type: "scale",
        dimension: "collaboration",
        required: true,
      },
      { id: "clima-anual-engagement", type: "scale", dimension: "engagement", required: true },
      { id: "clima-anual-engagement-2", type: "scale", dimension: "engagement", required: true },
      { id: "clima-anual-enps", type: "nps", dimension: "enps", required: true },
      { id: "clima-anual-comment-value", type: "text", tone: "positive" },
      { id: "clima-anual-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "clima-lider",
    categoryKey: "climate",
    questions: [
      { id: "clima-lider-leadership", type: "scale", dimension: "leadership", required: true },
      { id: "clima-lider-leadership-2", type: "scale", dimension: "leadership", required: true },
      { id: "clima-lider-leadership-3", type: "scale", dimension: "leadership", required: true },
      { id: "clima-lider-recognition", type: "scale", dimension: "recognition", required: true },
      { id: "clima-lider-development", type: "scale", dimension: "development", required: true },
      { id: "clima-lider-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "clima-cultura",
    categoryKey: "climate",
    questions: [
      { id: "clima-cultura-culture", type: "scale", dimension: "culture", required: true },
      { id: "clima-cultura-culture-2", type: "scale", dimension: "culture", required: true },
      { id: "clima-cultura-belonging", type: "scale", dimension: "belonging", required: true },
      { id: "clima-cultura-inclusion", type: "scale", dimension: "inclusion", required: true },
      { id: "clima-cultura-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "clima-inclusion",
    categoryKey: "climate",
    questions: [
      { id: "clima-inclusion-inclusion", type: "scale", dimension: "inclusion", required: true },
      { id: "clima-inclusion-equity", type: "scale", dimension: "equity", required: true },
      { id: "clima-inclusion-inclusion-2", type: "scale", dimension: "inclusion", required: true },
      { id: "clima-inclusion-belonging", type: "scale", dimension: "belonging", required: true },
      { id: "clima-inclusion-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "cap-interna",
    categoryKey: "training",
    questions: [
      { id: "cap-interna-relevance", type: "scale", dimension: "relevance", required: true },
      { id: "cap-interna-facilitator", type: "scale", dimension: "facilitator", required: true },
      { id: "cap-interna-pace", type: "scale", dimension: "pace", required: true },
      { id: "cap-interna-materials", type: "scale", dimension: "materials", required: true },
      { id: "cap-interna-application", type: "scale", dimension: "application", required: true },
      { id: "cap-interna-nps", type: "nps", required: true },
      { id: "cap-interna-comment-value", type: "text", tone: "positive" },
      { id: "cap-interna-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "cap-externa",
    categoryKey: "training",
    questions: [
      { id: "cap-externa-relevance", type: "scale", dimension: "relevance", required: true },
      { id: "cap-externa-pace", type: "scale", dimension: "pace", required: true },
      { id: "cap-externa-materials", type: "scale", dimension: "materials", required: true },
      { id: "cap-externa-nps", type: "nps", required: true },
      { id: "cap-externa-again", type: "yes_no", required: true },
      { id: "cap-externa-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "cap-induccion",
    categoryKey: "training",
    questions: [
      { id: "cap-induccion-preboarding", type: "scale", dimension: "preboarding", required: true },
      { id: "cap-induccion-resources", type: "scale", dimension: "resources", required: true },
      {
        id: "cap-induccion-role-clarity",
        type: "scale",
        dimension: "role_clarity",
        required: true,
      },
      { id: "cap-induccion-belonging", type: "scale", dimension: "belonging", required: true },
      { id: "cap-induccion-leadership", type: "scale", dimension: "leadership", required: true },
      { id: "cap-induccion-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "cap-seguimiento",
    categoryKey: "training",
    questions: [
      {
        id: "cap-seguimiento-application",
        type: "scale",
        dimension: "application",
        required: true,
      },
      { id: "cap-seguimiento-leadership", type: "scale", dimension: "leadership", required: true },
      { id: "cap-seguimiento-impact", type: "scale", dimension: "impact", required: true },
      { id: "cap-seguimiento-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "ev-fin",
    categoryKey: "events",
    questions: [
      { id: "ev-fin-overall", type: "scale", dimension: "overall", required: true },
      { id: "ev-fin-organization", type: "scale", dimension: "organization", required: true },
      { id: "ev-fin-catering", type: "scale", dimension: "catering", required: true },
      { id: "ev-fin-schedule", type: "scale", dimension: "schedule", required: true },
      { id: "ev-fin-integration", type: "scale", dimension: "integration", required: true },
      { id: "ev-fin-again", type: "yes_no", required: true },
      { id: "ev-fin-comment-value", type: "text", tone: "positive" },
      { id: "ev-fin-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "ev-offsite",
    categoryKey: "events",
    questions: [
      { id: "ev-offsite-goals", type: "scale", dimension: "goals", required: true },
      { id: "ev-offsite-content", type: "scale", dimension: "content", required: true },
      { id: "ev-offsite-results", type: "scale", dimension: "results", required: true },
      { id: "ev-offsite-organization", type: "scale", dimension: "organization", required: true },
      { id: "ev-offsite-integration", type: "scale", dimension: "integration", required: true },
      { id: "ev-offsite-comment-value", type: "text", tone: "positive" },
      { id: "ev-offsite-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "ev-after",
    categoryKey: "events",
    questions: [
      { id: "ev-after-overall", type: "scale", dimension: "overall", required: true },
      { id: "ev-after-organization", type: "scale", dimension: "organization", required: true },
      { id: "ev-after-schedule", type: "scale", dimension: "schedule", required: true },
      { id: "ev-after-again", type: "yes_no", required: true },
      { id: "ev-after-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "ev-aniv",
    categoryKey: "events",
    questions: [
      { id: "ev-aniv-overall", type: "scale", dimension: "overall", required: true },
      { id: "ev-aniv-integration", type: "scale", dimension: "integration", required: true },
      { id: "ev-aniv-communication", type: "scale", dimension: "communication", required: true },
      { id: "ev-aniv-comment-value", type: "text", tone: "positive" },
    ],
  },
  {
    humaKey: "lifecycle-onboarding",
    categoryKey: "lifecycle",
    questions: [
      {
        id: "lifecycle-onboarding-preboarding",
        type: "scale",
        dimension: "preboarding",
        required: true,
      },
      {
        id: "lifecycle-onboarding-resources",
        type: "scale",
        dimension: "resources",
        required: true,
      },
      {
        id: "lifecycle-onboarding-role-clarity",
        type: "scale",
        dimension: "role_clarity",
        required: true,
      },
      {
        id: "lifecycle-onboarding-belonging",
        type: "scale",
        dimension: "belonging",
        required: true,
      },
      {
        id: "lifecycle-onboarding-leadership",
        type: "scale",
        dimension: "leadership",
        required: true,
      },
      {
        id: "lifecycle-onboarding-integration",
        type: "scale",
        dimension: "integration",
        required: true,
      },
      { id: "lifecycle-onboarding-enps", type: "nps", dimension: "enps", required: true },
      { id: "lifecycle-onboarding-comment-improve", type: "text", tone: "negative" },
    ],
  },
  {
    humaKey: "lifecycle-exit",
    categoryKey: "lifecycle",
    questions: [
      { id: "lifecycle-exit-leadership", type: "scale", dimension: "leadership", required: true },
      { id: "lifecycle-exit-development", type: "scale", dimension: "development", required: true },
      { id: "lifecycle-exit-recognition", type: "scale", dimension: "recognition", required: true },
      {
        id: "lifecycle-exit-compensation",
        type: "scale",
        dimension: "compensation",
        required: true,
      },
      { id: "lifecycle-exit-workload", type: "scale", dimension: "workload", required: true },
      { id: "lifecycle-exit-culture", type: "scale", dimension: "culture", required: true },
      { id: "lifecycle-exit-enps", type: "nps", dimension: "enps", required: true },
      { id: "lifecycle-exit-comment-improve", type: "text", tone: "negative" },
    ],
  },
];

export const LIFECYCLE_TEMPLATE_KEYS = {
  lifecycle_onboarding: "lifecycle-onboarding",
  lifecycle_exit: "lifecycle-exit",
} as const;

export type CatalogTemplate = {
  humaKey: string;
  categoryKey: CategoryKey;
  name: string;
  description: string;
  questions: SurveyQuestion[];
};

export function findCatalogEntry(humaKey: string): CatalogEntry | undefined {
  return HUMA_CATALOG.find((e) => e.humaKey === humaKey);
}

/** Catalog template with its texts in `lang`. */
export function catalogTemplate(entry: CatalogEntry, lang: Lang): CatalogTemplate {
  const base = `surveys.catalog.${entry.humaKey}`;
  return {
    humaKey: entry.humaKey,
    categoryKey: entry.categoryKey,
    name: translate(`${base}.name`, undefined, lang),
    description: translate(`${base}.description`, undefined, lang),
    questions: entry.questions.map((q) => ({
      ...q,
      text: translate(`${base}.questions.${q.id}`, undefined, lang),
    })),
  };
}

export function catalogTemplates(lang: Lang): CatalogTemplate[] {
  return HUMA_CATALOG.map((e) => catalogTemplate(e, lang));
}

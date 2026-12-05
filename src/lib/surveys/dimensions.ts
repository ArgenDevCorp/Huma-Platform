/**
 * Closed lists of survey keys (docs/B5-DESIGN.md §5.1). The same lists are validated by
 * `private.survey_questions_valid` in the database: a new dimension needs a new migration.
 * Labels come from i18n (`surveys.dimension.<key>`, `surveys.categoryKeys.<key>`).
 */
export const DIMENSION_KEYS = [
  "engagement",
  "leadership",
  "recognition",
  "communication",
  "development",
  "wellbeing",
  "workload",
  "role_clarity",
  "collaboration",
  "compensation",
  "work_conditions",
  "culture",
  "equity",
  "balance",
  "flexibility",
  "inclusion",
  "integration",
  "belonging",
  "resources",
  "goals",
  "satisfaction",
  "overall",
  "enps",
  "preboarding",
  "application",
  "content",
  "facilitator",
  "materials",
  "relevance",
  "impact",
  "results",
  "pace",
  "organization",
  "schedule",
  "catering",
] as const;
export type DimensionKey = (typeof DIMENSION_KEYS)[number];

export const CATEGORY_KEYS = ["pulse", "climate", "training", "events", "lifecycle"] as const;
export type CategoryKey = (typeof CATEGORY_KEYS)[number];

export const QUESTION_TYPES = ["scale", "nps", "text", "yes_no"] as const;
export type QuestionType = (typeof QUESTION_TYPES)[number];

export const TENURE_BANDS = ["lt_1y", "y1_3", "gt_3y"] as const;
export type TenureBand = (typeof TENURE_BANDS)[number];

const DIMENSIONS = new Set<string>(DIMENSION_KEYS);
export const isDimensionKey = (value: unknown): value is DimensionKey =>
  typeof value === "string" && DIMENSIONS.has(value);

/** Suggested action per dimension (existing `surveyReport.actions.*` keys). */
export const ACTION_KEYS: Partial<Record<DimensionKey, string>> = {
  recognition: "surveyReport.actions.recognition",
  compensation: "surveyReport.actions.compensation",
  communication: "surveyReport.actions.communication",
  leadership: "surveyReport.actions.leadership",
  development: "surveyReport.actions.development",
  balance: "surveyReport.actions.balance",
  wellbeing: "surveyReport.actions.wellbeing",
  workload: "surveyReport.actions.workload",
  resources: "surveyReport.actions.resources",
  work_conditions: "surveyReport.actions.workingConditions",
  collaboration: "surveyReport.actions.collaboration",
  engagement: "surveyReport.actions.engagement",
  role_clarity: "surveyReport.actions.roleClarity",
  flexibility: "surveyReport.actions.flexibility",
  culture: "surveyReport.actions.culture",
  belonging: "surveyReport.actions.belonging",
  inclusion: "surveyReport.actions.inclusion",
  equity: "surveyReport.actions.equity",
  satisfaction: "surveyReport.actions.satisfaction",
  relevance: "surveyReport.actions.relevance",
  facilitator: "surveyReport.actions.facilitator",
  pace: "surveyReport.actions.pace",
  materials: "surveyReport.actions.materials",
  application: "surveyReport.actions.application",
  impact: "surveyReport.actions.impact",
  preboarding: "surveyReport.actions.preboarding",
  overall: "surveyReport.actions.overallExperience",
  organization: "surveyReport.actions.organization",
  catering: "surveyReport.actions.catering",
  schedule: "surveyReport.actions.dateAndTime",
  integration: "surveyReport.actions.integration",
  goals: "surveyReport.actions.goals",
  content: "surveyReport.actions.content",
  results: "surveyReport.actions.results",
};

export const dimensionLabelKey = (key: string) => `surveys.dimension.${key}`;
export const categoryLabelKey = (key: string) => `surveys.categoryKeys.${key}`;

/** Survey types shared by server and client (docs/B5-DESIGN.md §2, §4). */
import type { CategoryKey, DimensionKey, QuestionType, TenureBand } from "./dimensions";

export type { CategoryKey, DimensionKey, QuestionType, TenureBand };

export type SurveyQuestion = {
  id: string;
  type: QuestionType;
  text: string;
  dimension?: DimensionKey;
  required?: boolean;
  tone?: "positive" | "negative";
};

export type SurveyKind = "one_off" | "lifecycle_onboarding" | "lifecycle_exit";
export type SurveyStatus = "open" | "closed" | "cancelled";
export type SurveyCut = "none" | "department" | "location" | "tenure";

export type SurveyAudience =
  | { type: "all" }
  | { type: "departments" | "locations"; ids: string[] }
  | { type: "recent_hires"; days: number };

/** Read-only HUMA template (code catalog) or a company copy from `survey_templates`. */
export type SurveyTemplateItem = {
  /** Database id; null for a catalog template the company has not copied yet. */
  id: string | null;
  source: "huma" | "custom";
  humaKey: string | null;
  categoryKey: CategoryKey;
  name: string;
  description: string | null;
  questions: SurveyQuestion[];
  updatedAt: string | null;
  /**
   * Catalog entries only (id null): the company's archived copy of this HUMA template, if any
   * (sent to people with surveys:edit). Editing or using the entry first asks which version to keep.
   */
  archivedCopyId?: string | null;
};

/** A catalog entry whose company copy is archived: edit or use asks restore vs. HUMA's version. */
export function archivedCopyOf(
  t: Pick<SurveyTemplateItem, "id" | "archivedCopyId">,
): string | null {
  return t.id === null && t.archivedCopyId ? t.archivedCopyId : null;
}

export type SurveyCampaignItem = {
  id: string;
  name: string;
  kind: SurveyKind;
  categoryKey: CategoryKey;
  status: SurveyStatus;
  opensAt: string;
  closesAt: string | null;
  closedAt: string | null;
  invitedCount: number;
  excludedNoEmail: number;
  createdAt: string;
  /** Totals of `survey_participation` (open campaigns only); `responded` null below 5. */
  participation: SurveyParticipation | null;
  /** Closed calendar quarters with results (lifecycle campaigns), `YYYY-Qn`. */
  periods: string[];
  /** Minimum group size frozen at launch (5 until the legal texts change). */
  minGroup: number;
  identityMode: SurveyIdentityMode;
  identityFields: SurveyIdentityField[];
};

/** Anonymous (default) or identified with the chosen respondent data (platform flag). */
export const SURVEY_IDENTITY_MODES = ["anonymous", "identified"] as const;
export type SurveyIdentityMode = (typeof SURVEY_IDENTITY_MODES)[number];
export const SURVEY_IDENTITY_FIELDS = ["name", "position", "team"] as const;
export type SurveyIdentityField = (typeof SURVEY_IDENTITY_FIELDS)[number];

/** `survey_features`: what a new campaign may use. */
export type SurveyFeatures = { identifiedAvailable: boolean; minGroup: number };

/** `survey_identified_responses` (flag on, closed identified campaigns only). */
export type IdentifiedResponses =
  | { status: "anonymous" | "not_closed" | "unavailable" }
  | {
      status: "ok";
      fields: SurveyIdentityField[];
      questions: { id: string; text: string; type: QuestionType }[];
      responses: {
        respondent: Partial<Record<SurveyIdentityField, string>>;
        answers: Record<string, string | number | boolean | null>;
      }[];
    };

export type ParticipationGroup = {
  key: string | null;
  label: string | null;
  invited: number | null;
  responded: number | null;
  suppressed?: boolean;
};

export type SurveyParticipation = {
  invited: number;
  /** null when fewer than 5 answered. */
  responded: number | null;
  rate: number | null;
  groups: ParticipationGroup[];
};

/** Distribution of one question in one group: "1".."5", "0".."10" or "true"/"false". */
export type Distribution = Record<string, number>;

export type AggregatedGroup =
  | { key: string; n: number; dist: Distribution; suppressed?: false; label?: string }
  | { key: null; suppressed: true; n?: undefined; dist?: undefined; label?: undefined };

export type AggregatedQuestion = {
  id: string;
  type?: QuestionType;
  dimension?: DimensionKey;
  tone?: "positive" | "negative";
  suppressed?: boolean;
  total?: { n: number; dist: Distribution };
  groups?: AggregatedGroup[];
  comments?: string[];
};

/** Shape of `survey_results` (§4.3). */
export type AggregatedResults =
  | { status: "insufficient"; minGroup: number }
  | { status: "not_closed" }
  | {
      status: "ok";
      minGroup: number;
      n: number;
      cut: SurveyCut;
      hiddenGroups: number;
      questions: AggregatedQuestion[];
    };

export type SurveyLaunchPreview = {
  eligible: number;
  excludedNoEmail: number;
  warning: "similar_audience" | null;
  /** Minimum audience (and group size) a campaign launched now gets. */
  minGroup: number;
};

export type SurveyLaunchResult = {
  campaignId: string;
  invited: number;
  excludedNoEmail: number;
  warning: "similar_audience" | null;
};

export type SurveySettings = {
  lifecycleOnboardingEnabled: boolean;
  lifecycleExitEnabled: boolean;
};

/** Every Analytics goal of the organization (`analytics_goals`, OPS-12). */
export type AnalyticsGoals = {
  favorabilityTarget: number;
  enpsTarget: number;
  /** Maximum annualized turnover (%). */
  turnoverTarget: number;
  /** Maximum exits before 6 months, as % of exits. */
  earlyExitTarget: number;
  /** Minimum onboarding completion (%). */
  onboardingTarget: number;
  /** Estimated cost of replacing a person (USD). */
  costPerExit: number;
};

/** The suggested values (also the column defaults of `analytics_goals`). */
export const DEFAULT_ANALYTICS_GOALS: AnalyticsGoals = {
  favorabilityTarget: 70,
  enpsTarget: 20,
  turnoverTarget: 12,
  earlyExitTarget: 25,
  onboardingTarget: 90,
  costPerExit: 6000,
};

/** An archived company template (OPS-06: "Archivadas" with Restaurar). */
export type ArchivedSurveyTemplate = {
  id: string;
  categoryKey: CategoryKey;
  name: string;
  archivedAt: string;
};

export const SURVEY_ERROR_STATUS = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  audience_too_small: 409,
  audience_changed: 409,
  campaign_not_open: 409,
  lifecycle_already_open: 409,
  identified_unavailable: 409,
  link_secret_missing: 503,
  rate_limited: 429,
  failed: 500,
} as const;
export type SurveyErrorCode = keyof typeof SURVEY_ERROR_STATUS;

/** Error code of a rejected survey server function on the client. */
export function surveyErrorCode(error: unknown): SurveyErrorCode {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (message in SURVEY_ERROR_STATUS) return message as SurveyErrorCode;
  if (message === "UNAUTHENTICATED") return "unauthenticated";
  if (message === "FORBIDDEN") return "forbidden";
  return "failed";
}

/** Public page (`/s/$token`) result of `resolveSurveyFn`. No data about the person. */
export type ResolvedSurvey =
  | {
      status: "open";
      // Public URL of the B9 logo (org-branding bucket), never a storage path.
      org: { displayName: string; logoUrl: string | null };
      campaign: {
        name: string;
        closesAt: string | null;
        /** Minimum group size of the campaign (what the anonymity notice promises). */
        minGroup: number;
        /** Identified campaigns tell the person, before answering, what is attached. */
        identityMode: SurveyIdentityMode;
        identityFields: SurveyIdentityField[];
      };
      questions: SurveyQuestion[];
    }
  | { status: "not_open"; opensAt: string | null }
  | { status: "responded" | "closed" | "invalid" | "rate_limited" };

export type SubmitSurveyResult = {
  status:
    | "ok"
    | "responded"
    | "closed"
    | "not_open"
    | "invalid"
    | "rate_limited"
    | "invalid_answers";
};

/**
 * Climate block for Analytics (`getAnalyticsClimateFn`). The goals come from their own query
 * (`getAnalyticsGoalsFn`), so a failed climate aggregation never hides or resets them.
 */
export type AnalyticsClimate =
  | { status: "forbidden_surveys" }
  | { status: "none" }
  | {
      status: "ok";
      campaign: { id: string; name: string; closedAt: string | null };
      summary: ClimateSummary;
    };

export type ClimateSummary = {
  responses: number;
  favorability: number;
  enps: number | null;
  dimensions: { key: string; fav: number }[];
  departments: {
    key: string;
    label: string;
    responses: number;
    fav: number;
    dims: Record<string, number | null>;
  }[];
  hiddenGroups: number;
};

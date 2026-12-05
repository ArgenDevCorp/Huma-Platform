// Public website plans: price per active employee with a monthly minimum per plan.
// Annual billing equals 10 months (2 months free).
import { translate } from "@/lib/i18n";

export type PricingPlanId = "essential" | "pro" | "humaplus";
export type PricingPlan = {
  id: PricingPlanId;
  /** Stable Spanish plan name, used as an identifier (contact form). Display `label` instead. */
  name: string;
  /** Translated plan name for display. */
  readonly label: string;
  readonly tagline: string;
  perSeat: number;
  minimum: number;
  admins: number;
  readonly support: string;
  readonly includes: string[];
  /** The first `includes` item is "Everything in <previous plan>" (rendered in bold). */
  includesPrevious?: boolean;
  readonly cta: string;
  recommended?: boolean;
};

// Texts are getters so they follow the active language when read.
export const PRICING_PLANS: PricingPlan[] = [
  {
    id: "essential",
    name: "Esencial",
    get label() {
      return translate("pricing.plans.essential.name");
    },
    get tagline() {
      return translate("pricing.plans.essential.tagline");
    },
    perSeat: 3.5,
    minimum: 150,
    admins: 2,
    get support() {
      return translate("pricing.plans.essential.support");
    },
    get includes() {
      return [
        translate("pricing.plans.essential.includes.team"),
        translate("pricing.plans.essential.includes.onboarding"),
        translate("pricing.plans.essential.includes.records"),
        translate("pricing.plans.essential.includes.templates"),
        translate("pricing.plans.essential.includes.overview"),
        translate("pricing.plans.essential.includes.alerts"),
        translate("pricing.plans.essential.includes.support"),
      ];
    },
    get cta() {
      return translate("pricing.plans.essential.cta");
    },
  },
  {
    id: "pro",
    name: "Pro",
    get label() {
      return translate("pricing.plans.pro.name");
    },
    get tagline() {
      return translate("pricing.plans.pro.tagline");
    },
    perSeat: 5.5,
    minimum: 250,
    admins: 5,
    get support() {
      return translate("pricing.plans.pro.support");
    },
    recommended: true,
    includesPrevious: true,
    get includes() {
      return [
        translate("pricing.plans.pro.includes.everythingIn"),
        translate("pricing.plans.pro.includes.analytics"),
        translate("pricing.plans.pro.includes.surveysAuto"),
        translate("pricing.plans.pro.includes.autoOnboarding"),
        translate("pricing.plans.pro.includes.exports"),
        translate("pricing.plans.pro.includes.support"),
      ];
    },
    get cta() {
      return translate("pricing.plans.pro.cta");
    },
  },
  {
    id: "humaplus",
    name: "HUMA+",
    get label() {
      return translate("pricing.plans.humaplus.name");
    },
    get tagline() {
      return translate("pricing.plans.humaplus.tagline");
    },
    perSeat: 8,
    minimum: 400,
    admins: 10,
    get support() {
      return translate("pricing.plans.humaplus.support");
    },
    includesPrevious: true,
    get includes() {
      return [
        translate("pricing.plans.humaplus.includes.everythingIn"),
        translate("pricing.plans.humaplus.includes.implementation"),
        translate("pricing.plans.humaplus.includes.consulting"),
        translate("pricing.plans.humaplus.includes.quarterlyReport"),
        translate("pricing.plans.humaplus.includes.vip"),
      ];
    },
    get cta() {
      return translate("pricing.plans.humaplus.cta");
    },
  },
];

export const MAX_SEATS = 200;
export const ANNUAL_MONTHS = 10;
export const SETUP_FEE = 250;

/** Monthly total: employees × price per employee, never less than the plan minimum. */
export const monthlyTotal = (plan: PricingPlan, seats: number) =>
  Math.max(seats * plan.perSeat, plan.minimum);
/** Annual total: 10 months (2 months free). */
export const annualTotal = (plan: PricingPlan, seats: number) =>
  monthlyTotal(plan, seats) * ANNUAL_MONTHS;

/** Number-format locale of the active language ("es-AR" / "en-US"). */
export const numberLocale = () => translate("pricing.locale");

/** "USD 5,50", "USD 275", "USD 1.600" in Spanish ("USD 5.50", "USD 1,600" in English). */
export const usd = (n: number) =>
  `USD ${n.toLocaleString(numberLocale(), { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;

// Comparison table rows: true (included), false (not), a number, or a text key.
export type ComparisonTextKey =
  | "pricing.plans.essential.support"
  | "pricing.plans.pro.support"
  | "pricing.plans.humaplus.support"
  | "pricing.comparison.unlimited";
export type ComparisonCell = boolean | number | ComparisonTextKey;
export type ComparisonLabelKey = `pricing.comparison.${string}`;
export const COMPARISON: {
  labelKey: ComparisonLabelKey;
  values: [ComparisonCell, ComparisonCell, ComparisonCell];
}[] = [
  { labelKey: "pricing.comparison.team", values: [true, true, true] },
  { labelKey: "pricing.comparison.records", values: [true, true, true] },
  { labelKey: "pricing.comparison.templates", values: [true, true, true] },
  { labelKey: "pricing.comparison.overview", values: [true, true, true] },
  { labelKey: "pricing.comparison.alerts", values: [true, true, true] },
  { labelKey: "pricing.comparison.onboarding", values: [true, true, true] },
  { labelKey: "pricing.comparison.autoOnboarding", values: [false, true, true] },
  { labelKey: "pricing.comparison.analytics", values: [false, true, true] },
  { labelKey: "pricing.comparison.surveysAuto", values: [false, true, true] },
  { labelKey: "pricing.comparison.exports", values: [false, true, true] },
  { labelKey: "pricing.comparison.implementation", values: [false, false, true] },
  { labelKey: "pricing.comparison.consulting", values: [false, false, true] },
  { labelKey: "pricing.comparison.quarterlyReport", values: [false, false, true] },
  {
    labelKey: "pricing.comparison.support",
    values: [
      "pricing.plans.essential.support",
      "pricing.plans.pro.support",
      "pricing.plans.humaplus.support",
    ],
  },
  { labelKey: "pricing.comparison.admins", values: [2, 5, 10] },
  {
    labelKey: "pricing.comparison.leaders",
    values: [
      "pricing.comparison.unlimited",
      "pricing.comparison.unlimited",
      "pricing.comparison.unlimited",
    ],
  },
];

/** "Plan de interés" options for the contact form: stored values (identifiers), not display text. */
export const INTEREST_OPTIONS = [
  "Esencial",
  "Pro",
  "HUMA+",
  "Empresas (+200)",
  "Clientes Fundadores",
  "Todavía no sé",
];

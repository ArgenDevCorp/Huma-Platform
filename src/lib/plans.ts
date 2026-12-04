// Workspace plans: the same as on the public website (src/lib/pricing.ts). Billed per
// active employee, with a monthly minimum per plan.
import { translate } from "@/lib/i18n";
import {
  MAX_SEATS,
  PRICING_PLANS,
  monthlyTotal,
  usd,
  type PricingPlan,
  type PricingPlanId,
} from "@/lib/pricing";

export type Plan = PricingPlan;
export const PLANS: Plan[] = PRICING_PLANS;

/** Monthly plan price for the number of active employees. */
export const priceFor = (p: Plan, seats: number) => monthlyTotal(p, seats);

export const planLimits = (p: Plan) => [
  translate("pricing.limits.perSeat", { price: usd(p.perSeat), minimum: usd(p.minimum) }),
  translate("pricing.limits.admins", { count: p.admins }),
  translate("pricing.limits.leaders"),
];

/** Does the company exceed what the standard plans cover? (more than 200 employees). */
export const needsEnterprise = (seats: number) => seats > MAX_SEATS;

const PLAN_KEY = "huma-plan";
// Former plans: Start, Growth and Scale become Esencial, Pro and HUMA+.
const LEGACY: Record<string, PricingPlanId> = {
  start: "essential",
  esencial: "essential",
  growth: "pro",
  scale: "humaplus",
};
export function readPlanId(): Plan["id"] {
  try {
    const v = localStorage.getItem(PLAN_KEY) ?? "";
    const id = LEGACY[v] ?? v;
    return PLANS.some((p) => p.id === id) ? (id as Plan["id"]) : "pro";
  } catch {
    return "pro";
  }
}
export function writePlanId(id: Plan["id"]) {
  try {
    localStorage.setItem(PLAN_KEY, id);
  } catch {
    /* storage unavailable */
  }
}

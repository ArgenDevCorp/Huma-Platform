// Planes del workspace: los mismos de la web pública (src/lib/pricing.ts). Se paga por
// colaborador activo, con un mínimo mensual por plan.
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

/** Precio mensual del plan para la cantidad de colaboradores activos. */
export const priceFor = (p: Plan, seats: number) => monthlyTotal(p, seats);

export const planLimits = (p: Plan) => [
  `${usd(p.perSeat)} por colaborador · mín. ${usd(p.minimum)}`,
  `Hasta ${p.admins} administradores`,
  "Líderes ilimitados",
];

/** ¿La empresa supera lo que cubren los planes estándar? (más de 200 colaboradores). */
export const needsEnterprise = (seats: number) => seats > MAX_SEATS;

const PLAN_KEY = "huma-plan";
// Planes anteriores: Start, Growth y Scale pasan a Esencial, Pro y HUMA+.
const LEGACY: Record<string, PricingPlanId> = {
  start: "esencial",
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
    /* almacenamiento no disponible */
  }
}

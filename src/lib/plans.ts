// Planes de HUMA: única fuente para la web pública (Precios) y Administración.
export type Plan = { id: "start" | "growth" | "scale"; name: string; usd: number; employees: number; admins: number; collaborators: number };

export const PLANS: Plan[] = [
  { id: "start", name: "Start", usd: 120, employees: 30, admins: 1, collaborators: 5 },
  { id: "growth", name: "Growth", usd: 249, employees: 100, admins: 3, collaborators: 10 },
  { id: "scale", name: "Scale", usd: 449, employees: 200, admins: 5, collaborators: 20 },
];

export const planLimits = (p: Plan) => [
  `Hasta ${p.employees} empleados`,
  `Hasta ${p.admins} ${p.admins === 1 ? "administrador" : "administradores"}`,
  `Hasta ${p.collaborators} personas con permisos`,
];

const PLAN_KEY = "huma-plan";
export function readPlanId(): Plan["id"] {
  try { const v = localStorage.getItem(PLAN_KEY); return PLANS.some((p) => p.id === v) ? (v as Plan["id"]) : "growth"; } catch { return "growth"; }
}
export function writePlanId(id: Plan["id"]) {
  try { localStorage.setItem(PLAN_KEY, id); } catch { /* almacenamiento no disponible */ }
}

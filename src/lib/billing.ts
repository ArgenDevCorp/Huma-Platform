// Facturación del workspace: cobro mensual el mismo día del alta de la empresa.
// Subir de plan: cambio inmediato y se debita hoy la diferencia proporcional a los días que
// quedan del ciclo. Bajar de plan: se programa para el próximo débito (ya está pago el mes).
import { PLANS, type Plan } from "@/lib/plans";

export type PaymentMethod = { brand: string; last4: string; countryCode: string };
export type Charge = { date: string; concept: string; usd: number };
export type Billing = {
  /** Fecha de alta de la empresa: define el día de cada débito. */
  since: string;
  method: PaymentMethod;
  /** Baja de plan programada para el próximo débito. */
  scheduled?: { planId: Plan["id"]; on: string };
  history: Charge[];
};

const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY);
const round2 = (n: number) => Math.round(n * 100) / 100;
export const planById = (id: Plan["id"]) => PLANS.find((p) => p.id === id) ?? PLANS[1];

/** Fecha de débito del mes (año, mes 0-11) según el día de alta; si el mes es más corto, el último día. */
function chargeDay(since: string, y: number, m: number) {
  const day = Number(since.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m, Math.min(day, last), 12)));
}

/** Ciclo en curso: desde el último débito (inclusive) hasta el próximo. */
export function billingCycle(since: string, today: string) {
  const y = Number(today.slice(0, 4)), m = Number(today.slice(5, 7)) - 1;
  const thisMonth = chargeDay(since, y, m);
  const start = thisMonth <= today ? thisMonth : chargeDay(since, m === 0 ? y - 1 : y, m === 0 ? 11 : m - 1);
  const sy = Number(start.slice(0, 4)), sm = Number(start.slice(5, 7)) - 1;
  const next = chargeDay(since, sm === 11 ? sy + 1 : sy, sm === 11 ? 0 : sm + 1);
  return { start, next, totalDays: daysBetween(start, next), daysLeft: daysBetween(today, next) };
}

/** Qué pasa si se cambia de `from` a `to` hoy. */
export function planChangeQuote(from: Plan, to: Plan, since: string, today: string) {
  const cycle = billingCycle(since, today);
  if (to.usd > from.usd) {
    const amount = round2(((to.usd - from.usd) * cycle.daysLeft) / cycle.totalDays);
    return { kind: "upgrade" as const, cycle, amount, effective: today, nextAmount: to.usd };
  }
  return { kind: "downgrade" as const, cycle, amount: 0, effective: cycle.next, nextAmount: to.usd };
}

/** Débitos mensuales desde el alta hasta hoy, con el plan dado (para el historial inicial). */
export function monthlyCharges(since: string, today: string, plan: Plan): Charge[] {
  const out: Charge[] = [];
  let y = Number(since.slice(0, 4)), m = Number(since.slice(5, 7)) - 1;
  for (let d = chargeDay(since, y, m); d <= today; ) {
    out.push({ date: d, concept: `Plan ${plan.name} · mensual`, usd: plan.usd });
    m += 1; if (m > 11) { m = 0; y += 1; }
    d = chargeDay(since, y, m);
  }
  return out;
}

/**
 * Pone al día la facturación: agrega los débitos mensuales vencidos y aplica la baja
 * programada si ya llegó su fecha. Devuelve el plan vigente.
 */
export function settleBilling(b: Billing, planId: Plan["id"], today: string): { billing: Billing; planId: Plan["id"]; applied?: Plan } {
  let current = planId;
  let applied: Plan | undefined;
  const history = [...b.history];
  let scheduled = b.scheduled;
  const last = history.filter((c) => c.concept.endsWith("· mensual")).map((c) => c.date).sort().pop() ?? b.since;
  let y = Number(last.slice(0, 4)), m = Number(last.slice(5, 7)) - 1;
  for (;;) {
    m += 1; if (m > 11) { m = 0; y += 1; }
    const d = chargeDay(b.since, y, m);
    if (d > today) break;
    if (scheduled && scheduled.on <= d) { current = scheduled.planId; applied = planById(current); scheduled = undefined; }
    const plan = planById(current);
    history.push({ date: d, concept: `Plan ${plan.name} · mensual`, usd: plan.usd });
  }
  return { billing: { ...b, history, scheduled }, planId: current, applied };
}

const KEY = "huma-billing";
export function defaultBilling(planId: Plan["id"], today: string): Billing {
  const since = "2026-03-15";
  return { since, method: { brand: "Visa", last4: "4242", countryCode: "AR" }, history: monthlyCharges(since, today, planById(planId)) };
}
export function readBilling(planId: Plan["id"], today: string): Billing {
  try { const raw = localStorage.getItem(KEY); if (raw) return JSON.parse(raw) as Billing; } catch { /* sin almacenamiento */ }
  return defaultBilling(planId, today);
}
export function writeBilling(b: Billing) {
  try { localStorage.setItem(KEY, JSON.stringify(b)); } catch { /* sin almacenamiento */ }
}

export const fmtUsd = (n: number) => `USD ${n.toLocaleString("es-AR", { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
export const fmtDate = (d: string) => d.split("-").reverse().join("/");

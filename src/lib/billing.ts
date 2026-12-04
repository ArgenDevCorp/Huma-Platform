// Workspace billing: monthly charge on the same day the company signed up. The price
// of each plan depends on active employees (with a monthly minimum per plan).
// Upgrading: immediate change, and the difference prorated to the days left in the cycle
// is charged today. Downgrading: scheduled for the next charge (the month is already paid).
import { translate } from "@/lib/i18n";
import { PLANS, priceFor, type Plan } from "@/lib/plans";
import { numberLocale } from "@/lib/pricing";

export type PaymentMethod = { brand: string; last4: string; countryCode: string };
export type Charge = { date: string; concept: string; usd: number };
export type Billing = {
  /** Company sign-up date: sets the day of each charge. */
  since: string;
  method: PaymentMethod;
  /** Plan downgrade scheduled for the next charge. */
  scheduled?: { planId: Plan["id"]; on: string };
  history: Charge[];
};

const DAY = 86400000;
const iso = (d: Date) => d.toISOString().slice(0, 10);
const daysBetween = (a: string, b: string) =>
  Math.round((Date.parse(`${b}T12:00:00Z`) - Date.parse(`${a}T12:00:00Z`)) / DAY);
const round2 = (n: number) => Math.round(n * 100) / 100;
// Former ids (Start, Growth, Scale) that may be stored in a scheduled downgrade.
const LEGACY: Record<string, Plan["id"]> = {
  start: "essential",
  esencial: "essential",
  growth: "pro",
  scale: "humaplus",
};
export const planById = (id: string) => PLANS.find((p) => p.id === (LEGACY[id] ?? id)) ?? PLANS[1];
// The concept is stored in Spanish because it doubles as an identifier (isMonthly, history in
// localStorage). Render it with chargeConceptLabel().
const monthlyConcept = (plan: Plan, seats: number) =>
  `Plan ${plan.name} · mensual (${seats} colaboradores)`;
const isMonthly = (c: Charge) => /· mensual/.test(c.concept);
const MONTHLY_CONCEPT = /^Plan (.+) · mensual \((\d+) colaboradores\)$/;

/** Charge concept in the active language (monthly charges are stored in Spanish). */
export function chargeConceptLabel(c: Charge): string {
  const m = MONTHLY_CONCEPT.exec(c.concept);
  if (!m) return c.concept;
  const plan = PLANS.find((p) => p.name === m[1]);
  return translate("pricing.billing.monthlyConcept", {
    plan: plan ? plan.label : m[1],
    seats: Number(m[2]),
  });
}

/** Charge date for the month (year, month 0-11) based on the sign-up day; if the month is shorter, the last day. */
function chargeDay(since: string, y: number, m: number) {
  const day = Number(since.slice(8, 10));
  const last = new Date(Date.UTC(y, m + 1, 0)).getUTCDate();
  return iso(new Date(Date.UTC(y, m, Math.min(day, last), 12)));
}

/** Current cycle: from the last charge (inclusive) to the next one. */
export function billingCycle(since: string, today: string) {
  const y = Number(today.slice(0, 4)),
    m = Number(today.slice(5, 7)) - 1;
  const thisMonth = chargeDay(since, y, m);
  const start =
    thisMonth <= today ? thisMonth : chargeDay(since, m === 0 ? y - 1 : y, m === 0 ? 11 : m - 1);
  const sy = Number(start.slice(0, 4)),
    sm = Number(start.slice(5, 7)) - 1;
  const next = chargeDay(since, sm === 11 ? sy + 1 : sy, sm === 11 ? 0 : sm + 1);
  return { start, next, totalDays: daysBetween(start, next), daysLeft: daysBetween(today, next) };
}

/** What happens when switching from `from` to `to` today, with the current number of employees. */
export function planChangeQuote(from: Plan, to: Plan, since: string, today: string, seats: number) {
  const cycle = billingCycle(since, today);
  const fromPrice = priceFor(from, seats),
    toPrice = priceFor(to, seats);
  if (toPrice > fromPrice) {
    const amount = round2(((toPrice - fromPrice) * cycle.daysLeft) / cycle.totalDays);
    return {
      kind: "upgrade" as const,
      cycle,
      amount,
      effective: today,
      fromPrice,
      nextAmount: toPrice,
    };
  }
  return {
    kind: "downgrade" as const,
    cycle,
    amount: 0,
    effective: cycle.next,
    fromPrice,
    nextAmount: toPrice,
  };
}

/** Monthly charges from sign-up until today, with the given plan (for the initial history). */
export function monthlyCharges(since: string, today: string, plan: Plan, seats: number): Charge[] {
  const out: Charge[] = [];
  let y = Number(since.slice(0, 4)),
    m = Number(since.slice(5, 7)) - 1;
  for (let d = chargeDay(since, y, m); d <= today; ) {
    out.push({ date: d, concept: monthlyConcept(plan, seats), usd: priceFor(plan, seats) });
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    d = chargeDay(since, y, m);
  }
  return out;
}

/**
 * Brings billing up to date: adds the monthly charges that are due and applies the scheduled
 * downgrade if its date has arrived. Returns the current plan.
 */
export function settleBilling(
  b: Billing,
  planId: Plan["id"],
  today: string,
  seats: number,
): { billing: Billing; planId: Plan["id"]; applied?: Plan } {
  let current = planId;
  let applied: Plan | undefined;
  const history = [...b.history];
  let scheduled = b.scheduled;
  const last =
    history
      .filter(isMonthly)
      .map((c) => c.date)
      .sort()
      .pop() ?? b.since;
  let y = Number(last.slice(0, 4)),
    m = Number(last.slice(5, 7)) - 1;
  for (;;) {
    m += 1;
    if (m > 11) {
      m = 0;
      y += 1;
    }
    const d = chargeDay(b.since, y, m);
    if (d > today) break;
    if (scheduled && scheduled.on <= d) {
      applied = planById(scheduled.planId);
      current = applied.id;
      scheduled = undefined;
    }
    const plan = planById(current);
    history.push({ date: d, concept: monthlyConcept(plan, seats), usd: priceFor(plan, seats) });
  }
  return { billing: { ...b, history, scheduled }, planId: current, applied };
}

const KEY = "huma-billing";
export function defaultBilling(planId: Plan["id"], today: string, seats: number): Billing {
  const since = "2026-03-15";
  return {
    since,
    method: { brand: "Visa", last4: "4242", countryCode: "AR" },
    history: monthlyCharges(since, today, planById(planId), seats),
  };
}
export function readBilling(planId: Plan["id"], today: string, seats: number): Billing {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const b = JSON.parse(raw) as Billing;
      // Migration: a scheduled plan change may still use a legacy plan id ("esencial").
      return b.scheduled
        ? { ...b, scheduled: { ...b.scheduled, planId: planById(b.scheduled.planId).id } }
        : b;
    }
  } catch {
    /* no storage */
  }
  return defaultBilling(planId, today, seats);
}
export function writeBilling(b: Billing) {
  try {
    localStorage.setItem(KEY, JSON.stringify(b));
  } catch {
    /* no storage */
  }
}

export const fmtUsd = (n: number) =>
  `USD ${n.toLocaleString(numberLocale(), { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
export const fmtDate = (d: string) => d.split("-").reverse().join("/");

// Plan display helpers for Administración. Online billing (charges, payment methods,
// history) does not exist yet: it arrives with B7. Until then billing is handled with the
// HUMA team and the app only shows the current plan and its list price.
import { PLANS, type Plan } from "@/lib/plans";
import { numberLocale } from "@/lib/pricing";

// Former ids (Start, Growth, Scale) that may still be stored locally.
const LEGACY: Record<string, Plan["id"]> = {
  start: "essential",
  esencial: "essential",
  growth: "pro",
  scale: "humaplus",
};
export const planById = (id: string) => PLANS.find((p) => p.id === (LEGACY[id] ?? id)) ?? PLANS[1];

export const fmtUsd = (n: number) =>
  `USD ${n.toLocaleString(numberLocale(), { minimumFractionDigits: Number.isInteger(n) ? 0 : 2, maximumFractionDigits: 2 })}`;
export const fmtDate = (d: string) => d.split("-").reverse().join("/");

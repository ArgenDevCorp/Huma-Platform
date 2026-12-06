/** Amount formatting and % change between salary rows (B19 T5; reused by the timeline). */

export function formatMoney(amount: string, currency: string, lang: string): string {
  const n = Number(amount);
  try {
    return new Intl.NumberFormat(lang, { style: "currency", currency }).format(n);
  } catch {
    return `${currency} ${new Intl.NumberFormat(lang, { minimumFractionDigits: 2 }).format(n)}`;
  }
}

/** A % change for display in the UI language ("38,9" in es, "38.9" in en). */
export function formatPercent(value: number, lang: string): string {
  return new Intl.NumberFormat(lang, { maximumFractionDigits: 1 }).format(value);
}

type Comparable = { amount: string; currency: string; period: string };

/** % from prev to next rounded to 1 decimal; null when currency or period differ. */
export function percentChange(
  prev: Comparable | null | undefined,
  next: Comparable,
): number | null {
  if (!prev || prev.currency !== next.currency || prev.period !== next.period) return null;
  const a = Number(prev.amount);
  const b = Number(next.amount);
  if (!Number.isFinite(a) || !Number.isFinite(b) || a <= 0) return null;
  return Math.round(((b - a) / a) * 1000) / 10;
}

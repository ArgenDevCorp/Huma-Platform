/** Amount formatting and % change between salary rows (B19 T5; reused by the timeline). */

export function formatMoney(amount: string, currency: string, lang: string): string {
  const n = Number(amount);
  try {
    return new Intl.NumberFormat(lang, { style: "currency", currency }).format(n);
  } catch {
    return `${currency} ${new Intl.NumberFormat(lang, { minimumFractionDigits: 2 }).format(n)}`;
  }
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

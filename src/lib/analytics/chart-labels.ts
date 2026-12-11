// Data labels of the analytics charts ("Mostrar valores").

/**
 * Text of one data label: nothing for a missing value (months that have not passed yet are
 * null so the line does not drop to 0), otherwise the number in the reader's locale with its
 * unit (`%` for rates).
 */
export function chartLabel(
  value: unknown,
  locale: string,
  unit = "",
  /** Skip zeros (a line drawn over bars of the same months would repeat "0"). */
  hideZero = false,
): string {
  if (value === null || value === undefined || value === "") return "";
  const n = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(n) || (hideZero && n === 0)) return "";
  return `${n.toLocaleString(locale, { maximumFractionDigits: 1 })}${unit}`;
}

/**
 * Side of a point's label when two lines share the chart (cumulative turnover, this year vs
 * last year): the higher point of the month labels above, the lower one below, so the two
 * labels move apart instead of meeting between close lines. On a tie the primary series goes
 * above and the other below.
 */
export function pairedLabelSide(
  own: number | null | undefined,
  other: number | null | undefined,
  primary: boolean,
): "above" | "below" {
  if (own === null || own === undefined || other === null || other === undefined)
    return primary ? "above" : "below";
  if (own === other) return primary ? "above" : "below";
  return own > other ? "above" : "below";
}

/** Room the payroll chart's two Y axes and margins take from its width (px). */
const PAYROLL_AXES_PX = 110;
/** Width (px) a payroll pill needs, with a small gap to the next one. */
const PAYROLL_PILL_PX = 38;
/** Width (px) one month needs to label its hires and exits bars side by side. */
const PAYROLL_BARS_PX = 40;

/**
 * Which labels the "Ingresos, bajas y nómina total" chart can show at `chartWidth` px with
 * `months` categories: bar labels only when each month has room for them, and the payroll pill
 * on every `lineStep`-th point (0: none) so pills never overlap on a narrow screen.
 */
export function payrollLabelPlan(
  chartWidth: number,
  months: number,
): { bars: boolean; lineStep: number } {
  const perMonth = Math.max(0, chartWidth - PAYROLL_AXES_PX) / Math.max(1, months);
  if (perMonth <= 0) return { bars: false, lineStep: 0 };
  return {
    bars: perMonth >= PAYROLL_BARS_PX,
    lineStep: Math.max(1, Math.ceil(PAYROLL_PILL_PX / perMonth)),
  };
}

/**
 * Whether point `index` gets a label when only every `step`-th one fits, counted back from
 * `anchor` (the latest month with data), so the current figure is always labelled.
 */
export function isLabelledPoint(index: number, anchor: number, step: number): boolean {
  if (step <= 0 || index > anchor) return false;
  return (anchor - index) % step === 0;
}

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

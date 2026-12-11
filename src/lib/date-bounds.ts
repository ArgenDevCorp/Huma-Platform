/**
 * Validation of a YYYY-MM-DD date input against its min/max (the same bounds the picker gets).
 * The browser only constrains the picker: a typed date outside the range still reaches the
 * value, so forms check it here and show the error inline instead of failing on save.
 */
export type DateBounds = {
  /** Earliest allowed date (inclusive). */
  min?: string | null;
  /** Latest allowed date (inclusive). */
  max?: string | null;
  /** Empty is an error (default true). */
  required?: boolean;
};

export type DateBoundsError = "required" | "invalid" | "beforeMin" | "afterMax";

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function realDate(iso: string): boolean {
  if (!ISO.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
}

export function dateBoundsError(value: string, bounds: DateBounds = {}): DateBoundsError | null {
  const v = value.trim();
  if (!v) return bounds.required === false ? null : "required";
  if (!realDate(v)) return "invalid";
  if (bounds.min && v < bounds.min) return "beforeMin";
  if (bounds.max && v > bounds.max) return "afterMax";
  return null;
}

/**
 * i18n key and variables for the error. With both bounds the message names the whole range,
 * so the person learns the rule instead of only the side they missed.
 */
export function dateBoundsMessage(
  error: DateBoundsError,
  bounds: DateBounds,
  format: (iso: string) => string,
): { key: string; vars?: Record<string, string> } {
  if ((error === "beforeMin" || error === "afterMax") && bounds.min && bounds.max) {
    return {
      key: "forms.dateBounds.range",
      vars: { min: format(bounds.min), max: format(bounds.max) },
    };
  }
  if (error === "beforeMin")
    return { key: "forms.dateBounds.beforeMin", vars: { min: format(bounds.min!) } };
  if (error === "afterMax")
    return { key: "forms.dateBounds.afterMax", vars: { max: format(bounds.max!) } };
  return { key: `forms.dateBounds.${error}` };
}

/**
 * `value` moved into [min, max]; used for defaults so a dialog never opens already showing a date
 * error. With min after max it returns min (the field then explains why nothing fits).
 */
export function clampDate(value: string, bounds: Pick<DateBounds, "min" | "max">): string {
  if (bounds.min && value < bounds.min) return bounds.min;
  if (bounds.max && value > bounds.max) return bounds.max;
  return value;
}

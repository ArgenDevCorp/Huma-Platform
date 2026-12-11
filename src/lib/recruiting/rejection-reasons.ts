/**
 * Rejection reasons in the UI: the settings editor (ATS-11) and the "Rechazar" action (ATS-12).
 */

/** A custom reason added in this edit (not saved yet) can be removed before saving. */
export function removableReason(
  row: { code: string; builtin: boolean },
  savedCodes: readonly string[],
): boolean {
  return !row.builtin && !savedCodes.includes(row.code);
}

/**
 * State of "Rechazar" while the company's reasons load. It stays visible: the dialog waits for
 * the reasons, shows the error with a retry, or ("none") says no reason is active with the
 * confirm disabled, instead of the action disappearing.
 */
export function rejectAvailability(
  status: "pending" | "error" | "success",
  activeCount: number,
): "ready" | "loading" | "error" | "none" {
  if (status === "pending") return "loading";
  if (status === "error") return "error";
  return activeCount > 0 ? "ready" : "none";
}

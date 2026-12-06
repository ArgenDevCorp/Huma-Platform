/**
 * B15 decision 42: escalation to the leader. `run_payslip_reminders` enqueues kind
 * `payslip_escalation` rows with {batchId, managerEmployeeId}; the names of the pending direct
 * reports come from `payslip_escalation_render_vars` at render time (merged by the queue). When
 * nothing is pending the RPC returns null and `render.ts` throws `nothing_pending`, which the
 * worker turns into `suppressed`.
 */

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isPayslipEscalationContext(ctx: unknown): ctx is Record<string, unknown> {
  return isRecord(ctx) && ctx.kind === "payslip_escalation";
}

/** Adds {documentName, label, names, more} to the params; strings and a count only. */
export function mergePayslipEscalationVars(
  ctx: Record<string, unknown>,
  extra: unknown,
): Record<string, unknown> {
  const params = isRecord(ctx.params) ? ctx.params : {};
  if (!isRecord(extra)) return { ...ctx, params: { ...params, names: [] } };
  const names = Array.isArray(extra.names)
    ? extra.names.filter((n): n is string => typeof n === "string").slice(0, 30)
    : [];
  return {
    ...ctx,
    params: {
      ...params,
      documentName: typeof extra.documentName === "string" ? extra.documentName : "",
      label: typeof extra.label === "string" ? extra.label : "",
      names,
      more: typeof extra.more === "number" && extra.more > 0 ? Math.floor(extra.more) : 0,
    },
  };
}

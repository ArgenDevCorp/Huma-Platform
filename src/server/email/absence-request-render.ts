/**
 * Absence request mails in the worker (B14 part B). The outbox rows only carry
 * `{requestId, assignmentId}`; names, dates, the type (only for a `request`, never for a
 * `notice`) and the decision come from `absence_request_render_vars` at render time (merged by
 * the queue, same pattern as the payslip escalation). Never notes.
 */
export const ABSENCE_REQUEST_KINDS = [
  "absence_request_pending",
  "absence_request_reminder",
  "absence_request_decided",
  "absence_notice",
  "absence_cancelled",
] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAbsenceRequestContext(ctx: unknown): ctx is Record<string, unknown> {
  return (
    isRecord(ctx) &&
    typeof ctx.kind === "string" &&
    (ABSENCE_REQUEST_KINDS as readonly string[]).includes(ctx.kind)
  );
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const s = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");

/** Adds the render variables to `params` (strings and flags only; the type never for a notice). */
export function mergeAbsenceRequestVars(
  ctx: Record<string, unknown>,
  extra: unknown,
): Record<string, unknown> {
  const params = isRecord(ctx.params) ? ctx.params : {};
  const x = isRecord(extra) ? extra : {};
  const kind = x.kind === "notice" ? "notice" : "request";
  return {
    ...ctx,
    params: {
      ...params,
      requesterName: s(x.requesterName, 160),
      requestKind: kind,
      typeName: kind === "request" ? s(x.typeName, 60) : "",
      startOn: DATE.test(s(x.startOn)) ? s(x.startOn) : "",
      endOn: DATE.test(s(x.endOn)) ? s(x.endOn) : "",
      halfDay: s(x.halfDay, 8),
      status: s(x.status, 16),
      decisionComment: s(x.decisionComment, 500),
      deciderName: s(x.deciderName, 160),
      onBehalfOfName: s(x.onBehalfOfName, 160),
    },
  };
}

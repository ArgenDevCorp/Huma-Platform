/**
 * Onboarding mails in the worker (B20 T4). The outbox rows only carry ids; the link and the
 * render params come from `onboarding_pulse_mail_context` (pulse / reminder) or
 * `onboarding_hr_mail_context` (help request / digest), merged by the queue (same pattern as
 * the leader alerts, so `email_render_context` is not redefined). Never answers or comments:
 * the context RPCs do not return them and this merge only keeps known keys.
 */
export const ONBOARDING_PULSE_KINDS = ["onboarding_pulse", "onboarding_pulse_reminder"] as const;
export const ONBOARDING_HR_KINDS = ["onboarding_help_requested", "onboarding_digest"] as const;
/** Onboarding task assigned to a person: tasks read by `onboarding_task_mail_context`. */
export const ONBOARDING_TASK_KINDS = ["onboarding_task_assigned"] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function kindIn(ctx: unknown, kinds: readonly string[]): ctx is Record<string, unknown> {
  return isRecord(ctx) && typeof ctx.kind === "string" && kinds.includes(ctx.kind);
}

export const isOnboardingPulseContext = (ctx: unknown) => kindIn(ctx, ONBOARDING_PULSE_KINDS);
export const isOnboardingHrContext = (ctx: unknown) => kindIn(ctx, ONBOARDING_HR_KINDS);
export const isOnboardingTaskContext = (ctx: unknown) => kindIn(ctx, ONBOARDING_TASK_KINDS);

const s = (v: unknown, max = 200) => (typeof v === "string" ? v.slice(0, max) : "");
const n = (v: unknown) =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? Math.floor(v) : 0;

/** Pulse / reminder: the link only while usable (the RPC returns null otherwise). */
export function mergeOnboardingPulseVars(
  ctx: Record<string, unknown>,
  extra: unknown,
): Record<string, unknown> {
  const params = isRecord(ctx.params) ? ctx.params : {};
  const x = isRecord(extra) ? extra : {};
  const p = isRecord(x.params) ? x.params : {};
  const link = isRecord(x.link) ? x.link : null;
  return {
    ...ctx,
    link: link
      ? { purpose: s(link.purpose, 40), nonce: s(link.nonce, 40), expiresAt: s(link.expiresAt, 40) }
      : null,
    params: {
      ...params,
      audience: s(p.audience, 16),
      stage: s(p.stage, 16),
      subjectFirstName: s(p.subjectFirstName, 60),
      expiresAt: s(p.expiresAt, 40),
      hasLink: link !== null,
    },
  };
}

/** Help request (names only) and digest (counts and up to 10 names with their reason). */
export function mergeOnboardingHrVars(
  ctx: Record<string, unknown>,
  extra: unknown,
): Record<string, unknown> {
  const params = isRecord(ctx.params) ? ctx.params : {};
  const x = isRecord(extra) ? extra : {};
  const p = isRecord(x.params) ? x.params : {};
  const counts = isRecord(p.counts) ? p.counts : {};
  const items = Array.isArray(p.items)
    ? p.items.slice(0, 10).flatMap((i) => {
        if (!isRecord(i)) return [];
        const reason = s(i.reason, 20);
        if (!["check_in", "overdue_tasks", "no_buddy"].includes(reason)) return [];
        const name = s(i.name, 160);
        return name ? [{ name, reason }] : [];
      })
    : [];
  return {
    ...ctx,
    params: {
      ...params,
      employeeFirstName: s(p.employeeFirstName, 100),
      employeeLastName: s(p.employeeLastName, 100),
      counts: {
        checkIn: n(counts.checkIn),
        overdue: n(counts.overdue),
        noBuddy: n(counts.noBuddy),
      },
      items,
    },
  };
}

/**
 * Task mail: the hire's name and the steps of the mail that are still pending and still the
 * recipient's (max 30). No tasks left (or the hire left onboarding): the renderer suppresses it.
 */
export function mergeOnboardingTaskVars(
  ctx: Record<string, unknown>,
  extra: unknown,
): Record<string, unknown> {
  const params = isRecord(ctx.params) ? ctx.params : {};
  const x = isRecord(extra) ? extra : {};
  const p = isRecord(x.params) ? x.params : {};
  const hire = isRecord(p.newHire) ? p.newHire : {};
  const tasks = Array.isArray(p.tasks)
    ? p.tasks.slice(0, 30).flatMap((t) => {
        if (!isRecord(t)) return [];
        const title = s(t.title, 200);
        const due = /^\d{4}-\d{2}-\d{2}$/.test(s(t.due, 10)) ? s(t.due, 10) : "";
        return title ? [{ title, due }] : [];
      })
    : [];
  return {
    ...ctx,
    params: {
      ...params,
      newHire: {
        firstName: s(hire.firstName, 100),
        lastName: s(hire.lastName, 100),
        hireDate: s(hire.hireDate, 10),
      },
      tasks,
    },
  };
}

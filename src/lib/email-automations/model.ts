/**
 * Mail automations (B4 T6): pure model shared by the server and the settings screen. No
 * server imports, so the component can use the constants and the row mapping.
 *
 * Rows live in `email_automations` (one per organization and type; no row = disabled, so
 * everything starts off). The sending itself is `email_run_automations` (T1), which the cron
 * calls every 15 minutes (see `job.ts`).
 */

export const AUTOMATION_TYPES = [
  "birthday",
  "anniversary",
  "first_month",
  "document_reminder",
  "preboarding_submitted_hr",
  "onboarding_buddy_reminder",
  "onboarding_task_assigned",
] as const;
export type AutomationType = (typeof AUTOMATION_TYPES)[number];

/**
 * Event-driven automations configured outside "Notificaciones" (no hour, no template): the mail
 * to the person responsible of an onboarding task lives in Ajustes → Onboarding.
 */
export const ONBOARDING_SECTION_AUTOMATIONS: readonly AutomationType[] = [
  "onboarding_task_assigned",
];

/** Types that send a company template to the employee on a date. */
export const DATE_AUTOMATIONS = ["birthday", "anniversary", "first_month"] as const;
export type DateAutomationType = (typeof DATE_AUTOMATIONS)[number];

/** Catalog entry suggested for each date automation (T5 catalog keys). */
export const SUGGESTED_CATALOG_KEY: Record<DateAutomationType, string> = {
  birthday: "birthday",
  anniversary: "anniversary",
  first_month: "first_month",
};

export const DEFAULT_SEND_HOUR = 9;
export const DEFAULT_REMINDER_DAYS = 3;
/** B13: the buddy reminder looks this many days ahead by default (decision 10). */
export const DEFAULT_BUDDY_REMINDER_DAYS = 2;
/** Types with an `options.days` setting. */
export const DAYS_AUTOMATIONS = ["document_reminder", "onboarding_buddy_reminder"] as const;
export const MIN_REMINDER_DAYS = 1;
export const MAX_REMINDER_DAYS = 30;

export type AutomationSetting = {
  type: AutomationType;
  enabled: boolean;
  templateId: string | null;
  sendHourLocal: number;
  /**
   * `document_reminder`: days after sending before the automatic reminder.
   * `onboarding_buddy_reminder`: days ahead of a step's due date (B13).
   */
  reminderDays: number;
};

/** Patch accepted by `save_email_automation` (same keys, camelCase on the wire). */
export type AutomationPatch = {
  enabled?: boolean;
  templateId?: string | null;
  sendHourLocal?: number;
  options?: { days?: number };
};

export type AutomationTemplateOption = {
  /** Company template id, or null for a catalog entry not copied yet. */
  templateId: string | null;
  sourceKey: string | null;
  name: string;
};

export type EmailAutomationsView = {
  timezone: string;
  /** Owner/admin: the automation rows (defaults for missing types) and template choices. */
  automations: AutomationSetting[] | null;
  templates: AutomationTemplateOption[] | null;
  /** Members with onboarding:view: own opt-in to "mail me when a preboarding arrives". */
  subscription: { enabled: boolean } | null;
};

export function defaultSetting(type: AutomationType): AutomationSetting {
  return {
    type,
    enabled: false,
    templateId: null,
    sendHourLocal: DEFAULT_SEND_HOUR,
    reminderDays: defaultDays(type),
  };
}

function defaultDays(type: AutomationType): number {
  return type === "onboarding_buddy_reminder" ? DEFAULT_BUDDY_REMINDER_DAYS : DEFAULT_REMINDER_DAYS;
}

function reminderDays(options: unknown, type: AutomationType): number {
  const days =
    options && typeof options === "object" ? (options as Record<string, unknown>).days : null;
  return typeof days === "number" &&
    Number.isInteger(days) &&
    days >= MIN_REMINDER_DAYS &&
    days <= MAX_REMINDER_DAYS
    ? days
    : defaultDays(type);
}

/** Database rows → one setting per type, in a fixed order, defaults for missing rows. */
export function toAutomationSettings(rows: Record<string, unknown>[]): AutomationSetting[] {
  const byType = new Map(rows.map((r) => [r.type, r]));
  return AUTOMATION_TYPES.map((type) => {
    const r = byType.get(type);
    if (!r) return defaultSetting(type);
    const hour = r.send_hour_local;
    return {
      type,
      enabled: r.enabled === true,
      templateId: typeof r.template_id === "string" ? r.template_id : null,
      sendHourLocal:
        typeof hour === "number" && Number.isInteger(hour) && hour >= 0 && hour <= 23
          ? hour
          : DEFAULT_SEND_HOUR,
      reminderDays: reminderDays(r.options, type),
    };
  });
}

/**
 * Cron cadence (design §7.2): every 15 minutes in UTC. `email_run_automations` matches the
 * local hour and its date-keyed idempotency key makes the 4 runs of an hour send once; running
 * more than once per hour also covers a missed tick and zones with 30/45-minute offsets.
 */
export function automationsDue(now: Date): boolean {
  return now.getUTCMinutes() % 15 === 0;
}

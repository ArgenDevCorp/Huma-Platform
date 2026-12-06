/**
 * Leader alerts (B13 part C): pure model shared by the server, the mail worker and the
 * settings screen. Rows live in `leader_alert_settings` (one per organization and milestone;
 * no row = disabled). The cron calls `run_leader_alerts` every 15 minutes.
 */

export const LEADER_MILESTONES = [
  "first_month",
  "three_months",
  "work_anniversary",
  "birthday",
  "probation_end",
  // B20 decision 8: a new hire's onboarding signal turned at_risk (no answers, no reasons).
  "onboarding_check_in",
] as const;
export type LeaderMilestone = (typeof LEADER_MILESTONES)[number];

/** Catalog entry (company-editable copy) suggested for each milestone. */
export const LEADER_CATALOG_KEY: Record<LeaderMilestone, string> = {
  first_month: "leader_first_month",
  three_months: "leader_three_months",
  work_anniversary: "leader_work_anniversary",
  birthday: "leader_birthday",
  probation_end: "leader_probation_end",
  onboarding_check_in: "leader_onboarding_check_in",
};

/** Milestones sent on an event (not on a date): days in advance do not apply. */
export const LEADER_EVENT_MILESTONES: readonly LeaderMilestone[] = ["onboarding_check_in"];

export const DEFAULT_LEADER_SEND_HOUR = 9;
export const MAX_LEAD_DAYS = 30;
export const MAX_PROBATION_MONTHS = 12;
export const DEFAULT_PROBATION_MONTHS = 6;

export type LeaderAlertSetting = {
  milestone: LeaderMilestone;
  enabled: boolean;
  leadDays: number;
  sendHourLocal: number;
  /** null = built-in suggested message. */
  templateId: string | null;
};

export type LeaderAlertTemplateOption = {
  templateId: string | null;
  sourceKey: string | null;
  name: string;
};

export type LeaderAlertLogEntry = {
  id: string;
  milestone: LeaderMilestone;
  milestoneOn: string;
  sentAt: string;
  employeeName: string | null;
  managerName: string | null;
};

export type LeaderAlertsView = {
  timezone: string;
  probationMonths: number;
  settings: LeaderAlertSetting[];
  templates: LeaderAlertTemplateOption[];
  withoutLeaderMail: number;
  activePeople: number;
  recent: LeaderAlertLogEntry[];
};

/** Patch accepted by `save_leader_alert_setting` (camelCase on the wire). */
export type LeaderAlertPatch = {
  enabled?: boolean;
  leadDays?: number;
  sendHourLocal?: number;
  templateId?: string | null;
};

export function defaultLeaderSetting(milestone: LeaderMilestone): LeaderAlertSetting {
  return {
    milestone,
    enabled: false,
    leadDays: 0,
    sendHourLocal: DEFAULT_LEADER_SEND_HOUR,
    templateId: null,
  };
}

function intIn(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === "number" && Number.isInteger(value) && value >= min && value <= max
    ? value
    : fallback;
}

/** Database rows → one setting per milestone, in a fixed order, defaults for missing rows. */
export function toLeaderSettings(rows: Record<string, unknown>[]): LeaderAlertSetting[] {
  const byMilestone = new Map(rows.map((r) => [r.milestone, r]));
  return LEADER_MILESTONES.map((milestone) => {
    const r = byMilestone.get(milestone);
    if (!r) return defaultLeaderSetting(milestone);
    return {
      milestone,
      enabled: r.enabled === true,
      leadDays: intIn(r.lead_days, 0, MAX_LEAD_DAYS, 0),
      sendHourLocal: intIn(r.send_hour_local, 0, 23, DEFAULT_LEADER_SEND_HOUR),
      templateId: typeof r.template_id === "string" ? r.template_id : null,
    };
  });
}

export function isLeaderMilestone(value: unknown): value is LeaderMilestone {
  return typeof value === "string" && (LEADER_MILESTONES as readonly string[]).includes(value);
}

/**
 * Cron cadence: every 15 minutes in UTC (like the B4 automations, offset by one minute so both
 * jobs do not hit the database in the same second). The local-hour match and the
 * milestone-keyed log make the runs of an hour send once.
 */
export function leaderAlertsDue(now: Date): boolean {
  return now.getUTCMinutes() % 15 === 1;
}

/** Send time in the organization timezone (the send hour is configured in local time). */
export function formatSentAt(iso: string, timeZone: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    }).formatToParts(d);
    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
    return `${get("year")}-${get("month")}-${get("day")} ${get("hour")}:${get("minute")}`;
  } catch {
    return iso.slice(0, 16).replace("T", " ");
  }
}

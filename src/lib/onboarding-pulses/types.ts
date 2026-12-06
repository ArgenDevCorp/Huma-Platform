/** Onboarding pulses (B20): client-side shapes. Never answers outside `PulseResponse`. */
import type { PulseAudience, PulseQuestion, PulseStage } from "./catalog";

export type { PulseAudience, PulseQuestion, PulseStage } from "./catalog";

export type PulseSettings = {
  /** False when the company has no row (pulses off, defaults shown). */
  exists: boolean;
  enabled: boolean;
  enabledAt: string | null;
  newHireOffsets: number[];
  buddyOffsets: number[];
  managerOffsets: number[];
  sendHourLocal: number;
  reminderAfterDays: number;
  windowDays: number;
  overdueEscalationDays: number;
  digestEnabled: boolean;
  digestHourLocal: number;
  updatedAt: string | null;
};

export const DEFAULT_PULSE_SETTINGS: PulseSettings = {
  exists: false,
  enabled: false,
  enabledAt: null,
  newHireOffsets: [7, 30, 90],
  buddyOffsets: [7, 30],
  managerOffsets: [],
  sendHourLocal: 10,
  reminderAfterDays: 3,
  windowDays: 90,
  overdueEscalationDays: 3,
  digestEnabled: false,
  digestHourLocal: 9,
  updatedAt: null,
};

export const PULSE_STATUSES = [
  "scheduled",
  "sent",
  "responded",
  "expired",
  "revoked",
  "skipped_no_email",
  "skipped_no_buddy",
  "skipped_no_manager",
] as const;
export type PulseStatus = (typeof PULSE_STATUSES)[number];

export type PulseStatusItem = {
  invitationId: string | null;
  audience: PulseAudience;
  offsetDays: number;
  stage: PulseStage;
  dueOn: string | null;
  status: PulseStatus;
  sentAt: string | null;
  respondedAt: string | null;
};

export type EmployeePulseStatus = { employeeId: string; pulses: PulseStatusItem[] };

export type PulseResponse = {
  responseId: string;
  audience: PulseAudience;
  stage: PulseStage;
  offsetDays: number;
  submittedAt: string;
  respondentName: string;
  questions: PulseQuestion[];
  answers: Record<string, number | boolean | string>;
  attentionReasons: string[];
};

/** Public page (`/p/$token`). */
export type ResolvedPulse =
  | {
      status: "open";
      org: { displayName: string; logoUrl: string | null; locale: string | null };
      respondentFirstName: string | null;
      subjectFirstName: string | null;
      audience: PulseAudience;
      stage: PulseStage;
      questions: PulseQuestion[];
      expiresAt: string | null;
    }
  | { status: "responded" | "invalid" | "rate_limited" };

export type SubmitPulseResult = {
  status: "ok" | "responded" | "invalid" | "rate_limited" | "invalid_answers";
};

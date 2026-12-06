/**
 * Onboarding health panel (B20 T7): shape of `onboarding_health`. Signal, reasons and autonomy
 * are null without onboarding:edit (the RPC decides, `canSeeSignal` tells the UI).
 */
import type { PulseAudience, PulseStatus } from "@/lib/onboarding-pulses/types";

export type RiskLevel = "ok" | "watch" | "at_risk";

export const RISK_REASONS = [
  "help_requested",
  "low_resources",
  "low_belonging",
  "low_clarity",
  "expectations_gap",
  "low_leader_support",
  "low_intent_to_stay",
  "low_autonomy",
  "no_buddy_contact",
  "low_overall",
  "buddy_no_contact",
  "buddy_low_adaptation",
  "buddy_concern",
  "buddy_low_autonomy",
  "manager_concern",
  "manager_low_autonomy",
  "manager_off_track",
  "pulses_unanswered",
  "overdue_tasks",
  "no_buddy",
  "declining_scores",
] as const;
export type RiskReason = (typeof RISK_REASONS)[number];

export type HealthPulse = {
  audience: PulseAudience;
  offsetDays: number;
  status: PulseStatus;
  invitationId: string | null;
};

export type HealthPerson = {
  employeeId: string;
  name: string;
  departmentName: string | null;
  hireDate: string;
  stage: string;
  day: number;
  overdueCount: number;
  buddyName: string | null;
  buddyOnTime: boolean | null;
  pulses: HealthPulse[];
  risk: { level: RiskLevel; reasons: RiskReason[]; since: string | null } | null;
};

export type OnboardingHealth = {
  window: { from: string; to: string; days: number };
  kpis: {
    hires: number;
    hiresWithOverdue: number;
    overdueTasks: number;
    noWorkEmail: number;
    responseRate: Record<PulseAudience, number | null>;
    buddyOnTimePct: number | null;
    medianDaysToComplete: number | null;
    attention: { watch: number; atRisk: number } | null;
    earlyExits: { count: number; flaggedBefore: number | null };
  };
  overdueByArea: { area: string | null; buddy: boolean; count: number; hires: number }[];
  overdueByDepartment: {
    departmentId: string | null;
    name: string | null;
    count: number;
    hires: number;
  }[];
  timeToComplete: {
    byDepartment: { departmentId: string | null; name: string | null; n: number; median: number }[];
    byCohort: { month: string; n: number; median: number }[];
  };
  autonomy: { by30: number; by90: number; notBy90: number; noData: number } | null;
  buddies: { buddyEmployeeId: string; name: string; load: number; compliancePct: number | null }[];
  people: HealthPerson[];
  canSeeSignal: boolean;
};

export type DigestStatus = { subscribed: boolean; recipients: number };

export type PulseParticipation = {
  invited: number;
  responded: number;
  groups: { audience: string; stage: string; invited: number; responded: number; rate: number }[];
} | null;

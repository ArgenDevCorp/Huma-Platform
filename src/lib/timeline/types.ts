/** B19 parts C and D: person timeline and "as of a date" snapshot. */
import type { CompensationPeriod, CompensationReason } from "@/lib/compensation/types";
import type { JobField } from "@/lib/job-history/types";

/** One per data source; each has its own permission (SOURCE_ACCESS). */
export const TIMELINE_SOURCES = [
  "lifecycle",
  "exit_details",
  "job",
  "preboarding",
  "compensation",
  "absence",
  "absence_request",
  "document",
  "file",
  "generated",
  "survey",
  "leader_alert",
  "labor_agreement",
  "onboarding_pulse",
  "onboarding_step",
  "milestone",
] as const;
export type TimelineSource = (typeof TIMELINE_SOURCES)[number];

export const STAGE_KINDS = [
  "hired",
  "onboarding_started",
  "onboarding_completed",
  "exit_cancelled",
  "exit_completed",
  "reactivated",
  "hire_cancelled",
  "hire_reopened",
] as const;
export type StageKind = (typeof STAGE_KINDS)[number];

export type JobChange = { field: JobField; from: string | null; to: string | null };

export type TimelineData =
  | { kind: StageKind; fromStage: string | null; toStage: string | null }
  | {
      kind: "offboarding_started";
      exitDate: string;
      exitType?: string | null;
      reason?: string | null;
    }
  | { kind: "job_changed"; changes: JobChange[]; reason: string | null; entryId: string | null }
  | { kind: "profile_updated"; fields: string[]; identity: boolean }
  | { kind: "sensitive_updated"; fields?: string[] }
  | { kind: "buddy_changed"; fromName: string | null; toName: string | null }
  | { kind: "preboarding_submitted"; fieldsCount: number; filesCount: number }
  | {
      kind: "compensation_changed";
      amount: string;
      currency: string;
      period: CompensationPeriod;
      reason: CompensationReason;
    }
  | {
      kind: "absence";
      typeName: string | null;
      typeKey: string | null;
      startOn: string;
      endOn: string;
      days: number;
      withProof: boolean;
    }
  | {
      kind: "absence_request";
      requestKind: "request" | "notice";
      typeName: string | null;
      typeKey: string | null;
      startOn: string;
      endOn: string;
      status: "pending" | "approved" | "rejected" | "withdrawn" | "cancelled";
      decidedOn: string | null;
    }
  | {
      kind: "document_sent" | "document_signed" | "document_declined";
      name: string;
      category: string | null;
      offline?: boolean;
    }
  | { kind: "file_added"; name: string; category: string | null }
  | { kind: "document_generated"; title: string }
  | { kind: "survey_invited"; campaignName: string; surveyKind: string; campaignStatus: string }
  | { kind: "leader_alert_sent"; milestone: string; milestoneOn: string; done: boolean }
  | { kind: "labor_agreement_changed"; agreementName: string | null; category: string | null }
  | {
      kind: "onboarding_pulse";
      audience: "new_hire" | "buddy" | "manager";
      offsetDays: number;
      status: "sent" | "responded" | "expired" | "revoked";
    }
  | { kind: "onboarding_step_done"; title: string }
  | { kind: "probation_end" }
  | { kind: "work_anniversary"; years: number };

export type TimelineKind = TimelineData["kind"];

export type TimelineItem = {
  /** "<source>:<row id>" */
  id: string;
  kind: TimelineKind;
  /** Effective date YYYY-MM-DD. */
  on: string;
  /** Load timestamp or null (derived items). */
  at: string | null;
  /** null = no actor shown; "Sistema" / "Usuario anterior" are resolved by the client. */
  actorName: string | null;
  actor: "user" | "system" | "former" | null;
  upcoming: boolean;
  data: TimelineData;
};

export type TimelineResponse = {
  items: TimelineItem[];
  sources: TimelineSource[];
  truncated: TimelineSource[];
  unavailable: TimelineSource[];
  canEditJob: boolean;
  today: string;
  timezone: string;
};

export type EmploymentStatus = "not_hired" | "employed" | "exited";

export type EmployeeSnapshot = {
  on: string;
  status: EmploymentStatus;
  seniorityDays: number;
  rehired: boolean;
  job: Record<JobField, string | null>;
  compensation?: { amount: string; currency: string; period: CompensationPeriod } | null;
  absence?: { typeName: string | null; typeKey: string | null } | null;
  signedDocuments?: number;
  files?: number;
  approximate: boolean;
  cutoverOn: string | null;
  unavailable: TimelineSource[];
};

/** B19 part A: job history with an effective date (docs/plan/B19-legajo-timeline.md). */
export const JOB_FIELDS = [
  "position",
  "department_id",
  "location_id",
  "manager_id",
  "modality",
  "contract_type",
  "work_schedule",
] as const;
export type JobField = (typeof JOB_FIELDS)[number];
export type JobValues = Record<JobField, string | null>;

export type JobHistoryKind = "baseline" | "change" | "historical";
export type JobHistorySource = "hire" | "backfill" | "seed" | "edit" | "manual";

export type JobHistoryRow = {
  id: string;
  seq: number;
  kind: JobHistoryKind;
  source: JobHistorySource;
  /** YYYY-MM-DD */
  effectiveFrom: string;
  changedFields: JobField[];
  /** Only the keys in `changedFields` are meaningful. */
  values: Partial<JobValues>;
  reason: string | null;
  recordedBy: string | null;
  recordedAt: string;
  voidedAt: string | null;
  voidReason: string | null;
};

export type JobFieldChange = { field: JobField; from: string | null; to: string | null };

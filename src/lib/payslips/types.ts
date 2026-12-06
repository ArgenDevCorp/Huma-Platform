/** B15 payslip types shared by the server functions and the screens (docs/B15-DESIGN.md). */

export const PAYSLIP_ERROR_STATUS = {
  unauthenticated: 401,
  forbidden: 403,
  feature_disabled: 403,
  not_found: 404,
  invalid: 400,
  duplicate_item: 409,
  match_mismatch: 409,
  not_eligible: 409,
  pdf_active_content: 422,
  too_large: 413,
  unsupported_type: 415,
  type_mismatch: 415,
  file_infected: 422,
  file_blocked: 409,
  file_pending_scan: 409,
  batch_not_draft: 409,
  batch_closed: 409,
  batch_paused: 409,
  nothing_to_send: 409,
  already_signed: 409,
  invalid_transition: 409,
  item_not_removable: 409,
  too_many_items: 409,
  link_expired: 409,
  scan_pending: 409,
  org_tax_id_missing: 409,
  rate_limited: 429,
  link_secret_missing: 503,
  encryption_unavailable: 503,
  storage_failed: 502,
  failed: 500,
} as const;
export type PayslipErrorCode = keyof typeof PAYSLIP_ERROR_STATUS;

export function payslipErrorCode(error: unknown): PayslipErrorCode {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (message in PAYSLIP_ERROR_STATUS) return message as PayslipErrorCode;
  if (message === "UNAUTHENTICATED") return "unauthenticated";
  if (message === "FORBIDDEN") return "forbidden";
  return "failed";
}

export const PAYSLIP_BATCH_KINDS = [
  "monthly",
  "sac",
  "vacation",
  "final",
  "bonus",
  "other",
] as const;
export type PayslipBatchKind = (typeof PAYSLIP_BATCH_KINDS)[number];
export type PayslipBatchStatus = "draft" | "sending" | "sent" | "cancelled";
export type PayslipSourceKind = "split_pdf" | "zip" | "files";
export type PayslipItemStatus = "ready" | "dispatched" | "failed" | "replaced" | "voided";
export type PayslipMatchMethod = "cuil_confirmed" | "cuil_dni" | "file_number" | "manual";

export type PayslipSettings = {
  linkDays: number;
  reminderDays: number[];
  escalateAfterDays: number | null;
  sendHourLocal: number;
  matchByFileNumber: boolean;
  fileNumberLabels: string[];
};

export const DEFAULT_PAYSLIP_SETTINGS: PayslipSettings = {
  linkDays: 30,
  reminderDays: [3, 7, 14],
  escalateAfterDays: null,
  sendHourLocal: 10,
  matchByFileNumber: false,
  fileNumberLabels: ["Legajo", "Leg.", "Nro. Legajo", "N° Legajo"],
};

export type PayslipBatchStats = {
  total: number;
  ready: number;
  waitingScan: number;
  failed: number;
  pending: number;
  expired: number;
  overdue: number;
  viewed: number;
  signed: number;
  evidencePending: number;
  declined: number;
  cancelled: number;
  signedOffline: number;
  replaced: number;
  voided: number;
};

export type PayslipBatch = {
  id: string;
  period: string;
  kind: PayslipBatchKind;
  label: string;
  documentName: string;
  message: string | null;
  dueDate: string | null;
  linkDays: number;
  reminderDays: number[];
  escalateAfterDays: number | null;
  sourceKind: PayslipSourceKind;
  sourceName: string | null;
  sourceSha256: string | null;
  sourcePages: number | null;
  sourceSigned: boolean;
  status: PayslipBatchStatus;
  createdAt: string;
  sendStartedAt: string | null;
  sentAt: string | null;
  cancelledAt: string | null;
  /** The send was started by someone who lost `payslips:edit` (decision 26). */
  paused: boolean;
  stats: PayslipBatchStats;
};

export type PayslipItemRow = {
  id: string;
  batchId: string;
  employeeId: string;
  fullName: string;
  fileNumber: number | null;
  departmentName: string | null;
  departmentId: string | null;
  locationId: string | null;
  managerId: string | null;
  employeeStage: string;
  itemStatus: PayslipItemStatus;
  matchMethod: PayslipMatchMethod;
  pageFrom: number | null;
  pageTo: number | null;
  sourceEntry: string | null;
  errorCode: string | null;
  fileId: string;
  fileSha256: string | null;
  scanStatus: string | null;
  recipientId: string | null;
  recipientStatus: string | null;
  displayStatus: string | null;
  overdue: boolean;
  sentOn: string | null;
  signedAt: string | null;
  signedOn: string | null;
  declinedAt: string | null;
  declineReason: string | null;
  remindedAt: string | null;
  hasEvidence: boolean;
  hasOffline: boolean;
  linkExpiresAt: string | null;
  linkViewedAt: string | null;
  voidReason: string | null;
  createdAt: string;
};

/** What the review shows for one matched employee; never CUIL nor mails (decision 19). */
export type PayslipCandidate = {
  employeeId: string;
  fullName: string;
  fileNumber: number | null;
  departmentName: string | null;
  stage: string;
  contractType: string | null;
  hasEmail: boolean;
  eligible: boolean;
  exitDate: string | null;
};

export type MatchMethodResult = Exclude<PayslipMatchMethod, "manual">;

export type MatchDecision =
  | {
      status: "matched";
      candidate: PayslipCandidate;
      method: MatchMethodResult;
      warnings: string[];
    }
  | {
      status: "unassigned" | "ambiguous";
      reason:
        | "not_found"
        | "no_identifier"
        | "multiple_candidates"
        | "cuil_mismatch"
        | "conflict"
        | "not_eligible"
        | "no_email";
      candidate: PayslipCandidate | null;
    };

export type PayslipEmployeeOption = PayslipCandidate;

export type PayslipEventRow = {
  type: string;
  occurredAt: string;
  ip: string | null;
  userAgent: string | null;
  actorName: string | null;
};

export type EmployeePayslipRow = {
  itemId: string;
  batchId: string;
  period: string;
  kind: PayslipBatchKind;
  label: string;
  itemStatus: PayslipItemStatus;
  displayStatus: string | null;
  recipientId: string | null;
  hasEvidence: boolean;
  hasOffline: boolean;
  signedOn: string | null;
};

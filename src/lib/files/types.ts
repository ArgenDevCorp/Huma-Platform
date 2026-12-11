/**
 * DTOs and error codes of the B3 files, documents and org-notification server functions
 * (design 3.3, 4.1, 4.2). Shared by the server and the client.
 */
import type { DocCategorySlug } from "@/lib/doc-categories";

export const FILE_SCAN_STATUSES = [
  "not_scanned",
  "pending",
  "clean",
  "infected",
  "skipped",
] as const;
export type FileScanStatus = (typeof FILE_SCAN_STATUSES)[number];

export const EMPLOYEE_FILE_SOURCES = [
  "record",
  "signature",
  "preboarding",
  "absence",
  "generated",
] as const;
export type EmployeeFileSource = (typeof EMPLOYEE_FILE_SOURCES)[number];

export type EmployeeFileRow = {
  id: string;
  employeeId: string;
  name: string;
  /** Default folder (slug) or null when the entry lives in a custom folder. */
  category: DocCategorySlug | null;
  folderId: string | null;
  folderName: string | null;
  source: EmployeeFileSource;
  uploadedAt: string;
  /** False for metadata-only entries (seed samples, signed documents sent without a PDF). */
  hasFile: boolean;
  fileName: string | null;
  sizeBytes: number | null;
  mimeType: string | null;
  scanStatus: FileScanStatus | null;
};

export type EmployeeFolderRow = {
  id: string;
  employeeId: string;
  name: string;
  createdAt: string;
};

export type StoredRecipientStatus =
  | "pending"
  | "signed"
  | "cancelled"
  | "declined"
  | "signed_offline";
/** B6: `expired` is derived; `evidence_pending` = signed electronically, constancia not stored yet. */
export type DocumentStatus = StoredRecipientStatus | "expired" | "evidence_pending";

/** Mirrors `SignDoc` of the documents module (design 4.2). One row per recipient. */
export type DocumentRow = {
  /** Recipient id (`document_recipients.id`). */
  id: string;
  documentId: string;
  name: string;
  category: DocCategorySlug;
  /** Employee uuid. */
  recipientId: string;
  recipient: string;
  recipientEmail: string;
  sentAt: string;
  dueDate?: string;
  signedAt?: string;
  /** Status as stored; `deriveDocumentStatus` turns overdue pending rows into `expired`. */
  storedStatus: StoredRecipientStatus;
  status: DocumentStatus;
  message?: string;
  hasFile: boolean;
  remindedAt?: string;
  /** B6: the recipient was asked for an electronic acknowledgement (else: inform only). */
  signatureRequired: boolean;
  /** B6: `document_rows.display_status` as computed by the server. */
  serverStatus: string;
  declinedAt?: string;
  declineReason?: string;
  /** B6: constancia (signature_evidence) stored. */
  hasEvidence: boolean;
  /** B6: paper scan (signature_offline) stored. */
  hasOfflineScan: boolean;
  /** B6: live link (latest non-revoked); absent for inform-only and legacy rows. */
  linkExpiresAt?: string;
  signerEmail?: string;
  viewedAt?: string;
};

/** Kinds the client renders; unknown kinds are ignored (B14 generalized the bell). */
export const ORG_NOTIFICATION_KINDS = [
  "preboarding_submitted",
  "absence_request_hr",
  "absence_notice",
  // B15 (decision 31): payslip rejections (module payslips) and plain B6 rejections too.
  "document_declined",
  "payslip_batch_sent",
  // B20: onboarding attention (check_in without a name; overdue_tasks / no_buddy with it).
  "onboarding_attention",
  // ATS: public applications paused by the abuse protection (owners and admins).
  "recruiting_apply_paused",
] as const;

export const ONBOARDING_ATTENTION_REASONS = ["check_in", "overdue_tasks", "no_buddy"] as const;
export type OnboardingAttentionReason = (typeof ONBOARDING_ATTENTION_REASONS)[number];
export type OrgNotificationKind = (typeof ORG_NOTIFICATION_KINDS)[number];

export type OrgNotificationRow = {
  id: string;
  kind: OrgNotificationKind;
  employeeId: string | null;
  /** Data for the i18n message, never rendered text: `{ employeeName, files, fields }`. */
  params: {
    employeeName?: string;
    files?: number;
    fields?: number;
    /** B14: the request or notice (opens it in Ausencias → Solicitudes) and its dates. */
    requestId?: string;
    /** B14: dates of the request or notice (never the absence type). */
    startOn?: string;
    endOn?: string;
    /** B15: document name, batch and dispatch counters (never amounts). */
    documentName?: string;
    batchId?: string;
    label?: string;
    dispatched?: number;
    failed?: number;
    /** B20: reason of an `onboarding_attention` notice. */
    reason?: OnboardingAttentionReason;
    /** ATS: end of the public-apply pause (ISO). */
    pausedUntil?: string;
  };
  createdAt: string;
  read: boolean;
};

// ---------------------------------------------------------------------------
// Errors (design 3.3)
// ---------------------------------------------------------------------------

export const FILE_ERROR_STATUS = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  too_large: 413,
  unsupported_type: 415,
  type_mismatch: 415,
  file_infected: 422,
  file_blocked: 409,
  file_pending_scan: 409,
  invalid_transition: 409,
  duplicate_folder: 409,
  duplicate_document: 409,
  quota_exceeded: 409,
  consent_required: 409,
  consent_outdated: 409,
  link_invalid: 410,
  rate_limited: 429,
  storage_failed: 502,
  failed: 500,
  encryption_unavailable: 503,
} as const;
export type FileErrorCode = keyof typeof FILE_ERROR_STATUS;

const AUTH_CODES: Record<string, FileErrorCode> = {
  UNAUTHENTICATED: "unauthenticated",
  FORBIDDEN: "forbidden",
};

/**
 * Error code of a rejected files/documents/preboarding server function on the client. Server
 * errors arrive as `Error` whose message is the code (B1/B2 convention). People codes thrown
 * by the shared guard (`forbidden`, `not_found`, ...) are file codes too.
 */
export function fileErrorCode(error: unknown): FileErrorCode {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (message in FILE_ERROR_STATUS) return message as FileErrorCode;
  return AUTH_CODES[message] ?? "failed";
}

/** Errors that a retry cannot fix. */
export function isFinalFileError(error: unknown): boolean {
  const status: number = FILE_ERROR_STATUS[fileErrorCode(error)];
  return status !== 500 && status !== 502 && status !== 429;
}

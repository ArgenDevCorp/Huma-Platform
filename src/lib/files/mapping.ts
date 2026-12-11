/**
 * Database rows (snake_case views/tables) → B3 DTOs. Pure and shared, so it is unit tested
 * without a database.
 */
import { isDocCategorySlug, type DocCategorySlug } from "@/lib/doc-categories";
import {
  EMPLOYEE_FILE_SOURCES,
  FILE_SCAN_STATUSES,
  ONBOARDING_ATTENTION_REASONS,
  ORG_NOTIFICATION_KINDS,
  type OnboardingAttentionReason,
  type DocumentRow,
  type EmployeeFileRow,
  type EmployeeFileSource,
  type EmployeeFolderRow,
  type FileScanStatus,
  type OrgNotificationKind,
  type OrgNotificationRow,
  type StoredRecipientStatus,
} from "./types";
import { deriveDocumentStatus } from "@/lib/documents/status";

type Raw = Record<string, unknown>;
const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const opt = (v: unknown) => (v === null || v === undefined || v === "" ? undefined : String(v));

function oneOf<T extends string>(values: readonly T[], v: unknown, fallback: T): T {
  return typeof v === "string" && (values as readonly string[]).includes(v) ? (v as T) : fallback;
}

/** Columns of `public.employee_file_rows` (design 1.5). */
export const EMPLOYEE_FILE_COLUMNS =
  "id, employee_id, name, category, folder_id, folder_name, source, created_at, " +
  "file_id, original_name, mime_type, size_bytes, scan_status";

export function toEmployeeFileRow(r: Raw): EmployeeFileRow {
  const hasFile = r.file_id != null && r.original_name != null;
  return {
    id: String(r.id),
    employeeId: String(r.employee_id),
    name: String(r.name ?? ""),
    category: isDocCategorySlug(r.category) ? r.category : null,
    folderId: str(r.folder_id),
    folderName: str(r.folder_name),
    source: oneOf<EmployeeFileSource>(EMPLOYEE_FILE_SOURCES, r.source, "record"),
    uploadedAt: String(r.created_at),
    hasFile,
    fileName: hasFile ? str(r.original_name) : null,
    sizeBytes: hasFile && r.size_bytes != null ? Number(r.size_bytes) : null,
    mimeType: hasFile ? str(r.mime_type) : null,
    scanStatus: hasFile
      ? oneOf<FileScanStatus>(FILE_SCAN_STATUSES, r.scan_status, "not_scanned")
      : null,
  };
}

export const EMPLOYEE_FOLDER_COLUMNS = "id, employee_id, name, created_at";

export function toEmployeeFolderRow(r: Raw): EmployeeFolderRow {
  return {
    id: String(r.id),
    employeeId: String(r.employee_id),
    name: String(r.name ?? ""),
    createdAt: String(r.created_at),
  };
}

/** Columns of `public.document_rows` (design 1.5). */
export const DOCUMENT_COLUMNS =
  "id, document_id, name, category, message, due_date, file_id, employee_id, " +
  "recipient_name, recipient_email, status, sent_on, signed_on, reminded_at, created_at, " +
  "display_status, signature_required, declined_at, decline_reason, evidence_file_id, " +
  "offline_file_id, link_expires_at, signer_email, link_viewed_at";

/**
 * `today` is the organization's date: overdue pending rows become `expired` (design 1.2).
 * The client re-derives with `useOrgToday()` so the status flips at midnight without a refetch.
 */
export function toDocumentRow(r: Raw, today: string): DocumentRow {
  const storedStatus = oneOf<StoredRecipientStatus>(
    ["pending", "signed", "cancelled", "declined", "signed_offline"],
    r.status,
    "pending",
  );
  const dueDate = opt(r.due_date);
  const serverStatus = String(r.display_status ?? storedStatus);
  const linkExpiresAt = opt(r.link_expires_at);
  return {
    id: String(r.id),
    documentId: String(r.document_id),
    name: String(r.name ?? ""),
    category: (isDocCategorySlug(r.category) ? r.category : "other") as DocCategorySlug,
    recipientId: String(r.employee_id),
    recipient: String(r.recipient_name ?? ""),
    recipientEmail: String(r.recipient_email ?? ""),
    sentAt: String(r.sent_on),
    dueDate,
    signedAt: opt(r.signed_on),
    storedStatus,
    status: deriveDocumentStatus(
      {
        storedStatus,
        dueDate,
        serverStatus,
        linkExpiresAt,
        hasEvidence: r.evidence_file_id != null,
      },
      today,
    ),
    message: opt(r.message),
    hasFile: r.file_id != null,
    remindedAt: opt(r.reminded_at),
    signatureRequired: r.signature_required === true,
    serverStatus,
    declinedAt: opt(r.declined_at),
    declineReason: opt(r.decline_reason),
    hasEvidence: r.evidence_file_id != null,
    hasOfflineScan: r.offline_file_id != null,
    linkExpiresAt,
    signerEmail: opt(r.signer_email),
    viewedAt: opt(r.link_viewed_at),
  };
}

export const ORG_NOTIFICATION_COLUMNS = "id, kind, employee_id, params, created_at";

export function toOrgNotificationRow(
  r: Raw,
  state: { read_at?: unknown } | undefined,
): OrgNotificationRow | null {
  const kind = oneOf<OrgNotificationKind | "">(["", ...ORG_NOTIFICATION_KINDS], r.kind, "");
  if (!kind) return null;
  const p = (r.params && typeof r.params === "object" ? r.params : {}) as Raw;
  // B20: only known reasons; a check_in notice never carries a name (decision 12).
  const reason = oneOf<OnboardingAttentionReason | "">(
    ["", ...ONBOARDING_ATTENTION_REASONS],
    p.reason,
    "",
  );
  if (kind === "onboarding_attention" && !reason) return null;
  const hideName = kind === "onboarding_attention" && reason === "check_in";
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
  return {
    id: String(r.id),
    kind,
    employeeId: hideName ? null : str(r.employee_id),
    params: {
      employeeName: !hideName && typeof p.employeeName === "string" ? p.employeeName : undefined,
      files: num(p.files),
      fields: num(p.fields),
      requestId:
        typeof p.requestId === "string" && /^[0-9a-f-]{36}$/i.test(p.requestId)
          ? p.requestId
          : undefined,
      startOn: typeof p.startOn === "string" ? p.startOn : undefined,
      endOn: typeof p.endOn === "string" ? p.endOn : undefined,
      documentName: typeof p.documentName === "string" ? p.documentName : undefined,
      batchId:
        typeof p.batchId === "string" && /^[0-9a-f-]{36}$/i.test(p.batchId) ? p.batchId : undefined,
      label: typeof p.label === "string" ? p.label : undefined,
      dispatched: num(p.dispatched),
      failed: num(p.failed),
      reason: kind === "onboarding_attention" && reason ? reason : undefined,
      pausedUntil:
        typeof p.pausedUntil === "string" && !Number.isNaN(Date.parse(p.pausedUntil))
          ? p.pausedUntil
          : undefined,
    },
    createdAt: String(r.created_at),
    read: state?.read_at != null,
  };
}

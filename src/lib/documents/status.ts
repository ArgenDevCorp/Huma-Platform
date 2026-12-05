/**
 * Displayed status of a document recipient (design 1.2). `expired` is derived, never stored:
 * a pending row whose due date is before the organization's today. Same rule as
 * `document_rows.display_status` in SQL (`private.org_today`).
 */
import type { DocumentStatus, StoredRecipientStatus } from "@/lib/files/types";

export function deriveDocumentStatus(
  row: { storedStatus: StoredRecipientStatus; dueDate?: string | null },
  today: string,
): DocumentStatus {
  if (row.storedStatus === "pending" && row.dueDate && row.dueDate < today) return "expired";
  return row.storedStatus;
}

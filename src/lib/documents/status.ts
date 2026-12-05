/**
 * Displayed status of a document recipient (design 1.2, B6 §2.1). `expired` is derived, never
 * stored: a pending row whose due date is before the organization's today or whose signature
 * link expired. Same rule as `document_rows.display_status` in SQL. `evidence_pending` (signed
 * electronically, constancia not stored yet) needs data the view does not expose, so it is
 * taken from the server's `display_status`.
 */
import type { DocumentStatus, StoredRecipientStatus } from "@/lib/files/types";

export function deriveDocumentStatus(
  row: {
    storedStatus: StoredRecipientStatus;
    dueDate?: string | null;
    serverStatus?: string | null;
    linkExpiresAt?: string | null;
    hasEvidence?: boolean;
  },
  today: string,
  now: number = Date.now(),
): DocumentStatus {
  if (row.storedStatus === "pending") {
    if (row.dueDate && row.dueDate < today) return "expired";
    if (row.linkExpiresAt && Date.parse(row.linkExpiresAt) <= now) return "expired";
    if (row.serverStatus === "expired") return "expired";
    return "pending";
  }
  if (row.storedStatus === "signed" && row.serverStatus === "evidence_pending" && !row.hasEvidence)
    return "evidence_pending";
  return row.storedStatus;
}

/** Remind limit of `remind_document`: one per hour per recipient (three per day). */
export const REMIND_COOLDOWN_MS = 60 * 60 * 1000;

/** Time (ms) from which a new reminder is accepted, or null when it is allowed now. */
export function remindAvailableAt(remindedAt: string | undefined, now: number = Date.now()) {
  if (!remindedAt) return null;
  const at = Date.parse(remindedAt) + REMIND_COOLDOWN_MS;
  return Number.isFinite(at) && at > now ? at : null;
}

/** Days until the link expires for a send: the due date (inclusive), clamped to 1..90; else 30. */
export function linkDaysFor(dueDate: string | undefined, today: string): number {
  if (!dueDate) return 30;
  const days = Math.round((Date.parse(dueDate) - Date.parse(today)) / 86_400_000) + 1;
  return Math.min(90, Math.max(1, Number.isFinite(days) ? days : 30));
}

export type StatusGroup = "open" | "completed" | "closed";

export const STATUS_GROUP = {
  pending: "open",
  expired: "open",
  signed: "completed",
  evidence_pending: "completed",
  signed_offline: "completed",
  declined: "closed",
  cancelled: "closed",
} as const satisfies Record<DocumentStatus, StatusGroup>;

export const DOCUMENT_STATUSES = Object.keys(STATUS_GROUP) as DocumentStatus[];

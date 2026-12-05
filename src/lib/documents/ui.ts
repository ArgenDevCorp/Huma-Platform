/** Pure helpers of the Documents screen (B6 T3). */
import type { DocumentRow } from "@/lib/files/types";
import { remindAvailableAt } from "./status";

export type RecipientPermissions = {
  /** documents:edit */
  canEdit: boolean;
  /** documents:edit + records:edit (the scan goes to the employee record). */
  canOffline: boolean;
};

/** Which actions a row offers (same preconditions as the RPCs; the server re-checks). */
export function availableActions(row: DocumentRow, perms: RecipientPermissions, now = Date.now()) {
  const open = row.storedStatus === "pending";
  const linkDead = !row.linkExpiresAt || Date.parse(row.linkExpiresAt) <= now;
  return {
    remind: perms.canEdit && open && row.status === "pending",
    remindAt: remindAvailableAt(row.remindedAt, now),
    reissue: perms.canEdit && open && row.hasFile && linkDead,
    cancel: perms.canEdit && open,
    offline: perms.canOffline && open,
    downloadOriginal: row.hasFile,
    // The constancia prints IP and user agent; both files need documents:edit (server re-checks).
    downloadEvidence: perms.canEdit && row.hasEvidence,
    downloadScan: perms.canEdit && row.hasOfflineScan,
  };
}

export function formatDateTime(iso: string | undefined, lang: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(lang === "en" ? "en-US" : "es-AR", {
    dateStyle: "short",
    timeStyle: "short",
  });
}

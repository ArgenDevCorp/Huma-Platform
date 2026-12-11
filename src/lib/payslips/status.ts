/** Display status of a payslip item and the compliance ratio (decisions 3, 28 and 37). */
import type { PayslipBatchStats, PayslipItemRow } from "./types";

export type PayslipDisplayStatus =
  | "ready"
  | "waiting_scan"
  | "failed"
  | "replaced"
  | "voided"
  | "pending"
  | "expired"
  | "signed"
  | "evidence_pending"
  | "declined"
  | "cancelled"
  | "signed_offline";

export function itemDisplayStatus(
  row: Pick<PayslipItemRow, "itemStatus" | "displayStatus" | "scanStatus">,
): PayslipDisplayStatus {
  if (row.itemStatus === "ready") return row.scanStatus === "pending" ? "waiting_scan" : "ready";
  if (row.itemStatus !== "dispatched") return row.itemStatus;
  return (row.displayStatus ?? "pending") as PayslipDisplayStatus;
}

/** (signed + paper) / (total − cancelled − replaced − voided); null without a base. */
export function complianceRatio(s: PayslipBatchStats): number | null {
  const base = s.total - s.cancelled - s.replaced - s.voided;
  if (base <= 0) return null;
  return (s.signed + s.signedOffline) / base;
}

export function sumStats(list: readonly PayslipBatchStats[]): PayslipBatchStats {
  const out = {
    total: 0,
    ready: 0,
    waitingScan: 0,
    failed: 0,
    pending: 0,
    expired: 0,
    overdue: 0,
    viewed: 0,
    signed: 0,
    evidencePending: 0,
    declined: 0,
    cancelled: 0,
    signedOffline: 0,
    replaced: 0,
    voided: 0,
  };
  for (const s of list) {
    for (const k of Object.keys(out) as (keyof PayslipBatchStats)[]) out[k] += s[k];
  }
  return out;
}

/** Row actions allowed by the state (the database re-checks every one). */
export function itemActions(row: PayslipItemRow) {
  const status = itemDisplayStatus(row);
  const live = row.itemStatus === "dispatched";
  return {
    remind: live && status === "pending",
    reissue: live && (status === "pending" || status === "expired"),
    cancel: live && (status === "pending" || status === "expired"),
    replace: live && (status === "pending" || status === "expired" || status === "declined"),
    offline: live && (status === "pending" || status === "expired"),
    void:
      live && (status === "signed" || status === "evidence_pending" || status === "signed_offline"),
    remove: row.itemStatus === "ready" || row.itemStatus === "failed",
    retry:
      row.itemStatus === "failed" && row.errorCode !== null && row.errorCode !== "file_infected",
    download: live,
    evidence: live && row.hasEvidence,
    paper: live && row.hasOffline,
  };
}

/**
 * Bulk cancel of the selected rows: only those the state allows. A payslip already viewed needs
 * a reason (decision 54), so it is left out (`viewed`) for the row dialog.
 */
export function splitBulkCancel(selected: readonly PayslipItemRow[]): {
  rows: PayslipItemRow[];
  viewed: number;
} {
  const list = selected.filter((r) => itemActions(r).cancel);
  const rows = list.filter((r) => !r.linkViewedAt);
  return { rows, viewed: list.length - rows.length };
}

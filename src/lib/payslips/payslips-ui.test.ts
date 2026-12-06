import { describe, expect, it } from "vitest";
import { csvForPayslipItems } from "./csv";
import { complianceRatio, itemActions, itemDisplayStatus } from "./status";
import type { PayslipBatchStats, PayslipItemRow } from "./types";

const stats = (over: Partial<PayslipBatchStats>): PayslipBatchStats => ({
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
  ...over,
});

const row = (over: Partial<PayslipItemRow>): PayslipItemRow => ({
  id: "i",
  batchId: "b",
  employeeId: "e",
  fullName: "=HYPERLINK(1)",
  fileNumber: 3,
  departmentName: "Ventas",
  departmentId: null,
  locationId: null,
  managerId: null,
  employeeStage: "active",
  itemStatus: "dispatched",
  matchMethod: "cuil_confirmed",
  pageFrom: null,
  pageTo: null,
  sourceEntry: null,
  errorCode: null,
  fileId: "f",
  fileSha256: null,
  scanStatus: "clean",
  recipientId: "r",
  recipientStatus: "pending",
  displayStatus: "pending",
  overdue: false,
  sentOn: "2026-12-01",
  signedAt: null,
  signedOn: null,
  declinedAt: null,
  declineReason: null,
  remindedAt: null,
  hasEvidence: false,
  hasOffline: false,
  linkExpiresAt: "2026-12-31T00:00:00Z",
  linkViewedAt: null,
  voidReason: null,
  createdAt: "2026-12-01T00:00:00Z",
  ...over,
});

describe("payslip status", () => {
  it("computes compliance without cancelled, replaced and voided", () => {
    expect(
      complianceRatio(stats({ total: 10, signed: 4, signedOffline: 1, cancelled: 2, voided: 3 })),
    ).toBe(1);
    expect(complianceRatio(stats({}))).toBeNull();
  });

  it("derives the display status", () => {
    expect(itemDisplayStatus(row({ itemStatus: "ready", scanStatus: "pending" }))).toBe(
      "waiting_scan",
    );
    expect(itemDisplayStatus(row({ itemStatus: "voided" }))).toBe("voided");
    expect(itemDisplayStatus(row({ displayStatus: "expired" }))).toBe("expired");
  });

  it("offers actions by state", () => {
    expect(itemActions(row({})).remind).toBe(true);
    expect(itemActions(row({ displayStatus: "signed" })).void).toBe(true);
    expect(itemActions(row({ displayStatus: "signed" })).replace).toBe(false);
    expect(itemActions(row({ itemStatus: "failed", errorCode: "file_infected" })).retry).toBe(
      false,
    );
    expect(itemActions(row({ itemStatus: "failed", errorCode: "no_email" })).retry).toBe(true);
  });
});

describe("payslip csv", () => {
  it("neutralizes formula cells and has no CUIL nor mail columns", () => {
    const csv = csvForPayslipItems([row({})], "es");
    expect(csv).toContain(`"'=HYPERLINK(1)"`);
    expect(csv.split("\r\n")[0]).not.toMatch(/CUIL|mail/i);
  });
});

import { describe, expect, it } from "vitest";
import { csvForPayslipItems } from "./csv";
import { complianceRatio, itemActions, itemDisplayStatus, splitBulkCancel } from "./status";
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

describe("splitBulkCancel", () => {
  it("cancels the pending and expired rows not viewed yet", () => {
    const pending = row({ id: "p" });
    const expired = row({ id: "x", displayStatus: "expired" });
    expect(splitBulkCancel([pending, expired])).toEqual({ rows: [pending, expired], viewed: 0 });
  });
  it("leaves out the viewed ones (they need a reason) and counts them", () => {
    const fresh = row({ id: "p" });
    const viewed = row({ id: "v", linkViewedAt: "2026-12-02T10:00:00Z" });
    expect(splitBulkCancel([fresh, viewed])).toEqual({ rows: [fresh], viewed: 1 });
    expect(splitBulkCancel([viewed])).toEqual({ rows: [], viewed: 1 });
  });
  it("ignores rows that cannot be cancelled, viewed or not", () => {
    const signed = row({ id: "s", displayStatus: "signed", linkViewedAt: "2026-12-02T10:00:00Z" });
    const ready = row({ id: "r", itemStatus: "ready" });
    expect(splitBulkCancel([signed, ready])).toEqual({ rows: [], viewed: 0 });
  });
});

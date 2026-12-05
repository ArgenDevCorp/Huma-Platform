import { describe, expect, it } from "vitest";
import type { DocumentRow } from "@/lib/files/types";
import { linkDaysFor, remindAvailableAt } from "./status";
import { availableActions } from "./ui";

const now = Date.parse("2026-12-05T12:00:00Z");

const row = (over: Partial<DocumentRow> = {}): DocumentRow => ({
  id: "r1",
  documentId: "d1",
  name: "Recibo.pdf",
  category: "payslips",
  recipientId: "e1",
  recipient: "Ana",
  recipientEmail: "ana@x.test",
  sentAt: "2026-12-01",
  storedStatus: "pending",
  status: "pending",
  hasFile: true,
  signatureRequired: true,
  serverStatus: "pending",
  hasEvidence: false,
  hasOfflineScan: false,
  linkExpiresAt: "2026-12-30T00:00:00Z",
  ...over,
});

const edit = { canEdit: true, canOffline: true };
const view = { canEdit: false, canOffline: false };

describe("linkDaysFor", () => {
  it("defaults to 30 and clamps the due date to 1..90", () => {
    expect(linkDaysFor(undefined, "2026-12-05")).toBe(30);
    expect(linkDaysFor("2026-12-05", "2026-12-05")).toBe(1);
    expect(linkDaysFor("2026-12-14", "2026-12-05")).toBe(10);
    expect(linkDaysFor("2027-12-05", "2026-12-05")).toBe(90);
  });
});

describe("remindAvailableAt", () => {
  it("waits one hour after the last reminder", () => {
    expect(remindAvailableAt(undefined, now)).toBeNull();
    expect(remindAvailableAt("2026-12-05T11:30:00Z", now)).toBe(Date.parse("2026-12-05T12:30:00Z"));
    expect(remindAvailableAt("2026-12-05T10:00:00Z", now)).toBeNull();
  });
});

describe("availableActions", () => {
  it("offers no actions with documents:view", () => {
    const a = availableActions(row(), view, now);
    expect([a.remind, a.reissue, a.cancel, a.offline]).toEqual([false, false, false, false]);
    expect(a.downloadOriginal).toBe(true);
  });

  it("pending with a live link: remind and cancel, no reissue", () => {
    const a = availableActions(row(), edit, now);
    expect(a).toMatchObject({ remind: true, cancel: true, reissue: false, offline: true });
  });

  it("expired link or legacy row: reissue", () => {
    expect(
      availableActions(row({ linkExpiresAt: "2026-12-01T00:00:00Z" }), edit, now).reissue,
    ).toBe(true);
    expect(availableActions(row({ linkExpiresAt: undefined }), edit, now).reissue).toBe(true);
    expect(
      availableActions(row({ linkExpiresAt: undefined, hasFile: false }), edit, now).reissue,
    ).toBe(false);
  });

  it("paper signature needs records:edit too", () => {
    expect(availableActions(row(), { canEdit: true, canOffline: false }, now).offline).toBe(false);
  });

  it("final states only download", () => {
    for (const storedStatus of ["signed", "declined", "signed_offline", "cancelled"] as const) {
      const a = availableActions(
        row({ storedStatus, status: storedStatus, hasEvidence: storedStatus === "signed" }),
        edit,
        now,
      );
      expect([a.remind, a.reissue, a.cancel, a.offline]).toEqual([false, false, false, false]);
    }
    expect(
      availableActions(
        row({ storedStatus: "signed", status: "signed", hasEvidence: true }),
        edit,
        now,
      ).downloadEvidence,
    ).toBe(true);
  });

  it("constancia and paper scan downloads need documents:edit", () => {
    const signed = row({
      storedStatus: "signed",
      status: "signed",
      hasEvidence: true,
      hasOfflineScan: true,
    });
    const a = availableActions(signed, view, now);
    expect([a.downloadEvidence, a.downloadScan, a.downloadOriginal]).toEqual([false, false, true]);
  });
});

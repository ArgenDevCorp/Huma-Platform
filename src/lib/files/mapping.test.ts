import { describe, expect, it } from "vitest";
import { deriveDocumentStatus } from "@/lib/documents/status";
import {
  toDocumentRow,
  toEmployeeFileRow,
  toEmployeeFolderRow,
  toOrgNotificationRow,
} from "./mapping";

const fileRow = {
  id: "f1",
  organization_id: "o1",
  employee_id: "e1",
  name: "DNI",
  category: "personal",
  folder_id: null,
  folder_name: null,
  source: "preboarding",
  document_recipient_id: null,
  created_at: "2026-12-01T10:00:00Z",
  file_id: "s1",
  original_name: "dni.pdf",
  mime_type: "application/pdf",
  size_bytes: 1234,
  scan_status: "not_scanned",
};

describe("toEmployeeFileRow", () => {
  it("keeps the generated source (B16)", () => {
    expect(toEmployeeFileRow({ ...fileRow, source: "generated" }).source).toBe("generated");
  });
  it("maps a stored file", () => {
    expect(toEmployeeFileRow(fileRow)).toEqual({
      id: "f1",
      employeeId: "e1",
      name: "DNI",
      category: "personal",
      folderId: null,
      folderName: null,
      source: "preboarding",
      uploadedAt: "2026-12-01T10:00:00Z",
      hasFile: true,
      fileName: "dni.pdf",
      sizeBytes: 1234,
      mimeType: "application/pdf",
      scanStatus: "not_scanned",
    });
  });

  it("maps a metadata-only entry in a custom folder", () => {
    const row = toEmployeeFileRow({
      ...fileRow,
      category: null,
      folder_id: "fo1",
      folder_name: "Certificados",
      source: "record",
      file_id: null,
      original_name: null,
      mime_type: null,
      size_bytes: null,
      scan_status: null,
    });
    expect(row).toMatchObject({
      category: null,
      folderId: "fo1",
      folderName: "Certificados",
      hasFile: false,
      fileName: null,
      sizeBytes: null,
      mimeType: null,
      scanStatus: null,
    });
  });

  it("fails safe on unknown enum values", () => {
    const row = toEmployeeFileRow({ ...fileRow, category: "Otros", source: "x", scan_status: "?" });
    expect(row.category).toBeNull();
    expect(row.source).toBe("record");
    expect(row.scanStatus).toBe("not_scanned");
  });
});

describe("toEmployeeFolderRow", () => {
  it("maps", () => {
    expect(
      toEmployeeFolderRow({ id: "a", employee_id: "e", name: "X", created_at: "2026-01-01" }),
    ).toEqual({ id: "a", employeeId: "e", name: "X", createdAt: "2026-01-01" });
  });
});

const docRow = {
  id: "r1",
  document_id: "d1",
  name: "Contrato.pdf",
  category: "employment",
  message: "",
  due_date: "2026-12-10",
  file_id: "s1",
  employee_id: "e1",
  recipient_name: "Ana Martínez",
  recipient_email: "ana@x.test",
  status: "pending",
  sent_on: "2026-12-01",
  signed_on: null,
  reminded_at: null,
  created_at: "2026-12-01T10:00:00Z",
};

describe("toDocumentRow", () => {
  it("maps a pending row", () => {
    expect(toDocumentRow(docRow, "2026-12-10")).toEqual({
      id: "r1",
      documentId: "d1",
      name: "Contrato.pdf",
      category: "employment",
      recipientId: "e1",
      recipient: "Ana Martínez",
      recipientEmail: "ana@x.test",
      sentAt: "2026-12-01",
      dueDate: "2026-12-10",
      signedAt: undefined,
      storedStatus: "pending",
      status: "pending",
      message: undefined,
      hasFile: true,
      remindedAt: undefined,
      signatureRequired: false,
      serverStatus: "pending",
      declinedAt: undefined,
      declineReason: undefined,
      hasEvidence: false,
      hasOfflineScan: false,
      linkExpiresAt: undefined,
      signerEmail: undefined,
      viewedAt: undefined,
    });
  });

  it("maps B6 statuses and evidence", () => {
    const signed = toDocumentRow(
      { ...docRow, status: "signed", display_status: "evidence_pending", signature_required: true },
      "2026-12-05",
    );
    expect(signed.status).toBe("evidence_pending");
    const done = toDocumentRow(
      { ...docRow, status: "signed", display_status: "signed", evidence_file_id: "f2" },
      "2026-12-05",
    );
    expect(done.status).toBe("signed");
    expect(done.hasEvidence).toBe(true);
    expect(toDocumentRow({ ...docRow, status: "declined" }, "2026-12-05").status).toBe("declined");
    expect(
      toDocumentRow({ ...docRow, status: "signed_offline", offline_file_id: "f3" }, "2026-12-05"),
    ).toMatchObject({ status: "signed_offline", hasOfflineScan: true });
  });

  it("derives expired the day after the due date", () => {
    expect(toDocumentRow(docRow, "2026-12-11").status).toBe("expired");
  });

  it("has no file when file_id is null", () => {
    expect(toDocumentRow({ ...docRow, file_id: null }, "2026-12-01").hasFile).toBe(false);
  });
});

describe("deriveDocumentStatus", () => {
  it("due today is pending, yesterday is expired (same rule as SQL)", () => {
    expect(
      deriveDocumentStatus({ storedStatus: "pending", dueDate: "2026-12-04" }, "2026-12-04"),
    ).toBe("pending");
    expect(
      deriveDocumentStatus({ storedStatus: "pending", dueDate: "2026-12-03" }, "2026-12-04"),
    ).toBe("expired");
  });

  it("never expires signed, cancelled or undated rows", () => {
    expect(
      deriveDocumentStatus({ storedStatus: "signed", dueDate: "2020-01-01" }, "2026-12-04"),
    ).toBe("signed");
    expect(
      deriveDocumentStatus({ storedStatus: "cancelled", dueDate: "2020-01-01" }, "2026-12-04"),
    ).toBe("cancelled");
    expect(deriveDocumentStatus({ storedStatus: "pending" }, "2026-12-04")).toBe("pending");
  });

  it("expires pending rows whose link expired", () => {
    const now = Date.parse("2026-12-04T12:00:00Z");
    expect(
      deriveDocumentStatus(
        { storedStatus: "pending", linkExpiresAt: "2026-12-04T11:00:00Z" },
        "2026-12-04",
        now,
      ),
    ).toBe("expired");
    expect(
      deriveDocumentStatus(
        { storedStatus: "pending", linkExpiresAt: "2026-12-05T11:00:00Z" },
        "2026-12-04",
        now,
      ),
    ).toBe("pending");
  });
});

describe("toOrgNotificationRow", () => {
  const n = {
    id: "n1",
    kind: "preboarding_submitted",
    employee_id: "e1",
    params: { employeeName: "Ana", files: 2, fields: 3, extra: "<b>" },
    created_at: "2026-12-04T10:00:00Z",
  };

  it("maps params as data and the read state", () => {
    expect(toOrgNotificationRow(n, { read_at: "2026-12-04T11:00:00Z" })).toEqual({
      id: "n1",
      kind: "preboarding_submitted",
      employeeId: "e1",
      params: { employeeName: "Ana", files: 2, fields: 3 },
      createdAt: "2026-12-04T10:00:00Z",
      read: true,
    });
    expect(toOrgNotificationRow(n, undefined)?.read).toBe(false);
  });

  it("drops unknown kinds and bad params", () => {
    expect(toOrgNotificationRow({ ...n, kind: "other" }, undefined)).toBeNull();
    expect(
      toOrgNotificationRow({ ...n, params: { employeeName: 1, files: "2" } }, undefined)?.params,
    ).toEqual({ employeeName: undefined, files: undefined, fields: undefined });
  });
});

describe("toOrgNotificationRow (B14 absence requests)", () => {
  it("keeps a valid request id to open the request, and drops anything else", () => {
    const id = "8b5f4a52-1c3e-4d6f-9a7b-2c4d6e8f0a1b";
    const row = (requestId: unknown) =>
      toOrgNotificationRow(
        { id: "n1", kind: "absence_request_hr", params: { requestId }, created_at: "x" },
        undefined,
      )?.params.requestId;
    expect(row(id)).toBe(id);
    expect(row("../admin")).toBeUndefined();
    expect(row(3)).toBeUndefined();
  });
});

describe("toOrgNotificationRow (B20 onboarding_attention)", () => {
  const base = { id: "n1", created_at: "2027-01-11T12:00:00Z" };
  it("never keeps a name on check_in notices", () => {
    const row = toOrgNotificationRow(
      {
        ...base,
        kind: "onboarding_attention",
        employee_id: "e1",
        params: { reason: "check_in", employeeName: "Ana" },
      },
      undefined,
    );
    expect(row?.params.reason).toBe("check_in");
    expect(row?.params.employeeName).toBeUndefined();
    expect(row?.employeeId).toBeNull();
  });
  it("keeps the name on overdue_tasks and no_buddy", () => {
    for (const reason of ["overdue_tasks", "no_buddy"]) {
      const row = toOrgNotificationRow(
        { ...base, kind: "onboarding_attention", params: { reason, employeeName: "Ana" } },
        undefined,
      );
      expect(row?.params).toMatchObject({ reason, employeeName: "Ana" });
    }
  });
  it("drops unknown reasons and unknown kinds", () => {
    expect(
      toOrgNotificationRow(
        { ...base, kind: "onboarding_attention", params: { reason: "low_leader_support" } },
        undefined,
      ),
    ).toBeNull();
    expect(
      toOrgNotificationRow({ ...base, kind: "something_new", params: {} }, undefined),
    ).toBeNull();
  });
});

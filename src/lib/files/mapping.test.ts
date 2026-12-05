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
    });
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

import { describe, expect, it } from "vitest";
import { fileFolderLabel, fileTypeLabel, formatBytes } from "./file-format";
import type { EmployeeFileRow } from "@/lib/files/types";

describe("file-format", () => {
  it("formats sizes", () => {
    expect(formatBytes(null, "es")).toBe("—");
    expect(formatBytes(100, "es")).toBe("1 KB");
    expect(formatBytes(1024 * 1024 * 1.5, "en")).toBe("1.5 MB");
  });
  it("labels types and folders", () => {
    expect(fileTypeLabel(null)).toBe("—");
    expect(fileTypeLabel("application/pdf")).toBe("PDF");
    const t = (k: string) => k;
    expect(fileFolderLabel({ category: null, folderName: "Mía" } as EmployeeFileRow, t)).toBe(
      "Mía",
    );
    expect(fileFolderLabel({ category: null, folderName: null } as EmployeeFileRow, t)).toBe("—");
  });
});

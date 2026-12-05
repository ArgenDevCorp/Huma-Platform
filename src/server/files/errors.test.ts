import { describe, expect, it } from "vitest";
import { mapFileDbError } from "./errors";

describe("mapFileDbError", () => {
  it.each([
    [{ code: "42501", message: "forbidden" }, "forbidden"],
    [{ code: "P0002", message: "not_found" }, "not_found"],
    [{ code: "P0001", message: "file_blocked" }, "file_blocked"],
    [{ code: "P0001", message: "file_pending_scan" }, "file_pending_scan"],
    [{ code: "P0001", message: "invalid_transition" }, "invalid_transition"],
    [{ code: "P0001", message: "object_mismatch" }, "failed"],
    [{ code: "P0001", message: "something else" }, "invalid"],
    [
      {
        code: "23505",
        message:
          'duplicate key value violates unique constraint "employee_folders_employee_name_key"',
      },
      "duplicate_folder",
    ],
    [
      { code: "23505", message: "x", details: "employee_sensitive_org_document_key" },
      "duplicate_document",
    ],
    [{ code: "23505", message: "other_key" }, "invalid"],
    [{ code: "23503", message: "fk" }, "invalid"],
    [{ code: "23514", message: "check" }, "invalid"],
    [{ code: "22P02", message: "bad uuid" }, "invalid"],
    [{ code: "PGRST116", message: "no rows" }, "not_found"],
    [{ code: "08006", message: "connection" }, "failed"],
  ])("%o → %s", (error, expected) => {
    expect(mapFileDbError(error)).toBe(expected);
  });

  it("treats a missing error as failed", () => {
    expect(mapFileDbError(null)).toBe("failed");
  });
});

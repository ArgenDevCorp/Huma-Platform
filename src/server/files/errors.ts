/**
 * Files/documents/preboarding errors (design 1.1, 3.3). `mapFileDbError` is pure so it is
 * unit tested without a request.
 */
import { setResponseStatus } from "@tanstack/react-start/server";
import { FILE_ERROR_STATUS, type FileErrorCode } from "@/lib/files/types";
import type { DbError } from "../people/errors";

export class FileError extends Error {
  constructor(public readonly code: FileErrorCode) {
    super(code);
    this.name = "FileError";
    try {
      setResponseStatus(FILE_ERROR_STATUS[code]);
    } catch {
      // Outside a request (unit tests, scripts) there is no response to annotate.
    }
  }
}

export function mapFileDbError(error: DbError | null | undefined): FileErrorCode {
  if (!error) return "failed";
  const code = error.code ?? "";
  const text = `${error.message ?? ""} ${error.details ?? ""}`;
  switch (code) {
    case "42501":
      return "forbidden";
    case "P0002":
      return "not_found";
    case "P0001":
      if (/\bfile_blocked\b/.test(text)) return "file_blocked";
      if (/\bfile_pending_scan\b/.test(text)) return "file_pending_scan";
      if (/\binvalid_transition\b/.test(text)) return "invalid_transition";
      // B13: the buddy kit holds at most 10 files.
      if (/\bkit_files_limit\b/.test(text)) return "quota_exceeded";
      // object_mismatch: the server uploaded something the RPC cannot find. A server bug.
      if (/\bobject_mismatch\b/.test(text)) return "failed";
      return "invalid";
    case "23505":
      if (text.includes("employee_folders_employee_name_key")) return "duplicate_folder";
      // Old (B2) and new (B10 blind index) names, while the transition lasts.
      if (
        text.includes("employee_sensitive_org_document_hmac_key") ||
        text.includes("employee_sensitive_org_document_key")
      ) {
        return "duplicate_document";
      }
      return "invalid";
    case "23503":
    case "23502":
    case "23514":
      return "invalid";
    case "PGRST116":
      return "not_found";
  }
  if (/^22[0-9A-Z]{3}$/.test(code)) return "invalid";
  return "failed";
}

/** Throws the FileError that matches a PostgREST/RPC error; logs codes, never payloads. */
export function failFileDb(error: DbError, where: string): never {
  const code = mapFileDbError(error);
  if (code === "failed") console.error(`files: ${where} failed`, error.code, error.message);
  throw new FileError(code);
}

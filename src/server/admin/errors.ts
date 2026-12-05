/**
 * Admin errors (B9). `mapAdminDbError` is pure so it is unit tested without a request.
 * Conventions as B2/B3: 42501 forbidden, P0002 not found, 22023 invalid input.
 */
import { setResponseStatus } from "@tanstack/react-start/server";
import { ADMIN_ERROR_STATUS, type AdminErrorCode } from "@/lib/admin/types";
import type { DbError } from "../people/errors";

export class AdminError extends Error {
  constructor(public readonly code: AdminErrorCode) {
    super(code);
    this.name = "AdminError";
    try {
      setResponseStatus(ADMIN_ERROR_STATUS[code]);
    } catch {
      // Outside a request (unit tests, scripts) there is no response to annotate.
    }
  }
}

export function mapAdminDbError(error: DbError | null | undefined): AdminErrorCode {
  if (!error) return "failed";
  const code = error.code ?? "";
  switch (code) {
    case "42501":
      return "forbidden";
    case "P0002":
    case "PGRST116":
      return "not_found";
    case "23505":
      return "duplicate_name";
    case "P0001":
    case "23503":
    case "23502":
    case "23514":
      return "invalid";
  }
  if (/^22[0-9A-Z]{3}$/.test(code)) return "invalid";
  return "failed";
}

/** Throws the AdminError that matches a PostgREST/RPC error (no PII in logs). */
export function failAdmin(error: DbError, where: string): never {
  const code = mapAdminDbError(error);
  if (code === "failed") console.error(`admin: ${where} failed`, error.code);
  throw new AdminError(code);
}

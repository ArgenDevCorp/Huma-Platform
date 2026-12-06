/**
 * Payslip errors (B15). Stable codes for i18n (`payslips.errors.*`). `mapPayslipDbError` is
 * pure and unit tested. Logs carry codes only, never CUIL, names, mails or tokens.
 */
import { setResponseStatus } from "@tanstack/react-start/server";
import { PAYSLIP_ERROR_STATUS, type PayslipErrorCode } from "@/lib/payslips/types";
import type { DbError } from "../people/errors";
import { serverEnv } from "../env";

const P0001_CODES: readonly PayslipErrorCode[] = [
  "duplicate_item",
  "match_mismatch",
  "not_eligible",
  "batch_not_draft",
  "batch_closed",
  "nothing_to_send",
  "already_signed",
  "invalid_transition",
  "item_not_removable",
  "too_many_items",
  "link_expired",
  "rate_limited",
  "file_blocked",
  "file_pending_scan",
];

export function mapPayslipDbError(error: DbError | null | undefined): PayslipErrorCode {
  if (!error) return "failed";
  const code = error.code ?? "";
  const text = `${error.message ?? ""} ${error.details ?? ""}`;
  switch (code) {
    case "42501":
      return "forbidden";
    case "P0002":
    case "PGRST116":
      return "not_found";
    case "P0001":
      if (/\bobject_mismatch\b/.test(text)) return "failed";
      return P0001_CODES.find((c) => new RegExp(`\\b${c}\\b`).test(text)) ?? "invalid";
    case "23505":
      return "duplicate_item";
    case "23503":
    case "23502":
    case "23514":
      return "invalid";
  }
  if (/^22[0-9A-Z]{3}$/.test(code)) return "invalid";
  return "failed";
}

export class PayslipError extends Error {
  constructor(public readonly code: PayslipErrorCode) {
    super(code);
    this.name = "PayslipError";
    try {
      setResponseStatus(PAYSLIP_ERROR_STATUS[code]);
    } catch {
      // Outside a request (unit tests, cron) there is no response to annotate.
    }
  }
}

export function failPayslip(error: DbError, where: string): never {
  const code = mapPayslipDbError(error);
  if (code === "failed") console.error(`payslips.${where}_failed`, error.code);
  throw new PayslipError(code);
}

/** Decision 56: every write checks the environment switch before anything else. */
export function requirePayslipsEnabled(enabled: boolean = serverEnv.payslipsEnabled): void {
  if (!enabled) throw new PayslipError("feature_disabled");
}

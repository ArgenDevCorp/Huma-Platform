/**
 * PostgREST / RPC error → people error code (design 1.1). Pure, so it is unit tested
 * without a request.
 */
import type { PeopleErrorCode } from "@/lib/people/types";

export type DbError = {
  code?: string | null;
  message?: string | null;
  details?: string | null;
  hint?: string | null;
};

export function mapDbError(error: DbError | null | undefined): PeopleErrorCode {
  if (!error) return "failed";
  const code = error.code ?? "";
  const text = `${error.message ?? ""} ${error.details ?? ""}`;
  switch (code) {
    case "42501":
      return "forbidden";
    case "P0002":
      return "not_found";
    case "P0001":
      if (/\bstale_version\b/.test(text)) return "stale_version";
      if (/\binvalid_transition\b/.test(text)) return "invalid_transition";
      if (/\babsence_overlap\b/.test(text)) return "absence_overlap";
      if (/\bbuddy_inactive\b/.test(text)) return "buddy_inactive";
      if (/\bbuddy_no_work_email\b/.test(text)) return "buddy_no_work_email";
      if (/\bbuddy_is_manager\b/.test(text)) return "buddy_is_manager";
      if (/\bkit_files_limit\b/.test(text)) return "kit_files_limit";
      if (/\bholiday_exists\b/.test(text)) return "holiday_exists";
      if (/\bagreement_in_use\b/.test(text)) return "agreement_in_use";
      if (/\bnot_onboarding\b/.test(text)) return "invalid_transition";
      if (/\bemployee_exited\b/.test(text)) return "employee_exited";
      if (/\baccount_exists\b/.test(text)) return "account_exists";
      if (/\bemail_not_in_record\b/.test(text)) return "email_not_in_record";
      if (/\btoo_many_sends\b/.test(text)) return "too_many_sends";
      if (/\bemail_quota_exceeded\b/.test(text)) return "email_quota_exceeded";
      if (/\baffects_current\b/.test(text)) return "affects_current";
      if (/\beffective_before_last_change\b/.test(text)) return "effective_before_last_change";
      // B14 part B: absence requests.
      if (/\brequest_overlap\b/.test(text)) return "request_overlap";
      if (/\bnotice_too_short\b/.test(text)) return "notice_too_short";
      if (/\bbelow_min_days\b/.test(text)) return "below_min_days";
      if (/\bover_balance\b/.test(text)) return "over_balance";
      if (/\bself_approval\b/.test(text)) return "self_approval";
      if (/\bportal_disabled\b/.test(text)) return "portal_disabled";
      if (/\btoo_many_pending\b/.test(text)) return "too_many_pending";
      if (/\brate_limited\b/.test(text)) return "rate_limited";
      if (/\bblackout_blocked\b/.test(text)) return "blackout_blocked";
      if (/\bdelegation_overlap\b/.test(text)) return "delegation_overlap";
      if (/\balready_voided\b/.test(text)) return "invalid_transition";
      return "invalid";
    case "23505":
      if (text.includes("employees_org_work_email_key")) return "duplicate_email";
      // Old (B2) and new (B10 blind index) names, while the transition lasts.
      if (
        text.includes("employee_sensitive_org_document_hmac_key") ||
        text.includes("employee_sensitive_org_document_key")
      ) {
        return "duplicate_document";
      }
      if (text.includes("employee_compensations_one_per_day")) return "compensation_duplicate_day";
      return "invalid";
    // Foreign key (e.g. a manager or draft of another org), not null, check.
    case "23503":
    case "23502":
    case "23514":
      return "invalid";
    // PostgREST: no rows for .single().
    case "PGRST116":
      return "not_found";
  }
  // 22xxx: data exceptions (bad enum, bad date, invalid parameter).
  if (/^22[0-9A-Z]{3}$/.test(code)) return "invalid";
  return "failed";
}

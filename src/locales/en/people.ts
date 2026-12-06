export default {
  errors: {
    unauthenticated: "Your session expired. Please sign in again.",
    forbidden: "You don't have permission to do this.",
    not_found: "We couldn't find that person.",
    invalid: "Please check the data you entered.",
    invalid_transition: "That action isn't available for this person's current status.",
    stale_version: "Someone else updated this checklist. We loaded the latest version.",
    duplicate_email: "Someone with that work email already exists.",
    duplicate_document: "Someone with that document number already exists.",
    absence_overlap: "That person already has an absence on those dates.",
    holiday_exists: "There is already a day on that date for that location.",
    agreement_in_use:
      "The agreement is in use (a default or assigned to active people): reassign them before archiving it.",
    employee_exited: "The person is no longer with the company.",
    account_exists:
      "That person already has portal access (or the user is linked to another record).",
    email_not_in_record: "The email must be the work or personal address of the record.",
    too_many_sends: "This invitation was already sent 5 times: create a new one.",
    email_quota_exceeded: "The daily email limit was reached. Try tomorrow.",
    affects_current: "This would change the current value: use Edit with an effective date.",
    effective_before_last_change:
      "The date is before the last recorded change of that field. Use 'Add past change' in History.",
    compensation_duplicate_day: "There is already a salary for that date.",
    failed: "We couldn't complete the operation. Please try again.",
    encryption_unavailable:
      "Sensitive data is not available right now. The rest of the record works normally.",
  },
  loading: "Loading people…",
  empty: "No people yet.",
  noAccess: "You don't have access to people data.",
};

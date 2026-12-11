export default {
  cancelHire: {
    action: "Cancel hire",
    title: "Cancel {name}'s hire?",
    description:
      "Use it when the hire planned for {date} does not happen. The record is not deleted: it moves to Exits as “Hire cancelled”, leaves Onboarding and the active lists, and pre-boarding links stop working. If it was a mistake or the person joins after all, reopen the hire from their record: do not add a new one, since the work email and document still belong to this record.",
    reason: "Reason",
    reasonPlaceholder: "For example: declined the offer",
    reasonHint_one: "{count} character left.",
    reasonHint_other: "{count} characters left.",
    back: "Back",
    confirm: "Cancel hire",
    done: "You cancelled {name}'s hire.",
  },
  reopenHire: {
    action: "Reopen hire",
    title: "Reopen {name}'s hire?",
    description:
      "They show as an upcoming hire again, joining on {date}; if that changed, edit it in the record. Earlier pre-boarding links stay revoked: issue a new one if needed. This is recorded in the audit log.",
    back: "Back",
    confirm: "Reopen hire",
    done: "You reopened {name}'s hire.",
  },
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
    request_overlap: "There is already a pending request on those dates.",
    notice_too_short: "The request does not meet the minimum notice of that absence type.",
    below_min_days:
      "The request is shorter than the minimum days of that type. Ask HR if you need fewer.",
    over_balance: "The request exceeds the available days.",
    self_approval: "You cannot approve your own request.",
    portal_disabled: "Your company has not enabled absence requests yet.",
    too_many_pending:
      "You have too many pending requests. Wait for them to be resolved or withdraw one.",
    rate_limited: "Too many attempts. Try again in a few minutes.",
    blackout_blocked: "Those dates are blocked by the company.",
    delegation_overlap: "There is already a delegation in force on those dates.",
    failed: "We couldn't complete the operation. Please try again.",
    encryption_unavailable:
      "Sensitive data is not available right now. The rest of the record works normally.",
  },
  loading: "Loading people…",
  empty: "No people yet.",
  noAccess: "You don't have access to people data.",
};

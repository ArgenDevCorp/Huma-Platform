/**
 * ATS-13: the company default privacy notice prefills a vacancy's form only while the form does
 * not exist yet. A saved form keeps its own (versioned) notice, even when the default changes.
 */
export function initialPrivacyNotice(
  form: { privacyNotice: string } | null | undefined,
  defaultNotice: string | null | undefined,
): string {
  return form ? form.privacyNotice : (defaultNotice ?? "");
}

/** Same limits as recruiting_save_default_privacy_notice: blank clears it, at most 20000. */
export const PRIVACY_NOTICE_MAX = 20000;
export function defaultNoticeValid(text: string): boolean {
  return text.trim().length <= PRIVACY_NOTICE_MAX;
}

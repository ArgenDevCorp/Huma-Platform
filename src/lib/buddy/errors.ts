import { peopleErrorCode, type PeopleErrorCode } from "@/lib/people/types";

/** Codes with their own message in `onboarding.buddy.errors`; anything else reads as "failed". */
const BUDDY_ERRORS = new Set<PeopleErrorCode>([
  "unauthenticated",
  "forbidden",
  "not_found",
  "invalid",
  "invalid_transition",
  "buddy_inactive",
  "buddy_no_work_email",
  "buddy_is_manager",
]);

export function buddyErrorKey(error: unknown): string {
  const code = peopleErrorCode(error);
  return `onboarding.buddy.errors.${BUDDY_ERRORS.has(code) ? code : "failed"}`;
}

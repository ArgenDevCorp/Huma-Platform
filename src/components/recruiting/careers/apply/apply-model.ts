import { atsApply as es } from "@/locales/es/atsApply";
import { atsApply as en } from "@/locales/en/atsApply";
import {
  composePhone,
  CONTACT_FIELDS,
  DEFAULT_PHONE_COUNTRY,
  isValidContactUrl,
  type ContactField,
  type ContactFieldsConfig,
} from "@/lib/recruiting/posting-facts";

export type ApplyLocale = "es" | "en";
export function applyLabels(locale: ApplyLocale) {
  return locale === "es" ? es : en;
}
type QuestionBase = { id: string; label: string; help?: string; required: boolean };
export type ApplyQuestion = QuestionBase &
  (
    | { type: "short_text" | "long_text"; maxLength: number }
    | { type: "single_choice"; options: readonly { id: string; label: string }[] }
    | { type: "yes_no" }
  );
export type ApplyDefinition = {
  questionsVersion: number;
  privacyVersion: number;
  privacyText: string;
  questions: readonly ApplyQuestion[];
  /** P1.6 optional contact fields of this form version (missing = not asked). */
  contactFields: ContactFieldsConfig;
  maxCvBytes?: number;
};
export type ApplyValue = {
  firstName: string;
  lastName: string;
  email: string;
  /** P1.6: ISO country of the phone prefix ("OTHER" with phoneDial typed), the number as typed,
   * and the two URLs. */
  phoneCountry: string;
  phoneDial: string;
  phone: string;
  linkedin: string;
  portfolio: string;
  answers: Readonly<Record<string, string | undefined>>;
  acceptedPrivacy: boolean;
  cv: File | null;
};
export const emptyApplyValue: ApplyValue = {
  firstName: "",
  lastName: "",
  email: "",
  phoneCountry: DEFAULT_PHONE_COUNTRY,
  phoneDial: "",
  phone: "",
  linkedin: "",
  portfolio: "",
  answers: {},
  acceptedPrivacy: false,
  cv: null,
};
export type ApplyErrorCode = "required" | "invalid" | "email" | "pdf" | "file_too_large";
export type ApplyField =
  | "firstName"
  | "lastName"
  | "email"
  | ContactField
  | "cv"
  | "privacy"
  | `question:${string}`;
export type ApplyFieldErrors = Partial<Record<ApplyField, ApplyErrorCode>>;
export type ApplyFormStatus =
  | {
      kind:
        | "editing"
        | "submitting"
        | "captcha_required"
        | "form_changed"
        | "job_closed"
        | "file_too_large"
        | "failed";
    }
  | { kind: "rate_limited"; retryAfterSeconds?: number }
  | { kind: "invalid"; fields: ApplyFieldErrors };
export type ApplySubmission = {
  requestId: string;
  firstName: string;
  lastName: string;
  email: string;
  questionsVersion: number;
  privacyVersion: number;
  acceptedPrivacy: true;
  /** Only the asked fields with a value; the phone as "+54 1155550000". */
  contact: Partial<Record<ContactField, string>>;
  answers: readonly { questionId: string; value: string }[];
  cv: File | null;
  captchaToken?: string;
};
export const DEFAULT_CV_MAX_BYTES = 10 * 1024 * 1024;
export const NAME_LIMIT = 120;
export const EMAIL_LIMIT = 254;

export function applyFieldErrors(definition: ApplyDefinition, value: ApplyValue): ApplyFieldErrors {
  const errors: ApplyFieldErrors = {};
  for (const key of ["firstName", "lastName"] as const) {
    if (!value[key].trim()) errors[key] = "required";
    else if (value[key].trim().length > NAME_LIMIT) errors[key] = "invalid";
  }
  const email = value.email.trim();
  if (!email) errors.email = "required";
  else if (email.length > EMAIL_LIMIT || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    errors.email = "email";
  for (const field of CONTACT_FIELDS) {
    const mode = definition.contactFields[field];
    if (!mode) continue;
    const typed = value[field].trim();
    if (!typed) {
      if (mode === "required") errors[field] = "required";
    } else if (
      field === "phone"
        ? !composePhone(value.phoneCountry, typed, value.phoneDial)
        : !isValidContactUrl(field, typed)
    )
      errors[field] = "invalid";
  }
  if (value.cv) {
    if (!/\.pdf$/i.test(value.cv.name) || value.cv.size === 0) errors.cv = "pdf";
    else if (value.cv.size > (definition.maxCvBytes ?? DEFAULT_CV_MAX_BYTES))
      errors.cv = "file_too_large";
  }
  for (const item of definition.questions) {
    const answer = value.answers[item.id]?.trim() || "";
    if (!answer) {
      if (item.required) errors[`question:${item.id}`] = "required";
    } else if (
      (item.type === "single_choice" && !item.options.some(({ id }) => id === answer)) ||
      (item.type === "yes_no" && answer !== "yes" && answer !== "no") ||
      ("maxLength" in item && answer.length > item.maxLength)
    )
      errors[`question:${item.id}`] = "invalid";
  }
  // Last, like on screen: the error summary follows the keys' order (WCAG 1.3.2, 2.4.3).
  if (!value.acceptedPrivacy) errors.privacy = "required";
  return errors;
}

type PreviousAttempt = { requestId: string; contents: string; cv: File | null };
export function prepareApplySubmission(
  definition: ApplyDefinition,
  value: ApplyValue,
  captchaToken: string | undefined,
  previous: PreviousAttempt | undefined,
  createRequestId: () => string,
): { submission: ApplySubmission; attempt: PreviousAttempt } {
  const answers = definition.questions
    .flatMap(({ id }) => {
      const answer = value.answers[id]?.trim();
      return answer ? [{ questionId: id, value: answer }] : [];
    })
    .sort((first, second) =>
      first.questionId < second.questionId ? -1 : first.questionId === second.questionId ? 0 : 1,
    );
  const contact: Partial<Record<ContactField, string>> = {};
  for (const field of CONTACT_FIELDS) {
    const typed = value[field].trim();
    if (!definition.contactFields[field] || !typed) continue;
    contact[field] =
      field === "phone"
        ? (composePhone(value.phoneCountry, typed, value.phoneDial) ?? typed)
        : typed;
  }
  const contents = {
    firstName: value.firstName.trim(),
    lastName: value.lastName.trim(),
    email: value.email.trim().toLowerCase(),
    contact,
    questionsVersion: definition.questionsVersion,
    privacyVersion: definition.privacyVersion,
    acceptedPrivacy: true as const,
    answers,
  };
  const serialized = JSON.stringify(contents);
  const requestId =
    previous?.contents === serialized && previous.cv === value.cv
      ? previous.requestId
      : createRequestId();
  return {
    submission: { ...contents, cv: value.cv, requestId, captchaToken },
    attempt: { requestId, contents: serialized, cv: value.cv },
  };
}

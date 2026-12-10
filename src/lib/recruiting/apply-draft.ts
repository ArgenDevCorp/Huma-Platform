import { z } from "zod";
import {
  emptyApplyValue,
  type ApplyDefinition,
  type ApplyQuestion,
  type ApplyValue,
} from "@/components/recruiting/careers/apply/apply-model";
import { retainCompatibleAnswers } from "./public-apply-view";

/**
 * Local autosave of the application form (P1.11). Only in this tab's sessionStorage, per company
 * and posting, for 24 hours. Never the CV, the privacy consent, the captcha or the request id:
 * nothing leaves the device before the candidate sends the form. When the form changed since the
 * draft was saved, the answers are reconciled like after "form_changed" (retainCompatibleAnswers).
 */

export const DRAFT_TTL_MS = 24 * 60 * 60 * 1000;
const PREFIX = "huma.careers.draft:";

export const draftKey = (orgSlug: string, jobSlug: string) => `${PREFIX}${orgSlug}/${jobSlug}`;

type DraftStorage = Pick<Storage, "getItem" | "setItem" | "removeItem" | "key" | "length">;

const short = z.string().max(4000);
const stored = z.object({
  v: z.literal(1),
  savedAt: z.number().int().nonnegative(),
  questionsVersion: z.number().int().positive(),
  questions: z
    .array(
      z.object({
        id: z.string().min(1).max(100),
        type: z.enum(["short_text", "long_text", "single_choice", "yes_no"]),
      }),
    )
    .max(200),
  value: z.object({
    firstName: short,
    lastName: short,
    email: short,
    phoneCountry: z.string().max(10),
    phoneDial: z.string().max(10),
    phone: z.string().max(40),
    linkedin: short,
    portfolio: short,
    answers: z.record(z.string().max(100), z.string().max(4000)),
  }),
});
type StoredDraft = z.infer<typeof stored>;

/** Fields the candidate typed (no CV, no consent). */
function savedFields(value: ApplyValue): StoredDraft["value"] {
  const answers: Record<string, string> = {};
  for (const [id, answer] of Object.entries(value.answers)) if (answer) answers[id] = answer;
  return {
    firstName: value.firstName,
    lastName: value.lastName,
    email: value.email,
    phoneCountry: value.phoneCountry,
    phoneDial: value.phoneDial,
    phone: value.phone,
    linkedin: value.linkedin,
    portfolio: value.portfolio,
    answers,
  };
}

/** Whether there is anything worth keeping (an untouched form is not a draft). */
export function hasDraftContent(value: ApplyValue): boolean {
  const fields = savedFields(value);
  return (
    Object.keys(fields.answers).length > 0 ||
    (
      ["firstName", "lastName", "email", "phone", "phoneDial", "linkedin", "portfolio"] as const
    ).some((key) => fields[key].trim() !== "")
  );
}

export function saveDraft(
  storage: DraftStorage,
  key: string,
  definition: ApplyDefinition,
  value: ApplyValue,
  now = Date.now(),
): void {
  try {
    if (!hasDraftContent(value)) {
      storage.removeItem(key);
      return;
    }
    const draft: StoredDraft = {
      v: 1,
      savedAt: now,
      questionsVersion: definition.questionsVersion,
      questions: definition.questions.map(({ id, type }) => ({ id, type })),
      value: savedFields(value),
    };
    storage.setItem(key, JSON.stringify(draft));
  } catch {
    // Storage full or blocked: the form works the same without a draft.
  }
}

/**
 * The saved draft reconciled with the current form, or null (none, expired, unreadable). An
 * expired or unreadable draft is removed.
 */
export function loadDraft(
  storage: DraftStorage,
  key: string,
  definition: ApplyDefinition,
  now = Date.now(),
): ApplyValue | null {
  let raw: string | null;
  try {
    raw = storage.getItem(key);
  } catch {
    return null;
  }
  if (!raw) return null;
  let parsed: StoredDraft;
  try {
    const result = stored.safeParse(JSON.parse(raw));
    if (!result.success) throw new Error("invalid");
    parsed = result.data;
  } catch {
    clearDraft(storage, key);
    return null;
  }
  if (now - parsed.savedAt > DRAFT_TTL_MS || parsed.savedAt > now + 60_000) {
    clearDraft(storage, key);
    return null;
  }
  // The definition the draft was typed against: only ids and types matter to the reconciliation.
  const previous: ApplyDefinition = {
    ...definition,
    questionsVersion: parsed.questionsVersion,
    questions: parsed.questions.map(
      (question) => ({ ...question, label: "", required: false }) as ApplyQuestion,
    ),
  };
  const value: ApplyValue = { ...emptyApplyValue, ...parsed.value };
  const reconciled = retainCompatibleAnswers(value, previous, definition);
  return hasDraftContent(reconciled) ? reconciled : null;
}

export function clearDraft(storage: DraftStorage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Nothing to do.
  }
}

/** After confirming (another page): every draft of the company in this tab. */
export function clearCompanyDrafts(storage: DraftStorage, orgSlug: string): void {
  try {
    const keys: string[] = [];
    for (let index = 0; index < storage.length; index += 1) {
      const key = storage.key(index);
      if (key?.startsWith(`${PREFIX}${orgSlug}/`)) keys.push(key);
    }
    for (const key of keys) storage.removeItem(key);
  } catch {
    // Nothing to do.
  }
}

/** sessionStorage when the browser allows it. */
export function draftStorage(): DraftStorage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/**
 * Survey identity and minimum group size (platform flag `survey_privacy_v2`, on since migration
 * 20270207000000 by owner decision). Pure: the launch dialog, the public answer page, the mails and the report decide
 * what to show from these helpers, and the database enforces the same rules again.
 */
import {
  SURVEY_IDENTITY_FIELDS,
  type SurveyFeatures,
  type SurveyIdentityField,
  type SurveyIdentityMode,
} from "./types";

/**
 * Minimum group size in force: the same value as `private.survey_min_group()` with the flag on
 * (what privacy.tsx promises). Campaigns launched before keep their own frozen minimum (5), which
 * the server always sends; this is only the fallback when a value is missing.
 */
export const DEFAULT_MIN_GROUP = 3;

export type SurveyIdentity = { mode: SurveyIdentityMode; fields: SurveyIdentityField[] };

export const ANONYMOUS: SurveyIdentity = { mode: "anonymous", fields: [] };

/** "nombre, puesto y equipo": a readable list in the UI language. */
export function joinList(items: readonly string[], lang: string): string {
  if (items.length < 2) return items.join("");
  try {
    return new Intl.ListFormat(lang, { style: "long", type: "conjunction" }).format(items);
  } catch {
    return items.join(", ");
  }
}

/** Known fields only, once each, in the canonical order (name, position, team). */
export function normalizeIdentityFields(fields: unknown): SurveyIdentityField[] {
  if (!Array.isArray(fields)) return [];
  return SURVEY_IDENTITY_FIELDS.filter((f) => fields.includes(f));
}

/**
 * Identity read back from the server (campaign row, resolve payload, mail params). Anything that
 * is not a well-formed identified campaign reads as anonymous.
 */
export function parseIdentity(mode: unknown, fields: unknown): SurveyIdentity {
  const clean = normalizeIdentityFields(fields);
  return mode === "identified" && clean.length > 0
    ? { mode: "identified", fields: clean }
    : ANONYMOUS;
}

/** Minimum from the server, or the default when missing or out of range. */
export function parseMinGroup(value: unknown): number {
  const n = Number(value);
  return Number.isInteger(n) && n >= 3 && n <= 10 ? n : DEFAULT_MIN_GROUP;
}

/**
 * What the launch dialog sends: anonymous unless the flag allows identified surveys and at least
 * one field was chosen (no fields = anonymous, never an identified survey sharing nothing).
 */
export function launchIdentity(
  features: Pick<SurveyFeatures, "identifiedAvailable"> | null | undefined,
  choice: SurveyIdentity,
): { identityMode: SurveyIdentityMode; identityFields: SurveyIdentityField[] } {
  const fields = normalizeIdentityFields(choice.fields);
  if (!features?.identifiedAvailable || choice.mode !== "identified" || fields.length === 0) {
    return { identityMode: "anonymous", identityFields: [] };
  }
  return { identityMode: "identified", identityFields: fields };
}

/** Whether an audience of `eligible` people can be launched with this minimum. */
export function audienceTooSmall(eligible: number, minGroup: number): boolean {
  return eligible < minGroup;
}

export type AnswerCell =
  | { kind: "none" }
  | { kind: "yes" }
  | { kind: "no" }
  | { kind: "text"; text: string };

/** One cell of the identified responses table (scale/nps as numbers, yes/no, comments). */
export function answerCell(type: string, value: unknown): AnswerCell {
  if (value === null || value === undefined) return { kind: "none" };
  if (type === "yes_no")
    return typeof value === "boolean" ? { kind: value ? "yes" : "no" } : { kind: "none" };
  if (type === "scale" || type === "nps") {
    return typeof value === "number" && Number.isFinite(value)
      ? { kind: "text", text: String(value) }
      : { kind: "none" };
  }
  return typeof value === "string" && value.trim()
    ? { kind: "text", text: value }
    : { kind: "none" };
}

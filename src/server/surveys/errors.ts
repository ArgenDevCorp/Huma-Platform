/**
 * PostgREST / RPC error → survey error code (docs/B5-DESIGN.md §2.4). Pure mapping (unit
 * tested); `SurveyError` annotates the response status like `PeopleError`.
 */
import { setResponseStatus } from "@tanstack/react-start/server";
import { SURVEY_ERROR_STATUS, type SurveyErrorCode } from "@/lib/surveys/types";
import type { DbError } from "../people/errors";

const P0001_CODES: readonly SurveyErrorCode[] = [
  "audience_too_small",
  "audience_changed",
  "campaign_not_open",
  "lifecycle_already_open",
  "identified_unavailable",
];

export function mapSurveyDbError(error: DbError | null | undefined): SurveyErrorCode {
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
      return P0001_CODES.find((c) => new RegExp(`\\b${c}\\b`).test(text)) ?? "invalid";
    case "23505":
    case "23503":
    case "23502":
    case "23514":
      return "invalid";
  }
  if (/^22[0-9A-Z]{3}$/.test(code)) return "invalid";
  return "failed";
}

export class SurveyError extends Error {
  constructor(public readonly code: SurveyErrorCode) {
    super(code);
    this.name = "SurveyError";
    try {
      setResponseStatus(SURVEY_ERROR_STATUS[code]);
    } catch {
      // Outside a request (unit tests, cron) there is no response to annotate.
    }
  }
}

/** Throws the SurveyError of a PostgREST/RPC error. Logs only codes (never payloads). */
export function failSurvey(error: DbError, where: string): never {
  const code = mapSurveyDbError(error);
  if (code === "failed") console.error(`survey.${where}_failed`, error.code);
  throw new SurveyError(code);
}

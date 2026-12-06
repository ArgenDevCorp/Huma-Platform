/**
 * Templates errors (B4 T5). `mapTemplateDbError` is pure so it is unit tested without a
 * request; the people mapper would turn `email_quota_exceeded` (P0001) into `invalid`.
 */
import { setResponseStatus } from "@tanstack/react-start/server";
import {
  EMAIL_TEMPLATE_ERROR_STATUS,
  type EmailTemplateErrorCode,
} from "@/lib/email-templates/types";
import type { DbError } from "../../people/errors";

export class EmailTemplateError extends Error {
  constructor(public readonly code: EmailTemplateErrorCode) {
    super(code);
    this.name = "EmailTemplateError";
    try {
      setResponseStatus(EMAIL_TEMPLATE_ERROR_STATUS[code]);
    } catch {
      // Outside a request (unit tests, scripts) there is no response to annotate.
    }
  }
}

export function mapTemplateDbError(error: DbError | null | undefined): EmailTemplateErrorCode {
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
      if (/\bemail_quota_exceeded\b/.test(text)) return "quota_exceeded";
      if (/\brate_limited\b/.test(text)) return "rate_limited";
      return "invalid";
    case "23503":
    case "23502":
    case "23514":
    case "23505":
      return "invalid";
  }
  if (/^22[0-9A-Z]{3}$/.test(code)) return "invalid";
  return "failed";
}

/** Throws the error that matches a PostgREST/RPC error; logs codes, never payloads. */
export function failTemplateDb(error: DbError, where: string): never {
  const code = mapTemplateDbError(error);
  if (code === "failed") console.error(`email.templates: ${where} failed`, error.code);
  throw new EmailTemplateError(code);
}

/**
 * PostgREST / RPC / engine error → document-template error code (B16). Pure mapping (unit
 * tested); `DocTemplateError` annotates the response status like `SignatureError`. Logs carry
 * only `doctemplates.<code>` and ids, never values.
 */
import { setResponseStatus } from "@tanstack/react-start/server";
import { DOC_TEMPLATE_ERROR_STATUS, type DocTemplateErrorCode } from "@/lib/doc-templates/types";
import type { DbError } from "../people/errors";

const P0001_CODES: readonly DocTemplateErrorCode[] = [
  "stale_revision",
  "already_done",
  "job_closed",
  "item_not_pending",
  "job_expired",
  "template_archived",
  "not_published",
  "due_date_past",
  "employee_exited",
  "recipient_without_email",
  "rate_limited",
];

const INVALID_CODES: readonly DocTemplateErrorCode[] = [
  "unknown_variables",
  "restricted_variables_in_title",
  "undeclared_field",
  "missing_default_body",
  "block_variables",
  "nested_block",
];

export function mapDocDbError(error: DbError | null | undefined): DocTemplateErrorCode {
  if (!error) return "failed";
  const code = error.code ?? "";
  const text = `${error.message ?? ""}`;
  const has = (c: string) => new RegExp(`\\b${c}\\b`).test(text);
  switch (code) {
    case "42501":
      return "forbidden";
    case "P0002":
    case "PGRST116":
      return "not_found";
    case "P0001":
      // object_mismatch: the server uploaded something the RPC cannot find. A server bug.
      if (has("object_mismatch")) return "failed";
      return P0001_CODES.find(has) ?? "invalid";
    case "23505":
      // Two concurrent requests with the same requestId (decision 26): both pass the `exists`
      // check and the second one hits the primary key. The first one created the document.
      if (has("generated_documents_pkey")) return "already_done";
      return "invalid";
    case "23503":
    case "23502":
    case "23514":
      return "invalid";
  }
  if (/^22[0-9A-Z]{3}$/.test(code)) return INVALID_CODES.find(has) ?? "invalid";
  return "failed";
}

export class DocTemplateError extends Error {
  constructor(
    public readonly code: DocTemplateErrorCode,
    /** Keys only (variables, fields, characters as "U+XXXX"), never values. */
    public readonly detail: string[] = [],
  ) {
    super(code);
    this.name = "DocTemplateError";
    try {
      setResponseStatus(DOC_TEMPLATE_ERROR_STATUS[code]);
    } catch {
      // Outside a request (unit tests) there is no response to annotate.
    }
  }
}

/**
 * A DocTemplateError annotates the response status when it is created. When the caller handles
 * it and still answers with data (a failed item inside a chunk, `already_done` treated as
 * success), the response goes back to 200.
 */
export function resetDocResponseStatus(): void {
  try {
    setResponseStatus(200);
  } catch {
    // Outside a request (unit tests).
  }
}

/** Throws the DocTemplateError of a PostgREST/RPC error. */
export function failDoc(error: DbError, where: string): never {
  const code = mapDocDbError(error);
  if (code === "failed") console.error(`doctemplates.${where}_failed`, error.code);
  // `detail` of the check errors is a variable key (never a value): pass it to the editor.
  const detail =
    error.details && /^[a-z_]{1,64}$/.test(error.details) && code !== "failed"
      ? [error.details]
      : [];
  throw new DocTemplateError(code, detail);
}

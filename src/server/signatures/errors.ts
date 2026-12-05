/**
 * PostgREST / RPC error → signature error code (docs/B6-DESIGN.md §2.4). Pure mapping (unit
 * tested); `SignatureError` annotates the response status like `FileError`.
 */
import { setResponseStatus } from "@tanstack/react-start/server";
import { SIGNATURE_ERROR_STATUS, type SignatureErrorCode } from "@/lib/signatures/types";
import type { DbError } from "../people/errors";

const P0001_CODES: readonly SignatureErrorCode[] = [
  "invalid_transition",
  "recipient_without_email",
  "document_without_file",
  "rate_limited",
];

export function mapSignatureDbError(error: DbError | null | undefined): SignatureErrorCode {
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
      // object_mismatch: the server uploaded something the RPC cannot find. A server bug.
      if (/\bobject_mismatch\b/.test(text)) return "failed";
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

export class SignatureError extends Error {
  constructor(public readonly code: SignatureErrorCode) {
    super(code);
    this.name = "SignatureError";
    try {
      setResponseStatus(SIGNATURE_ERROR_STATUS[code]);
    } catch {
      // Outside a request (unit tests, cron) there is no response to annotate.
    }
  }
}

/** Throws the SignatureError of a PostgREST/RPC error. Logs only codes (never payloads). */
export function failSignature(error: DbError, where: string): never {
  const code = mapSignatureDbError(error);
  if (code === "failed") console.error(`signature.${where}_failed`, error.code);
  throw new SignatureError(code);
}

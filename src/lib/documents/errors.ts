/**
 * Client error of a documents / signature server function. `runFileAction` collapses the B6
 * codes (`recipient_without_email`, `link_secret_missing`, ...) into `failed`; this keeps them
 * so the screen can explain what happened.
 */
import { FileActionError } from "@/lib/files/hooks";
import { FILE_ERROR_STATUS, fileErrorCode, type FileErrorCode } from "@/lib/files/types";
import { SIGNATURE_ERROR_STATUS, type SignatureErrorCode } from "@/lib/signatures/types";

export type DocumentErrorCode = FileErrorCode | SignatureErrorCode;

/** Codes with their own text under `documents.errors.*` (the rest use `files.errors.*`). */
const SIGNATURE_ONLY = [
  "recipient_without_email",
  "document_without_file",
  "link_secret_missing",
  "rate_limited",
] as const satisfies readonly SignatureErrorCode[];

export class DocumentActionError extends Error {
  constructor(
    public readonly code: DocumentErrorCode,
    options?: { cause?: unknown },
  ) {
    super(code, options);
    this.name = "DocumentActionError";
  }
}

export function documentErrorCode(error: unknown): DocumentErrorCode {
  if (error instanceof DocumentActionError) return error.code;
  if (error instanceof FileActionError) return error.code;
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (message in SIGNATURE_ERROR_STATUS) return message as SignatureErrorCode;
  if (message in FILE_ERROR_STATUS) return message as FileErrorCode;
  return fileErrorCode(error);
}

export async function runDocumentAction<T>(call: () => Promise<T>): Promise<T> {
  try {
    return await call();
  } catch (error) {
    throw new DocumentActionError(documentErrorCode(error), { cause: error });
  }
}

/** i18n key of an action error. */
export function documentErrorKey(error: unknown): string {
  const code = documentErrorCode(error);
  if ((SIGNATURE_ONLY as readonly string[]).includes(code)) return `documents.errors.${code}`;
  if (code in FILE_ERROR_STATUS) return `files.errors.${code}`;
  return "files.errors.failed";
}

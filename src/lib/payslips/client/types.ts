/** Client-side analysis of the payslip source (decisions 6 to 18). Lives only in memory. */
export type SourceKind = "split_pdf" | "zip" | "files";

export type AmbiguityReason =
  | "multiple_identifiers"
  | "repeated_identifier"
  | "too_many_pages"
  | "conflict"
  | "multiple_candidates"
  | "cuil_mismatch";

/** Text of one page, joined with and without spaces (pdf.js can split a number). */
export type PageText = { spaced: string; joined: string };

export type PageIdentifiers = { cuils: string[]; fileNumber: number | null };

export type PageGroup = {
  pageFrom: number;
  pageTo: number;
  cuil: string | null;
  fileNumber: number | null;
  reason: AmbiguityReason | null;
};

export type ZipEntry = { name: string; blob: Blob };

export type ZipResult = { entries: ZipEntry[]; ignored: string[] };

export type PayslipClientErrorCode =
  | "too_large"
  | "too_many_pages"
  | "too_many_entries"
  | "entry_too_large"
  | "zip_too_large"
  | "password"
  | "encrypted"
  | "unreadable"
  | "unsupported_browser";

export class PayslipClientError extends Error {
  constructor(public readonly code: PayslipClientErrorCode) {
    super(code);
    this.name = "PayslipClientError";
  }
}

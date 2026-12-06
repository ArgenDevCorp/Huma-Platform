/**
 * DTOs of the B6 electronic acknowledgement (docs/B6-DESIGN.md §2.5, §7, §8). Shared by the
 * server and the public page. The page never receives the full name, the full address, the
 * record or the code.
 */

export type PublicSignatureState = "pending" | "signed" | "declined" | "signed_offline";

export type ResolvedSignature =
  | {
      status: PublicSignatureState;
      org: { displayName: string; logoUrl: string | null; locale: "es" | "en"; timezone: string };
      document: {
        name: string;
        /** B15: `payslip` when the document belongs to a payslip batch. */
        kind: "payslip" | "document";
        message: string | null;
        sha256: string;
        sizeBytes: number | null;
        dueDate: string | null;
      };
      signer: { firstName: string; emailMasked: string };
      otp: { verified: boolean; expiresAt: string | null };
      viewed: boolean;
      expiresAt: string | null;
      signedAt: string | null;
      declinedAt: string | null;
      evidenceReady: boolean;
    }
  | { status: "invalid" | "rate_limited" };

export type OpenSignature = Extract<ResolvedSignature, { status: PublicSignatureState }>;

/** Statuses every public action may answer besides its own success. */
export type CommonActionStatus =
  | "invalid"
  | "rate_limited"
  | "signed"
  | "declined"
  | "signed_offline"
  | "document_changed";

export type ViewDocumentResult =
  | { status: "ok"; url: string }
  | { status: CommonActionStatus | "file_unavailable" };

export type RequestOtpResult =
  | { status: "sent"; expiresAt: string }
  | { status: CommonActionStatus | "view_first" | "link_secret_missing" };

export type VerifyOtpResult =
  | { status: "verified" }
  | { status: "otp_invalid"; remaining: number }
  | { status: CommonActionStatus | "otp_expired" | "otp_locked" | "pending" };

export type SignResult =
  | { status: "done"; signedAt: string }
  | {
      status:
        | CommonActionStatus
        | "view_first"
        | "otp_required"
        | "consent_mismatch"
        | "invalid_input"
        | "pending";
    };

export type DeclineResult =
  | { status: "done"; declinedAt: string }
  | {
      status: CommonActionStatus | "view_first" | "otp_required" | "invalid_input" | "pending";
    };

export type EvidenceDownloadResult =
  | { status: "ok"; url: string }
  | { status: "not_ready" | "invalid" | "rate_limited" };

export const SIGNATURE_ERROR_STATUS = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  invalid_transition: 409,
  recipient_without_email: 422,
  document_without_file: 422,
  rate_limited: 429,
  link_secret_missing: 503,
  failed: 500,
} as const;
export type SignatureErrorCode = keyof typeof SIGNATURE_ERROR_STATUS;

/** Row of `list_signature_events` (IP and user agent only with documents:edit). */
export type SignatureEventRow = {
  type: string;
  occurredAt: string;
  ip: string | null;
  userAgent: string | null;
  actorName: string | null;
};

export type SignaturePreviewRow = {
  employeeId: string;
  hasEmail: boolean;
  usesPersonal: boolean;
};

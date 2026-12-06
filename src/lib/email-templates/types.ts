/** Types shared by the templates server functions and the screens (B4 T5). */

export type EmailTemplateKind = "original" | "copy" | "huma";

/** A template of the organization (`email_templates`), not archived. */
export type EmailTemplateRow = {
  id: string;
  sourceKey: string | null;
  name: string;
  subject: string;
  body: string;
  kind: EmailTemplateKind;
  category: string | null;
  /** Description of the catalog entry it was copied from, if any. */
  catalogDesc: string | null;
  updatedAt: string;
};

/** A catalog entry the organization has not copied yet (copied on first send/edit). */
export type CatalogTemplateRow = {
  key: string;
  name: string;
  desc: string;
  subject: string;
  body: string;
  huma: boolean;
};

export type EmailTemplatesList = {
  templates: EmailTemplateRow[];
  catalog: CatalogTemplateRow[];
};

/** Which template an action applies to: a row of the company or a catalog key. */
export type TemplateRef = { templateId: string } | { sourceKey: string };

export type EmailRecipient = { type: "employee" | "member"; id: string };

export type EmailStatus =
  | "queued"
  | "sending"
  | "sent"
  | "failed"
  | "suppressed"
  | "suppressed_env";

/** One row of `list_email_outbox` (owner/admin; no body, no params). */
export type EmailHistoryRow = {
  id: string;
  kind: string;
  templateKey: string | null;
  templateName: string | null;
  recipientType: "employee" | "member" | "system";
  recipientName: string | null;
  toAddress: string | null;
  status: EmailStatus;
  attempts: number;
  lastErrorCode: string | null;
  createdAt: string;
  sentAt: string | null;
  suppressed: boolean;
};

export const EMAIL_TEMPLATE_ERROR_STATUS = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  quota_exceeded: 429,
  rate_limited: 429,
  failed: 500,
} as const;

export type EmailTemplateErrorCode = keyof typeof EMAIL_TEMPLATE_ERROR_STATUS;

const AUTH_CODES: Record<string, EmailTemplateErrorCode> = {
  UNAUTHENTICATED: "unauthenticated",
  FORBIDDEN: "forbidden",
};

/** Error code of a rejected server function, on the client (message = code). */
export function emailTemplateErrorCode(error: unknown): EmailTemplateErrorCode {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (message in EMAIL_TEMPLATE_ERROR_STATUS) return message as EmailTemplateErrorCode;
  return AUTH_CODES[message] ?? "failed";
}

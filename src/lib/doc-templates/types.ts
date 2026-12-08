/** Types shared by the document-template server functions, the engine and the screens (B16). */
import type { DocCategorySlug } from "@/lib/doc-categories";

export type DocLocale = "es" | "en";
export const DOC_LOCALES: readonly DocLocale[] = ["es", "en"];

export type PageSettings = {
  pageSize: "A4" | "LETTER" | "LEGAL";
  margins: "normal" | "narrow" | "wide";
  font: "sans" | "serif";
  fontSize: 10 | 11 | 12;
  header: { logo: boolean; blockKey: string | null; firstPageOnly: boolean };
  footer: {
    blockKey: string | null;
    pageNumbers: "left" | "center" | "right" | "none";
    reference: boolean;
  };
  acknowledgementNotice: boolean;
};

export const DEFAULT_PAGE_SETTINGS: PageSettings = {
  pageSize: "A4",
  margins: "normal",
  font: "sans",
  fontSize: 11,
  header: { logo: true, blockKey: null, firstPageOnly: false },
  footer: { blockKey: null, pageNumbers: "right", reference: true },
  acknowledgementNotice: true,
};

export type CustomFieldType = "text" | "long_text" | "date" | "number" | "money";
export type CustomField = {
  key: string;
  label: string;
  type: CustomFieldType;
  required: boolean;
  currency?: string;
};

export type DocContent = { locale: DocLocale; title: string; body: string };

export type DocDraft = {
  settings: PageSettings;
  customFields: CustomField[];
  contents: DocContent[];
};

export type GenerationMode = "save" | "sign";

/** A model of the in-code catalog (decision 8). */
export type DocTemplateCatalogEntry = {
  key: string;
  category: DocCategorySlug;
  settings: PageSettings;
  customFields: CustomField[];
  /** Name, description and content per locale. */
  locales: Record<DocLocale, { name: string; description: string; title: string; body: string }>;
};

export type TemplateBlockKind = "signature" | "legal_footer" | "header" | "custom";
export type TemplateBlockRow = {
  id: string;
  key: string;
  kind: TemplateBlockKind;
  name: string;
  body: string;
  archived: boolean;
  updatedAt: string;
};

export type DocTemplateRow = {
  id: string;
  sourceKey: string | null;
  name: string;
  description: string | null;
  category: DocCategorySlug;
  defaultLocale: DocLocale;
  currentVersionId: string | null;
  currentVersionNo: number | null;
  currentLocales: DocLocale[];
  currentUsesSensitive: boolean;
  hasDraft: boolean;
  archived: boolean;
  generatedCount: number;
  updatedAt: string;
};

export type DocVersion = {
  id: string;
  versionNo: number | null;
  revision: number;
  settings: PageSettings;
  customFields: CustomField[];
  usesSensitive: boolean;
  publishedAt: string | null;
  contents: DocContent[];
};

export type DocVersionSummary = {
  id: string;
  versionNo: number;
  publishedAt: string;
  publishedByName: string | null;
  usesSensitive: boolean;
};

export type DocTemplateDetail = {
  template: DocTemplateRow;
  /** The draft (only with templates:view). */
  draft: DocVersion | null;
  current: DocVersion | null;
  versions: DocVersionSummary[];
};

export type GeneratedDocumentRow = {
  id: string;
  templateId: string;
  templateName: string | null;
  versionNo: number | null;
  employeeId: string;
  employeeName: string | null;
  mode: GenerationMode;
  title: string;
  locale: DocLocale;
  jobId: string | null;
  usesSensitive: boolean;
  createdAt: string;
};

/** Precheck of one employee: keys only, never values. */
export type PrecheckRow = {
  employeeId: string;
  name: string;
  missing: string[];
  unsupported: string[];
  noEmail: boolean;
  exited: boolean;
};

export type GenerationItemStatus = "pending" | "generated" | "sent" | "failed" | "skipped";
export type GenerationJob = {
  id: string;
  templateId: string;
  versionId: string;
  locale: DocLocale;
  mode: GenerationMode;
  status: "open" | "done" | "cancelled";
  total: number;
  createdAt: string;
  expired: boolean;
  items: {
    id: string;
    employeeId: string;
    employeeName: string | null;
    status: GenerationItemStatus;
    errorCode: string | null;
    attempts: number;
  }[];
};

export const DOC_TEMPLATE_ERROR_STATUS = {
  unauthenticated: 401,
  invalid: 400,
  forbidden: 403,
  not_found: 404,
  stale_revision: 409,
  not_published: 409,
  missing_values: 422,
  unsupported_characters: 422,
  too_many_pages: 422,
  layout_failed: 422,
  layout_row_too_tall: 422,
  recipient_without_email: 422,
  employee_exited: 422,
  rate_limited: 429,
  encryption_unavailable: 503,
  link_secret_missing: 503,
  already_done: 409,
  job_closed: 409,
  item_not_pending: 409,
  job_expired: 409,
  template_archived: 409,
  due_date_past: 422,
  decrypt_failed: 500,
  unknown_variables: 400,
  restricted_variables_in_title: 400,
  undeclared_field: 400,
  unsupported_characters_in_template: 400,
  missing_default_body: 400,
  block_variables: 400,
  nested_block: 400,
  failed: 500,
} as const;

export type DocTemplateErrorCode = keyof typeof DOC_TEMPLATE_ERROR_STATUS;

const AUTH_CODES: Record<string, DocTemplateErrorCode> = {
  UNAUTHENTICATED: "unauthenticated",
  FORBIDDEN: "forbidden",
};

/** Error code of a rejected server function, on the client (message = code). */
export function docTemplateErrorCode(error: unknown): DocTemplateErrorCode {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (message in DOC_TEMPLATE_ERROR_STATUS) return message as DocTemplateErrorCode;
  return AUTH_CODES[message] ?? "failed";
}

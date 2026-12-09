/**
 * Administration DTOs (B9) shared by the server functions and the client hooks. Module and
 * level values are the database values; Spanish only appears in the UI through i18n.
 */
import type { AccessLevel, AppModule } from "@/lib/people/types";

export type MemberRole = "owner" | "admin" | "leader" | "member";
export type MemberStatus = "active" | "suspended";

/** The modules of the permission matrix: every module except `admin` and `settings`. */
export const MATRIX_MODULES = [
  "home",
  "onboarding",
  "payroll",
  "records",
  "documents",
  "payslips",
  "offboarding",
  "calendar",
  "analytics",
  "surveys",
  "templates",
  "absences",
  "recruiting",
] as const satisfies readonly AppModule[];
export type MatrixModule = (typeof MATRIX_MODULES)[number];

export const ACCESS_LEVELS = ["none", "view", "edit"] as const satisfies readonly AccessLevel[];

/** Partial matrix as stored (`{}` = no access anywhere); a missing module means `none`. */
export type PermissionMatrix = Partial<Record<MatrixModule, AccessLevel>>;
/** Matrix with every module present (what the UI edits). */
export type FullPermissionMatrix = Record<MatrixModule, AccessLevel>;

/** Roles that have a matrix; owners and admins have full access by role. */
export function hasMatrix(role: MemberRole): boolean {
  return role === "leader" || role === "member";
}

export type OrgMemberRow = {
  membershipId: string;
  userId: string;
  role: MemberRole;
  status: MemberStatus;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  /** Full matrix for leader/member; `null` for owner/admin ("full access"). */
  permissions: FullPermissionMatrix | null;
  isSelf: boolean;
};

export const ORG_LOCALES = ["es", "en"] as const;
export type OrgLocale = (typeof ORG_LOCALES)[number];

/** Fiscal and contact data: only returned to owners and admins. */
export type OrganizationFiscal = {
  legalName: string | null;
  taxId: string | null;
  countryCode: string | null;
  replyToEmail: string | null;
};

export type OrganizationSettings = {
  id: string;
  /** `display_name` when set, otherwise `name`. */
  displayName: string;
  /** Raw `display_name` (null when the organization uses its `name`). */
  customDisplayName: string | null;
  /** Public URL in the `org-branding` bucket (never the storage path). */
  logoUrl: string | null;
  timezone: string;
  defaultLocale: OrgLocale;
  /** `null` for callers that are not owner/admin. */
  fiscal: OrganizationFiscal | null;
};

export type CatalogDepartment = { id: string; name: string; archived: boolean };
export type CatalogLocation = { id: string; country: string; city: string; archived: boolean };
export type AdminCatalog = { departments: CatalogDepartment[]; locations: CatalogLocation[] };

export const ADMIN_ERROR_STATUS = {
  unauthenticated: 401,
  forbidden: 403,
  not_found: 404,
  invalid: 400,
  duplicate_name: 409,
  too_large: 413,
  unsupported_type: 415,
  type_mismatch: 415,
  storage_failed: 502,
  failed: 500,
} as const;
export type AdminErrorCode = keyof typeof ADMIN_ERROR_STATUS;

const ALIASES: Record<string, AdminErrorCode> = {
  UNAUTHENTICATED: "unauthenticated",
  FORBIDDEN: "forbidden",
  // InvitationError codes.
  notFound: "not_found",
};

/**
 * Error code of a rejected admin server function on the client. Errors arrive as `Error`
 * whose message is the code; people/file/invitation guard codes map onto the same names.
 */
export function adminErrorCode(error: unknown): AdminErrorCode {
  const message = error instanceof Error ? error.message : typeof error === "string" ? error : "";
  if (message in ADMIN_ERROR_STATUS) return message as AdminErrorCode;
  return ALIASES[message] ?? "failed";
}

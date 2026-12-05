/** Pure mappings between database rows and admin DTOs (unit tested). */
import type { AccessLevel } from "@/lib/people/types";
import { DEFAULT_TIMEZONE } from "@/lib/org-today";
import { emptyMatrix } from "./permission-presets";
import {
  ACCESS_LEVELS,
  MATRIX_MODULES,
  hasMatrix,
  type AdminCatalog,
  type FullPermissionMatrix,
  type MemberRole,
  type OrgMemberRow,
  type OrganizationSettings,
  type PermissionMatrix,
} from "./types";

type Raw = Record<string, unknown>;

const str = (v: unknown): string | null => (typeof v === "string" ? v : null);

/** Any jsonb value → full matrix. Unknown modules and levels are dropped (treated as none). */
export function toFullMatrix(value: unknown): FullPermissionMatrix {
  const out = emptyMatrix();
  if (!value || typeof value !== "object" || Array.isArray(value)) return out;
  for (const m of MATRIX_MODULES) {
    const level = (value as Raw)[m];
    if (typeof level === "string" && (ACCESS_LEVELS as readonly string[]).includes(level)) {
      out[m] = level as AccessLevel;
    }
  }
  return out;
}

/** Compact form stored in `invitations.module_permissions` (`none` omitted). */
export function compactMatrix(matrix: PermissionMatrix): PermissionMatrix {
  const out: PermissionMatrix = {};
  for (const m of MATRIX_MODULES) {
    const level = matrix[m];
    if (level && level !== "none") out[m] = level;
  }
  return out;
}

/** One row of `list_org_members`. */
export function mapOrgMember(row: Raw, selfUserId: string): OrgMemberRow {
  const role = row.role as MemberRole;
  return {
    membershipId: String(row.membership_id),
    userId: String(row.user_id),
    role,
    status: row.status === "suspended" ? "suspended" : "active",
    firstName: str(row.first_name),
    lastName: str(row.last_name),
    email: str(row.email),
    permissions: hasMatrix(role) ? toFullMatrix(row.permissions) : null,
    isSelf: row.user_id === selfUserId,
  };
}

/** Rows of `module_permissions` for a new membership (leader/member only, `none` omitted). */
export function permissionRows(
  membershipId: string,
  role: MemberRole,
  matrix: unknown,
): { membership_id: string; module: string; access: AccessLevel }[] {
  if (!hasMatrix(role)) return [];
  const full = toFullMatrix(matrix);
  return MATRIX_MODULES.filter((m) => full[m] !== "none").map((m) => ({
    membership_id: membershipId,
    module: m,
    access: full[m],
  }));
}

export const ORG_SETTINGS_COLUMNS =
  "id, name, display_name, legal_name, tax_id, country_code, default_locale, logo_path, reply_to_email, timezone";

/** `organizations` row → settings DTO. Fiscal data only when `includeFiscal`. */
export function mapOrganizationSettings(
  row: Raw,
  logoUrl: string | null,
  includeFiscal: boolean,
): OrganizationSettings {
  const custom = str(row.display_name);
  return {
    id: String(row.id),
    displayName: custom?.trim() ? custom : (str(row.name) ?? ""),
    customDisplayName: custom,
    logoUrl,
    timezone: str(row.timezone) ?? DEFAULT_TIMEZONE,
    defaultLocale: row.default_locale === "en" ? "en" : "es",
    fiscal: includeFiscal
      ? {
          legalName: str(row.legal_name),
          taxId: str(row.tax_id),
          countryCode: str(row.country_code),
          replyToEmail: str(row.reply_to_email),
        }
      : null,
  };
}

/** Departments and locations rows → catalog with `archived`. */
export function mapCatalog(departments: Raw[], locations: Raw[]): AdminCatalog {
  return {
    departments: departments.map((d) => ({
      id: String(d.id),
      name: String(d.name ?? ""),
      archived: d.archived_at != null,
    })),
    locations: locations.map((l) => ({
      id: String(l.id),
      country: String(l.country ?? ""),
      city: String(l.city ?? ""),
      archived: l.archived_at != null,
    })),
  };
}

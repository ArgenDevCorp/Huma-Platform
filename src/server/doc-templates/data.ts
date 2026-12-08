/**
 * Employee and company data for document generation (B16, decisions 11, 12 and 17). Reads with
 * the user's client (RLS applies) and **explicit column lists**: never bank data, tax id,
 * emergency contacts, gender, children, exit reasons or health data. All the employees of a
 * request are read with one query per table (`in (...)`).
 *
 * Sensitive identifiers (DNI, CUIL) are read only when the version uses them, and decrypted only
 * when `decrypt` is set and RLS returned the row (records:edit): only then the keyring is loaded
 * with the secret key, like `getEmployeeDetail`. The precheck never decrypts.
 */
import type { EmployeeDocData, OrgDocData } from "@/lib/doc-templates/fill";
import { getOrgKeyring } from "../crypto/org-keys";
import { EncryptionUnavailableError } from "../crypto/errors";
import { keyLookup, openSensitiveRow } from "../crypto/sensitive";
import { detectFileType } from "../files/magic-bytes";
import type { PeopleContext } from "../people/context";
import { createAdminClient } from "../supabase";
import { ORG_BRANDING_BUCKET } from "../admin/branding";
import { DocTemplateError, failDoc } from "./errors";

type Raw = Record<string, unknown>;

/** `employee_roster` columns used by documents (tests assert nothing else is selected). */
export const ROSTER_COLUMNS =
  "id, first_name, last_name, full_name, file_number, position, department_name, country, city, manager_name, modality, contract_type, work_schedule, birth_date, hire_date, exit_date, stage, work_email, personal_email";
export const PERSONAL_COLUMNS = "employee_id, nationality, phone";
export const SENSITIVE_COLUMNS = "employee_id, document_type, document_number, cuil";
export const ORG_COLUMNS = "id, name, display_name, legal_name, tax_id, logo_path";

export type SensitiveMode = "none" | "presence" | "decrypt";

export type EmployeeRecord = {
  id: string;
  data: EmployeeDocData;
  stage: string;
  hasEmail: boolean;
  /** Sensitive columns that could not be decrypted (decrypt_failed). */
  decryptErrors: string[];
  /** The sensitive row was opened (decrypt mode): the caller owes an audit event. */
  decrypted?: boolean;
};

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));

export type LoadOptions = { personal: boolean; sensitive: SensitiveMode };

export type DataDeps = {
  openRow: typeof openSensitiveRow;
  keyring: (orgId: string) => ReturnType<typeof getOrgKeyring>;
};

const defaultDeps: DataDeps = {
  openRow: openSensitiveRow,
  keyring: (orgId) => getOrgKeyring(createAdminClient(), orgId),
};

export async function loadEmployees(
  ctx: PeopleContext,
  ids: readonly string[],
  opts: LoadOptions,
  deps: DataDeps = defaultDeps,
): Promise<Map<string, EmployeeRecord>> {
  const out = new Map<string, EmployeeRecord>();
  if (ids.length === 0) return out;
  const [roster, personal, sensitive] = await Promise.all([
    ctx.db
      .from("employee_roster")
      .select(ROSTER_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .in("id", ids as string[])
      .returns<Raw[]>(),
    opts.personal
      ? ctx.db
          .from("employee_personal")
          .select(PERSONAL_COLUMNS)
          .eq("organization_id", ctx.orgId)
          .in("employee_id", ids as string[])
          .returns<Raw[]>()
      : Promise.resolve({ data: [] as Raw[], error: null }),
    opts.sensitive !== "none"
      ? ctx.db
          .from("employee_sensitive")
          .select(SENSITIVE_COLUMNS)
          .eq("organization_id", ctx.orgId)
          .in("employee_id", ids as string[])
          .returns<Raw[]>()
      : Promise.resolve({ data: [] as Raw[], error: null }),
  ]);
  if (roster.error) failDoc(roster.error, "employee_roster");
  if (personal.error) failDoc(personal.error, "employee_personal");
  if (sensitive.error) failDoc(sensitive.error, "employee_sensitive");

  const personalBy = new Map((personal.data ?? []).map((r) => [String(r.employee_id), r]));
  const sensitiveBy = new Map((sensitive.data ?? []).map((r) => [String(r.employee_id), r]));

  // Keys only after RLS returned at least one sensitive row (records:edit was the check).
  let lookup: ReturnType<typeof keyLookup> | null = null;
  if (opts.sensitive === "decrypt" && sensitiveBy.size > 0) {
    try {
      const ring = await deps.keyring(ctx.orgId);
      lookup = keyLookup(ring, () =>
        getOrgKeyring(createAdminClient(), ctx.orgId, { fresh: true }),
      );
    } catch (error) {
      if (error instanceof EncryptionUnavailableError) {
        console.error("doctemplates.encryption_unavailable");
        throw new DocTemplateError("encryption_unavailable");
      }
      throw error;
    }
  }

  for (const r of roster.data ?? []) {
    const id = String(r.id);
    const p = personalBy.get(id);
    const s = sensitiveBy.get(id);
    const location = [str(r.city), str(r.country)].filter(Boolean).join(", ");
    const data: EmployeeDocData = {
      firstName: String(r.first_name ?? ""),
      lastName: String(r.last_name ?? ""),
      fullName: String(r.full_name ?? ""),
      fileNumber: (r.file_number as number | null) ?? null,
      position: str(r.position),
      department: str(r.department_name),
      location: location || null,
      modality: str(r.modality),
      contractType: str(r.contract_type),
      workSchedule: str(r.work_schedule),
      hireDate: str(r.hire_date),
      exitDate: str(r.exit_date),
      managerName: str(r.manager_name),
      workEmail: str(r.work_email),
      birthDate: str(r.birth_date),
      personalEmail: str(r.personal_email),
      nationality: p ? str(p.nationality) : null,
      phone: p ? str(p.phone) : null,
    };
    const decryptErrors: string[] = [];
    let decrypted = false;
    if (s) {
      data.documentType = str(s.document_type);
      if (opts.sensitive === "presence") {
        // Presence only: DNI and CUIL are ASCII by format, so a placeholder answers "missing"
        // and "unsupported characters" without opening the envelope (decision 11).
        data.documentNumber = s.document_number ? "0" : null;
        data.cuil = s.cuil ? "00000000000" : null;
      } else if (opts.sensitive === "decrypt" && lookup) {
        decrypted = true;
        const opened = await deps.openRow(ctx.orgId, id, s, lookup);
        data.documentNumber = opened.values.documentNumber;
        data.cuil = opened.values.cuil;
        decryptErrors.push(...opened.errors);
      }
    }
    out.set(id, {
      id,
      data,
      stage: String(r.stage ?? ""),
      hasEmail: Boolean(r.work_email || r.personal_email),
      decryptErrors,
      decrypted,
    });
  }
  return out;
}

export type OrgRecord = OrgDocData & { logoPath: string | null };

export async function loadOrg(ctx: PeopleContext): Promise<OrgRecord> {
  const { data, error } = await ctx.db
    .from("organizations")
    .select(ORG_COLUMNS)
    .eq("id", ctx.orgId)
    .maybeSingle<Raw>();
  if (error) failDoc(error, "organizations");
  if (!data) throw new DocTemplateError("not_found");
  return {
    displayName: String(data.display_name ?? data.name ?? ""),
    legalName: str(data.legal_name),
    taxId: str(data.tax_id),
    logoPath: str(data.logo_path),
  };
}

export const MAX_LOGO_BYTES = 512 * 1024;

export type LogoResult = {
  logo: { bytes: Uint8Array; mime: string } | null;
  /** `logo_unsupported_format` for WebP or anything that is not PNG / JPEG. */
  warning: string | null;
};

/**
 * Downloads the B9 logo once per request through the Storage API (no redirects followed),
 * up to 512 KB, and checks the magic bytes: PNG and JPEG only (pdf-lib has no WebP).
 */
export async function loadLogo(path: string | null): Promise<LogoResult> {
  if (!path) return { logo: null, warning: null };
  if (/\.webp$/i.test(path)) return { logo: null, warning: "logo_unsupported_format" };
  try {
    const { data, error } = await createAdminClient()
      .storage.from(ORG_BRANDING_BUCKET)
      .download(path);
    if (error || !data || data.size > MAX_LOGO_BYTES) return { logo: null, warning: null };
    const bytes = new Uint8Array(await data.arrayBuffer());
    const detected = detectFileType(bytes, path);
    if (!detected.ok || (detected.type !== "png" && detected.type !== "jpeg")) {
      return { logo: null, warning: "logo_unsupported_format" };
    }
    return { logo: { bytes, mime: detected.mime }, warning: null };
  } catch {
    console.error("doctemplates.logo_download_failed");
    return { logo: null, warning: null };
  }
}

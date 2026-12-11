/**
 * People server functions (design 2.2). Reads use the caller's RLS client; every write is
 * one security definer RPC that checks the permission, mutates, appends the lifecycle event
 * and writes audit_log in the same transaction.
 */
import type { z } from "zod";
import { formatFileNumber } from "@/lib/people/mapping";
import { deriveLifecycle } from "@/lib/people/model";
import {
  SENSITIVE_DRAFT_KEYS,
  type employeePatch,
  type exportPayrollInput,
  type exportPeopleInput,
  type hireInput,
  type payrollPageInput,
  type peoplePageInput,
  type personalPatch,
  type cancelHireInput,
  type saveChecklistInput,
  type resetChecklistTemplateInput,
  type saveChecklistTemplateInput,
  type sensitivePatch,
  type startOffboardingInput,
} from "@/lib/people/schemas";
import type {
  ChecklistKind,
  ChecklistRow,
  ChecklistState,
  DraftPayload,
  DraftRow,
  EmployeeDetail,
  EmployeeOverview,
  EmployeeStage,
  Json,
  ModuleAccess,
  OrgCatalog,
  RosterRow,
} from "@/lib/people/types";
import { orgToday } from "@/lib/org-today";
import {
  effectiveTemplate,
  templateLocale,
  type ChecklistTemplate,
  type TemplateLocale,
} from "@/lib/checklist-templates/model";
import { writeAudit, writeAuditOrFail } from "../auth/audit";
import { appUrl } from "../invitations/service";
import { generateInviteToken, hashInviteToken } from "../invitations/tokens";
import { sendSoon } from "../email/send-now";
import { serverEnv } from "../env";
import { deriveLinkToken, hashLinkToken, isLinkNonce, newDerivedLink } from "../links";
import { EncryptionUnavailableError } from "../crypto/errors";
import { isEnvelope } from "../crypto/envelope";
import { encryptionStatus, getOrgKeyring, type OrgKeyring } from "../crypto/org-keys";
import {
  ENCRYPTED_DRAFT_KEYS,
  ENCRYPTED_SENSITIVE_FIELDS,
  SENSITIVE_COLUMN,
  draftHasEnvelopes,
  draftHasSensitive,
  keyLookup,
  openDraft,
  openSensitiveRow,
  sealDraft,
  sealSensitive,
  type PlainSensitive,
} from "../crypto/sensitive";
import { createAdminClient } from "../supabase";
import { PeopleError, failDb, meets, type PeopleContext } from "./context";
import { assertPeopleQueryAllowed, peopleVisibility, redactRosterRow } from "./visibility";
import {
  ROSTER_COLUMNS,
  fetchAllPages,
  fetchAllRoster,
  toPersonal,
  toRosterRow,
  toSensitive,
} from "./roster";

type Raw = Record<string, unknown>;
type Ok = { ok: true };
const OK: Ok = { ok: true };

export const PREBOARDING_TTL_DAYS = 14;
const EXPORT_CAP = 10_000;

// ---------------------------------------------------------------------------
// Encryption of sensitive data (docs/B10-ENCRYPTION.md). Keys are read with the secret key, so
// every caller below checks records:edit (or reads a row RLS only shows to records editors)
// before touching them.
// ---------------------------------------------------------------------------

function isEncryptionUnavailable(error: unknown): error is EncryptionUnavailableError {
  if (!(error instanceof EncryptionUnavailableError)) return false;
  console.error("people: encryption_unavailable");
  return true;
}

/** Keyring of the caller's org; `create` on the first sensitive write. */
function orgKeyring(ctx: PeopleContext, create = false): Promise<OrgKeyring | null> {
  return getOrgKeyring(createAdminClient(), ctx.orgId, { create });
}

/** Keyring for a write, or PeopleError("encryption_unavailable") (HTTP 503). */
async function writeKeyring(ctx: PeopleContext): Promise<OrgKeyring> {
  try {
    const ring = await orgKeyring(ctx, true);
    if (!ring) throw new EncryptionUnavailableError();
    return ring;
  } catch (error) {
    if (isEncryptionUnavailable(error)) throw new PeopleError("encryption_unavailable");
    throw error;
  }
}

/** Reloads the org keys once when an envelope names a version the cached ring does not know. */
function reloadingLookup(ctx: PeopleContext, ring: OrgKeyring | null) {
  return keyLookup(ring, () => getOrgKeyring(createAdminClient(), ctx.orgId, { fresh: true }));
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listRoster(ctx: PeopleContext) {
  const v = peopleVisibility(ctx.access);
  const rows = (await fetchAllRoster(ctx.db, ctx.orgId)).map((r) => redactRosterRow(r, v));
  return { rows, timezone: ctx.timezone };
}

export function getMyAccess(ctx: PeopleContext): { access: ModuleAccess } {
  return { access: ctx.access };
}

type PayrollQuery = z.output<typeof exportPayrollInput>;
type PeopleQuery = z.output<typeof exportPeopleInput>;
/** Payroll (tab) and People (view) queries share the filter; `all` has no lifecycle set. */
type ListQuery = Omit<PayrollQuery, "tab" | "filters"> & {
  tab?: PayrollQuery["tab"];
  view?: PeopleQuery["view"];
  filters: PeopleQuery["filters"];
};

/** Keys PostgREST cannot order by (expressions): sorted in memory over the filtered set. */
type MemorySortKey = "tenure" | "birthday";
const isMemorySort = (key: PayrollQuery["sort"]["key"]): key is MemorySortKey =>
  key === "tenure" || key === "birthday";

const SORT_COLUMN: Record<Exclude<PayrollQuery["sort"]["key"], MemorySortKey>, string> = {
  name: "full_name",
  position: "position",
  department: "department_name",
  country: "country",
  hireDate: "hire_date",
  exitDate: "exit_date",
  fileNumber: "file_number",
  modality: "modality",
  lead: "manager_name",
  workEmail: "work_email",
  personalEmail: "personal_email",
  exitType: "exit_type",
  reason: "exit_reason",
  rehireable: "rehire_eligible",
  // Same rule as deriveLifecycle (src/lib/people/model.ts), computed by the view.
  lifecycle: "lifecycle",
};

/** Escapes LIKE wildcards so the search is a plain substring match. */
export function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (c) => `\\${c}`);
}

/** Base set per tab (rule 1.6 lists) + search + equality filters on `employee_roster`. */
function payrollFilter(ctx: PeopleContext, input: ListQuery, count: boolean) {
  let q = ctx.db
    .from("employee_roster")
    .select(ROSTER_COLUMNS, count ? { count: "exact" } : undefined)
    .eq("organization_id", ctx.orgId);
  switch (input.view ?? input.tab) {
    case "current":
      q = q.in("lifecycle", ["active", "leaving"]);
      break;
    case "upcoming":
      q = q.eq("lifecycle", "upcoming").neq("stage", "onboarding");
      break;
    case "exits":
      q = q.not("exit_date", "is", null);
      break;
    case "history":
      q = q.neq("lifecycle", "upcoming");
      break;
  }
  const search = input.q.trim().toLowerCase();
  if (search) q = q.ilike("search_text", `%${escapeLike(search)}%`);
  const f = input.filters;
  if (f.departmentName) q = q.eq("department_name", f.departmentName);
  if (f.position) q = q.eq("position", f.position);
  if (f.country) q = q.eq("country", f.country);
  if (f.reason) q = q.eq("exit_reason", f.reason);
  if (f.modality) q = q.eq("modality", f.modality);
  if (f.lifecycle) q = q.eq("lifecycle", f.lifecycle);
  if (f.exitType) q = q.eq("exit_type", f.exitType);
  if (f.joinedYear) {
    q = q.gte("hire_date", `${f.joinedYear}-01-01`).lte("hire_date", `${f.joinedYear}-12-31`);
  }
  return q;
}

/** Days between hire and exit (or today). */
function tenureDays(r: RosterRow, today: string): number {
  return (Date.parse(r.exitDate ?? today) - Date.parse(r.hireDate)) / 86_400_000;
}

/** "MM-DD" of the birth date (year ignored); people without one sort last. */
function birthdayKey(r: RosterRow): string | null {
  return r.birthDate ? r.birthDate.slice(5, 10) : null;
}

function compareBirthday(a: RosterRow, b: RosterRow, dir: number): number {
  const ka = birthdayKey(a);
  const kb = birthdayKey(b);
  if (ka === kb) return 0;
  if (ka === null) return 1;
  if (kb === null) return -1;
  return dir * (ka < kb ? -1 : 1);
}

/** PostgREST cannot order by an expression: tenure and birthday are sorted here, file number second. */
export function sortInMemory(
  rows: RosterRow[],
  key: MemorySortKey,
  asc: boolean,
  today: string,
): RosterRow[] {
  const dir = asc ? 1 : -1;
  return rows.sort(
    (a, b) =>
      (key === "tenure"
        ? dir * (tenureDays(a, today) - tenureDays(b, today))
        : compareBirthday(a, b, dir)) || a.fileNumber - b.fileNumber,
  );
}

async function readSorted(ctx: PeopleContext, input: ListQuery, cap: number) {
  const { key, asc } = input.sort;
  const raw = await fetchAllPages<Raw>((from, to) => {
    let q = payrollFilter(ctx, input, false);
    if (!isMemorySort(key)) q = q.order(SORT_COLUMN[key], { ascending: asc });
    return q.order("file_number").range(from, to).returns<Raw[]>();
  }, cap);
  const rows = raw.map(toRosterRow);
  return isMemorySort(key) ? sortInMemory(rows, key, asc, orgToday(ctx.timezone)) : rows;
}

async function listPayrollPage(
  ctx: PeopleContext,
  input: z.output<typeof payrollPageInput> | z.output<typeof peoplePageInput>,
) {
  const { page, pageSize } = input;
  const from = (page - 1) * pageSize;
  const { key, asc } = input.sort;
  if (isMemorySort(key)) {
    const all = await readSorted(ctx, input, EXPORT_CAP);
    return { rows: all.slice(from, from + pageSize), total: all.length, page, pageSize };
  }
  const { data, error, count } = await payrollFilter(ctx, input, true)
    .order(SORT_COLUMN[key], { ascending: asc })
    .order("file_number")
    .range(from, from + pageSize - 1)
    .returns<Raw[]>();
  if (error?.code === "PGRST103") {
    // Asked past the last page (416): empty page, real total.
    const head = await payrollFilter(ctx, input, true).range(0, 0);
    if (head.error) failDb(head.error, "payroll count");
    return { rows: [], total: head.count ?? 0, page, pageSize };
  }
  if (error) failDb(error, "payroll page");
  return { rows: (data ?? []).map(toRosterRow), total: count ?? 0, page, pageSize };
}

/** B22 list page: decision 11 matrix (403 on hidden exit filters/sorts) + redacted rows. */
export async function listPeoplePage(ctx: PeopleContext, input: z.output<typeof peoplePageInput>) {
  const v = peopleVisibility(ctx.access);
  assertPeopleQueryAllowed(input, v);
  const page = await listPayrollPage(ctx, input);
  return { ...page, rows: page.rows.map((r) => redactRosterRow(r, v)) };
}

/**
 * Audit for reads that hand data to the caller (decrypted values, CSV): fail closed, so the data
 * is never returned without its audit_log entry (B22 security fixes).
 */
async function auditDataRead(entry: Parameters<typeof writeAuditOrFail>[0]): Promise<void> {
  try {
    await writeAuditOrFail(entry);
  } catch {
    throw new PeopleError("failed");
  }
}

/** B22 CSV rows (decision 20): redacted and audited without personal data. */
export async function exportPeople(ctx: PeopleContext, input: PeopleQuery) {
  const v = peopleVisibility(ctx.access);
  assertPeopleQueryAllowed(input, v);
  const rows = (await readSorted(ctx, input, EXPORT_CAP)).map((r) => redactRosterRow(r, v));
  const filters = Object.entries(input.filters)
    .filter(([, value]) => value !== undefined && value !== "")
    .map(([key]) => key);
  await auditDataRead({
    organizationId: ctx.orgId,
    actorUserId: ctx.userId,
    action: "people.exported",
    targetType: "employee",
    metadata: {
      view: input.view,
      rows: rows.length,
      search: input.q.trim().length > 0,
      sort: input.sort.key,
      filters,
    },
  });
  return { rows };
}

/**
 * B22 profile page (decisions 12, 17 bis): roster row of the active org (explicit filter on top
 * of RLS), personal data only with records:view. Never touches employee_sensitive, the keyring
 * or the audit log.
 */
export async function getEmployeeOverview(
  ctx: PeopleContext,
  employeeId: string,
): Promise<EmployeeOverview> {
  const v = peopleVisibility(ctx.access);
  const [emp, personal] = await Promise.all([
    ctx.db
      .from("employee_roster")
      .select(ROSTER_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .eq("id", employeeId)
      .maybeSingle<Raw>(),
    v.personal
      ? ctx.db
          .from("employee_personal")
          .select("*")
          .eq("organization_id", ctx.orgId)
          .eq("employee_id", employeeId)
          .maybeSingle<Raw>()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (emp.error) failDb(emp.error, "employee");
  if (!emp.data) throw new PeopleError("not_found");
  if (personal.error) failDb(personal.error, "employee_personal");
  return {
    employee: redactRosterRow(toRosterRow(emp.data), v),
    personal: personal.data ? toPersonal(personal.data) : null,
    canEditSensitive: v.sensitive,
  };
}

export async function getOrgCatalog(ctx: PeopleContext): Promise<OrgCatalog> {
  const [deps, locs, positions] = await Promise.all([
    fetchAllPages<Raw>((from, to) =>
      ctx.db
        .from("departments")
        .select("id, name")
        .eq("organization_id", ctx.orgId)
        .order("name")
        .range(from, to)
        .returns<Raw[]>(),
    ),
    fetchAllPages<Raw>((from, to) =>
      ctx.db
        .from("locations")
        .select("id, country, city")
        .eq("organization_id", ctx.orgId)
        .order("country")
        .order("city")
        .range(from, to)
        .returns<Raw[]>(),
    ),
    fetchAllPages<Raw>((from, to) =>
      ctx.db
        .from("employees")
        .select("position")
        .eq("organization_id", ctx.orgId)
        .not("position", "is", null)
        .order("id")
        .range(from, to)
        .returns<Raw[]>(),
    ),
  ]);
  return {
    departments: deps.map((d) => ({ id: String(d.id), name: String(d.name) })),
    locations: locs.map((l) => ({
      id: String(l.id),
      country: String(l.country),
      city: String(l.city ?? ""),
    })),
    positions: [...new Set(positions.map((p) => String(p.position)))].sort((a, b) =>
      a.localeCompare(b, "es"),
    ),
  };
}

export async function getEmployeeDetail(
  ctx: PeopleContext,
  employeeId: string,
): Promise<EmployeeDetail> {
  const v = peopleVisibility(ctx.access);
  const canEditSensitive = v.sensitive;
  const [emp, personal, sensitive] = await Promise.all([
    ctx.db
      .from("employee_roster")
      .select(ROSTER_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .eq("id", employeeId)
      .maybeSingle<Raw>(),
    v.personal
      ? ctx.db
          .from("employee_personal")
          .select("*")
          .eq("organization_id", ctx.orgId)
          .eq("employee_id", employeeId)
          .maybeSingle<Raw>()
      : Promise.resolve({ data: null, error: null }),
    canEditSensitive
      ? ctx.db
          .from("employee_sensitive")
          .select("*")
          .eq("organization_id", ctx.orgId)
          .eq("employee_id", employeeId)
          .maybeSingle<Raw>()
      : Promise.resolve({ data: null, error: null }),
  ]);
  if (emp.error) failDb(emp.error, "employee");
  if (!emp.data) throw new PeopleError("not_found");
  if (personal.error) failDb(personal.error, "employee_personal");
  if (sensitive.error) failDb(sensitive.error, "employee_sensitive");

  // RLS only returned the row to a records editor: that is the permission check before the
  // keys are read. Without keys the record still opens, without the sensitive section.
  let sensitiveOut: EmployeeDetail["sensitive"] = null;
  let sensitiveErrors: string[] = [];
  let sensitiveUnavailable = false;
  if (sensitive.data) {
    try {
      const ring = await orgKeyring(ctx);
      const opened = await openSensitiveRow(
        ctx.orgId,
        employeeId,
        sensitive.data,
        reloadingLookup(ctx, ring),
      );
      sensitiveOut = toSensitive({
        ...sensitive.data,
        document_number: opened.values.documentNumber,
        cuil: opened.values.cuil,
        tax_id: opened.values.taxId,
        bank_account: opened.values.bankAccount,
        bank_alias: opened.values.bankAlias,
        emergency_contacts: opened.values.emergencyContacts ?? [],
      });
      sensitiveErrors = opened.errors;
    } catch (error) {
      if (!isEncryptionUnavailable(error)) throw error;
      sensitiveUnavailable = true;
    }
  }
  if (sensitiveOut) {
    await auditDataRead({
      organizationId: ctx.orgId,
      actorUserId: ctx.userId,
      action: "employee_sensitive.viewed",
      targetType: "employee",
      targetId: employeeId,
    });
  }
  return {
    employee: redactRosterRow(toRosterRow(emp.data), v),
    personal: personal.data ? toPersonal(personal.data) : null,
    sensitive: sensitiveOut,
    canEditSensitive,
    ...(sensitiveUnavailable ? { sensitiveUnavailable } : {}),
    ...(sensitiveErrors.length > 0 ? { sensitiveErrors } : {}),
  };
}

/** Display only: the real number is assigned by the database at hire. */
export async function previewNextFileNumber(ctx: PeopleContext) {
  const { data, error } = await ctx.db
    .from("employees")
    .select("file_number")
    .eq("organization_id", ctx.orgId)
    .order("file_number", { ascending: false })
    .limit(1)
    .returns<Raw[]>();
  if (error) failDb(error, "next file number");
  const max = data?.[0] ? Number(data[0].file_number) : 0;
  return { fileNumber: formatFileNumber(max + 1) };
}

// ---------------------------------------------------------------------------
// Lifecycle writes
// ---------------------------------------------------------------------------

/** Prepare the People hire arguments for commands that create an employee in one transaction. */
export async function prepareHireRpcArgs(ctx: PeopleContext, input: z.output<typeof hireInput>) {
  if (input.sensitive && !meets(ctx.access, ["records"], "edit")) {
    throw new PeopleError("forbidden");
  }
  if (input.employee.birthDate && input.employee.birthDate > orgToday(ctx.timezone)) {
    throw new PeopleError("invalid");
  }
  // With sensitive data the Worker picks the employee id, so the envelopes are bound to it
  // (AAD) inside the same atomic hire.
  let employee: Record<string, unknown> = input.employee;
  let sensitive: Record<string, unknown> | null = null;
  if (input.sensitive) {
    const ring = await writeKeyring(ctx);
    const id = crypto.randomUUID();
    const { documentType, ...plain } = input.sensitive;
    sensitive = { documentType, ...(await sealSensitive(ring, id, plain, documentType)) };
    employee = { ...input.employee, id };
  }
  return {
    p_org: ctx.orgId,
    p_employee: employee,
    p_personal: input.personal,
    p_sensitive: sensitive,
    p_start_onboarding: input.startOnboarding,
    p_draft_id: input.draftId ?? null,
    p_ip: ctx.ip,
  };
}

export async function hireEmployee(
  ctx: PeopleContext,
  input: z.output<typeof hireInput>,
): Promise<{ id: string; fileNumber: string; stage: EmployeeStage }> {
  const { data, error } = await ctx.db.rpc("hire_employee", await prepareHireRpcArgs(ctx, input));
  if (error) failDb(error, "hire_employee");
  const row = (data as { id: string; file_number: number }[] | null)?.[0];
  if (!row) throw new PeopleError("failed");
  const stage = await ctx.db
    .from("employees")
    .select("stage")
    .eq("id", row.id)
    .maybeSingle<{ stage: EmployeeStage }>();
  const fallback: EmployeeStage = input.startOnboarding
    ? "onboarding"
    : deriveLifecycle(
          { hireDate: input.employee.hireDate, exitDate: null, stage: "upcoming_hire" },
          orgToday(ctx.timezone),
        ) === "upcoming"
      ? "upcoming_hire"
      : "active";
  return {
    id: row.id,
    fileNumber: formatFileNumber(row.file_number),
    stage: stage.data?.stage ?? fallback,
  };
}

type SimpleTransition =
  | "start_onboarding"
  | "complete_onboarding"
  | "cancel_exit"
  | "complete_offboarding"
  | "reactivate_employee";

export async function transition(
  ctx: PeopleContext,
  rpc: SimpleTransition,
  employeeId: string,
): Promise<Ok> {
  const { error } = await ctx.db.rpc(rpc, {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, rpc);
  return OK;
}

/** PL-04 "Cancelar ingreso" (public.cancel_hire): soft, audited, never deletes the record. */
export async function cancelHire(
  ctx: PeopleContext,
  input: z.output<typeof cancelHireInput>,
): Promise<Ok> {
  const { error } = await ctx.db.rpc("cancel_hire", {
    p_org: ctx.orgId,
    p_employee: input.employeeId,
    p_reason: input.reason,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "cancel_hire");
  return OK;
}

/** PL-04 "Reabrir ingreso" (public.reopen_cancelled_hire): back to an upcoming hire, audited. */
export async function reopenCancelledHire(ctx: PeopleContext, employeeId: string): Promise<Ok> {
  const { error } = await ctx.db.rpc("reopen_cancelled_hire", {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "reopen_cancelled_hire");
  return OK;
}

export async function startOffboarding(
  ctx: PeopleContext,
  input: z.output<typeof startOffboardingInput>,
): Promise<Ok> {
  const { error } = await ctx.db.rpc("start_offboarding", {
    p_org: ctx.orgId,
    p_employee: input.employeeId,
    p_exit_date: input.exitDate,
    p_exit_type: input.exitType,
    p_reason: input.reason,
    p_rehire_eligible: input.rehireEligible,
    p_personal_email: input.personalEmail || null,
    p_notes: input.notes || null,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "start_offboarding");
  return OK;
}

type PatchRpc = "update_employee" | "update_employee_personal" | "update_employee_sensitive";

export async function updateEmployee(
  ctx: PeopleContext,
  rpc: PatchRpc,
  employeeId: string,
  patch:
    | z.output<typeof employeePatch>
    | z.output<typeof personalPatch>
    | z.output<typeof sensitivePatch>,
): Promise<Ok> {
  if (rpc === "update_employee_sensitive") {
    return updateSensitive(ctx, employeeId, patch as z.output<typeof sensitivePatch>);
  }
  const { error } = await ctx.db.rpc(rpc, {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_patch: patch,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, rpc);
  return OK;
}

const emptyToNull = (v: unknown) =>
  v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0) ? null : v;

/**
 * Sensitive patch (§5.2): the Worker decrypts the current row, sends only the encrypted fields
 * that really changed (random IVs make the database unable to compare) plus the plain ones,
 * and recomputes the blind index whenever the document number or type changes.
 */
export async function updateSensitive(
  ctx: PeopleContext,
  employeeId: string,
  patch: z.output<typeof sensitivePatch>,
): Promise<Ok> {
  if (!meets(ctx.access, ["records"], "edit")) throw new PeopleError("forbidden");
  const rpcPatch: Record<string, unknown> = {};
  if ("documentType" in patch) rpcPatch.documentType = patch.documentType;
  if ("bankName" in patch) rpcPatch.bankName = patch.bankName;
  const encrypted = ENCRYPTED_SENSITIVE_FIELDS.filter((f) => f in patch);

  if (encrypted.length > 0 || "documentType" in patch) {
    const current = await ctx.db
      .from("employee_sensitive")
      .select("*")
      .eq("organization_id", ctx.orgId)
      .eq("employee_id", employeeId)
      .maybeSingle<Raw>();
    if (current.error) failDb(current.error, "employee_sensitive");
    const ring = await writeKeyring(ctx);
    let opened: Awaited<ReturnType<typeof openSensitiveRow>> | null;
    try {
      opened = current.data
        ? await openSensitiveRow(ctx.orgId, employeeId, current.data, reloadingLookup(ctx, ring))
        : null;
    } catch (error) {
      if (isEncryptionUnavailable(error)) throw new PeopleError("encryption_unavailable");
      throw error;
    }
    const changed: PlainSensitive = {};
    for (const field of encrypted) {
      const next = emptyToNull(patch[field]);
      const prev = opened ? emptyToNull(opened.values[field]) : null;
      const unreadable = opened?.errors.includes(SENSITIVE_COLUMN[field]) ?? false;
      if (unreadable || JSON.stringify(next) !== JSON.stringify(prev)) {
        Object.assign(changed, { [field]: next });
      }
    }
    const storedType = (current.data?.document_type ?? null) as string | null;
    const nextType = "documentType" in patch ? (patch.documentType ?? null) : storedType;
    const number =
      "documentNumber" in changed
        ? changed.documentNumber
        : (opened?.values.documentNumber ?? null);
    if (nextType !== storedType && !("documentNumber" in changed) && number) {
      // The blind index covers the type: re-send the number so the index is recomputed.
      changed.documentNumber = number;
    }
    Object.assign(rpcPatch, await sealSensitive(ring, employeeId, changed, nextType));
  }

  if (Object.keys(rpcPatch).length === 0) return OK;
  const { error } = await ctx.db.rpc("update_employee_sensitive", {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_patch: rpcPatch,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "update_employee_sensitive");
  return OK;
}

// ---------------------------------------------------------------------------
// Drafts
// ---------------------------------------------------------------------------

/** Removes file blobs and, for non records editors, the sensitive keys. */
export function sanitizeDraft(payload: DraftPayload, canSeeSensitive: boolean): DraftPayload {
  const out: DraftPayload = { ...payload };
  if (!canSeeSensitive) for (const k of SENSITIVE_DRAFT_KEYS) delete out[k];
  if (Array.isArray(out.docs)) {
    out.docs = out.docs
      .filter(
        (d): d is { [key: string]: Json } => !!d && typeof d === "object" && !Array.isArray(d),
      )
      .map((d) => ({ name: String(d.name ?? ""), category: String(d.category ?? "") }));
  }
  return out;
}

/** Drops encrypted draft keys that are empty (nothing to seal; never stored as plaintext). */
function withoutEmptyEncryptedKeys(payload: DraftPayload): DraftPayload {
  const out: DraftPayload = { ...payload };
  for (const k of ENCRYPTED_DRAFT_KEYS) {
    if (emptyToNull(out[k]) === null) delete out[k];
  }
  return out;
}

/** Removes the encrypted draft keys (when they cannot be sealed or opened). */
function withoutEncryptedDraftKeys(payload: DraftPayload): DraftPayload {
  const out: DraftPayload = { ...payload };
  for (const k of ENCRYPTED_DRAFT_KEYS) delete out[k];
  return out;
}

/** Draft keys the pending-drafts list shows; the rest only travel through getDraft. */
const DRAFT_SUMMARY_KEYS = ["firstName", "lastName", "role"] as const;

/**
 * Pending drafts as summaries (B22 security fixes): name and role only. Never opens envelopes
 * nor returns sensitive keys (not even legacy plaintext); resuming one goes through getDraft.
 */
export async function listDrafts(ctx: PeopleContext): Promise<{ drafts: DraftRow[] }> {
  const rows = await fetchAllPages<Raw>(
    (from, to) =>
      ctx.db.rpc("list_employee_drafts", { p_org: ctx.orgId }).range(from, to) as PromiseLike<{
        data: Raw[] | null;
        error: unknown;
      }>,
  );
  const drafts = rows.map((r) => {
    const stored = (r.payload ?? {}) as DraftPayload;
    const payload: DraftPayload = {};
    for (const k of DRAFT_SUMMARY_KEYS) {
      if (typeof stored[k] === "string") payload[k] = stored[k];
    }
    return {
      id: String(r.id),
      payload,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  });
  return { drafts };
}

/**
 * One whole draft, to resume it in the wizard. `payload` is not readable through the table: the
 * RPC checks access, scopes to the org and strips the sensitive keys for callers without
 * records:edit (sanitizeDraft below is a second pass). Envelopes are opened only for records
 * editors and each opening writes `employee_draft.viewed` (field names only) before returning.
 */
export async function getDraft(ctx: PeopleContext, id: string): Promise<DraftRow> {
  const canSeeSensitive = meets(ctx.access, ["records"], "edit");
  const { data: r, error } = await (ctx.db
    .rpc("list_employee_drafts", { p_org: ctx.orgId })
    .eq("id", id)
    .maybeSingle() as PromiseLike<{ data: Raw | null; error: unknown }>);
  if (error) failDb(error as Parameters<typeof failDb>[0], "list_employee_drafts");
  if (!r) throw new PeopleError("not_found");
  let payload = sanitizeDraft((r.payload ?? {}) as DraftPayload, canSeeSensitive);
  if (draftHasEnvelopes(payload)) {
    try {
      const ring = await orgKeyring(ctx);
      payload = await openDraft(ctx.orgId, id, payload, reloadingLookup(ctx, ring));
    } catch (error) {
      if (!isEncryptionUnavailable(error)) throw error;
      payload = withoutEncryptedDraftKeys(payload);
    }
  }
  const fields = ENCRYPTED_DRAFT_KEYS.filter((k) => emptyToNull(payload[k]) !== null);
  if (canSeeSensitive && fields.length > 0) {
    await auditDataRead({
      organizationId: ctx.orgId,
      actorUserId: ctx.userId,
      action: "employee_draft.viewed",
      targetType: "employee_draft",
      targetId: id,
      metadata: { fields },
    });
  }
  return {
    id: String(r.id),
    payload,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  };
}

export async function saveDraft(
  ctx: PeopleContext,
  input: { id?: string; payload: Record<string, unknown> },
): Promise<{ id: string }> {
  const canSeeSensitive = meets(ctx.access, ["records"], "edit");
  let payload = sanitizeDraft(input.payload as DraftPayload, canSeeSensitive);
  if (canSeeSensitive && draftHasSensitive(payload)) {
    // Sensitive draft keys are stored as envelopes; without keys the rest of the draft is saved.
    try {
      const ring = await orgKeyring(ctx, true);
      if (!ring) throw new EncryptionUnavailableError();
      payload = await sealDraft(ring, payload);
    } catch (error) {
      if (!isEncryptionUnavailable(error)) throw error;
      payload = withoutEncryptedDraftKeys(payload);
    }
  } else {
    payload = withoutEmptyEncryptedKeys(payload);
  }
  if (canSeeSensitive && input.id && (await encryptionStatus()) === "missing") {
    // Without keys listDrafts hid the stored envelopes; the RPC replaces the whole payload for
    // records editors, so keep them instead of silently deleting them.
    const stored = await createAdminClient()
      .from("employee_drafts")
      .select("payload")
      .eq("organization_id", ctx.orgId)
      .eq("id", input.id)
      .maybeSingle<{ payload: DraftPayload }>();
    if (stored.error) failDb(stored.error, "employee_drafts");
    for (const k of ENCRYPTED_DRAFT_KEYS) {
      const value = stored.data?.payload?.[k];
      if (isEnvelope(value)) payload = { ...payload, [k]: value };
    }
  }
  const { data, error } = await ctx.db.rpc("save_employee_draft", {
    p_org: ctx.orgId,
    p_id: input.id ?? null,
    p_payload: payload,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "save_employee_draft");
  return { id: String(data) };
}

export async function deleteDraft(ctx: PeopleContext, id: string): Promise<Ok> {
  const { error } = await ctx.db.rpc("delete_employee_draft", {
    p_org: ctx.orgId,
    p_id: id,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "delete_employee_draft");
  return OK;
}

// ---------------------------------------------------------------------------
// Checklists
// ---------------------------------------------------------------------------

export async function getChecklist(
  ctx: PeopleContext,
  employeeId: string,
  kind: ChecklistKind,
): Promise<{ state: ChecklistState | null; version: number }> {
  const { data, error } = await ctx.db
    .from("employee_checklists")
    .select("state, version")
    .eq("organization_id", ctx.orgId)
    .eq("employee_id", employeeId)
    .eq("kind", kind)
    .maybeSingle<{ state: ChecklistState; version: number }>();
  if (error) failDb(error, "checklist");
  return data ? { state: data.state, version: data.version } : { state: null, version: 0 };
}

export async function listChecklists(
  ctx: PeopleContext,
  kind: ChecklistKind,
): Promise<{ items: ChecklistRow[] }> {
  const rows = await fetchAllPages<Raw>((from, to) =>
    ctx.db
      .from("employee_checklists")
      .select("employee_id, state, version")
      .eq("organization_id", ctx.orgId)
      .eq("kind", kind)
      .order("employee_id")
      .range(from, to)
      .returns<Raw[]>(),
  );
  return {
    items: rows.map((r) => ({
      employeeId: String(r.employee_id),
      state: r.state as ChecklistState,
      version: Number(r.version),
    })),
  };
}

export async function saveChecklist(
  ctx: PeopleContext,
  input: z.output<typeof saveChecklistInput>,
): Promise<{ version: number }> {
  const { data, error } = await ctx.db.rpc("save_employee_checklist", {
    p_org: ctx.orgId,
    p_employee: input.employeeId,
    p_kind: input.kind,
    p_state: input.state,
    p_expected_version: input.expectedVersion,
  });
  if (error) failDb(error, "save_employee_checklist");
  return { version: Number(data) };
}

// ---------------------------------------------------------------------------
// Checklist templates (PL-07)
// ---------------------------------------------------------------------------

export type ChecklistTemplateView = {
  /** The company template, or the built-in default in the company language. */
  template: ChecklistTemplate;
  /** Version to send back on save / reset (0 = never saved; a reset keeps counting). */
  version: number;
  custom: boolean;
  locale: TemplateLocale;
};

export async function getChecklistTemplate(
  ctx: PeopleContext,
  kind: ChecklistKind,
): Promise<ChecklistTemplateView> {
  const [row, org] = await Promise.all([
    ctx.db
      .from("checklist_templates")
      .select("template, version")
      .eq("organization_id", ctx.orgId)
      .eq("kind", kind)
      .maybeSingle<{ template: unknown; version: number }>(),
    ctx.db
      .from("organizations")
      .select("default_locale")
      .eq("id", ctx.orgId)
      .maybeSingle<{ default_locale: string | null }>(),
  ]);
  if (row.error) failDb(row.error, "checklist_templates");
  if (org.error) failDb(org.error, "organizations");
  const locale = templateLocale(org.data?.default_locale);
  return {
    template: effectiveTemplate(kind, row.data?.template, locale),
    version: row.data ? Number(row.data.version) : 0,
    // After a reset the row stays (template null, next version): the default is in use.
    custom: row.data?.template != null,
    locale,
  };
}

export async function saveChecklistTemplate(
  ctx: PeopleContext,
  input: z.output<typeof saveChecklistTemplateInput>,
): Promise<{ version: number }> {
  const { data, error } = await ctx.db.rpc("save_checklist_template", {
    p_org: ctx.orgId,
    p_kind: input.kind,
    p_template: input.template,
    p_expected_version: input.expectedVersion,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "save_checklist_template");
  return { version: Number(data) };
}

export async function resetChecklistTemplate(
  ctx: PeopleContext,
  input: z.output<typeof resetChecklistTemplateInput>,
): Promise<{ version: number }> {
  const { data, error } = await ctx.db.rpc("reset_checklist_template", {
    p_org: ctx.orgId,
    p_kind: input.kind,
    p_expected_version: input.expectedVersion,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "reset_checklist_template");
  return { version: Number(data) };
}

// ---------------------------------------------------------------------------
// Preboarding
// ---------------------------------------------------------------------------

/** Outcome of a "send by mail" request (B4 T4). Only `queued` means a mail was enqueued. */
export type PreboardingMailOutcome =
  | "queued"
  | "not_requested"
  | "no_personal_email"
  | "rate_limited"
  | "link_invalid"
  | "unavailable";

export type PreboardingLinkResult = {
  url: string;
  expiresAt: string;
  collectSensitive: boolean;
  mail: PreboardingMailOutcome;
  /** Outbox row to hand to `sendSoon`; null unless `mail === "queued"`. */
  outboxId: string | null;
};

export type PreboardingLinkStatus = {
  /** The live link, rebuilt from its nonce; null when there is none or it cannot be rebuilt. */
  link: { url: string; expiresAt: string; collectSensitive: boolean } | null;
  /** A live link exists but predates derived links (or the secret changed): copy needs a new one. */
  liveButNotReusable: boolean;
  hasPersonalEmail: boolean;
  /** Mail sending is possible at all (LINK_SIGNING_SECRET configured). */
  mailAvailable: boolean;
};

/**
 * LINK_SIGNING_SECRET, or null when it is missing or too short. Without it links fall back to
 * the B3 random token (copy only, no mail): issuing a link keeps working in an environment
 * where the secret was not loaded yet.
 */
function linkSecretOrNull(): string | null {
  try {
    return serverEnv.linkSigningSecret;
  } catch {
    console.error("people: preboarding link_secret_unavailable");
    return null;
  }
}

const preboardingUrl = (token: string) =>
  new URL(`/preboarding/${encodeURIComponent(token)}`, appUrl()).toString();

/** P0001 messages of the B4 preboarding RPCs that the screen explains (not generic errors). */
export function preboardingMailError(
  error: { code?: string; message?: string } | null,
): "no_personal_email" | "rate_limited" | "link_invalid" | null {
  if (error?.code !== "P0001") return null;
  const text = error.message ?? "";
  if (/\bno_personal_email\b/.test(text)) return "no_personal_email";
  if (/\brate_limited\b/.test(text)) return "rate_limited";
  if (/\blink_invalid\b/.test(text)) return "link_invalid";
  return null;
}

async function hasPersonalEmail(ctx: PeopleContext, employeeId: string): Promise<boolean> {
  const { data, error } = await ctx.db
    .from("employee_personal")
    .select("personal_email")
    .eq("organization_id", ctx.orgId)
    .eq("employee_id", employeeId)
    .maybeSingle();
  if (error) failDb(error, "employee_personal");
  const value = (data as { personal_email?: unknown } | null)?.personal_email;
  return typeof value === "string" && value.length > 0;
}

type LiveLinkRow = {
  id: string;
  token_hash: string;
  token_nonce: string | null;
  expires_at: string;
  collect_sensitive: boolean;
};

async function liveLink(ctx: PeopleContext, employeeId: string): Promise<LiveLinkRow | null> {
  const { data, error } = await ctx.db
    .from("preboarding_links")
    .select("id, token_hash, token_nonce, expires_at, collect_sensitive")
    .eq("organization_id", ctx.orgId)
    .eq("employee_id", employeeId)
    .is("revoked_at", null)
    .is("completed_at", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) failDb(error, "preboarding_links");
  return (data as LiveLinkRow | null) ?? null;
}

/** Rebuilds the URL of a live link from its nonce; null if it cannot (old link, rotated secret). */
export async function rebuildPreboardingUrl(
  row: Pick<LiveLinkRow, "token_hash" | "token_nonce">,
  secret: string | null,
): Promise<string | null> {
  if (!secret || !isLinkNonce(row.token_nonce)) return null;
  const token = await deriveLinkToken(secret, "preboarding", row.token_nonce);
  if ((await hashLinkToken(token)) !== row.token_hash) return null;
  return preboardingUrl(token);
}

/**
 * A link that collects sensitive data (document, CUIL, emergency contacts) is only handed out
 * again to someone who could have issued it (records:edit), so copying never widens access.
 */
export function mayCopyLiveLink(
  row: Pick<LiveLinkRow, "collect_sensitive">,
  access: Pick<PeopleContext["access"], "records">,
): boolean {
  return !row.collect_sensitive || access.records === "edit";
}

/** What the "preboarding link" dialog shows: the live link (to copy again) and mail options. */
export async function preboardingLinkStatus(
  ctx: PeopleContext,
  employeeId: string,
): Promise<PreboardingLinkStatus> {
  const secret = linkSecretOrNull();
  const [row, personal] = await Promise.all([
    liveLink(ctx, employeeId),
    hasPersonalEmail(ctx, employeeId),
  ]);
  const url =
    row && mayCopyLiveLink(row, ctx.access) ? await rebuildPreboardingUrl(row, secret) : null;
  return {
    link:
      row && url
        ? { url, expiresAt: row.expires_at, collectSensitive: row.collect_sensitive }
        : null,
    liveButNotReusable: row !== null && url === null,
    hasPersonalEmail: personal,
    mailAvailable: secret !== null,
  };
}

/**
 * Issues a new link (as in B3, only links beyond the 5 most recent live ones are revoked). `collectSensitive` decides
 * whether the new hire may fill document type/number, CUIL and emergency contacts (B3 design
 * 3.2, 5.4). Default: the issuer has records:edit. Asking for it without records:edit is
 * forbidden (the RPC checks it again). With `send`, the mail to the personal address is
 * enqueued in the same transaction; without a personal address the link is still issued and
 * the outcome says why nothing was sent.
 */
export async function issuePreboardingLink(
  ctx: PeopleContext,
  employeeId: string,
  collectSensitive?: boolean,
  send = false,
): Promise<PreboardingLinkResult> {
  const canSensitive = ctx.access.records === "edit";
  if (collectSensitive === true && !canSensitive) throw new PeopleError("forbidden");
  let collect = collectSensitive ?? canSensitive;
  if (collect && (await encryptionStatus()) === "missing") {
    // B10: without the master key the new hire could not submit sensitive data. The link is
    // issued without it (the result says so) instead of breaking the hire flow.
    console.error("people: encryption_unavailable (preboarding link without sensitive data)");
    collect = false;
  }
  const expiresAt = new Date(Date.now() + PREBOARDING_TTL_DAYS * 86_400_000).toISOString();
  const secret = linkSecretOrNull();

  if (!secret) {
    // B3 fallback: random token, nothing stored to rebuild it, no mail.
    const token = generateInviteToken();
    const { error } = await ctx.db.rpc("issue_preboarding_link", {
      p_org: ctx.orgId,
      p_employee: employeeId,
      p_token_hash: await hashInviteToken(token),
      p_expires_at: expiresAt,
      p_ip: ctx.ip,
      p_collect_sensitive: collect,
    });
    if (error) failDb(error, "issue_preboarding_link");
    return {
      url: preboardingUrl(token),
      expiresAt,
      collectSensitive: collect,
      mail: send ? "unavailable" : "not_requested",
      outboxId: null,
    };
  }

  // Checked first so a missing address never rolls back the whole issue (the RPC raises).
  const wantsMail = send && (await hasPersonalEmail(ctx, employeeId));
  const link = await newDerivedLink("preboarding", secret);
  const { data, error } = await ctx.db.rpc("issue_preboarding_link_derived", {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_token_hash: link.tokenHash,
    p_token_nonce: link.nonce,
    p_expires_at: expiresAt,
    p_send: wantsMail,
    p_ip: ctx.ip,
    p_collect_sensitive: collect,
  });
  if (error) failDb(error, "issue_preboarding_link_derived");
  const result = (data ?? {}) as { outboxId?: unknown };
  const outboxId = typeof result.outboxId === "string" ? result.outboxId : null;
  await sendSoon(outboxId);
  return {
    url: preboardingUrl(link.token),
    expiresAt,
    collectSensitive: collect,
    mail: !send ? "not_requested" : outboxId ? "queued" : "no_personal_email",
    outboxId,
  };
}

/** Mails the live link again (rate limit 3 per link per day, in the RPC). */
export async function sendPreboardingLink(
  ctx: PeopleContext,
  employeeId: string,
): Promise<{ mail: PreboardingMailOutcome; outboxId: string | null }> {
  if (!linkSecretOrNull()) return { mail: "unavailable", outboxId: null };
  const row = await liveLink(ctx, employeeId);
  if (!row || !isLinkNonce(row.token_nonce)) return { mail: "link_invalid", outboxId: null };
  const { data, error } = await ctx.db.rpc("send_preboarding_link", {
    p_org: ctx.orgId,
    p_link: row.id,
    p_ip: ctx.ip,
  });
  const known = preboardingMailError(error);
  if (known) return { mail: known, outboxId: null };
  if (error) failDb(error, "send_preboarding_link");
  const outboxId = typeof data === "string" ? data : null;
  await sendSoon(outboxId);
  return { mail: "queued", outboxId };
}

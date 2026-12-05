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
  type hireInput,
  type payrollPageInput,
  type personalPatch,
  type saveChecklistInput,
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
  EmployeeStage,
  Json,
  ModuleAccess,
  OrgCatalog,
  RosterRow,
} from "@/lib/people/types";
import { orgToday } from "@/lib/org-today";
import { writeAudit } from "../auth/audit";
import { appUrl } from "../invitations/service";
import { generateInviteToken, hashInviteToken } from "../invitations/tokens";
import { PeopleError, failDb, meets, type PeopleContext } from "./context";
import {
  ROSTER_COLUMNS,
  fetchAllPages,
  fetchAllRoster,
  toEvent,
  toPersonal,
  toRosterRow,
  toSensitive,
} from "./roster";

type Raw = Record<string, unknown>;
type Ok = { ok: true };
const OK: Ok = { ok: true };

export const PREBOARDING_TTL_DAYS = 14;
const EXPORT_CAP = 10_000;
const EVENTS_LIMIT = 200;

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

export async function listRoster(ctx: PeopleContext) {
  return { rows: await fetchAllRoster(ctx.db, ctx.orgId), timezone: ctx.timezone };
}

export function getMyAccess(ctx: PeopleContext): { access: ModuleAccess } {
  return { access: ctx.access };
}

type PayrollQuery = z.output<typeof exportPayrollInput>;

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
function payrollFilter(ctx: PeopleContext, input: PayrollQuery, count: boolean) {
  let q = ctx.db
    .from("employee_roster")
    .select(ROSTER_COLUMNS, count ? { count: "exact" } : undefined)
    .eq("organization_id", ctx.orgId);
  switch (input.tab) {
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

async function readSorted(ctx: PeopleContext, input: PayrollQuery, cap: number) {
  const { key, asc } = input.sort;
  const raw = await fetchAllPages<Raw>((from, to) => {
    let q = payrollFilter(ctx, input, false);
    if (!isMemorySort(key)) q = q.order(SORT_COLUMN[key], { ascending: asc });
    return q.order("file_number").range(from, to).returns<Raw[]>();
  }, cap);
  const rows = raw.map(toRosterRow);
  return isMemorySort(key) ? sortInMemory(rows, key, asc, orgToday(ctx.timezone)) : rows;
}

export async function listPayrollPage(
  ctx: PeopleContext,
  input: z.output<typeof payrollPageInput>,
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

export async function exportPayroll(ctx: PeopleContext, input: PayrollQuery) {
  return { rows: (await readSorted(ctx, input, EXPORT_CAP)).slice(0, EXPORT_CAP) };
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
  const canEditSensitive = meets(ctx.access, ["records"], "edit");
  const [emp, personal, sensitive, events] = await Promise.all([
    ctx.db
      .from("employee_roster")
      .select(ROSTER_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .eq("id", employeeId)
      .maybeSingle<Raw>(),
    ctx.db
      .from("employee_personal")
      .select("*")
      .eq("organization_id", ctx.orgId)
      .eq("employee_id", employeeId)
      .maybeSingle<Raw>(),
    canEditSensitive
      ? ctx.db
          .from("employee_sensitive")
          .select("*")
          .eq("organization_id", ctx.orgId)
          .eq("employee_id", employeeId)
          .maybeSingle<Raw>()
      : Promise.resolve({ data: null, error: null }),
    ctx.db
      .from("employment_lifecycle_events")
      .select("*")
      .eq("organization_id", ctx.orgId)
      .eq("employee_id", employeeId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(EVENTS_LIMIT)
      .returns<Raw[]>(),
  ]);
  if (emp.error) failDb(emp.error, "employee");
  if (!emp.data) throw new PeopleError("not_found");
  if (personal.error) failDb(personal.error, "employee_personal");
  if (sensitive.error) failDb(sensitive.error, "employee_sensitive");
  if (events.error) failDb(events.error, "lifecycle events");

  if (sensitive.data) {
    await writeAudit({
      organizationId: ctx.orgId,
      actorUserId: ctx.userId,
      action: "employee_sensitive.viewed",
      targetType: "employee",
      targetId: employeeId,
    });
  }
  return {
    employee: toRosterRow(emp.data),
    personal: personal.data ? toPersonal(personal.data) : null,
    sensitive: sensitive.data ? toSensitive(sensitive.data) : null,
    canEditSensitive,
    events: (events.data ?? []).map(toEvent),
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

export async function hireEmployee(
  ctx: PeopleContext,
  input: z.output<typeof hireInput>,
): Promise<{ id: string; fileNumber: string; stage: EmployeeStage }> {
  if (input.sensitive && !meets(ctx.access, ["records"], "edit")) {
    throw new PeopleError("forbidden");
  }
  if (input.employee.birthDate && input.employee.birthDate > orgToday(ctx.timezone)) {
    throw new PeopleError("invalid");
  }
  const { data, error } = await ctx.db.rpc("hire_employee", {
    p_org: ctx.orgId,
    p_employee: input.employee,
    p_personal: input.personal,
    p_sensitive: input.sensitive ?? null,
    p_start_onboarding: input.startOnboarding,
    p_draft_id: input.draftId ?? null,
    p_ip: ctx.ip,
  });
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
  const { error } = await ctx.db.rpc(rpc, {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_patch: patch,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, rpc);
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

export async function listDrafts(ctx: PeopleContext): Promise<{ drafts: DraftRow[] }> {
  const canSeeSensitive = meets(ctx.access, ["records"], "edit");
  // `payload` is not readable through the table: the RPC strips the sensitive keys itself
  // for callers without records:edit (sanitizeDraft below is a second pass).
  const rows = await fetchAllPages<Raw>(
    (from, to) =>
      ctx.db.rpc("list_employee_drafts", { p_org: ctx.orgId }).range(from, to) as PromiseLike<{
        data: Raw[] | null;
        error: unknown;
      }>,
  );
  return {
    drafts: rows.map((r) => ({
      id: String(r.id),
      payload: sanitizeDraft((r.payload ?? {}) as DraftPayload, canSeeSensitive),
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    })),
  };
}

export async function saveDraft(
  ctx: PeopleContext,
  input: { id?: string; payload: Record<string, unknown> },
): Promise<{ id: string }> {
  const payload = sanitizeDraft(
    input.payload as DraftPayload,
    meets(ctx.access, ["records"], "edit"),
  );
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
// Preboarding
// ---------------------------------------------------------------------------

/**
 * `collectSensitive` decides whether the new hire may fill document type/number, CUIL and
 * emergency contacts (B3 design 3.2, 5.4). Default: the issuer has records:edit. Asking for
 * it without records:edit is forbidden (the RPC checks it again).
 */
export async function issuePreboardingLink(
  ctx: PeopleContext,
  employeeId: string,
  collectSensitive?: boolean,
) {
  const canSensitive = ctx.access.records === "edit";
  if (collectSensitive === true && !canSensitive) throw new PeopleError("forbidden");
  const collect = collectSensitive ?? canSensitive;
  const token = generateInviteToken();
  const expiresAt = new Date(Date.now() + PREBOARDING_TTL_DAYS * 86_400_000).toISOString();
  const { error } = await ctx.db.rpc("issue_preboarding_link", {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_token_hash: await hashInviteToken(token),
    p_expires_at: expiresAt,
    p_ip: ctx.ip,
    p_collect_sensitive: collect,
  });
  if (error) failDb(error, "issue_preboarding_link");
  const url = new URL(`/preboarding/${encodeURIComponent(token)}`, appUrl()).toString();
  return { token, url, expiresAt, collectSensitive: collect };
}

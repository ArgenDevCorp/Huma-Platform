/**
 * Absences (B13 part D). Reads use the user's client (RLS: absences:view), except the
 * minimal-visibility read `absences_in_range` (home, calendar or absences view, type only with
 * absences:view). Writes are security definer RPCs that check the permission again and write
 * audit_log in the same transaction. Notes never leave the module and are never logged.
 */
import type { z } from "zod";
import {
  BALANCES_PAGE_SIZE,
  type absenceInput,
  type absenceTypeInput,
  type adjustmentInput,
  type balancesInput,
  type previewAbsenceInput,
} from "@/lib/absences/schemas";
import type {
  Absence,
  AbsencePreview,
  AbsenceSlot,
  AbsenceType,
  BalancePeriod,
  AbsentPanel,
  AbsentPeriod,
  BalanceAdjustment,
  EmployeeVacationBalance,
  HalfDay,
  VacationBalancesPage,
} from "@/lib/absences/types";
import { absentPeriodRange } from "@/lib/absences/periods";
import {
  countRange,
  personLedger,
  previewAgainstLedger,
  type PersonAbsence,
  type PersonInput,
  type PersonLedger,
} from "@/lib/absences/period-balance";
import { vacationEntitlement } from "@/lib/labor-agreements/entitlement";
import { vacationWarnings } from "@/lib/labor-agreements/rules";
import { findTemplate, LCT_RULES } from "@/lib/labor-agreements/templates";
import { orgToday } from "@/lib/org-today";
import type { RosterRow } from "@/lib/people/types";
import { RECORD_FILE_TYPES } from "@/lib/files/limits";
import { failDb, meets, PeopleError, type PeopleContext } from "../people/context";
import { fetchAllPages, fetchAllRoster } from "../people/roster";
import { failFileDb } from "../files/errors";
import { loadTimeOffContext, type LoadedTimeOff } from "../time-off/context";
import { storeThenCommit } from "../files/service";
import { employeeObjectPath, uploadObject } from "../files/storage";
import { rpcFile, validateUpload } from "../files/upload";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip">;
type Raw = Record<string, unknown>;

const TYPE_COLUMNS =
  "id, key, name, color, paid, counts_against_balance, requires_proof, counts_as_worked, " +
  "sort_order, archived_at, self_service, min_notice_days, min_request_days";
const ABSENCE_COLUMNS =
  "id, employee_id, type_id, start_on, end_on, half_day, notes, proof_file_id, version, " +
  "cancelled_at, created_at, request_id";

const PROOF_TYPES = RECORD_FILE_TYPES.filter((t) => ["pdf", "png", "jpeg", "webp"].includes(t));

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const halfDay = (v: unknown): HalfDay =>
  v === "start" || v === "end" || v === "both" ? v : "none";

async function rpc<T>(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failDb(error, fn);
  return data as T;
}

export function toAbsenceType(r: Raw): AbsenceType {
  return {
    id: String(r.id),
    key: str(r.key),
    name: String(r.name ?? ""),
    color: String(r.color ?? "#94a3b8"),
    paid: r.paid === true,
    countsAgainstBalance: r.counts_against_balance === true,
    requiresProof: r.requires_proof === true,
    countsAsWorked: r.counts_as_worked !== false,
    sortOrder: Number(r.sort_order ?? 100),
    archived: r.archived_at !== null && r.archived_at !== undefined,
    selfService:
      r.self_service === "request" || r.self_service === "notice" ? r.self_service : "hr_only",
    minNoticeDays: Number(r.min_notice_days ?? 0),
    minRequestDays: Number(r.min_request_days ?? 0),
  };
}

export function toAbsenceSlot(r: Raw): AbsenceSlot {
  return {
    id: String(r.absence_id),
    employeeId: String(r.employee_id),
    employeeName: String(r.employee_name ?? ""),
    departmentId: String(r.department_id),
    departmentName: String(r.department_name ?? ""),
    startOn: String(r.start_on),
    endOn: String(r.end_on),
    halfDay: halfDay(r.half_day),
    type: r.type_id
      ? {
          id: String(r.type_id),
          key: str(r.type_key),
          name: String(r.type_name ?? ""),
          color: String(r.type_color ?? "#94a3b8"),
        }
      : null,
  };
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const list = out.get(k);
    if (list) list.push(row);
    else out.set(k, [row]);
  }
  return out;
}

function rosterIndex(rows: RosterRow[]) {
  return new Map(rows.map((r) => [r.id, r]));
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
export async function listAbsenceTypes(ctx: Ctx): Promise<{ types: AbsenceType[] }> {
  const { data, error } = await ctx.db
    .from("absence_types")
    .select(TYPE_COLUMNS)
    .eq("organization_id", ctx.orgId)
    .order("sort_order")
    .order("name")
    .limit(200)
    .returns<Raw[]>();
  if (error) failDb(error, "absence_types");
  return { types: (data ?? []).map(toAbsenceType) };
}

export async function upsertAbsenceType(
  ctx: Ctx,
  id: string | null,
  type: z.output<typeof absenceTypeInput>,
): Promise<{ id: string }> {
  const out = await rpc<string>(ctx, "upsert_absence_type", {
    p_org: ctx.orgId,
    p_id: id,
    p_type: { ...type, color: type.color.toLowerCase() },
    p_ip: ctx.ip,
  });
  return { id: String(out) };
}

export async function archiveAbsenceType(ctx: Ctx, id: string, archived: boolean) {
  await rpc(ctx, "archive_absence_type", {
    p_org: ctx.orgId,
    p_id: id,
    p_archived: archived,
    p_ip: ctx.ip,
  });
  return { ok: true as const };
}

// ---------------------------------------------------------------------------
// Absences
// ---------------------------------------------------------------------------
export async function listAbsences(
  ctx: Ctx,
  input: { from: string; to: string; employeeId?: string },
): Promise<{ absences: Absence[] }> {
  const [raw, roster] = await Promise.all([
    fetchAllPages<Raw>((from, to) => {
      let q = ctx.db
        .from("absences")
        .select(ABSENCE_COLUMNS)
        .eq("organization_id", ctx.orgId)
        .lte("start_on", input.to)
        .gte("end_on", input.from);
      if (input.employeeId) q = q.eq("employee_id", input.employeeId);
      return q.order("start_on").order("id").range(from, to).returns<Raw[]>();
    }),
    fetchAllRoster(ctx.db, ctx.orgId),
  ]);
  const people = rosterIndex(roster);
  return {
    absences: raw.map((r) => {
      const person = people.get(String(r.employee_id));
      return {
        id: String(r.id),
        employeeId: String(r.employee_id),
        employeeName: person?.fullName ?? "",
        departmentId: person?.departmentId ?? null,
        departmentName: person?.departmentName ?? null,
        typeId: String(r.type_id),
        startOn: String(r.start_on),
        endOn: String(r.end_on),
        halfDay: halfDay(r.half_day),
        notes: str(r.notes),
        proofFileId: str(r.proof_file_id),
        requestId: str(r.request_id),
        version: Number(r.version ?? 1),
        cancelled: r.cancelled_at !== null && r.cancelled_at !== undefined,
        createdAt: String(r.created_at),
      };
    }),
  };
}

function absencePayload(a: z.output<typeof absenceInput>) {
  return {
    employeeId: a.employeeId,
    typeId: a.typeId,
    startOn: a.startOn,
    endOn: a.endOn,
    halfDay: a.halfDay,
    notes: a.notes ?? "",
  };
}

export async function createAbsence(ctx: Ctx, absence: z.output<typeof absenceInput>) {
  const id = await rpc<string>(ctx, "create_absence", {
    p_org: ctx.orgId,
    p_absence: absencePayload(absence),
    p_ip: ctx.ip,
  });
  return { id: String(id) };
}

export async function updateAbsence(
  ctx: Ctx,
  id: string,
  version: number,
  absence: z.output<typeof absenceInput>,
) {
  const next = await rpc<number>(ctx, "update_absence", {
    p_org: ctx.orgId,
    p_id: id,
    p_absence: absencePayload(absence),
    p_version: version,
    p_ip: ctx.ip,
  });
  return { version: Number(next) };
}

export async function cancelAbsence(ctx: Ctx, id: string) {
  await rpc(ctx, "cancel_absence", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true as const };
}

/**
 * Proof upload through the B3 layer: validated, stored under the employee's area, then the RPC
 * registers it as a record file (source `absence`). The absence's employee comes from the
 * database (the caller cannot pick another employee's folder): read with the RPC's own check.
 */
export async function attachAbsenceProof(
  ctx: Ctx,
  input: { absenceId: string; employeeId: string; name: string; file: File },
): Promise<{ employeeFileId: string }> {
  const upload = await validateUpload(input.file, PROOF_TYPES);
  const path = employeeObjectPath(ctx.orgId, input.employeeId, upload.id);
  const id = await storeThenCommit(
    upload,
    path,
    (p, u) => uploadObject(p, u.bytes, u.mime),
    async () => {
      const { data, error } = await ctx.db.rpc("attach_absence_proof", {
        p_org: ctx.orgId,
        p_id: input.absenceId,
        p_file: rpcFile(upload),
        p_name: input.name,
        p_ip: ctx.ip,
      });
      // A wrong employee id makes the stored object path differ from the one the RPC expects
      // (object_mismatch), so the upload is compensated and nothing is registered.
      if (error) failFileDb(error, "attach_absence_proof");
      return String(data);
    },
  );
  return { employeeFileId: id };
}

// ---------------------------------------------------------------------------
// Vacation balances (B17 T7): ledger by period with the agreement and the days off
// ---------------------------------------------------------------------------
function toAdjustment(r: Raw): BalanceAdjustment {
  const kind = r.kind === "carryover" || r.kind === "opening" ? r.kind : "correction";
  return {
    id: String(r.id),
    employeeId: String(r.employee_id),
    year: Number(r.year),
    days: Number(r.days),
    reason: String(r.reason ?? ""),
    kind,
    createdAt: String(r.created_at),
  };
}

/** Absences of the ledger range (from Jan 1 of the start year, future ones included). */
async function ledgerAbsences(ctx: Ctx, employeeIds: readonly string[], from: string) {
  if (employeeIds.length === 0) return [];
  return fetchAllPages<Raw>((f, t) =>
    ctx.db
      .from("absences")
      .select("id, employee_id, type_id, start_on, end_on, half_day")
      .eq("organization_id", ctx.orgId)
      .is("cancelled_at", null)
      .gte("end_on", from)
      .in("employee_id", [...employeeIds])
      .order("id")
      .range(f, t)
      .returns<Raw[]>(),
  );
}

async function ledgerAdjustments(
  ctx: Ctx,
  employeeIds: readonly string[],
  fromYear: number,
): Promise<BalanceAdjustment[]> {
  if (employeeIds.length === 0) return [];
  const rows = await fetchAllPages<Raw>((f, t) =>
    ctx.db
      .from("absence_balance_adjustments")
      .select("id, employee_id, year, days, reason, kind, created_at")
      .eq("organization_id", ctx.orgId)
      .gte("year", fromYear)
      .in("employee_id", [...employeeIds])
      .order("created_at")
      .order("id")
      .range(f, t)
      .returns<Raw[]>(),
  );
  return rows.map(toAdjustment);
}

/** Absences that matter to the ledger: types that count against the balance or not as worked. */
export function personAbsences(
  rows: readonly Raw[],
  types: readonly AbsenceType[],
): PersonAbsence[] {
  const byId = new Map(types.map((t) => [t.id, t]));
  const out: PersonAbsence[] = [];
  for (const r of rows) {
    const type = byId.get(String(r.type_id));
    if (!type) continue;
    if (!type.countsAgainstBalance && type.countsAsWorked) continue;
    out.push({
      id: String(r.id),
      startOn: String(r.start_on),
      endOn: String(r.end_on),
      halfDay: halfDay(r.half_day),
      countsAgainstBalance: type.countsAgainstBalance,
      countsAsWorked: type.countsAsWorked,
    });
  }
  return out;
}

function personInput(tctx: LoadedTimeOff, id: string): PersonInput | null {
  const emp = tctx.employee(id);
  if (!emp) return null;
  const off = tctx.daysOffFor(id);
  return {
    hireDate: emp.hireDate,
    exitDate: emp.exitDate,
    agreementOn: (on) => tctx.agreementFor(id, on).agreement,
    daysOff: off.set,
    missingCatalog: (from, to) => tctx.missingCatalog(id, from, to),
  };
}

function toPeriods(ledger: PersonLedger): BalancePeriod[] {
  return ledger.periods.map((p) => {
    const m = ledger.meta.find((x) => x.year === p.year);
    const key = m?.agreement?.templateKey ?? null;
    return {
      ...p,
      agreementName: m?.agreement?.name ?? null,
      agreementNeedsReview: key ? (findTemplate(key)?.needsReview ?? false) : false,
      seniorityYears: m?.seniorityYears ?? 0,
      holidaysMissing: m?.holidaysMissing ?? false,
    };
  });
}

async function ledgerStartYear(ctx: Ctx): Promise<number> {
  const { data, error } = await ctx.db
    .from("org_time_off_settings")
    .select("ledger_start_year")
    .eq("organization_id", ctx.orgId)
    .maybeSingle<Raw>();
  if (error) failDb(error, "org_time_off_settings");
  return Number(data?.ledger_start_year ?? 2026);
}

/**
 * Balances of one period, 50 people per page (Workers Free subrequest budget). The ledger runs
 * from `ledger_start_year` to `year + 1` without skipping periods (decision 19); absences are
 * read from January 1 of the start year, including types that do not count as worked.
 */
export async function getVacationBalances(
  ctx: PeopleContext,
  input: z.output<typeof balancesInput>,
): Promise<VacationBalancesPage> {
  const today = orgToday(ctx.timezone);
  const yearStart = `${input.year}-01-01`;
  const yearEnd = `${input.year}-12-31`;
  const [roster, types, ledgerStart] = await Promise.all([
    fetchAllRoster(ctx.db, ctx.orgId),
    listAbsenceTypes(ctx).then((r) => r.types),
    ledgerStartYear(ctx),
  ]);
  const toYear = Math.max(input.year + 1, ledgerStart);
  const search = input.search?.toLowerCase();
  const people = roster
    .filter(
      (p) =>
        (!input.employeeId || p.id === input.employeeId) &&
        (!input.departmentId || p.departmentId === input.departmentId) &&
        (!search || p.fullName.toLowerCase().includes(search)) &&
        p.hireDate <= yearEnd &&
        (!p.exitDate || p.exitDate >= yearStart),
    )
    .sort((a, b) => a.fullName.localeCompare(b.fullName));
  const pageSize = BALANCES_PAGE_SIZE;
  const slice = people.slice(input.page * pageSize, (input.page + 1) * pageSize);
  const ids = slice.map((p) => p.id);
  const from = `${ledgerStart}-01-01`;
  const [tctx, absences, adjustments] = await Promise.all([
    ids.length
      ? loadTimeOffContext(ctx, { employeeIds: ids, roster, from, to: `${toYear + 1}-12-31` })
      : null,
    ledgerAbsences(ctx, ids, from),
    ledgerAdjustments(ctx, ids, ledgerStart),
  ]);
  const absencesBy = groupBy(absences, (a) => String(a.employee_id));
  const adjustmentsBy = groupBy(adjustments, (a) => a.employeeId);
  const balances: EmployeeVacationBalance[] = [];
  for (const p of slice) {
    const person = tctx ? personInput(tctx, p.id) : null;
    if (!person) continue;
    const ledger = personLedger({
      person,
      absences: personAbsences(absencesBy.get(p.id) ?? [], types),
      adjustments: (adjustmentsBy.get(p.id) ?? []).map((a) => ({
        year: a.year,
        days: a.days,
        kind: a.kind,
      })),
      ledgerStart,
      toYear,
      today,
    });
    const periods = toPeriods(ledger);
    balances.push({
      employeeId: p.id,
      employeeName: p.fullName,
      departmentName: p.departmentName,
      hireDate: p.hireDate,
      contractType: p.contractType,
      contractWarning: p.contractType === "contractor" || p.contractType === "internship",
      period: periods.find((x) => x.year === input.year) ?? null,
      periods,
    });
  }
  return {
    year: input.year,
    ledgerStartYear: ledgerStart,
    ledgerSpan: toYear - ledgerStart + 1,
    balances,
    adjustments,
    total: people.length,
    page: input.page,
    pageSize,
  };
}

/**
 * Server-side preview of an absence (decision 20). Day counts, days off and calendar warnings
 * for any writer; the balance and the days it takes only with absences:view (RLS hides types
 * and absences otherwise).
 */
export async function previewAbsenceDays(
  ctx: PeopleContext,
  input: z.output<typeof previewAbsenceInput>,
): Promise<AbsencePreview> {
  const canSeeBalance = meets(ctx.access, ["absences"], "view");
  if (!canSeeBalance && !meets(ctx.access, ["absences", "records", "payroll"], "edit")) {
    throw new PeopleError("forbidden");
  }
  const today = orgToday(ctx.timezone);
  const ledgerStart = await ledgerStartYear(ctx);
  const startYear = Number(input.startOn.slice(0, 4));
  const endYear = Number(input.endOn.slice(0, 4));
  const from = `${Math.min(ledgerStart, startYear)}-01-01`;
  const to = `${Math.max(endYear, ledgerStart) + 1}-12-31`;
  const [tctx, types, absences, adjustments] = await Promise.all([
    loadTimeOffContext(ctx, { employeeIds: [input.employeeId], from, to }),
    canSeeBalance ? listAbsenceTypes(ctx).then((r) => r.types) : Promise.resolve([]),
    canSeeBalance
      ? ledgerAbsences(ctx, [input.employeeId], `${ledgerStart}-01-01`)
      : Promise.resolve([]),
    canSeeBalance
      ? ledgerAdjustments(ctx, [input.employeeId], ledgerStart)
      : Promise.resolve([] as BalanceAdjustment[]),
  ]);
  const person = personInput(tctx, input.employeeId);
  if (!person) throw new PeopleError("not_found");
  const agreement = person.agreementOn(input.startOn);
  const rules = agreement?.rules ?? LCT_RULES;
  const off = tctx.daysOffFor(input.employeeId);
  const counted = countRange({
    request: input,
    daysOff: off.set,
    names: off.byDate,
    weekdays: rules.businessWeekdays,
  });
  const type = input.typeId ? types.find((t) => t.id === input.typeId) : undefined;
  // Without absences:view the type is unknown: calendar warnings are still useful.
  const isVacation = canSeeBalance ? type?.countsAgainstBalance === true : true;
  const warnings: string[] = isVacation
    ? vacationWarnings({ rules, request: input, today, daysOff: off.set })
    : [];
  const ent = vacationEntitlement({
    rules,
    seniorityStart: person.hireDate,
    exitDate: person.exitDate,
    year: startYear,
  });
  // The preview always shows business days, so a missing catalog year always warns (decision 2).
  if (tctx.missingCatalog(input.employeeId, input.startOn, input.endOn).length > 0) {
    warnings.push("holidays_missing");
  }
  let deducted: AbsencePreview["deducted"] = null;
  let balance: AbsencePreview["balance"] = null;
  if (canSeeBalance && type?.countsAgainstBalance) {
    const p = previewAgainstLedger({
      person,
      absences: personAbsences(absences, types),
      adjustments: adjustments.map((a) => ({ year: a.year, days: a.days, kind: a.kind })),
      ledgerStart,
      today,
      request: input,
      excludeAbsenceId: input.absenceId ?? null,
    });
    deducted = p.imputations;
    balance = p.balance;
    if (p.advance) warnings.push("advance");
    if (p.exceeds) warnings.push("exceeds_balance");
  }
  return {
    calendarDays: counted.calendarDays,
    businessDays: counted.businessDays,
    unit: ent.unit,
    holidays: counted.holidays,
    warnings,
    deducted,
    balance,
  };
}

export async function addBalanceAdjustment(ctx: Ctx, input: z.output<typeof adjustmentInput>) {
  const id = await rpc<string>(ctx, "add_absence_balance_adjustment", {
    p_org: ctx.orgId,
    p_employee: input.employeeId,
    p_year: input.year,
    p_days: input.days,
    p_reason: input.reason,
    p_kind: input.kind,
    p_ip: ctx.ip,
  });
  return { id: String(id) };
}

// ---------------------------------------------------------------------------
// Calendar source and Inicio panel (minimal visibility)
// ---------------------------------------------------------------------------
export async function absencesInRange(
  ctx: Ctx,
  input: { from: string; to: string; departmentId?: string },
): Promise<AbsenceSlot[]> {
  const raw = await rpc<Raw[]>(ctx, "absences_in_range", {
    p_org: ctx.orgId,
    p_from: input.from,
    p_to: input.to,
    p_department: input.departmentId ?? null,
  });
  return (raw ?? []).map(toAbsenceSlot);
}

/** Calendar source: the visible month range, capped like the RPC (400 days). */
export async function listCalendarAbsences(
  ctx: PeopleContext,
  input: { from: string; to: string },
) {
  return {
    typed: meets(ctx.access, ["absences"], "view"),
    absences: await absencesInRange(ctx, input),
  };
}

/**
 * Inicio panel: needs home:view AND (absences:view or calendar:view) (decision 25). The range
 * comes from the organization's today, never from the client.
 */
export async function getAbsentPanel(
  ctx: PeopleContext,
  input: { period: AbsentPeriod; departmentId?: string },
): Promise<AbsentPanel> {
  if (!meets(ctx.access, ["absences", "calendar"], "view")) throw new PeopleError("forbidden");
  const { from, to } = absentPeriodRange(input.period, orgToday(ctx.timezone));
  const items = await absencesInRange(ctx, { from, to, departmentId: input.departmentId });
  return { period: input.period, from, to, typed: meets(ctx.access, ["absences"], "view"), items };
}

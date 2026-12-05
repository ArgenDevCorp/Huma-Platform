/**
 * Absences (B13 part D). Reads use the user's client (RLS: absences:view), except the
 * minimal-visibility read `absences_in_range` (home, calendar or absences view, type only with
 * absences:view). Writes are security definer RPCs that check the permission again and write
 * audit_log in the same transaction. Notes never leave the module and are never logged.
 */
import type { z } from "zod";
import type { absenceInput, absenceTypeInput, adjustmentInput } from "@/lib/absences/schemas";
import type {
  Absence,
  AbsenceSlot,
  AbsenceType,
  AbsentPanel,
  AbsentPeriod,
  BalanceAdjustment,
  EmployeeVacationBalance,
  HalfDay,
} from "@/lib/absences/types";
import { absentPeriodRange } from "@/lib/absences/periods";
import { vacationBalance } from "@/lib/absences/vacation-balance";
import { orgToday } from "@/lib/org-today";
import type { RosterRow } from "@/lib/people/types";
import { RECORD_FILE_TYPES } from "@/lib/files/limits";
import { failDb, meets, PeopleError, type PeopleContext } from "../people/context";
import { fetchAllPages, fetchAllRoster } from "../people/roster";
import { failFileDb } from "../files/errors";
import { storeThenCommit } from "../files/service";
import { employeeObjectPath, uploadObject } from "../files/storage";
import { rpcFile, validateUpload } from "../files/upload";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip">;
type Raw = Record<string, unknown>;

const TYPE_COLUMNS =
  "id, key, name, color, paid, counts_against_balance, requires_proof, sort_order, archived_at";
const ABSENCE_COLUMNS =
  "id, employee_id, type_id, start_on, end_on, half_day, notes, proof_file_id, version, " +
  "cancelled_at, created_at";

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
    sortOrder: Number(r.sort_order ?? 100),
    archived: r.archived_at !== null && r.archived_at !== undefined,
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
// Vacation balances
// ---------------------------------------------------------------------------
export async function getVacationBalances(
  ctx: Ctx,
  input: { year: number; employeeId?: string },
): Promise<{ balances: EmployeeVacationBalance[]; adjustments: BalanceAdjustment[] }> {
  const yearStart = `${input.year}-01-01`;
  const yearEnd = `${input.year}-12-31`;
  const [roster, types, absences, adjustments] = await Promise.all([
    fetchAllRoster(ctx.db, ctx.orgId),
    listAbsenceTypes(ctx).then((r) => r.types),
    fetchAllPages<Raw>((from, to) => {
      let q = ctx.db
        .from("absences")
        .select("employee_id, type_id, start_on, end_on, half_day")
        .eq("organization_id", ctx.orgId)
        .is("cancelled_at", null)
        .gte("start_on", yearStart)
        .lte("start_on", yearEnd);
      if (input.employeeId) q = q.eq("employee_id", input.employeeId);
      return q.order("id").range(from, to).returns<Raw[]>();
    }),
    fetchAllPages<Raw>((from, to) => {
      let q = ctx.db
        .from("absence_balance_adjustments")
        .select("id, employee_id, year, days, reason, created_at")
        .eq("organization_id", ctx.orgId)
        .eq("year", input.year);
      if (input.employeeId) q = q.eq("employee_id", input.employeeId);
      return q.order("created_at").order("id").range(from, to).returns<Raw[]>();
    }),
  ]);
  const counting = new Set(types.filter((t) => t.countsAgainstBalance).map((t) => t.id));
  const adjustmentRows: BalanceAdjustment[] = adjustments.map((r) => ({
    id: String(r.id),
    employeeId: String(r.employee_id),
    year: Number(r.year),
    days: Number(r.days),
    reason: String(r.reason ?? ""),
    createdAt: String(r.created_at),
  }));

  const people = roster.filter(
    (p) =>
      (!input.employeeId || p.id === input.employeeId) &&
      p.hireDate <= yearEnd &&
      (!p.exitDate || p.exitDate >= yearStart),
  );
  // Grouped once per employee: large organizations would otherwise scan every row per person.
  const absencesByEmployee = groupBy(absences, (a) => String(a.employee_id));
  const adjustmentsByEmployee = groupBy(adjustmentRows, (a) => a.employeeId);
  const balances = people.map((p) => {
    const own = absencesByEmployee.get(p.id) ?? [];
    const b = vacationBalance({
      year: input.year,
      hireDate: p.hireDate,
      exitDate: p.exitDate,
      absences: own.map((a) => ({
        startOn: String(a.start_on),
        endOn: String(a.end_on),
        halfDay: halfDay(a.half_day),
        countsAgainstBalance: counting.has(String(a.type_id)),
      })),
      adjustments: (adjustmentsByEmployee.get(p.id) ?? []).map((a) => a.days),
    });
    return {
      ...b,
      employeeId: p.id,
      employeeName: p.fullName,
      departmentName: p.departmentName,
      hireDate: p.hireDate,
    };
  });
  balances.sort((a, b) => a.employeeName.localeCompare(b.employeeName));
  return { balances, adjustments: adjustmentRows };
}

export async function addBalanceAdjustment(ctx: Ctx, input: z.output<typeof adjustmentInput>) {
  const id = await rpc<string>(ctx, "add_absence_balance_adjustment", {
    p_org: ctx.orgId,
    p_employee: input.employeeId,
    p_year: input.year,
    p_days: input.days,
    p_reason: input.reason,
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

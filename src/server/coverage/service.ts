/**
 * Team coverage (B18). The grid, the day detail and the what-if are security definer RPCs that
 * check the permission again; rules and key dates are read with the user's client (RLS:
 * calendar or absences view) and written through RPCs that audit in the same transaction.
 * "Too many cells" is not an error: it travels as `tooLarge` (decision 7).
 */
import type { z } from "zod";
import {
  coverageGridPayload,
  coverageImpactPayload,
  coverageNoticePayload,
  type coverageNoticeInput,
  type coverageBlackoutInput,
  type coverageCheckInput,
  type coverageDayInput,
  type coverageGridInput,
  type coverageRuleInput,
} from "@/lib/coverage/schemas";
import type {
  CoverageBlackout,
  CoverageBlackoutMode,
  CoverageCellTuple,
  CoverageDayPerson,
  CoverageDayStatus,
  CoverageDepartmentRow,
  CoverageGrid,
  CoverageImpact,
  CoverageNotice,
  CoverageRule,
} from "@/lib/coverage/types";
import { orgToday } from "@/lib/org-today";
import { failDb, PeopleError, type PeopleContext } from "../people/context";
import { fetchAllPages } from "../people/roster";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip"> & Partial<Pick<PeopleContext, "timezone">>;
type Raw = Record<string, unknown>;

const RULE_COLUMNS =
  "id, department_id, min_available_pct, min_available_count, weekdays, enabled, note";
const BLACKOUT_COLUMNS = "id, name, note, start_on, end_on, mode, applies_to_all";

const str = (v: unknown) => (v === null || v === undefined ? null : String(v));
const numOrNull = (v: unknown) => (v === null || v === undefined ? null : Number(v));

async function rpc<T>(ctx: Ctx, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failDb(error, fn);
  return data as T;
}

export function toRule(r: Raw, departmentName: string, headcount: number | null): CoverageRule {
  return {
    id: String(r.id),
    departmentId: String(r.department_id),
    departmentName,
    minAvailablePct: numOrNull(r.min_available_pct),
    minAvailableCount: numOrNull(r.min_available_count),
    weekdays: Array.isArray(r.weekdays) ? (r.weekdays as unknown[]).map(Number) : [],
    enabled: r.enabled === true,
    note: str(r.note),
    headcount,
  };
}

export function toBlackout(r: Raw, departmentIds: string[]): CoverageBlackout {
  return {
    id: String(r.id),
    name: String(r.name ?? ""),
    note: str(r.note),
    startOn: String(r.start_on),
    endOn: String(r.end_on),
    mode: (r.mode === "block_requests" ? "block_requests" : "warn") as CoverageBlackoutMode,
    appliesToAll: r.applies_to_all === true,
    departmentIds,
  };
}

async function readRules(ctx: Ctx): Promise<Raw[]> {
  return fetchAllPages<Raw>((from, to) =>
    ctx.db
      .from("coverage_rules")
      .select(RULE_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .order("id")
      .range(from, to),
  );
}

export async function listCoverageBlackouts(
  ctx: Ctx,
  range: { from?: string; to?: string } = {},
): Promise<CoverageBlackout[]> {
  const rows = await fetchAllPages<Raw>((from, to) => {
    let q = ctx.db
      .from("coverage_blackouts")
      .select(BLACKOUT_COLUMNS)
      .eq("organization_id", ctx.orgId);
    if (range.to) q = q.lte("start_on", range.to);
    if (range.from) q = q.gte("end_on", range.from);
    return q.order("start_on").order("id").range(from, to);
  });
  if (rows.length === 0) return [];
  const ids = rows.map((r) => String(r.id));
  const links = await fetchAllPages<Raw>((from, to) =>
    ctx.db
      .from("coverage_blackout_departments")
      .select("blackout_id, department_id")
      .eq("organization_id", ctx.orgId)
      .in("blackout_id", ids)
      .order("blackout_id")
      .order("department_id")
      .range(from, to),
  );
  const byBlackout = new Map<string, string[]>();
  for (const l of links) {
    const k = String(l.blackout_id);
    byBlackout.set(k, [...(byBlackout.get(k) ?? []), String(l.department_id)]);
  }
  return rows.map((r) => toBlackout(r, byBlackout.get(String(r.id)) ?? []));
}

/** Validates only the top-level structure of the compact payload (cells on the client). */
export function parseGridPayload(data: unknown) {
  const parsed = coverageGridPayload.safeParse(data);
  if (!parsed.success) {
    console.error("coverage: unexpected grid payload");
    throw new PeopleError("failed");
  }
  return parsed.data;
}

export function parseImpactPayload(data: unknown): CoverageImpact {
  const parsed = coverageImpactPayload.safeParse(data);
  if (!parsed.success) {
    console.error("coverage: unexpected impact payload");
    throw new PeopleError("failed");
  }
  return parsed.data as CoverageImpact;
}

export async function getCoverageGrid(
  ctx: Ctx,
  input: z.output<typeof coverageGridInput>,
): Promise<CoverageGrid> {
  const [raw, blackouts] = await Promise.all([
    rpc<unknown>(ctx, "coverage_by_day", {
      p_org: ctx.orgId,
      p_from: input.from,
      p_to: input.to,
      p_kind: input.kind,
      p_department: input.departmentId ?? null,
      p_location: input.locationId ?? null,
    }),
    listCoverageBlackouts(ctx, { from: input.from, to: input.to }),
  ]);
  const payload = parseGridPayload(raw);
  const needsRules = payload.groups.some((g) => g.ruleId);
  const rules = needsRules ? await readRules(ctx) : [];
  const ruleById = new Map(rules.map((r) => [String(r.id), r]));
  return {
    from: payload.from,
    to: payload.to,
    kind: payload.kind,
    tooLarge: payload.tooLarge,
    cellCount: payload.cellCount,
    groups: payload.groups.map((g) => {
      const r = g.ruleId ? ruleById.get(g.ruleId) : undefined;
      return {
        id: g.id,
        name: g.name ?? "",
        rule: r ? toRule(r, g.name ?? "", null) : null,
        cells: g.cells as (CoverageCellTuple | null)[],
      };
    }),
    blackouts,
  };
}

const DAY_STATUSES: readonly CoverageDayStatus[] = [
  "absent",
  "half_absent",
  "holiday",
  "not_started",
];

export async function getCoverageDayDetail(
  ctx: Ctx,
  input: z.output<typeof coverageDayInput>,
): Promise<CoverageDayPerson[]> {
  const rows = await rpc<Raw[]>(ctx, "coverage_day_detail", {
    p_org: ctx.orgId,
    p_day: input.day,
    p_kind: input.kind,
    p_group: input.groupId,
  });
  return (rows ?? [])
    .filter((r) => DAY_STATUSES.includes(r.status as CoverageDayStatus))
    .map((r) => ({
      employeeId: String(r.employee_id),
      employeeName: String(r.employee_name ?? ""),
      status: r.status as CoverageDayStatus,
      hireDate: str(r.hire_date),
      type: r.type_name
        ? {
            key: str(r.type_key),
            name: String(r.type_name),
            color: String(r.type_color ?? "#94a3b8"),
          }
        : null,
    }));
}

export async function checkAbsenceCoverage(
  ctx: Ctx,
  input: z.output<typeof coverageCheckInput>,
): Promise<CoverageImpact> {
  const raw = await rpc<unknown>(ctx, "check_absence_coverage", {
    p_org: ctx.orgId,
    p_employee: input.employeeId,
    p_start: input.startOn,
    p_end: input.endOn,
    p_half_day: input.halfDay,
    p_type: input.typeId,
    p_exclude_absence: input.excludeAbsenceId,
  });
  return parseImpactPayload(raw);
}

/**
 * Impact of a pending B14 request (T6b). The RPC takes employee, dates and type from the request
 * and allows the open approver (portal account) or HR; pending of others only for them.
 */
export async function getRequestCoverage(ctx: Ctx, requestId: string): Promise<CoverageImpact> {
  const raw = await rpc<unknown>(ctx, "coverage_for_request", {
    p_org: ctx.orgId,
    p_request: requestId,
  });
  return parseImpactPayload(raw);
}

/** Self-service notice (T6b): employee from the session, rate limited by the RPC. */
export async function getRequestCoverageNotice(
  ctx: Ctx,
  input: z.output<typeof coverageNoticeInput>,
): Promise<CoverageNotice> {
  const raw = await rpc<unknown>(ctx, "coverage_request_notice", {
    p_org: ctx.orgId,
    p_type: input.typeId,
    p_start: input.startOn,
    p_end: input.endOn,
    p_half_day: input.halfDay,
  });
  const parsed = coverageNoticePayload.safeParse(raw);
  if (!parsed.success) {
    console.error("coverage: unexpected notice payload");
    throw new PeopleError("failed");
  }
  return parsed.data;
}

/** Every department (with archived) with its rule and current headcount (decision 10). */
export async function listCoverageRules(ctx: Ctx): Promise<CoverageDepartmentRow[]> {
  const today = orgToday(ctx.timezone ?? "America/Argentina/Buenos_Aires");
  const [departments, people, rules] = await Promise.all([
    fetchAllPages<Raw>((from, to) =>
      ctx.db
        .from("departments")
        .select("id, name, archived_at")
        .eq("organization_id", ctx.orgId)
        .order("name")
        .order("id")
        .range(from, to),
    ),
    fetchAllPages<Raw>((from, to) =>
      ctx.db
        .from("employees")
        .select("id, department_id")
        .eq("organization_id", ctx.orgId)
        .or(`exit_date.is.null,exit_date.gt.${today}`)
        .order("id")
        .range(from, to),
    ),
    readRules(ctx),
  ]);
  const headcount = new Map<string, number>();
  for (const p of people) {
    const k = String(p.department_id);
    headcount.set(k, (headcount.get(k) ?? 0) + 1);
  }
  const ruleByDept = new Map(rules.map((r) => [String(r.department_id), r]));
  return departments.map((d) => {
    const id = String(d.id);
    const name = String(d.name ?? "");
    const count = headcount.get(id) ?? 0;
    const r = ruleByDept.get(id);
    return {
      departmentId: id,
      departmentName: name,
      archived: d.archived_at !== null && d.archived_at !== undefined,
      headcount: count,
      rule: r ? toRule(r, name, count) : null,
    };
  });
}

export async function saveCoverageRule(
  ctx: Ctx,
  departmentId: string,
  rule: z.output<typeof coverageRuleInput>,
): Promise<{ id: string }> {
  const id = await rpc<string>(ctx, "upsert_coverage_rule", {
    p_org: ctx.orgId,
    p_department: departmentId,
    p_rule: {
      minAvailablePct: rule.minAvailablePct,
      minAvailableCount: rule.minAvailableCount,
      weekdays: rule.weekdays,
      enabled: rule.enabled,
      note: rule.note || null,
    },
    p_ip: ctx.ip,
  });
  return { id: String(id) };
}

export async function deleteCoverageRule(ctx: Ctx, departmentId: string): Promise<void> {
  await rpc(ctx, "delete_coverage_rule", {
    p_org: ctx.orgId,
    p_department: departmentId,
    p_ip: ctx.ip,
  });
}

export async function saveCoverageBlackout(
  ctx: Ctx,
  id: string | null,
  blackout: z.output<typeof coverageBlackoutInput>,
): Promise<{ id: string }> {
  const out = await rpc<string>(ctx, "upsert_coverage_blackout", {
    p_org: ctx.orgId,
    p_id: id,
    p_blackout: {
      name: blackout.name,
      note: blackout.note || null,
      startOn: blackout.startOn,
      endOn: blackout.endOn,
      mode: blackout.mode,
      departmentIds: blackout.departmentIds,
    },
    p_ip: ctx.ip,
  });
  return { id: String(out) };
}

export async function deleteCoverageBlackout(ctx: Ctx, id: string): Promise<void> {
  await rpc(ctx, "delete_coverage_blackout", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
}

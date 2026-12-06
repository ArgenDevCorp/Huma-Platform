/**
 * B19 part A: job history reads (RLS) and writes (RPCs). Ids only: the client resolves names
 * with the org catalog and the roster.
 */
import type { z } from "zod";
import type { jobEntry } from "@/lib/job-history/schemas";
import { JOB_FIELDS, type JobField, type JobHistoryRow } from "@/lib/job-history/types";
import { failDb, type PeopleContext } from "@/server/people/context";

export const JOB_HISTORY_COLUMNS =
  "id, seq, kind, source, effective_from, changed_fields, position, department_id, location_id, " +
  "manager_id, modality, contract_type, work_schedule, reason, recorded_by, recorded_at, voided_at, void_reason";

export type RawJobRow = Record<string, unknown>;

export function toJobRow(r: RawJobRow): JobHistoryRow {
  const changed = ((r.changed_fields as string[] | null) ?? []).filter((f): f is JobField =>
    (JOB_FIELDS as readonly string[]).includes(f),
  );
  const values: JobHistoryRow["values"] = {};
  for (const f of changed) values[f] = r[f] == null ? null : String(r[f]);
  return {
    id: String(r.id),
    seq: Number(r.seq),
    kind: r.kind as JobHistoryRow["kind"],
    source: r.source as JobHistoryRow["source"],
    effectiveFrom: String(r.effective_from),
    changedFields: changed,
    values,
    reason: (r.reason as string | null) ?? null,
    recordedBy: (r.recorded_by as string | null) ?? null,
    recordedAt: String(r.recorded_at),
    voidedAt: (r.voided_at as string | null) ?? null,
    voidReason: (r.void_reason as string | null) ?? null,
  };
}

export async function fetchJobRows(ctx: PeopleContext, employeeId: string, limit?: number) {
  let q = ctx.db
    .from("employee_job_history")
    .select(JOB_HISTORY_COLUMNS)
    .eq("organization_id", ctx.orgId)
    .eq("employee_id", employeeId)
    .order("effective_from")
    .order("seq");
  if (limit) q = q.limit(limit);
  const { data, error } = await q.returns<RawJobRow[]>();
  if (error) failDb(error, "employee_job_history");
  return (data ?? []).map(toJobRow);
}

export async function listJobHistory(
  ctx: PeopleContext,
  employeeId: string,
): Promise<{ rows: JobHistoryRow[] }> {
  return { rows: await fetchJobRows(ctx, employeeId) };
}

export async function addJobHistoryEntry(
  ctx: PeopleContext,
  employeeId: string,
  entry: z.output<typeof jobEntry>,
): Promise<{ id: string }> {
  const { data, error } = await ctx.db.rpc("add_job_history_entry", {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_entry: entry,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "add_job_history_entry");
  return { id: String(data) };
}

export async function voidJobHistoryEntry(
  ctx: PeopleContext,
  entryId: string,
  reason: string,
): Promise<{ ok: true }> {
  const { error } = await ctx.db.rpc("void_job_history_entry", {
    p_org: ctx.orgId,
    p_entry_id: entryId,
    p_reason: reason,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "void_job_history_entry");
  return { ok: true };
}

/**
 * B19 part B: salary history. RLS (payroll:edit) + amounts opened in the Worker. Logs carry
 * codes and ids only, never amounts. Every response with decrypted amounts writes
 * employee_compensation.viewed (decision 13).
 */
import type { z } from "zod";
import type { compensationEntry } from "@/lib/compensation/schemas";
import type { Compensation, CompensationList } from "@/lib/compensation/types";
import { orgToday } from "@/lib/org-today";
import { writeAudit } from "../auth/audit";
import { openAmount, sealAmount } from "../crypto/compensation";
import { EncryptionUnavailableError } from "../crypto/errors";
import { getOrgKeyring } from "../crypto/org-keys";
import { keyLookup } from "../crypto/sensitive";
import { failDb, PeopleError, type PeopleContext } from "../people/context";
import { createAdminClient } from "../supabase";

export type RawCompensation = {
  id: string;
  effective_from: string;
  amount: string;
  currency: string;
  period: Compensation["period"];
  reason: Compensation["reason"];
  recorded_by: string | null;
  recorded_at: string;
  voided_at: string | null;
};

const COLUMNS =
  "id, effective_from, amount, currency, period, reason, recorded_by, recorded_at, voided_at";

/** Raw rows by RLS (newest first). `limit` lets the timeline detect its cap. */
export async function fetchCompensationRows(
  ctx: PeopleContext,
  employeeId: string,
  limit?: number,
): Promise<RawCompensation[]> {
  let q = ctx.db
    .from("employee_compensations")
    .select(COLUMNS)
    .eq("organization_id", ctx.orgId)
    .eq("employee_id", employeeId)
    .order("effective_from", { ascending: false })
    .order("id");
  if (limit) q = q.limit(limit);
  const { data, error } = await q.returns<RawCompensation[]>();
  if (error) failDb(error, "employee_compensations");
  return data ?? [];
}

/**
 * Opens the amounts. Throws EncryptionUnavailableError without a usable master key or org
 * keys; any undecryptable row fails the whole read (amounts are never guessed). Callers pass
 * live rows only, so voiding an unreadable row recovers the read.
 */
export async function openCompensations(
  ctx: PeopleContext,
  rows: RawCompensation[],
): Promise<(Compensation & { recordedBy: string | null })[]> {
  if (rows.length === 0) return [];
  const ring = await getOrgKeyring(createAdminClient(), ctx.orgId);
  if (!ring) throw new EncryptionUnavailableError();
  const lookup = keyLookup(ring, () =>
    getOrgKeyring(createAdminClient(), ctx.orgId, { fresh: true }),
  );
  const out: (Compensation & { recordedBy: string | null })[] = [];
  for (const r of rows) {
    let amount: string;
    try {
      amount = await openAmount(lookup, ctx.orgId, r.id, r.amount);
    } catch {
      throw new EncryptionUnavailableError();
    }
    out.push({
      id: r.id,
      effectiveFrom: r.effective_from,
      amount,
      currency: r.currency,
      period: r.period,
      reason: r.reason,
      recordedAt: r.recorded_at,
      recordedBy: r.recorded_by,
      voidedAt: r.voided_at,
    });
  }
  return out;
}

export function auditCompensationView(
  ctx: PeopleContext,
  employeeId: string,
  via: "panel" | "timeline" | "snapshot",
) {
  return writeAudit({
    organizationId: ctx.orgId,
    actorUserId: ctx.userId,
    action: "employee_compensation.viewed",
    targetType: "employee",
    targetId: employeeId,
    metadata: { via },
  });
}

function encryptionUnavailable(): never {
  console.error("compensation: encryption_unavailable");
  throw new PeopleError("encryption_unavailable");
}

async function employeeDates(ctx: PeopleContext, employeeId: string) {
  const { data, error } = await ctx.db
    .from("employees")
    .select("hire_date, exit_date")
    .eq("organization_id", ctx.orgId)
    .eq("id", employeeId)
    .maybeSingle<{ hire_date: string; exit_date: string | null }>();
  if (error) failDb(error, "employees");
  if (!data) throw new PeopleError("not_found");
  return data;
}

export async function listCompensations(
  ctx: PeopleContext,
  employeeId: string,
): Promise<CompensationList> {
  const [dates, raw] = await Promise.all([
    employeeDates(ctx, employeeId),
    fetchCompensationRows(ctx, employeeId),
  ]);
  // The panel shows live rows only: a voided row is never decrypted, so voiding a row that
  // cannot be opened gives the panel back.
  const live = raw.filter((r) => r.voided_at === null);
  let rows: Compensation[];
  try {
    rows = (await openCompensations(ctx, live)).map(({ recordedBy: _r, ...c }) => c);
  } catch (error) {
    if (error instanceof EncryptionUnavailableError) encryptionUnavailable();
    throw error;
  }
  if (rows.length > 0) await auditCompensationView(ctx, employeeId, "panel");
  return {
    rows,
    hireDate: dates.hire_date,
    exitDate: dates.exit_date,
    today: orgToday(ctx.timezone),
  };
}

/**
 * Only the Worker inserts amounts (the database cannot check an envelope's tag): the user's JWT
 * passes the payroll:edit gate (MFA and SSO included), then the row goes in with service_role
 * and the actor explicit, so nobody can store an envelope the Worker did not seal.
 */
export async function recordCompensation(
  ctx: PeopleContext,
  employeeId: string,
  entry: z.output<typeof compensationEntry>,
): Promise<{ id: string }> {
  const gate = await ctx.db.rpc("authorize_compensation_write", { p_org: ctx.orgId });
  if (gate.error) failDb(gate.error, "authorize_compensation_write");
  const id = crypto.randomUUID();
  let envelope: string;
  try {
    const ring = await getOrgKeyring(createAdminClient(), ctx.orgId, { create: true });
    if (!ring) throw new EncryptionUnavailableError();
    envelope = await sealAmount(ring, ctx.orgId, id, entry.amount);
  } catch (error) {
    if (error instanceof Error && error.message === "invalid_amount") {
      throw new PeopleError("invalid");
    }
    if (error instanceof EncryptionUnavailableError) encryptionUnavailable();
    throw error;
  }
  const { error } = await createAdminClient().rpc("record_compensation", {
    p_org: ctx.orgId,
    p_employee: employeeId,
    p_id: id,
    p_entry: {
      effectiveOn: entry.effectiveOn,
      amount: envelope,
      currency: entry.currency,
      period: entry.period,
      reason: entry.reason,
    },
    p_actor: ctx.userId,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "record_compensation");
  return { id };
}

export async function voidCompensation(
  ctx: PeopleContext,
  id: string,
  reason: string,
): Promise<{ ok: true }> {
  const { error } = await ctx.db.rpc("void_compensation", {
    p_org: ctx.orgId,
    p_id: id,
    p_reason: reason,
    p_ip: ctx.ip,
  });
  if (error) failDb(error, "void_compensation");
  return { ok: true };
}

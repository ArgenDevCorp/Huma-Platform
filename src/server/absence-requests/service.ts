/**
 * Absence requests (B14 part B). Employee and approver functions run with the portal context
 * (`requirePortal`: the RPCs bind everything to `current_employee`); HR functions run with
 * `requireModule(absences)`. Every write is a security definer RPC that checks again and audits.
 *
 * The balance rule of decision 12 (no request above what is available unless the company
 * allows a negative balance) is an app rule: the ledger runs here over `vacation_balance_inputs`.
 * After submit / update / reassign the approval mail goes out with the admin client
 * (`notifyAssignmentSafe`): the link is derived from the Worker secret and never comes from the
 * caller. Notes and tokens are never logged.
 */
import type { z } from "zod";
import type {
  candidatesInput,
  decideInput,
  delegationInput,
  hrFiltersInput,
  requestBody,
  settingsInput,
  teamRangeInput,
} from "@/lib/absence-requests/schemas";
import type {
  AbsenceRequestSettings,
  ApprovalItem,
  Delegation,
  HrRequestsPage,
  MyRequest,
  PortalOverview,
  PortalRequestType,
  RequestContext,
  RequestPreview,
  TeamAbsence,
} from "@/lib/absence-requests/types";
import { exceedsAvailable } from "@/lib/absences/vacation-rules";
import { orgToday } from "@/lib/org-today";
import { failDb, PeopleError, type PeopleContext } from "../people/context";
import type { PortalContext } from "../portal/context";
import { parseBalanceInputs, previewRequest, requestBalance } from "./balance";
import { notifyAssignmentSafe } from "./job";

type Raw = Record<string, unknown>;
type Body = z.output<typeof requestBody>;
type Db = Pick<PortalContext, "db" | "orgId" | "ip" | "timezone">;

const ACTIVE_STAGES = new Set(["onboarding", "active", "offboarding"]);

async function rpc<T>(ctx: Db, fn: string, args: Record<string, unknown>): Promise<T> {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failDb(error, fn);
  return data as T;
}

const num = (v: unknown, d = 0) => (v === null || v === undefined ? d : Number(v));

function toType(r: Raw): PortalRequestType {
  return {
    id: String(r.id),
    key: (r.key as string | null) ?? null,
    name: String(r.name ?? ""),
    color: String(r.color ?? "#94a3b8"),
    selfService: (r.selfService as PortalRequestType["selfService"]) ?? "hr_only",
    countsAgainstBalance: r.countsAgainstBalance === true,
    requiresProof: r.requiresProof === true,
    minNoticeDays: num(r.minNoticeDays),
    minRequestDays: num(r.minRequestDays),
  };
}

function rpcBody(b: Body) {
  return {
    typeId: b.typeId,
    startOn: b.startOn,
    endOn: b.endOn,
    halfDay: b.halfDay,
    ...(b.notes ? { notes: b.notes } : {}),
  };
}

// ---------------------------------------------------------------------------
// Employee (portal)
// ---------------------------------------------------------------------------
async function overviewRaw(ctx: PortalContext, year: number) {
  return (await rpc<Raw>(ctx, "portal_absence_overview", { p_org: ctx.orgId, p_year: year })) ?? {};
}

async function balanceInputs(ctx: Db, employeeId: string, year: number) {
  return parseBalanceInputs(
    await rpc<unknown>(ctx, "vacation_balance_inputs", {
      p_org: ctx.orgId,
      p_employee: employeeId,
      p_year: year,
    }),
  );
}

export async function getPortalOverview(ctx: PortalContext, year: number): Promise<PortalOverview> {
  const [raw, inputs] = await Promise.all([
    overviewRaw(ctx, year),
    balanceInputs(ctx, ctx.employeeId, year),
  ]);
  const s = (raw.settings ?? {}) as Raw;
  const e = (raw.employee ?? {}) as Raw;
  const today = String(raw.today ?? "");
  const settings = {
    enabled: s.enabled === true,
    allowNegativeBalance: s.allowNegativeBalance === true,
    vacationWarnings: s.vacationWarnings !== false,
    employeeCancelApproved: s.employeeCancelApproved !== false,
    portalProofs: s.portalProofs === true,
  };
  const stage = String(e.stage ?? "");
  return {
    today,
    year,
    settings,
    employee: {
      id: String(e.id ?? ctx.employeeId),
      stage,
      hireDate: String(e.hireDate ?? ""),
      exitDate: (e.exitDate as string | null) ?? null,
      hasManager: e.hasManager === true,
    },
    canRequest: settings.enabled && ACTIVE_STAGES.has(stage),
    types: ((raw.types ?? []) as Raw[]).map(toType),
    requests: (raw.requests ?? []) as MyRequest[],
    upcoming: (raw.upcoming ?? []) as PortalOverview["upcoming"],
    balance: inputs && ACTIVE_STAGES.has(stage) ? requestBalance(inputs, year, today) : null,
  };
}

async function previewFor(
  ctx: PortalContext,
  body: Body,
  excludeRequestId: string | null,
): Promise<{ preview: RequestPreview; type: PortalRequestType; allowNegative: boolean }> {
  const year = Number(body.startOn.slice(0, 4));
  const [raw, inputs] = await Promise.all([
    overviewRaw(ctx, year),
    balanceInputs(ctx, ctx.employeeId, year),
  ]);
  const type = ((raw.types ?? []) as Raw[]).map(toType).find((t) => t.id === body.typeId);
  if (!type) throw new PeopleError("invalid");
  const s = (raw.settings ?? {}) as Raw;
  const today = String(raw.today ?? "");
  const preview = inputs
    ? previewRequest({
        inputs,
        today,
        request: body,
        countsAgainstBalance: type.countsAgainstBalance,
        minRequestDays: type.minRequestDays,
        vacationWarningsOn: s.vacationWarnings !== false,
        excludeRequestId,
      })
    : {
        days: 0,
        unit: "calendar" as const,
        warnings: [],
        balance: null,
        availableAfter: null,
        exceeds: false,
      };
  return { preview, type, allowNegative: s.allowNegativeBalance === true };
}

export async function previewMyRequest(
  ctx: PortalContext,
  body: Body,
  requestId: string | null,
): Promise<RequestPreview> {
  return (await previewFor(ctx, body, requestId)).preview;
}

/** Decision 12: refuse above the available days (app rule; the approval is the real control). */
async function checkBalance(ctx: PortalContext, body: Body, excludeRequestId: string | null) {
  const { preview, type, allowNegative } = await previewFor(ctx, body, excludeRequestId);
  if (!type.countsAgainstBalance || !preview.balance) return;
  if (
    exceedsAvailable({
      requested: preview.days,
      available: preview.balance.available,
      allowNegative,
    })
  ) {
    throw new PeopleError("over_balance");
  }
}

export async function submitRequest(ctx: PortalContext, body: Body) {
  await checkBalance(ctx, body, null);
  const out = await rpc<Raw>(ctx, "submit_absence_request", {
    p_org: ctx.orgId,
    p_request: rpcBody(body),
    p_ip: ctx.ip,
  });
  await notifyAssignmentSafe(out?.assignmentId as string | null, ctx.ip);
  return {
    requestId: String(out?.requestId ?? ""),
    kind: String(out?.kind ?? "request"),
    status: String(out?.status ?? "pending"),
  };
}

export async function updateRequest(ctx: PortalContext, id: string, version: number, body: Body) {
  await checkBalance(ctx, body, id);
  const out = await rpc<Raw>(ctx, "update_absence_request", {
    p_org: ctx.orgId,
    p_id: id,
    p_request: rpcBody(body),
    p_version: version,
    p_ip: ctx.ip,
  });
  await notifyAssignmentSafe(out?.assignmentId as string | null, ctx.ip);
  return { version: num(out?.version, version + 1) };
}

export async function withdrawRequest(ctx: PortalContext, id: string) {
  await rpc(ctx, "withdraw_absence_request", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true as const };
}

export async function cancelApprovedRequest(ctx: PortalContext, id: string) {
  await rpc(ctx, "cancel_approved_absence_request", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true as const };
}

// ---------------------------------------------------------------------------
// Approver (portal) and shared context
// ---------------------------------------------------------------------------
export async function listMyApprovals(ctx: PortalContext): Promise<ApprovalItem[]> {
  return (await rpc<ApprovalItem[]>(ctx, "list_my_absence_approvals", { p_org: ctx.orgId })) ?? [];
}

/** Request context plus the requester's balance (approver or HR; never the proof). */
export async function getRequestContext(ctx: Db, id: string): Promise<RequestContext> {
  const raw = await rpc<Raw>(ctx, "absence_request_context", { p_org: ctx.orgId, p_id: id });
  const r = (raw?.request ?? {}) as Raw;
  const base = raw as unknown as Omit<RequestContext, "preview">;
  let preview: RequestPreview | null = null;
  if (r.status === "pending" && r.countsAgainstBalance === true && r.kind === "request") {
    const startOn = String(r.startOn);
    const inputs = await balanceInputs(ctx, String(r.employeeId), Number(startOn.slice(0, 4)));
    const s = await settingsRaw(ctx);
    if (inputs) {
      preview = previewRequest({
        inputs,
        today: orgToday(ctx.timezone),
        request: { startOn, endOn: String(r.endOn), halfDay: base.request.halfDay },
        countsAgainstBalance: true,
        minRequestDays: num(r.minRequestDays),
        vacationWarningsOn: s?.vacation_warnings !== false,
        excludeRequestId: String(r.id),
      });
    }
  }
  return { ...base, preview };
}

async function settingsRaw(ctx: Db): Promise<Raw | null> {
  const { data } = await ctx.db
    .from("absence_request_settings")
    .select("vacation_warnings")
    .eq("organization_id", ctx.orgId)
    .maybeSingle<Raw>();
  return data ?? null;
}

export async function decideRequest(ctx: Db, input: z.output<typeof decideInput>) {
  const out = await rpc<Raw>(ctx, "decide_absence_request", {
    p_org: ctx.orgId,
    p_id: input.id,
    p_decision: input.decision,
    p_comment: input.comment ?? null,
    p_version: input.version,
    p_ip: ctx.ip,
  });
  return { status: String(out?.status ?? "") };
}

// ---------------------------------------------------------------------------
// Delegation and team (portal)
// ---------------------------------------------------------------------------
export async function listMyDelegations(ctx: PortalContext): Promise<Delegation[]> {
  return (await rpc<Delegation[]>(ctx, "my_absence_delegations", { p_org: ctx.orgId })) ?? [];
}

export async function setDelegation(
  ctx: Db,
  delegatorId: string,
  input: z.output<typeof delegationInput>,
) {
  const id = await rpc<string>(ctx, "set_absence_delegation", {
    p_org: ctx.orgId,
    p_delegator: delegatorId,
    p_delegate: input.delegateEmployeeId,
    p_starts_on: input.startsOn,
    p_ends_on: input.endsOn,
    p_ip: ctx.ip,
  });
  return { id: String(id) };
}

export async function endDelegation(ctx: Db, id: string) {
  await rpc(ctx, "end_absence_delegation", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true as const };
}

export async function delegateCandidates(
  ctx: PortalContext,
  input: z.output<typeof candidatesInput>,
): Promise<{ employeeId: string; fullName: string; position: string | null }[]> {
  const rows =
    (await rpc<Raw[]>(ctx, "portal_delegate_candidates", {
      p_org: ctx.orgId,
      p_query: input.query,
    })) ?? [];
  return rows.map((r) => ({
    employeeId: String(r.employee_id),
    fullName: String(r.full_name ?? ""),
    position: (r.position as string | null) ?? null,
  }));
}

export async function myTeamAbsences(
  ctx: PortalContext,
  input: z.output<typeof teamRangeInput>,
): Promise<TeamAbsence[]> {
  const rows =
    (await rpc<Raw[]>(ctx, "my_team_absences", {
      p_org: ctx.orgId,
      p_from: input.from,
      p_to: input.to,
    })) ?? [];
  return rows.map((r) => ({
    employeeId: String(r.employee_id),
    employeeName: String(r.employee_name ?? ""),
    startOn: String(r.start_on),
    endOn: String(r.end_on),
    halfDay: (r.half_day as TeamAbsence["halfDay"]) ?? "none",
    status: r.status === "pending" ? "pending" : "approved",
  }));
}

// ---------------------------------------------------------------------------
// HR (module absences)
// ---------------------------------------------------------------------------
export async function hrListRequests(
  ctx: PeopleContext,
  filters: z.output<typeof hrFiltersInput>,
): Promise<HrRequestsPage> {
  const raw = await rpc<Raw>(ctx, "hr_absence_requests", { p_org: ctx.orgId, p_filters: filters });
  return {
    hrQueue: num(raw?.hrQueue),
    items: (raw?.items ?? []) as HrRequestsPage["items"],
  };
}

export async function hrReassign(
  ctx: PeopleContext,
  id: string,
  approverEmployeeId: string | null,
) {
  const assignmentId = await rpc<string>(ctx, "reassign_absence_request", {
    p_org: ctx.orgId,
    p_id: id,
    p_approver: approverEmployeeId,
    p_ip: ctx.ip,
  });
  await notifyAssignmentSafe(assignmentId, ctx.ip);
  return { assignmentId: String(assignmentId) };
}

export async function hrCancel(ctx: PeopleContext, id: string) {
  await rpc(ctx, "hr_cancel_absence_request", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true as const };
}

export async function getRequestSettings(ctx: PeopleContext): Promise<AbsenceRequestSettings> {
  const { data, error } = await ctx.db
    .from("absence_request_settings")
    .select(
      "enabled, allow_negative_balance, vacation_warnings, employee_cancel_approved, portal_proofs, " +
        "email_actions, escalation_days, hr_email",
    )
    .eq("organization_id", ctx.orgId)
    .maybeSingle<Raw>();
  if (error) failDb(error, "absence_request_settings");
  // No row = off with the defaults of decision 29.
  return {
    enabled: data?.enabled === true,
    allowNegativeBalance: data?.allow_negative_balance === true,
    vacationWarnings: data?.vacation_warnings !== false,
    employeeCancelApproved: data?.employee_cancel_approved !== false,
    portalProofs: data?.portal_proofs === true,
    emailActions: data?.email_actions !== false,
    escalationDays: num(data?.escalation_days, 3),
    hrEmail: (data?.hr_email as string | null) ?? null,
  };
}

export async function saveRequestSettings(
  ctx: PeopleContext,
  patch: z.output<typeof settingsInput>,
) {
  await rpc(ctx, "save_absence_request_settings", {
    p_org: ctx.orgId,
    p_patch: patch,
    p_ip: ctx.ip,
  });
  return getRequestSettings(ctx);
}

/** Delegations in force of the company (HR settings). RLS: absences:view. */
export async function hrListDelegations(ctx: PeopleContext): Promise<Delegation[]> {
  const { data, error } = await ctx.db
    .from("absence_approval_delegations")
    .select("id, delegator_employee_id, delegate_employee_id, starts_on, ends_on, ended_at")
    .eq("organization_id", ctx.orgId)
    .is("ended_at", null)
    .order("starts_on");
  if (error) failDb(error, "absence_approval_delegations");
  const rows = (data ?? []) as Raw[];
  const ids = [
    ...new Set(
      rows.flatMap((r) => [String(r.delegator_employee_id), String(r.delegate_employee_id)]),
    ),
  ];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: people, error: e2 } = await ctx.db
      .from("employees")
      .select("id, full_name")
      .eq("organization_id", ctx.orgId)
      .in("id", ids);
    if (e2) failDb(e2, "employees");
    for (const p of (people ?? []) as Raw[]) names.set(String(p.id), String(p.full_name ?? ""));
  }
  const today = orgToday(ctx.timezone);
  return rows
    .filter((r) => String(r.ends_on) >= today)
    .map((r) => ({
      id: String(r.id),
      delegatorEmployeeId: String(r.delegator_employee_id),
      delegatorName: names.get(String(r.delegator_employee_id)) ?? "",
      delegateEmployeeId: String(r.delegate_employee_id),
      delegateName: names.get(String(r.delegate_employee_id)) ?? "",
      startsOn: String(r.starts_on),
      endsOn: String(r.ends_on),
      mine: false,
    }));
}

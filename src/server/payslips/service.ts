/**
 * Payslip service (B15 T4). The module guard already ran in `requireModule`; every write is a
 * security-definer RPC that checks the permission again. No CUIL, names or mails in logs.
 */
import { csvForPayslipItems } from "@/lib/payslips/csv";
import {
  DEFAULT_PAYSLIP_SETTINGS,
  type EmployeePayslipRow,
  type PayslipBatch,
  type PayslipBatchKind,
  type PayslipBatchStats,
  type PayslipEmployeeOption,
  type PayslipEventRow,
  type PayslipItemRow,
  type PayslipSettings,
} from "@/lib/payslips/types";
import type { PayslipItemFilter } from "@/lib/payslips/schemas";
import { getFileDownloadUrl } from "../files/service";
import type { PeopleContext } from "../people/context";
import { fetchAllPages } from "../people/roster";
import { PayslipError, failPayslip } from "./errors";
import { DISPATCH_NOW, dispatchReadyNow, linkFactory, recipientLinks } from "./dispatch";
import { removePayslipObjects } from "./purge";

type Raw = Record<string, unknown>;
const DAY_MS = 86_400_000;

const str = (v: unknown) => (typeof v === "string" ? v : null);
const num = (v: unknown) => (typeof v === "number" ? v : null);

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------

export async function getPayslipSettings(ctx: PeopleContext): Promise<PayslipSettings> {
  const { data, error } = await ctx.db
    .from("payslip_settings")
    .select(
      "link_days, reminder_days, escalate_after_days, send_hour_local, match_by_file_number, file_number_labels",
    )
    .eq("organization_id", ctx.orgId)
    .maybeSingle<Raw>();
  if (error) failPayslip(error, "payslip_settings");
  if (!data) return DEFAULT_PAYSLIP_SETTINGS;
  return {
    linkDays: Number(data.link_days),
    reminderDays: (data.reminder_days as number[]) ?? [],
    escalateAfterDays: num(data.escalate_after_days),
    sendHourLocal: Number(data.send_hour_local),
    matchByFileNumber: data.match_by_file_number === true,
    fileNumberLabels: (data.file_number_labels as string[]) ?? [],
  };
}

export async function savePayslipSettings(
  ctx: PeopleContext,
  patch: Partial<PayslipSettings>,
): Promise<{ ok: true }> {
  const { error } = await ctx.db.rpc("save_payslip_settings", {
    p_org: ctx.orgId,
    p_patch: patch,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "save_payslip_settings");
  return { ok: true };
}

/** Company CUIT (decision 14) and whether the org has its encryption keys. */
export async function getPayslipContext(
  ctx: PeopleContext,
): Promise<{ taxId: string | null; settings: PayslipSettings }> {
  const [org, settings] = await Promise.all([
    ctx.db.from("organizations").select("tax_id").eq("id", ctx.orgId).maybeSingle<Raw>(),
    getPayslipSettings(ctx),
  ]);
  if (org.error) failPayslip(org.error, "organizations");
  return { taxId: str(org.data?.tax_id), settings };
}

// ---------------------------------------------------------------------------
// Batches
// ---------------------------------------------------------------------------

const BATCH_COLUMNS =
  "id, period, kind, label, document_name, message, due_date, link_days, reminder_days, escalate_after_days, source_kind, source_name, source_sha256, source_pages, source_signed, status, created_at, send_started_at, sent_at, cancelled_at";

const EMPTY_STATS: PayslipBatchStats = {
  total: 0,
  ready: 0,
  waitingScan: 0,
  failed: 0,
  pending: 0,
  expired: 0,
  overdue: 0,
  viewed: 0,
  signed: 0,
  evidencePending: 0,
  declined: 0,
  cancelled: 0,
  signedOffline: 0,
  replaced: 0,
  voided: 0,
};

function toStats(r: Raw): PayslipBatchStats {
  const n = (k: string) => Number(r[k] ?? 0);
  return {
    total: n("total"),
    ready: n("ready"),
    waitingScan: n("waiting_scan"),
    failed: n("failed"),
    pending: n("pending"),
    expired: n("expired"),
    overdue: n("overdue"),
    viewed: n("viewed"),
    signed: n("signed"),
    evidencePending: n("evidence_pending"),
    declined: n("declined"),
    cancelled: n("cancelled"),
    signedOffline: n("signed_offline"),
    replaced: n("replaced"),
    voided: n("voided"),
  };
}

function toBatch(r: Raw, stats: PayslipBatchStats, paused: boolean): PayslipBatch {
  return {
    id: String(r.id),
    period: String(r.period),
    kind: r.kind as PayslipBatchKind,
    label: String(r.label),
    documentName: String(r.document_name),
    message: str(r.message),
    dueDate: str(r.due_date),
    linkDays: Number(r.link_days),
    reminderDays: (r.reminder_days as number[]) ?? [],
    escalateAfterDays: num(r.escalate_after_days),
    sourceKind: r.source_kind as PayslipBatch["sourceKind"],
    sourceName: str(r.source_name),
    sourceSha256: str(r.source_sha256),
    sourcePages: num(r.source_pages),
    sourceSigned: r.source_signed === true,
    status: r.status as PayslipBatch["status"],
    createdAt: String(r.created_at),
    sendStartedAt: str(r.send_started_at),
    sentAt: str(r.sent_at),
    cancelledAt: str(r.cancelled_at),
    paused,
    stats,
  };
}

async function statsFor(ctx: PeopleContext, ids: string[]) {
  const map = new Map<string, PayslipBatchStats>();
  for (let i = 0; i < ids.length; i += 200) {
    const { data, error } = await ctx.db.rpc("payslip_batch_stats", {
      p_org: ctx.orgId,
      p_batch_ids: ids.slice(i, i + 200),
      p_from: null,
      p_to: null,
    });
    if (error) failPayslip(error, "payslip_batch_stats");
    for (const r of (data ?? []) as Raw[]) map.set(String(r.batch_id), toStats(r));
  }
  return map;
}

/** Batches of the last 12 periods with their counters (decision 37). */
export async function listPayslipPeriods(
  ctx: PeopleContext,
  today: string,
): Promise<{ batches: PayslipBatch[] }> {
  const [y, m] = today.split("-").map(Number);
  const from = new Date(Date.UTC(y, m - 1 - 11, 1)).toISOString().slice(0, 10);
  const { data, error } = await ctx.db
    .from("payslip_batches")
    .select(BATCH_COLUMNS)
    .eq("organization_id", ctx.orgId)
    .gte("period", from)
    .order("period", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(500)
    .returns<Raw[]>();
  if (error) failPayslip(error, "payslip_batches");
  const rows = data ?? [];
  const stats = await statsFor(
    ctx,
    rows.map((r) => String(r.id)),
  );
  return {
    batches: rows.map((r) => toBatch(r, stats.get(String(r.id)) ?? EMPTY_STATS, false)),
  };
}

export async function getPayslipBatch(
  ctx: PeopleContext,
  batchId: string,
): Promise<{ batch: PayslipBatch }> {
  const { data, error } = await ctx.db
    .from("payslip_batches")
    .select(BATCH_COLUMNS)
    .eq("organization_id", ctx.orgId)
    .eq("id", batchId)
    .maybeSingle<Raw>();
  if (error) failPayslip(error, "payslip_batches");
  if (!data) throw new PayslipError("not_found");
  const stats = await statsFor(ctx, [batchId]);
  let paused = false;
  if (data.status === "sending") {
    const res = await ctx.db.rpc("payslip_batch_paused", { p_org: ctx.orgId, p_batch: batchId });
    if (res.error) failPayslip(res.error, "payslip_batch_paused");
    paused = res.data === true;
  }
  return { batch: toBatch(data, stats.get(batchId) ?? EMPTY_STATS, paused) };
}

export type CreateBatchInput = {
  period: string;
  kind: PayslipBatchKind;
  label: string;
  documentName: string;
  message?: string;
  dueDate?: string;
  linkDays?: number;
  reminderDays?: number[];
  escalateAfterDays?: number | null;
  sourceKind: "split_pdf" | "zip" | "files";
  sourceName?: string | null;
  sourceSha256?: string | null;
  sourcePages?: number | null;
  sourceSigned?: boolean;
};

export async function createPayslipBatch(
  ctx: PeopleContext,
  input: CreateBatchInput,
  maskName: (v: string | null | undefined) => string | null,
): Promise<{ batchId: string }> {
  const payload: Record<string, unknown> = { ...input, sourceName: maskName(input.sourceName) };
  for (const k of Object.keys(payload)) if (payload[k] === undefined) delete payload[k];
  if (payload.escalateAfterDays === null) delete payload.escalateAfterDays;
  const { data, error } = await ctx.db.rpc("create_payslip_batch", {
    p_org: ctx.orgId,
    p_payload: payload,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "create_payslip_batch");
  return { batchId: String(data) };
}

export async function updatePayslipBatch(
  ctx: PeopleContext,
  batchId: string,
  patch: Record<string, unknown>,
): Promise<{ ok: true }> {
  const { error } = await ctx.db.rpc("update_payslip_batch", {
    p_org: ctx.orgId,
    p_batch: batchId,
    p_patch: patch,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "update_payslip_batch");
  return { ok: true };
}

export async function sendPayslipBatch(ctx: PeopleContext, batchId: string) {
  const newLink = linkFactory();
  const { error } = await ctx.db.rpc("start_payslip_batch_send", {
    p_org: ctx.orgId,
    p_batch: batchId,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "start_payslip_batch_send");
  return dispatchReadyNow(ctx, batchId, newLink);
}

export async function cancelPayslipBatch(ctx: PeopleContext, batchId: string) {
  const { data, error } = await ctx.db.rpc("cancel_payslip_batch", {
    p_org: ctx.orgId,
    p_batch: batchId,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "cancel_payslip_batch");
  const d = (data ?? {}) as Raw;
  const paths = Array.isArray(d.objectPaths) ? (d.objectPaths as string[]) : [];
  await removePayslipObjects(paths);
  return { cancelled: Number(d.cancelled ?? 0), viewedCount: Number(d.viewedCount ?? 0) };
}

export async function retryPayslipItems(ctx: PeopleContext, batchId: string, itemIds: string[]) {
  const { data, error } = await ctx.db.rpc("retry_payslip_items", {
    p_org: ctx.orgId,
    p_batch: batchId,
    p_items: itemIds,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "retry_payslip_items");
  return { retried: Number(data ?? 0) };
}

export async function resumePayslipBatchSend(ctx: PeopleContext, batchId: string) {
  const newLink = linkFactory();
  const { error } = await ctx.db.rpc("resume_payslip_batch_send", {
    p_org: ctx.orgId,
    p_batch: batchId,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "resume_payslip_batch_send");
  return dispatchReadyNow(ctx, batchId, newLink);
}

/** Dispatches the item created by a replacement right away (it is `ready`). */
export async function dispatchItemNow(ctx: PeopleContext, batchId: string, itemId: string) {
  return dispatchReadyNow(ctx, batchId, linkFactory(), [itemId]);
}

// ---------------------------------------------------------------------------
// Items
// ---------------------------------------------------------------------------

const ITEM_COLUMNS =
  "id, batch_id, employee_id, full_name, file_number, department_id, department_name, location_id, manager_id, employee_stage, item_status, match_method, page_from, page_to, source_entry, error_code, file_id, file_sha256, scan_status, recipient_id, recipient_status, display_status, overdue, sent_on, signed_at, signed_on, declined_at, decline_reason, reminded_at, has_evidence, has_offline, link_expires_at, link_viewed_at, void_reason, created_at";

function toItem(r: Raw): PayslipItemRow {
  return {
    id: String(r.id),
    batchId: String(r.batch_id),
    employeeId: String(r.employee_id),
    fullName: String(r.full_name ?? ""),
    fileNumber: num(r.file_number),
    departmentId: str(r.department_id),
    departmentName: str(r.department_name),
    locationId: str(r.location_id),
    managerId: str(r.manager_id),
    employeeStage: String(r.employee_stage ?? ""),
    itemStatus: r.item_status as PayslipItemRow["itemStatus"],
    matchMethod: r.match_method as PayslipItemRow["matchMethod"],
    pageFrom: num(r.page_from),
    pageTo: num(r.page_to),
    sourceEntry: str(r.source_entry),
    errorCode: str(r.error_code),
    fileId: String(r.file_id),
    fileSha256: str(r.file_sha256),
    scanStatus: str(r.scan_status),
    recipientId: str(r.recipient_id),
    recipientStatus: str(r.recipient_status),
    displayStatus: str(r.display_status),
    overdue: r.overdue === true,
    sentOn: str(r.sent_on),
    signedAt: str(r.signed_at),
    signedOn: str(r.signed_on),
    declinedAt: str(r.declined_at),
    declineReason: str(r.decline_reason),
    remindedAt: str(r.reminded_at),
    hasEvidence: r.has_evidence === true,
    hasOffline: r.has_offline === true,
    linkExpiresAt: str(r.link_expires_at),
    linkViewedAt: str(r.link_viewed_at),
    voidReason: str(r.void_reason),
    createdAt: String(r.created_at),
  };
}

// The view's rows are built by PostgREST; `query` is its builder (loose type on purpose).
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function applyFilter(query: any, filter: PayslipItemFilter) {
  let q = query;
  switch (filter.status) {
    case "pending":
      q = q.eq("display_status", "pending");
      break;
    case "expired":
      q = q.eq("display_status", "expired");
      break;
    case "overdue":
      q = q.eq("overdue", true);
      break;
    case "viewed":
      q = q.eq("recipient_status", "pending").not("link_viewed_at", "is", null);
      break;
    case "signed":
      q = q.in("display_status", ["signed", "evidence_pending"]);
      break;
    case "declined":
    case "signed_offline":
    case "cancelled":
      q = q.eq("display_status", filter.status);
      break;
    case "ready":
    case "failed":
    case "replaced":
    case "voided":
      q = q.eq("item_status", filter.status);
      break;
    case "waiting_scan":
      q = q.eq("item_status", "ready").eq("scan_status", "pending");
      break;
  }
  if (filter.departmentId) q = q.eq("department_id", filter.departmentId);
  if (filter.locationId) q = q.eq("location_id", filter.locationId);
  if (filter.managerId) q = q.eq("manager_id", filter.managerId);
  if (filter.search) {
    const term = filter.search.replace(/[%_,()*\\]/g, " ").trim();
    if (/^\d+$/.test(term)) q = q.eq("file_number", Number(term));
    else if (term) q = q.ilike("full_name", `%${term}%`);
  }
  return q;
}

export async function listPayslipItems(
  ctx: PeopleContext,
  batchId: string,
  filter: PayslipItemFilter,
  page: number,
  pageSize: number,
): Promise<{ rows: PayslipItemRow[]; total: number }> {
  const from = page * pageSize;
  const base = ctx.db
    .from("payslip_item_rows")
    .select(ITEM_COLUMNS, { count: "exact" })
    .eq("organization_id", ctx.orgId)
    .eq("batch_id", batchId);
  const { data, error, count } = await applyFilter(base, filter)
    .order("full_name")
    .order("id")
    .range(from, from + pageSize - 1)
    .returns();
  if (error) failPayslip(error, "payslip_item_rows");
  return { rows: ((data ?? []) as Raw[]).map(toItem), total: count ?? 0 };
}

/** Every item of a batch (for the wizard resume and the CSV), capped at the batch limit. */
async function allItems(ctx: PeopleContext, batchId: string): Promise<PayslipItemRow[]> {
  const raw = await fetchAllPages<Raw>(
    (from, to) =>
      ctx.db
        .from("payslip_item_rows")
        .select(ITEM_COLUMNS)
        .eq("organization_id", ctx.orgId)
        .eq("batch_id", batchId)
        .order("full_name")
        .order("id")
        .range(from, to)
        .returns<Raw[]>(),
    5000,
  );
  return raw.map(toItem);
}

export async function listAllPayslipItems(ctx: PeopleContext, batchId: string) {
  return { rows: await allItems(ctx, batchId) };
}

export async function exportPayslipBatchCsv(ctx: PeopleContext, batchId: string, locale: string) {
  const [{ batch }, rows] = await Promise.all([
    getPayslipBatch(ctx, batchId),
    allItems(ctx, batchId),
  ]);
  return {
    fileName: `${locale === "en" ? "payslips" : "recibos"}-${batch.period.slice(0, 7)}-${batch.kind}.csv`,
    csv: csvForPayslipItems(rows, locale),
  };
}

function toOption(r: Raw): PayslipEmployeeOption {
  return {
    employeeId: String(r.employee_id),
    fullName: String(r.full_name ?? ""),
    fileNumber: num(r.file_number),
    departmentName: str(r.department_name),
    stage: String(r.stage ?? ""),
    contractType: str(r.contract_type),
    hasEmail: r.has_email === true,
    eligible: r.eligible !== false,
    exitDate: null,
  };
}

export async function getMissingPayslipEmployees(ctx: PeopleContext, batchId: string) {
  const { data, error } = await ctx.db.rpc("payslip_missing_employees", {
    p_org: ctx.orgId,
    p_batch: batchId,
  });
  if (error) failPayslip(error, "payslip_missing_employees");
  return { rows: ((data ?? []) as Raw[]).map(toOption) };
}

export async function listPayslipEmployees(ctx: PeopleContext, period: string) {
  const { data, error } = await ctx.db.rpc("payslip_eligible_employees", {
    p_org: ctx.orgId,
    p_period: period,
  });
  if (error) failPayslip(error, "payslip_eligible_employees");
  return { rows: ((data ?? []) as Raw[]).map(toOption) };
}

export async function removePayslipItem(ctx: PeopleContext, itemId: string) {
  const { data, error } = await ctx.db.rpc("remove_payslip_item", {
    p_org: ctx.orgId,
    p_item: itemId,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "remove_payslip_item");
  if (typeof data === "string") await removePayslipObjects([data]);
  return { ok: true as const };
}

export async function voidPayslipItem(ctx: PeopleContext, itemId: string, reason: string) {
  const { error } = await ctx.db.rpc("void_payslip_item", {
    p_org: ctx.orgId,
    p_item: itemId,
    p_reason: reason,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "void_payslip_item");
  return { ok: true as const };
}

export async function cancelPayslipItem(ctx: PeopleContext, itemId: string, reason?: string) {
  const { data, error } = await ctx.db.rpc("cancel_payslip_item", {
    p_org: ctx.orgId,
    p_item: itemId,
    p_reason: reason ?? null,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "cancel_payslip_item");
  return { viewed: data === true };
}

// ---------------------------------------------------------------------------
// Recipient actions (B6 RPCs, permission by the recipient module)
// ---------------------------------------------------------------------------

export async function remindPayslip(ctx: PeopleContext, recipientId: string) {
  const { data, error } = await ctx.db.rpc("remind_document", {
    p_org: ctx.orgId,
    p_recipient: recipientId,
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "remind_document");
  return { remindedAt: String(data) };
}

async function batchLinkDays(ctx: PeopleContext, recipientId: string): Promise<number> {
  const { data, error } = await ctx.db
    .from("payslip_batch_items")
    .select("batch_id")
    .eq("organization_id", ctx.orgId)
    .eq("recipient_id", recipientId)
    .maybeSingle<Raw>();
  if (error) failPayslip(error, "payslip_batch_items");
  if (!data) throw new PayslipError("not_found");
  const batch = await ctx.db
    .from("payslip_batches")
    .select("link_days")
    .eq("organization_id", ctx.orgId)
    .eq("id", String(data.batch_id))
    .maybeSingle<Raw>();
  if (batch.error) failPayslip(batch.error, "payslip_batches");
  return Number(batch.data?.link_days ?? 30);
}

export async function reissuePayslipLink(ctx: PeopleContext, recipientId: string) {
  const newLink = linkFactory();
  const days = await batchLinkDays(ctx, recipientId);
  const link = await newLink();
  const { data, error } = await ctx.db.rpc("issue_signature_link", {
    p_org: ctx.orgId,
    p_recipient: recipientId,
    p_token_nonce: link.nonce,
    p_token_hash: link.tokenHash,
    p_expires_at: new Date(Date.now() + days * DAY_MS).toISOString(),
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "issue_signature_link");
  return { linkId: String(data) };
}

export async function remindPayslipRecipients(
  ctx: PeopleContext,
  batchId: string,
  recipientIds: string[],
) {
  const { data, error } = await ctx.db.rpc("remind_payslip_recipients", {
    p_org: ctx.orgId,
    p_batch: batchId,
    p_recipients: [...new Set(recipientIds)],
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "remind_payslip_recipients");
  const d = (data ?? {}) as Raw;
  return {
    reminded: Number(d.reminded ?? 0),
    rateLimited: Number(d.rateLimited ?? 0),
    skipped: Number(d.skipped ?? 0),
  };
}

export async function reissuePayslipLinks(
  ctx: PeopleContext,
  batchId: string,
  recipientIds: string[],
) {
  const newLink = linkFactory();
  const { data, error } = await ctx.db.rpc("reissue_payslip_links", {
    p_org: ctx.orgId,
    p_batch: batchId,
    p_links: await recipientLinks([...new Set(recipientIds)], newLink),
    p_ip: ctx.ip,
  });
  if (error) failPayslip(error, "reissue_payslip_links");
  const d = (data ?? {}) as Raw;
  return {
    issued: Number(d.issued ?? 0),
    rateLimited: Number(d.rateLimited ?? 0),
    skipped: Number(d.skipped ?? 0),
  };
}

export async function listPayslipEvents(
  ctx: PeopleContext,
  recipientId: string,
): Promise<{ events: PayslipEventRow[] }> {
  const { data, error } = await ctx.db.rpc("list_signature_events", {
    p_org: ctx.orgId,
    p_recipient: recipientId,
  });
  if (error) failPayslip(error, "list_signature_events");
  return {
    events: ((data ?? []) as Raw[]).map((r) => ({
      type: String(r.type),
      occurredAt: String(r.occurred_at),
      ip: str(r.ip),
      userAgent: str(r.user_agent),
      actorName: str(r.actor_name),
    })),
  };
}

export type PayslipDownloadKind = "payslip" | "evidence" | "offline";

const DOWNLOAD_KIND = {
  payslip: "document_recipient",
  evidence: "signature_evidence",
  offline: "signature_offline",
} as const;

export async function downloadPayslipFile(
  ctx: PeopleContext,
  kind: PayslipDownloadKind,
  recipientId: string,
) {
  return getFileDownloadUrl(ctx, { kind: DOWNLOAD_KIND[kind], id: recipientId });
}

/** Payslips of one employee (record panel, T10). */
export async function listEmployeePayslips(
  ctx: PeopleContext,
  employeeId: string,
): Promise<{ rows: EmployeePayslipRow[] }> {
  const { data, error } = await ctx.db
    .from("payslip_item_rows")
    .select(
      "id, batch_id, item_status, display_status, recipient_id, has_evidence, has_offline, signed_on, created_at",
    )
    .eq("organization_id", ctx.orgId)
    .eq("employee_id", employeeId)
    .order("created_at", { ascending: false })
    .limit(500)
    .returns<Raw[]>();
  if (error) failPayslip(error, "payslip_item_rows");
  const items = data ?? [];
  const batchIds = [...new Set(items.map((r) => String(r.batch_id)))];
  const batches = new Map<string, Raw>();
  if (batchIds.length > 0) {
    const res = await ctx.db
      .from("payslip_batches")
      .select("id, period, kind, label")
      .eq("organization_id", ctx.orgId)
      .in("id", batchIds)
      .returns<Raw[]>();
    if (res.error) failPayslip(res.error, "payslip_batches");
    for (const b of res.data ?? []) batches.set(String(b.id), b);
  }
  const rows = items
    .filter((r) => batches.has(String(r.batch_id)))
    .map((r) => {
      const b = batches.get(String(r.batch_id)) as Raw;
      return {
        itemId: String(r.id),
        batchId: String(r.batch_id),
        period: String(b.period),
        kind: b.kind as PayslipBatchKind,
        label: String(b.label),
        itemStatus: r.item_status as EmployeePayslipRow["itemStatus"],
        displayStatus: str(r.display_status),
        recipientId: str(r.recipient_id),
        hasEvidence: r.has_evidence === true,
        hasOffline: r.has_offline === true,
        signedOn: str(r.signed_on),
      };
    })
    .sort((a, b) => b.period.localeCompare(a.period));
  return { rows };
}

export { DISPATCH_NOW };

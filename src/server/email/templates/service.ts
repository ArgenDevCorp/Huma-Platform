/**
 * Templates and sends from the app (B4 T5). Reads go through RLS with the user's token
 * (`email_templates`: templates:view); every write is one of the T1 RPCs, which check the
 * permission again, resolve recipients by id inside the organization and enqueue in the same
 * transaction. Nothing here takes an address from the client.
 *
 * `send_email_template` returns how many rows it enqueued, not their ids, so there is no
 * `sendSoon(outboxId)` here: the cron (`email.drain`, every minute) sends them.
 */
import { sendSoon } from "../send-now";
import type {
  CatalogTemplateRow,
  EmailHistoryRow,
  EmailRecipient,
  EmailStatus,
  EmailTemplateKind,
  EmailTemplateRow,
  EmailTemplatesList,
  TemplateRef,
} from "@/lib/email-templates/types";
import type { PeopleContext } from "../../people/context";
import { EMAIL_TEMPLATE_CATALOG, catalogTemplate, type CatalogTemplate } from "./catalog";
import { EmailTemplateError, failTemplateDb } from "./errors";

type Raw = Record<string, unknown>;

export type TemplateFields = { name: string; subject: string; body: string };
export type SendParams = { eventDate?: string; eventTitle?: string };

const COLUMNS = "id, source_key, name, subject, body, kind, category, archived_at, updated_at";
const LIST_LIMIT = 500;

/**
 * The HR signature cannot be filled by the queue (it is not a server variable). When a
 * catalog entry is copied, it becomes the same text the old dialog filled in, with the
 * company name as a variable the server does fill.
 */
export const HR_SIGNATURE_TEXT = "Equipo de Personas · {{empresa}}";

export function adoptedBody(entry: CatalogTemplate): string {
  return entry.body.replace(/\{\{\s*firma_rrhh\s*\}\}/g, HR_SIGNATURE_TEXT);
}

function str(v: unknown): string {
  return typeof v === "string" ? v : "";
}

export function toTemplateRow(r: Raw): EmailTemplateRow {
  const kind = str(r.kind);
  return {
    id: str(r.id),
    sourceKey: typeof r.source_key === "string" ? r.source_key : null,
    name: str(r.name),
    subject: str(r.subject),
    body: str(r.body),
    kind: (kind === "copy" || kind === "huma" ? kind : "original") as EmailTemplateKind,
    category: typeof r.category === "string" ? r.category : null,
    catalogDesc:
      typeof r.source_key === "string" ? (catalogTemplate(r.source_key)?.desc ?? null) : null,
    updatedAt: str(r.updated_at),
  };
}

/**
 * Templates of the company (not archived, newest first) plus the catalog entries it never
 * copied. A catalog entry whose copy was archived stays hidden ("deleted").
 */
export function splitTemplates(rows: Raw[]): EmailTemplatesList {
  const usedKeys = new Set(
    rows.map((r) => r.source_key).filter((k): k is string => typeof k === "string"),
  );
  const templates = rows.filter((r) => r.archived_at == null).map(toTemplateRow);
  const catalog: CatalogTemplateRow[] = EMAIL_TEMPLATE_CATALOG.filter(
    (e) => !usedKeys.has(e.key),
  ).map((e) => ({ ...e, body: adoptedBody(e) }));
  return { templates, catalog };
}

export async function listEmailTemplates(ctx: PeopleContext): Promise<EmailTemplatesList> {
  const { data, error } = await ctx.db
    .from("email_templates")
    .select(COLUMNS)
    .eq("organization_id", ctx.orgId)
    .order("updated_at", { ascending: false })
    .order("id")
    .limit(LIST_LIMIT)
    .returns<Raw[]>();
  if (error) failTemplateDb(error, "list");
  return splitTemplates(data ?? []);
}

/**
 * Id of the company's copy of a catalog entry: an existing non-archived copy, or a new one
 * (`copy_email_template`, templates:edit). The content always comes from the server catalog.
 */
async function adoptCatalog(ctx: PeopleContext, key: string): Promise<string> {
  const entry = catalogTemplate(key);
  if (!entry) throw new EmailTemplateError("not_found");
  const { data: existing, error: readError } = await ctx.db
    .from("email_templates")
    .select("id")
    .eq("organization_id", ctx.orgId)
    .eq("source_key", key)
    .is("archived_at", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .returns<Raw[]>();
  if (readError) failTemplateDb(readError, "adopt.read");
  const found = existing?.[0];
  if (found) return str(found.id);
  const { data, error } = await ctx.db.rpc("copy_email_template", {
    p_org: ctx.orgId,
    p_source_key: key,
    p_fields: { name: entry.name, subject: entry.subject, body: adoptedBody(entry) },
    p_ip: ctx.ip,
  });
  if (error) failTemplateDb(error, "adopt.copy");
  return str(data);
}

async function resolveTemplateId(ctx: PeopleContext, ref: TemplateRef): Promise<string> {
  return "templateId" in ref ? ref.templateId : adoptCatalog(ctx, ref.sourceKey);
}

export async function createEmailTemplate(
  ctx: PeopleContext,
  fields: TemplateFields,
): Promise<{ id: string }> {
  const { data, error } = await ctx.db.rpc("create_email_template", {
    p_org: ctx.orgId,
    p_fields: fields,
    p_ip: ctx.ip,
  });
  if (error) failTemplateDb(error, "create");
  return { id: str(data) };
}

/** Edits a template; a catalog entry is copied first (the copy keeps `source_key`). */
export async function updateEmailTemplate(
  ctx: PeopleContext,
  ref: TemplateRef,
  fields: TemplateFields,
): Promise<{ id: string }> {
  const id = await resolveTemplateId(ctx, ref);
  const { error } = await ctx.db.rpc("update_email_template", {
    p_org: ctx.orgId,
    p_template: id,
    p_fields: fields,
    p_ip: ctx.ip,
  });
  if (error) failTemplateDb(error, "update");
  return { id };
}

/** "Delete" = archive (there is no hard delete): history keeps pointing at the row. */
export async function archiveEmailTemplate(
  ctx: PeopleContext,
  ref: TemplateRef,
): Promise<{ ok: true }> {
  const id = await resolveTemplateId(ctx, ref);
  const { error } = await ctx.db.rpc("archive_email_template", {
    p_org: ctx.orgId,
    p_template: id,
    p_archived: true,
    p_ip: ctx.ip,
  });
  if (error) failTemplateDb(error, "archive");
  return { ok: true };
}

/** Enqueues the template for people of the organization (ids only; the RPC resolves mails). */
export async function sendEmailTemplate(
  ctx: PeopleContext,
  input: { ref: TemplateRef; recipients: EmailRecipient[]; params?: SendParams },
): Promise<{ queued: number; templateId: string }> {
  const templateId = await resolveTemplateId(ctx, input.ref);
  const params: Record<string, string> = {};
  if (input.params?.eventDate) params.eventDate = input.params.eventDate;
  if (input.params?.eventTitle) params.eventTitle = input.params.eventTitle;
  const { data, error } = await ctx.db.rpc("send_email_template", {
    p_org: ctx.orgId,
    p_template: templateId,
    p_recipients: input.recipients.map((r) => ({ type: r.type, id: r.id })),
    p_params: params,
    p_ip: ctx.ip,
  });
  if (error) failTemplateDb(error, "send");
  return { queued: typeof data === "number" ? data : Number(data ?? 0), templateId };
}

const STATUSES: readonly EmailStatus[] = [
  "queued",
  "sending",
  "sent",
  "failed",
  "suppressed",
  "suppressed_env",
];

export function toHistoryRow(r: Raw): EmailHistoryRow {
  const status = str(r.status) as EmailStatus;
  const recipientType = str(r.recipient_type);
  return {
    id: str(r.id),
    kind: str(r.kind),
    templateKey: typeof r.template_key === "string" ? r.template_key : null,
    templateName: typeof r.template_name === "string" ? r.template_name : null,
    recipientType:
      recipientType === "employee" || recipientType === "member" ? recipientType : "system",
    recipientName: typeof r.recipient_name === "string" ? r.recipient_name : null,
    toAddress: typeof r.to_address === "string" ? r.to_address : null,
    status: STATUSES.includes(status) ? status : "failed",
    attempts: typeof r.attempts === "number" ? r.attempts : 0,
    lastErrorCode: typeof r.last_error_code === "string" ? r.last_error_code : null,
    createdAt: str(r.created_at),
    sentAt: typeof r.sent_at === "string" ? r.sent_at : null,
    suppressed: r.suppressed === true,
  };
}

/** Send history of the company (owner/admin: the RPC answers 42501 to anyone else). */
export async function listEmailHistory(
  ctx: PeopleContext,
  input: { before?: string },
): Promise<{ rows: EmailHistoryRow[] }> {
  if (ctx.role !== "owner" && ctx.role !== "admin") throw new EmailTemplateError("forbidden");
  const { data, error } = await ctx.db.rpc("list_email_outbox", {
    p_org: ctx.orgId,
    p_limit: 100,
    p_before: input.before ?? null,
  });
  if (error) failTemplateDb(error, "history");
  return { rows: ((data ?? []) as Raw[]).map(toHistoryRow) };
}

export type EmailTemplateVersionRow = {
  id: string;
  version: number;
  name: string;
  subject: string;
  createdAt: string;
};

/** B16: versions of a template (RLS: templates:view), newest first, without bodies. */
export async function listEmailTemplateVersions(
  ctx: PeopleContext,
  templateId: string,
): Promise<{ rows: EmailTemplateVersionRow[] }> {
  const { data, error } = await ctx.db
    .from("email_template_versions")
    .select("id, version, name, subject, created_at")
    .eq("organization_id", ctx.orgId)
    .eq("template_id", templateId)
    .order("version", { ascending: false })
    .limit(50)
    .returns<Raw[]>();
  if (error) failTemplateDb(error, "versions");
  return {
    rows: (data ?? []).map((r) => ({
      id: str(r.id),
      version: typeof r.version === "number" ? r.version : 0,
      name: str(r.name),
      subject: str(r.subject),
      createdAt: str(r.created_at),
    })),
  };
}

export async function getEmailTemplateVersion(
  ctx: PeopleContext,
  versionId: string,
): Promise<{ id: string; version: number; name: string; subject: string; body: string }> {
  const { data, error } = await ctx.db
    .from("email_template_versions")
    .select("id, version, name, subject, body")
    .eq("organization_id", ctx.orgId)
    .eq("id", versionId)
    .maybeSingle<Raw>();
  if (error) failTemplateDb(error, "version");
  if (!data) throw new EmailTemplateError("not_found");
  return {
    id: str(data.id),
    version: typeof data.version === "number" ? data.version : 0,
    name: str(data.name),
    subject: str(data.subject),
    body: str(data.body),
  };
}

/** B16: queues the saved template to the caller (the RPC resolves the address from auth.uid()). */
export async function sendEmailTemplateTest(
  ctx: PeopleContext,
  templateId: string,
): Promise<{ ok: true }> {
  const { data, error } = await ctx.db.rpc("send_email_template_test", {
    p_org: ctx.orgId,
    p_template: templateId,
    p_ip: ctx.ip,
  });
  if (error) failTemplateDb(error, "test");
  await sendSoon(typeof data === "string" ? data : null);
  return { ok: true };
}

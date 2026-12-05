/**
 * Company side of the electronic acknowledgement (docs/B6-DESIGN.md §2.4, §7.2): preview,
 * send for signature, link reissue, paper signature, timeline. The module guard already ran
 * in `requireModule`; every write is a security-definer RPC that checks the permission again.
 */
import type { DocCategorySlug } from "@/lib/doc-categories";
import { DOCUMENT_FILE_TYPES, PREBOARDING_FILE_TYPES } from "@/lib/files/limits";
import type { SignatureEventRow, SignaturePreviewRow } from "@/lib/signatures/types";
import { orgToday } from "@/lib/org-today";
import { sendSoon } from "../email/send-now";
import { serverEnv } from "../env";
import { storeThenCommit } from "../files/service";
import { documentObjectPath, employeeObjectPath, uploadObject } from "../files/storage";
import { rpcFile, validateUpload } from "../files/upload";
import { newDerivedLink } from "../links";
import type { PeopleContext } from "../people/context";
import { SignatureError, failSignature } from "./errors";

const DAY_MS = 86_400_000;
/** Mails sent right away after a send; the rest go out with the cron drain. */
const SEND_NOW_MAX = 20;
/** Paper scans: PDF or image (same set as preboarding uploads). */
const PAPER_SCAN_TYPES = PREBOARDING_FILE_TYPES;

function linkSecret(): string {
  try {
    return serverEnv.linkSigningSecret;
  } catch {
    console.error("signature.link_secret_missing");
    throw new SignatureError("link_secret_missing");
  }
}

export async function previewSignatureRecipients(
  ctx: PeopleContext,
  employeeIds: string[],
): Promise<{ rows: SignaturePreviewRow[] }> {
  const { data, error } = await ctx.db.rpc("signature_send_preview", {
    p_org: ctx.orgId,
    p_employees: [...new Set(employeeIds)],
  });
  if (error) failSignature(error, "signature_send_preview");
  const rows = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    employeeId: String(r.employee_id),
    hasEmail: r.has_email === true,
    usesPersonal: r.uses_personal === true,
  }));
  return { rows };
}

export type SendForSignatureInput = {
  name: string;
  category: DocCategorySlug;
  message?: string;
  dueDate?: string;
  recipientIds: string[];
  expiresInDays: number;
  file: File;
};

export async function sendDocumentForSignature(
  ctx: PeopleContext,
  input: SendForSignatureInput,
): Promise<{ documentId: string; count: number }> {
  if (input.dueDate && input.dueDate < orgToday(ctx.timezone)) throw new SignatureError("invalid");
  const secret = linkSecret();
  const recipients = [...new Set(input.recipientIds)];
  const links = await Promise.all(
    recipients.map(async (employeeId) => {
      const link = await newDerivedLink("signature", secret);
      return { employeeId, tokenNonce: link.nonce, tokenHash: link.tokenHash };
    }),
  );
  const expiresAt = new Date(Date.now() + input.expiresInDays * DAY_MS).toISOString();
  const upload = await validateUpload(input.file, DOCUMENT_FILE_TYPES);
  const result = await storeThenCommit(
    upload,
    documentObjectPath(ctx.orgId, upload.id),
    (p, u) => uploadObject(p, u.bytes, u.mime),
    async () => {
      const { data, error } = await ctx.db.rpc("send_document_for_signature", {
        p_org: ctx.orgId,
        p_document: {
          name: input.name,
          category: input.category,
          message: input.message || null,
          dueDate: input.dueDate ?? null,
        },
        p_file: rpcFile(upload),
        p_links: links,
        p_expires_at: expiresAt,
        p_ip: ctx.ip,
      });
      if (error) failSignature(error, "send_document_for_signature");
      return (data ?? {}) as { documentId?: string; outboxIds?: string[] };
    },
  );
  for (const id of (result.outboxIds ?? []).slice(0, SEND_NOW_MAX)) await sendSoon(id);
  return { documentId: String(result.documentId), count: recipients.length };
}

export async function issueSignatureLink(
  ctx: PeopleContext,
  input: { recipientId: string; expiresInDays: number },
): Promise<{ linkId: string }> {
  const link = await newDerivedLink("signature", linkSecret());
  const { data, error } = await ctx.db.rpc("issue_signature_link", {
    p_org: ctx.orgId,
    p_recipient: input.recipientId,
    p_token_nonce: link.nonce,
    p_token_hash: link.tokenHash,
    p_expires_at: new Date(Date.now() + input.expiresInDays * DAY_MS).toISOString(),
    p_ip: ctx.ip,
  });
  if (error) failSignature(error, "issue_signature_link");
  // The request mail is queued by the RPC; the cron drain sends it within a minute.
  return { linkId: String(data) };
}

export async function markDocumentSignedOffline(
  ctx: PeopleContext,
  input: { recipientId: string; file: File },
): Promise<{ signedOn: string }> {
  // The record the scan goes to is read from the database, never taken from the client.
  const { data: row, error: readError } = await ctx.db
    .from("document_recipients")
    .select("employee_id")
    .eq("organization_id", ctx.orgId)
    .eq("id", input.recipientId)
    .maybeSingle<{ employee_id: string }>();
  if (readError) failSignature(readError, "document_recipients");
  if (!row) throw new SignatureError("not_found");
  const upload = await validateUpload(input.file, PAPER_SCAN_TYPES);
  const signedOn = await storeThenCommit(
    upload,
    employeeObjectPath(ctx.orgId, row.employee_id, upload.id),
    (p, u) => uploadObject(p, u.bytes, u.mime),
    async () => {
      const { data, error } = await ctx.db.rpc("mark_document_signed_offline", {
        p_org: ctx.orgId,
        p_recipient: input.recipientId,
        p_file: rpcFile(upload),
        p_ip: ctx.ip,
      });
      if (error) failSignature(error, "mark_document_signed_offline");
      return String(data);
    },
  );
  return { signedOn };
}

export async function listSignatureEvents(
  ctx: PeopleContext,
  recipientId: string,
): Promise<{ events: SignatureEventRow[] }> {
  const { data, error } = await ctx.db.rpc("list_signature_events", {
    p_org: ctx.orgId,
    p_recipient: recipientId,
  });
  if (error) failSignature(error, "list_signature_events");
  const events = ((data ?? []) as Record<string, unknown>[]).map((r) => ({
    type: String(r.type),
    occurredAt: String(r.occurred_at),
    ip: typeof r.ip === "string" ? r.ip : null,
    userAgent: typeof r.user_agent === "string" ? r.user_agent : null,
    actorName: typeof r.actor_name === "string" ? r.actor_name : null,
  }));
  return { events };
}

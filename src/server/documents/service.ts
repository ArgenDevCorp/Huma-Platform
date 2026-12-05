/**
 * Documents sent for signature (design 3.2). E-signature stays manual: HR marks a recipient as
 * signed and the RPC files the record entry in the same transaction.
 */
import type { DocCategorySlug } from "@/lib/doc-categories";
import { DOCUMENT_COLUMNS, toDocumentRow } from "@/lib/files/mapping";
import { DOCUMENT_FILE_TYPES } from "@/lib/files/limits";
import type { DocumentRow } from "@/lib/files/types";
import { orgToday } from "@/lib/org-today";
import { FileError, failFileDb } from "../files/errors";
import { storeThenCommit } from "../files/service";
import { documentObjectPath, uploadObject } from "../files/storage";
import { rpcFile, validateUpload } from "../files/upload";
import type { PeopleContext } from "../people/context";
import { fetchAllPages } from "../people/roster";

type Raw = Record<string, unknown>;

const DOCUMENTS_CAP = 5000;

export async function listDocuments(ctx: PeopleContext): Promise<{ rows: DocumentRow[] }> {
  const raw = await fetchAllPages<Raw>(
    (from, to) =>
      ctx.db
        .from("document_rows")
        .select(DOCUMENT_COLUMNS)
        .eq("organization_id", ctx.orgId)
        .order("created_at", { ascending: false })
        .order("id")
        .range(from, to)
        .returns<Raw[]>(),
    DOCUMENTS_CAP,
  );
  const today = orgToday(ctx.timezone);
  return { rows: raw.map((r) => toDocumentRow(r, today)) };
}

export type CreateDocumentInput = {
  name: string;
  category: DocCategorySlug;
  message?: string;
  dueDate?: string;
  recipientIds: string[];
  file?: File;
};

export async function createDocument(
  ctx: PeopleContext,
  input: CreateDocumentInput,
): Promise<{ documentId: string; count: number }> {
  if (input.dueDate && input.dueDate < orgToday(ctx.timezone)) throw new FileError("invalid");
  const recipients = [...new Set(input.recipientIds)];
  const doc = {
    name: input.name,
    category: input.category,
    message: input.message || null,
    dueDate: input.dueDate ?? null,
  };
  const call = async (file: ReturnType<typeof rpcFile> | null) => {
    const { data, error } = await ctx.db.rpc("create_document", {
      p_org: ctx.orgId,
      p_document: doc,
      p_recipients: recipients,
      p_file: file,
      p_ip: ctx.ip,
    });
    if (error) failFileDb(error, "create_document");
    return { documentId: String(data), count: recipients.length };
  };

  if (!input.file) return call(null);
  const upload = await validateUpload(input.file, DOCUMENT_FILE_TYPES);
  return storeThenCommit(
    upload,
    documentObjectPath(ctx.orgId, upload.id),
    (p, u) => uploadObject(p, u.bytes, u.mime),
    () => call(rpcFile(upload)),
  );
}

export async function remindDocument(
  ctx: PeopleContext,
  recipientId: string,
): Promise<{ remindedAt: string }> {
  const { data, error } = await ctx.db.rpc("remind_document", {
    p_org: ctx.orgId,
    p_recipient: recipientId,
    p_ip: ctx.ip,
  });
  if (error) failFileDb(error, "remind_document");
  return { remindedAt: String(data) };
}

export async function cancelDocument(
  ctx: PeopleContext,
  recipientId: string,
): Promise<{ ok: true }> {
  const { error } = await ctx.db.rpc("cancel_document", {
    p_org: ctx.orgId,
    p_recipient: recipientId,
    p_ip: ctx.ip,
  });
  if (error) failFileDb(error, "cancel_document");
  return { ok: true };
}

export async function markDocumentSigned(
  ctx: PeopleContext,
  recipientId: string,
): Promise<{ signedOn: string }> {
  const { data, error } = await ctx.db.rpc("mark_document_signed", {
    p_org: ctx.orgId,
    p_recipient: recipientId,
    p_ip: ctx.ip,
  });
  if (error) failFileDb(error, "mark_document_signed");
  return { signedOn: String(data) };
}

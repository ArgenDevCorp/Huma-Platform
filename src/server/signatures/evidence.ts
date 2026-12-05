/**
 * Stores the constancia of an electronic signature (docs/B6-DESIGN.md §5): context from the
 * database → PDF in the Worker → object in the employee's record (`upsert: false`, uuid name)
 * → `signature_attach_evidence` (idempotent). Runs right after `signature_sign` (with
 * `waitUntil` when available) and again from the cron for whatever is left pending.
 */
import { getRequest } from "@tanstack/react-start/server";
import { employeeObjectPath, removeObject, uploadObject } from "../files/storage";
import { sha256Hex } from "../files/upload";
import { createAdminClient } from "../supabase";
import { buildEvidencePdf, evidenceContextSchema } from "./evidence-pdf";

export const EVIDENCE_FILE_NAME = "constancia-de-conformidad.pdf";

export type EvidenceDeps = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string } | null }>;
  upload: (path: string, bytes: Uint8Array<ArrayBuffer>, mime: string) => Promise<void>;
  remove: (path: string) => Promise<void>;
};

export const defaultEvidenceDeps = (): EvidenceDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  upload: uploadObject,
  remove: removeObject,
});

export type StoreEvidenceResult = "stored" | "exists" | "not_signed" | "failed";

export async function storeEvidence(
  recipientId: string,
  deps: EvidenceDeps = defaultEvidenceDeps(),
): Promise<StoreEvidenceResult> {
  const ctxRes = await deps.rpc("signature_evidence_context", { p_recipient: recipientId });
  if (ctxRes.error) {
    console.error("signature.evidence_context_failed", ctxRes.error.code);
    return "failed";
  }
  const raw = (ctxRes.data ?? {}) as Record<string, unknown>;
  if (raw.status !== "ok") return "not_signed";
  const parsed = evidenceContextSchema.safeParse(raw);
  if (!parsed.success) {
    console.error("signature.evidence_context_invalid", recipientId);
    return "failed";
  }
  const ctx = parsed.data;
  if (ctx.evidenceFileId) return "exists";

  const bytes = new Uint8Array(await buildEvidencePdf(ctx));
  const id = crypto.randomUUID();
  const path = employeeObjectPath(ctx.organizationId, ctx.employeeId, id);
  try {
    await deps.upload(path, bytes, "application/pdf");
  } catch {
    console.error("signature.evidence_upload_failed", recipientId);
    return "failed";
  }
  const attach = await deps.rpc("signature_attach_evidence", {
    p_recipient: recipientId,
    p_file: {
      id,
      originalName: EVIDENCE_FILE_NAME,
      mimeType: "application/pdf",
      sizeBytes: bytes.length,
      sha256: await sha256Hex(bytes),
      scanStatus: "skipped",
    },
  });
  if (attach.error) {
    await deps.remove(path);
    console.error("signature.evidence_attach_failed", attach.error.code);
    return "failed";
  }
  // Another request may have attached first: the extra object is left for the orphan job.
  return String(attach.data) === id ? "stored" : "exists";
}

type WaitUntilRequest = Request & { waitUntil?: (promise: Promise<unknown>) => void };

/** Generates the constancia after the response when the runtime allows it (like sendSoon). */
export async function storeEvidenceSoon(recipientId: string, timeoutMs = 8_000): Promise<void> {
  let request: WaitUntilRequest | null = null;
  try {
    request = (getRequest() as WaitUntilRequest | undefined) ?? null;
  } catch {
    request = null;
  }
  const work = storeEvidence(recipientId).catch(() => {
    console.error("signature.evidence_soon_error", recipientId);
  });
  if (typeof request?.waitUntil === "function") {
    request.waitUntil(work);
    return;
  }
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([work, new Promise<void>((r) => (timer = setTimeout(r, timeoutMs)))]);
  clearTimeout(timer);
}

/** Cron: up to `max` signed recipients without constancia, within the time budget. */
export async function runEvidenceJob(
  deps: EvidenceDeps = defaultEvidenceDeps(),
  { max = 5, budgetMs = 15_000 } = {},
): Promise<Record<StoreEvidenceResult, number>> {
  const report: Record<StoreEvidenceResult, number> = {
    stored: 0,
    exists: 0,
    not_signed: 0,
    failed: 0,
  };
  const { data, error } = await deps.rpc("signature_pending_evidence", { p_limit: max });
  if (error) {
    console.error("signature.evidence_pending_failed", error.code);
    return report;
  }
  const started = Date.now();
  for (const row of (data ?? []) as { recipient_id?: string }[]) {
    if (!row.recipient_id || Date.now() - started > budgetMs) break;
    report[await storeEvidence(row.recipient_id, deps)] += 1;
  }
  return report;
}

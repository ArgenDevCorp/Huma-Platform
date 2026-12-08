/**
 * Upload of one payslip (decisions 17, 20, 25, 44 and 46): B3 validation, active content
 * check, server-side download name (the browser's name never reaches the database), 1:1
 * identifier check and `add_payslip_item` / `replace_payslip_item`.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { maskDigitRuns } from "@/lib/payslips/cuil";
import { DOCUMENT_FILE_TYPES } from "@/lib/files/limits";
import type { PayslipBatchKind, PayslipMatchMethod } from "@/lib/payslips/types";
import { storeThenCommit } from "../files/service";
import { payslipObjectPath, uploadObject } from "../files/storage";
import { rpcFile, validateUpload, type ValidatedUpload } from "../files/upload";
import type { PeopleContext } from "../people/context";
import { PayslipError, failPayslip } from "./errors";
import { hasActiveContent } from "./pdf-guard";
import { verifyIdentifier } from "./match";
import { createAdminClient } from "../supabase";

const KIND_ES: Record<PayslipBatchKind, string> = {
  monthly: "mensual",
  sac: "sac",
  vacation: "vacaciones",
  final: "final",
  bonus: "bono",
  other: "otro",
};

/** `recibo-<AAAA-MM>-<tipo>-<legajo>.pdf` (`payslip-…` for `en`): no names, no CUIL. */
export function payslipDownloadName(
  period: string,
  kind: PayslipBatchKind,
  fileNumber: number | null,
  locale: string,
): string {
  const month = period.slice(0, 7);
  const en = locale === "en";
  const parts = [en ? "payslip" : "recibo", month, en ? kind : KIND_ES[kind]];
  if (fileNumber !== null) parts.push(String(fileNumber));
  return `${parts.join("-")}.pdf`;
}

/** Entry names go through `maskDigitRuns` and are cut to the column size (decision 17). */
export function safeSourceName(value: string | null | undefined): string | null {
  if (!value) return null;
  const masked = maskDigitRuns(value.replace(/[\r\n\t]/g, " ")).trim();
  return masked ? masked.slice(0, 150) : null;
}

export type UploadDeclared = {
  method: PayslipMatchMethod;
  cuil?: string | null;
  fileNumber?: number | null;
  source?: "text" | "file_name";
  pageFrom?: number;
  pageTo?: number;
  sourceEntry?: string | null;
};

type Raw = Record<string, unknown>;

/**
 * Reserves the object (id, sha256 and scan verdict computed here) with the service role, then
 * uploads it. `add_payslip_item` / `replace_payslip_item` only register a payslip that matches
 * its reservation, so a direct REST call cannot declare another hash or verdict, and a
 * reservation never consumed sends its object to the purge.
 */
export async function reserveAndUploadPayslip(
  orgId: string,
  path: string,
  upload: ValidatedUpload,
): Promise<void> {
  const admin = createAdminClient() as unknown as SupabaseClient;
  const { error } = await admin.rpc("payslip_reserve_upload", {
    p_org: orgId,
    p_file_id: upload.id,
    p_sha256: upload.sha256,
    p_scan_status: upload.scanStatus,
  });
  if (error) failPayslip(error, "payslip_reserve_upload");
  await uploadObject(path, upload.bytes, upload.mime);
}

async function uploadContext(ctx: PeopleContext, batchId: string, employeeId: string) {
  const [batch, employee, org] = await Promise.all([
    ctx.db
      .from("payslip_batches")
      .select("period, kind")
      .eq("organization_id", ctx.orgId)
      .eq("id", batchId)
      .maybeSingle<Raw>(),
    ctx.db
      .from("employees")
      .select("file_number")
      .eq("organization_id", ctx.orgId)
      .eq("id", employeeId)
      .maybeSingle<Raw>(),
    ctx.db.from("organizations").select("default_locale").eq("id", ctx.orgId).maybeSingle<Raw>(),
  ]);
  if (batch.error) failPayslip(batch.error, "payslip_batches");
  if (employee.error) failPayslip(employee.error, "employees");
  if (!batch.data || !employee.data) throw new PayslipError("not_found");
  return {
    period: String(batch.data.period),
    kind: batch.data.kind as PayslipBatchKind,
    fileNumber: typeof employee.data.file_number === "number" ? employee.data.file_number : null,
    locale: typeof org.data?.default_locale === "string" ? org.data.default_locale : "es",
  };
}

async function preparedUpload(ctx: PeopleContext, batchId: string, employeeId: string, file: File) {
  const meta = await uploadContext(ctx, batchId, employeeId);
  const upload = await validateUpload(file, DOCUMENT_FILE_TYPES);
  if (hasActiveContent(upload.bytes)) throw new PayslipError("pdf_active_content");
  upload.originalName = payslipDownloadName(meta.period, meta.kind, meta.fileNumber, meta.locale);
  return upload;
}

async function matchPayload(ctx: PeopleContext, employeeId: string, declared: UploadDeclared) {
  const verified = await verifyIdentifier(ctx, employeeId, declared);
  return {
    ...verified,
    ...(declared.method !== "manual" && declared.source ? { source: declared.source } : {}),
    ...(declared.pageFrom && declared.pageTo
      ? { pageFrom: declared.pageFrom, pageTo: declared.pageTo }
      : {}),
    ...(safeSourceName(declared.sourceEntry)
      ? { sourceEntry: safeSourceName(declared.sourceEntry) }
      : {}),
  };
}

export async function uploadPayslipItem(
  ctx: PeopleContext,
  input: { batchId: string; employeeId: string; declared: UploadDeclared; file: File },
): Promise<{ itemId: string }> {
  const upload = await preparedUpload(ctx, input.batchId, input.employeeId, input.file);
  const match = await matchPayload(ctx, input.employeeId, input.declared);
  const itemId = await storeThenCommit(
    upload,
    payslipObjectPath(ctx.orgId, upload.id),
    (p, u) => reserveAndUploadPayslip(ctx.orgId, p, u),
    async () => {
      const { data, error } = await ctx.db.rpc("add_payslip_item", {
        p_org: ctx.orgId,
        p_batch: input.batchId,
        p_employee: input.employeeId,
        p_file: rpcFile(upload),
        p_match: match,
        p_ip: ctx.ip,
      });
      if (error) failPayslip(error, "add_payslip_item");
      // null: identifier mismatch, counted in the database (decision 20).
      if (!data) throw new PayslipError("match_mismatch");
      return String(data);
    },
  );
  return { itemId };
}

export async function replacePayslipItemFile(
  ctx: PeopleContext,
  input: { itemId: string; declared: UploadDeclared; file: File },
): Promise<{ itemId: string; batchId: string }> {
  const { data: item, error } = await ctx.db
    .from("payslip_batch_items")
    .select("batch_id, employee_id")
    .eq("organization_id", ctx.orgId)
    .eq("id", input.itemId)
    .maybeSingle<Raw>();
  if (error) failPayslip(error, "payslip_batch_items");
  if (!item) throw new PayslipError("not_found");
  const batchId = String(item.batch_id);
  const employeeId = String(item.employee_id);
  const upload = await preparedUpload(ctx, batchId, employeeId, input.file);
  const match = await matchPayload(ctx, employeeId, input.declared);
  const itemId = await storeThenCommit(
    upload,
    payslipObjectPath(ctx.orgId, upload.id),
    (p, u) => reserveAndUploadPayslip(ctx.orgId, p, u),
    async () => {
      const res = await ctx.db.rpc("replace_payslip_item", {
        p_org: ctx.orgId,
        p_item: input.itemId,
        p_file: rpcFile(upload),
        p_match: match,
        p_ip: ctx.ip,
      });
      if (res.error) failPayslip(res.error, "replace_payslip_item");
      if (!res.data) throw new PayslipError("match_mismatch");
      return String(res.data);
    },
  );
  return { itemId, batchId };
}

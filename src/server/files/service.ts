/**
 * Records files and downloads (design 3.2, 3.4). One function per server function; the module
 * guard already ran in `requireModule`. Writes go through security-definer RPCs, reads through
 * RLS with the user's client.
 */
import type { DocCategorySlug } from "@/lib/doc-categories";
import {
  EMPLOYEE_FILE_COLUMNS,
  EMPLOYEE_FOLDER_COLUMNS,
  toEmployeeFileRow,
  toEmployeeFolderRow,
} from "@/lib/files/mapping";
import { ALLOWED_FILE_TYPES, RECORD_FILE_TYPES, type FileType } from "@/lib/files/limits";
import type { EmployeeFileRow, EmployeeFolderRow } from "@/lib/files/types";
import type { PeopleContext } from "../people/context";
import { FileError, failFileDb } from "./errors";
import { sanitizeFileName } from "./sanitize";
import { employeeObjectPath, removeObject, signDownload, uploadObject } from "./storage";
import { rpcFile, validateUpload, type ValidatedUpload } from "./upload";

type Raw = Record<string, unknown>;

export async function listEmployeeFiles(
  ctx: PeopleContext,
  employeeId: string,
): Promise<{ files: EmployeeFileRow[]; folders: EmployeeFolderRow[] }> {
  const [files, folders] = await Promise.all([
    ctx.db
      .from("employee_file_rows")
      .select(EMPLOYEE_FILE_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .eq("employee_id", employeeId)
      .order("created_at", { ascending: false })
      .order("id")
      .limit(1000)
      .returns<Raw[]>(),
    ctx.db
      .from("employee_folders")
      .select(EMPLOYEE_FOLDER_COLUMNS)
      .eq("organization_id", ctx.orgId)
      .eq("employee_id", employeeId)
      .order("created_at")
      .order("id")
      .limit(1000)
      .returns<Raw[]>(),
  ]);
  if (files.error) failFileDb(files.error, "employee_file_rows");
  if (folders.error) failFileDb(folders.error, "employee_folders");
  return {
    files: (files.data ?? []).map(toEmployeeFileRow),
    folders: (folders.data ?? []).map(toEmployeeFolderRow),
  };
}

/**
 * Upload → RPC, with compensation when the RPC fails (design 3.6). `run` receives the
 * validated upload after the object exists.
 */
export async function storeThenCommit<T>(
  upload: ValidatedUpload,
  path: string,
  store: (path: string, upload: ValidatedUpload) => Promise<void>,
  commit: () => Promise<T>,
): Promise<T> {
  await store(path, upload);
  try {
    return await commit();
  } catch (error) {
    await removeObject(path);
    throw error;
  }
}

export async function uploadEmployeeFile(
  ctx: PeopleContext,
  input: {
    employeeId: string;
    name: string;
    category?: DocCategorySlug;
    folderId?: string;
    file: File;
  },
): Promise<{ file: EmployeeFileRow }> {
  const upload = await validateUpload(input.file, RECORD_FILE_TYPES);
  const path = employeeObjectPath(ctx.orgId, input.employeeId, upload.id);
  const id = await storeThenCommit(
    upload,
    path,
    (p, u) => uploadObject(p, u.bytes, u.mime),
    async () => {
      const { data, error } = await ctx.db.rpc("create_employee_file", {
        p_org: ctx.orgId,
        p_employee: input.employeeId,
        p_file: rpcFile(upload),
        p_name: input.name,
        p_category: input.category ?? null,
        p_folder: input.folderId ?? null,
        p_ip: ctx.ip,
      });
      if (error) failFileDb(error, "create_employee_file");
      return String(data);
    },
  );
  // Payroll-only uploaders cannot read the row back (no records:view): build it from what
  // was just stored instead of a second query.
  return {
    file: {
      id,
      employeeId: input.employeeId,
      name: input.name,
      category: input.category ?? null,
      folderId: input.folderId ?? null,
      folderName: null,
      source: "record",
      uploadedAt: new Date().toISOString(),
      hasFile: true,
      fileName: upload.originalName,
      sizeBytes: upload.sizeBytes,
      mimeType: upload.mime,
      scanStatus: upload.scanStatus,
    },
  };
}

export async function createEmployeeFolder(
  ctx: PeopleContext,
  input: { employeeId: string; name: string },
): Promise<{ folder: EmployeeFolderRow }> {
  const { data, error } = await ctx.db.rpc("create_employee_folder", {
    p_org: ctx.orgId,
    p_employee: input.employeeId,
    p_name: input.name,
    p_ip: ctx.ip,
  });
  if (error) failFileDb(error, "create_employee_folder");
  return {
    folder: {
      id: String(data),
      employeeId: input.employeeId,
      name: input.name,
      createdAt: new Date().toISOString(),
    },
  };
}

function extForMime(mime: string): string {
  const type = (Object.keys(ALLOWED_FILE_TYPES) as FileType[]).find(
    (t) => ALLOWED_FILE_TYPES[t].mime === mime,
  );
  return type ? ALLOWED_FILE_TYPES[type].ext : "";
}

export async function getFileDownloadUrl(
  ctx: PeopleContext,
  input: {
    kind: "employee_file" | "document_recipient" | "signature_evidence" | "signature_offline";
    id: string;
  },
): Promise<{ url: string; expiresAt: string }> {
  const { data, error } = await ctx.db.rpc("authorize_file_download", {
    p_org: ctx.orgId,
    p_kind: input.kind,
    p_id: input.id,
    p_ip: ctx.ip,
  });
  if (error) failFileDb(error, "authorize_file_download");
  const row = (Array.isArray(data) ? data[0] : data) as
    | { object_path?: string; download_name?: string; mime_type?: string }
    | null
    | undefined;
  if (!row?.object_path) throw new FileError("not_found");
  const mime = String(row.mime_type ?? "");
  // The stored name was sanitized at upload; sanitize again so the header can never carry
  // anything else (defense in depth).
  const name = sanitizeFileName(String(row.download_name ?? ""), extForMime(mime));
  return signDownload(row.object_path, name);
}

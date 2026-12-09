/**
 * Supabase Storage access for the private `org-files` bucket (design 1.3, 2.2, 3.4, 3.6).
 * Object names are generated uuids; the original file name only lives in Postgres.
 */
import { createAdminClient } from "../supabase";
import { FileError } from "./errors";

export const ORG_FILES_BUCKET = "org-files";
export const SIGNED_URL_TTL_SECONDS = 60;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Object paths are built only from lowercase uuids. The admin client bypasses storage RLS, so
 * this is the guard against a path segment ever carrying "/", "..", "%2F" or anything else.
 */
function segment(value: string): string {
  // Postgres renders uuids in lowercase; the RPC rebuilds the same path from uuid::text.
  const lower = value.toLowerCase();
  if (!UUID.test(lower)) throw new FileError("invalid");
  return lower;
}

export function employeeObjectPath(orgId: string, employeeId: string, fileId: string): string {
  return `${segment(orgId)}/employees/${segment(employeeId)}/${segment(fileId)}`;
}

/** B13: company-level files (buddy kit), outside any employee record. */
export function orgResourceObjectPath(orgId: string, fileId: string): string {
  return `${segment(orgId)}/org_resources/${segment(fileId)}`;
}

export function documentObjectPath(orgId: string, fileId: string): string {
  return `${segment(orgId)}/documents/${segment(fileId)}`;
}

type StorageErrorLike = {
  message?: string;
  statusCode?: string | number;
  status?: number;
};

function storageStatus(error: StorageErrorLike): number {
  const raw = error.statusCode ?? error.status;
  const n = typeof raw === "string" ? Number.parseInt(raw, 10) : (raw ?? 0);
  return Number.isFinite(n) ? n : 0;
}

/**
 * Uploads with the admin client (`upsert: false`, content type from the magic-byte result, no
 * caching). Callers have already checked the module permission and validated the bytes; the
 * RPC that registers the object re-checks the permission and removes nothing on its own, so a
 * failed RPC must be followed by `removeObject`. There is deliberately no storage.objects
 * policy for authenticated (design 2.2): a user token must never be able to write here.
 */
export async function uploadObject(path: string, bytes: Uint8Array, mime: string): Promise<void> {
  const { error } = await createAdminClient().storage.from(ORG_FILES_BUCKET).upload(path, bytes, {
    upsert: false,
    contentType: mime,
    cacheControl: "0",
  });
  if (!error) return;
  const status = storageStatus(error as StorageErrorLike);
  // Storage answers RLS denials as 400 with statusCode "403".
  if (status === 403 || /row-level security/i.test(error.message)) {
    throw new FileError("forbidden");
  }
  if (status === 413) throw new FileError("too_large");
  if (status === 415) throw new FileError("unsupported_type");
  console.error("files: storage upload failed", status, error.message);
  throw new FileError("storage_failed");
}

/** Best-effort compensation after a failed RPC (admin client). Logs orphans by path only. */
export async function removeObject(path: string): Promise<void> {
  try {
    const { error } = await createAdminClient().storage.from(ORG_FILES_BUCKET).remove([path]);
    if (error) console.error("files: orphan object (remove failed)", path, error.message);
  } catch (error) {
    console.error("files: orphan object (remove threw)", path, String(error));
  }
}

/**
 * Short-lived signed URL on the Supabase origin, with attachment disposition. `download=` is
 * outside the signature (design 0.1), so the real controls are the separate origin, the TTL,
 * the stored content type and the allowlist.
 */
export async function signDownload(
  path: string,
  downloadName: string,
): Promise<{ url: string; expiresAt: string }> {
  const expiresAt = new Date(Date.now() + SIGNED_URL_TTL_SECONDS * 1000).toISOString();
  const { data, error } = await createAdminClient()
    .storage.from(ORG_FILES_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS, { download: downloadName });
  if (error || !data?.signedUrl) {
    const status = error ? storageStatus(error as StorageErrorLike) : 0;
    // Never log the URL; the path is uuids only.
    console.error("files: sign failed", status, path);
    if (status === 404 || status === 400) throw new FileError("not_found");
    throw new FileError("storage_failed");
  }
  return { url: data.signedUrl, expiresAt };
}

/** B15: payslip PDFs (decision 44), outside the employee record until signed. */
export function payslipObjectPath(orgId: string, fileId: string): string {
  return `${segment(orgId)}/payslips/${segment(fileId)}`;
}

/** B12: the CV attachment belongs to recruiting, outside any employee record. */
export function recruitingCvObjectPath(orgId: string, fileId: string): string {
  return `${segment(orgId)}/recruiting/${segment(fileId)}`;
}

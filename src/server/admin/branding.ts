/**
 * Organization logo in the public `org-branding` bucket (B9, decision 7). Only the server
 * writes there (admin client, after magic-byte validation); there are no storage.objects
 * policies for authenticated or anon.
 */
import { ALLOWED_FILE_TYPES } from "@/lib/files/limits";
import { LOGO_FILE_TYPES, MAX_LOGO_BYTES } from "@/lib/admin/schemas";
import { detectFileType } from "../files/magic-bytes";
import { createAdminClient } from "../supabase";
import { AdminError } from "./errors";

export const ORG_BRANDING_BUCKET = "org-branding";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const LOGO_PATH = /^([0-9a-f-]{36})\/logo-[0-9a-f-]{36}\.(png|jpg|webp)$/;

export type ValidatedLogo = { bytes: Uint8Array<ArrayBuffer>; mime: string; ext: string };

/** Size → magic bytes → allowlist (PNG, JPEG, WEBP). SVG and anything else is rejected. */
export async function validateLogo(file: File): Promise<ValidatedLogo> {
  if (file.size > MAX_LOGO_BYTES) throw new AdminError("too_large");
  if (file.size === 0) throw new AdminError("invalid");
  const bytes = new Uint8Array(await file.arrayBuffer());
  if (bytes.length > MAX_LOGO_BYTES) throw new AdminError("too_large");
  const detected = detectFileType(bytes, file.name);
  if (!detected.ok) {
    if (detected.code === "empty") throw new AdminError("invalid");
    throw new AdminError(detected.code);
  }
  if (!(LOGO_FILE_TYPES as readonly string[]).includes(detected.type)) {
    throw new AdminError("unsupported_type");
  }
  return { bytes, mime: detected.mime, ext: ALLOWED_FILE_TYPES[detected.type].ext };
}

/** `{organization_id}/logo-{uuid}.{ext}`, built only from lowercase uuids. */
export function logoObjectPath(orgId: string, ext: string, id = crypto.randomUUID()): string {
  const org = orgId.toLowerCase();
  const file = id.toLowerCase();
  if (!UUID.test(org) || !UUID.test(file) || !["png", "jpg", "webp"].includes(ext)) {
    throw new AdminError("invalid");
  }
  return `${org}/logo-${file}.${ext}`;
}

/** Whether `path` is a logo object of `orgId` (guards deletes done with the admin client). */
export function isOwnLogoPath(orgId: string, path: string | null | undefined): path is string {
  const m = path ? LOGO_PATH.exec(path) : null;
  return !!m && m[1] === orgId.toLowerCase();
}

export function logoPublicUrl(path: string | null | undefined): string | null {
  if (!path) return null;
  return createAdminClient().storage.from(ORG_BRANDING_BUCKET).getPublicUrl(path).data.publicUrl;
}

export async function uploadLogo(path: string, logo: ValidatedLogo): Promise<void> {
  const { error } = await createAdminClient()
    .storage.from(ORG_BRANDING_BUCKET)
    .upload(path, logo.bytes, {
      upsert: false,
      contentType: logo.mime,
      // Names are unique per upload, so the public object never changes.
      cacheControl: "31536000",
    });
  if (error) {
    console.error("admin: logo upload failed");
    throw new AdminError("storage_failed");
  }
}

/** Best-effort delete (admin client). Only paths under the organization's prefix. */
export async function removeLogo(orgId: string, path: string | null | undefined): Promise<void> {
  if (!isOwnLogoPath(orgId, path)) return;
  try {
    const { error } = await createAdminClient().storage.from(ORG_BRANDING_BUCKET).remove([path]);
    if (error) console.error("admin: orphan logo (remove failed)", path);
  } catch {
    console.error("admin: orphan logo (remove threw)", path);
  }
}

// ---------------------------------------------------------------------------
// Careers portal cover (P1.3): same bucket, limits and types as the logo, its own name.
// ---------------------------------------------------------------------------
const COVER_PATH = /^([0-9a-f-]{36})\/cover-[0-9a-f-]{36}\.(png|jpg|webp)$/;

/** `{organization_id}/cover-{uuid}.{ext}`, built only from lowercase uuids. */
export function coverObjectPath(orgId: string, ext: string, id = crypto.randomUUID()): string {
  const org = orgId.toLowerCase();
  const file = id.toLowerCase();
  if (!UUID.test(org) || !UUID.test(file) || !["png", "jpg", "webp"].includes(ext)) {
    throw new AdminError("invalid");
  }
  return `${org}/cover-${file}.${ext}`;
}

/** Whether `path` is a cover object of `orgId` (guards deletes done with the admin client). */
export function isOwnCoverPath(orgId: string, path: string | null | undefined): path is string {
  const m = path ? COVER_PATH.exec(path) : null;
  return !!m && m[1] === orgId.toLowerCase();
}

/** Best-effort delete (admin client). Only cover paths under the organization's prefix. */
export async function removeCover(orgId: string, path: string | null | undefined): Promise<void> {
  if (!isOwnCoverPath(orgId, path)) return;
  try {
    const { error } = await createAdminClient().storage.from(ORG_BRANDING_BUCKET).remove([path]);
    if (error) console.error("careers: orphan cover (remove failed)", path);
  } catch {
    console.error("careers: orphan cover (remove threw)", path);
  }
}

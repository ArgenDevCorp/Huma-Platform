/**
 * Public buddy kit page (`/k/$token`, B13 decision 9). No session: the derived token is the
 * credential. Anything that is not a 43-char base64url token is answered `invalid` without
 * touching the database; otherwise only `sha256(token)` goes to the `service_role`-only RPCs,
 * which rate limit by IP and link and answer the same for unknown, expired and ended links.
 * A file download is authorized by the RPC and answered with a 60-second signed URL on the
 * Supabase origin (B3), never with the file itself. Tokens and hashes are never logged.
 */
import { KIT_TOKEN } from "@/lib/buddy/schemas";
import type { ResolvedBuddyKit } from "@/lib/buddy/types";
import { ALLOWED_FILE_TYPES, FILE_TYPES } from "@/lib/files/limits";
import { logoPublicUrl } from "../admin/branding";
import { FileError } from "../files/errors";
import { sanitizeFileName } from "../files/sanitize";
import { signDownload } from "../files/storage";
import { hashLinkToken } from "../links";
import { createAdminClient } from "../supabase";
import { toKitFile, toKitLinks } from "./service";

type Raw = Record<string, unknown>;

export type KitPublicDeps = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string } | null }>;
  logoUrl: (path: string | null) => string | null;
  sign: (path: string, name: string) => Promise<{ url: string; expiresAt: string }>;
};

export const defaultKitDeps = (): KitPublicDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  logoUrl: (path) => logoPublicUrl(path),
  sign: signDownload,
});

const str = (v: unknown) => (typeof v === "string" ? v : "");

export async function resolveBuddyKit(
  token: string,
  ip: string | null,
  deps: KitPublicDeps = defaultKitDeps(),
): Promise<ResolvedBuddyKit> {
  if (!KIT_TOKEN.test(token)) return { status: "invalid" };
  const { data, error } = await deps.rpc("buddy_kit_resolve", {
    p_token_hash: await hashLinkToken(token),
    p_ip: ip,
  });
  if (error) {
    console.error("buddy_kit.resolve_failed", error.code);
    throw new FileError("failed");
  }
  const r = (data ?? {}) as Raw;
  const status = str(r.status);
  if (status === "rate_limited") return { status };
  if (status !== "ok") return { status: "invalid" };
  const org = (r.org ?? {}) as Raw;
  const kit = (r.kit ?? {}) as Raw;
  const logoPath = str(org.logoPath) || null;
  return {
    status: "ok",
    org: { displayName: str(org.displayName), logoUrl: logoPath ? deps.logoUrl(logoPath) : null },
    kit: { title: str(kit.title), body: str(kit.body), links: toKitLinks(kit.links) },
    files: (Array.isArray(r.files) ? (r.files as Raw[]) : []).map(toKitFile),
    expiresAt: str(r.expiresAt) || null,
  };
}

function extForMime(mime: string): string {
  const type = FILE_TYPES.find((t) => ALLOWED_FILE_TYPES[t].mime === mime);
  return type ? ALLOWED_FILE_TYPES[type].ext : "";
}

export async function buddyKitFileUrl(
  token: string,
  fileId: string,
  ip: string | null,
  deps: KitPublicDeps = defaultKitDeps(),
): Promise<{ status: "ok"; url: string } | { status: "invalid" | "rate_limited" }> {
  if (!KIT_TOKEN.test(token)) return { status: "invalid" };
  const { data, error } = await deps.rpc("buddy_kit_file", {
    p_token_hash: await hashLinkToken(token),
    p_file: fileId,
    p_ip: ip,
  });
  if (error) {
    console.error("buddy_kit.file_failed", error.code);
    throw new FileError("failed");
  }
  const r = (data ?? {}) as Raw;
  const status = str(r.status);
  if (status === "rate_limited") return { status };
  const path = str(r.objectPath);
  if (status !== "ok" || !path) return { status: "invalid" };
  const mime = str(r.mimeType);
  const { url } = await deps.sign(path, sanitizeFileName(str(r.name), extForMime(mime)));
  return { status: "ok", url };
}

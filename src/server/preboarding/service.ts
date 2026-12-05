/**
 * Public preboarding flow (design 3.2, 5). No session: every call is authorised by the token
 * hash inside a `service_role`-only RPC that also applies the rate limits (5.3) and re-checks
 * the link in the same transaction. The raw token is never stored, logged or returned, and the
 * new hire never receives organization or employee ids.
 */
import type { z } from "zod";
import type { DocCategorySlug } from "@/lib/doc-categories";
import { PREBOARDING_FILE_TYPES } from "@/lib/files/limits";
import type { FileErrorCode } from "@/lib/files/types";
import {
  PREBOARDING_CONSENT_VERSION,
  consentHash,
  type ConsentLocale,
} from "@/lib/preboarding/consent";
import type {
  ResolvedPreboarding,
  preboardingPersonal,
  preboardingSensitive,
} from "@/lib/preboarding/schemas";
import { hashInviteToken } from "../invitations/tokens";
import { EncryptionUnavailableError } from "../crypto/errors";
import { getOrgKeyring } from "../crypto/org-keys";
import { keyLookup, openSensitiveRow, sealSensitive } from "../crypto/sensitive";
import { FileError } from "../files/errors";
import { employeeObjectPath, removeObject, uploadObject } from "../files/storage";
import { rpcFile, validateUpload } from "../files/upload";
import { createAdminClient } from "../supabase";

type RpcResult = { status?: unknown; [key: string]: unknown };

/**
 * RPC status → error code for calls made after the page loaded (design 3.3). The RPCs answer
 * `invalid` both for a dead link (unknown, expired, revoked) and for a payload they refused, so
 * the caller says whether the link is still live: live → `invalid` (400), dead → `link_invalid`.
 */
export function preboardingStatusError(status: unknown, linkLive = false): FileErrorCode | null {
  switch (status) {
    case "ok":
      return null;
    case "invalid":
      return linkLive ? "invalid" : "link_invalid";
    case "completed":
      return "link_invalid";
    case "rate_limited":
      return "rate_limited";
    case "consent_required":
      return "consent_required";
    case "quota_exceeded":
      return "quota_exceeded";
    case "duplicate_document":
      return "duplicate_document";
    default:
      return "failed";
  }
}

/** True when the link exists and is neither revoked, expired nor completed. */
async function linkIsLive(tokenHash: string): Promise<boolean> {
  const { data, error } = await createAdminClient()
    .from("preboarding_links")
    .select("id")
    .eq("token_hash", tokenHash)
    .is("revoked_at", null)
    .is("completed_at", null)
    .gt("expires_at", new Date().toISOString())
    .maybeSingle();
  if (error) {
    console.error("preboarding: link lookup failed", error.code);
    return false;
  }
  return data !== null;
}

async function call(fn: string, args: Record<string, unknown>): Promise<RpcResult> {
  const { data, error } = await createAdminClient().rpc(fn, args);
  if (error) {
    // Codes only: the payload may carry personal data.
    console.error(`preboarding: ${fn} failed`, error.code, error.message);
    throw new FileError("failed");
  }
  return (data && typeof data === "object" ? data : {}) as RpcResult;
}

async function ensureOk(fn: string, result: RpcResult, tokenHash: string): Promise<RpcResult> {
  if (result.status === "ok") return result;
  const live = result.status === "invalid" ? await linkIsLive(tokenHash) : false;
  const code = preboardingStatusError(result.status, live) ?? "failed";
  if (code === "failed") console.error(`preboarding: ${fn} unexpected status`, result.status);
  throw new FileError(code);
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export async function resolvePreboarding(
  token: string,
  ip: string | null,
): Promise<ResolvedPreboarding> {
  const r = await call("preboarding_resolve", {
    p_token_hash: await hashInviteToken(token),
    p_ip: ip,
  });
  if (r.status === "invalid" || r.status === "completed" || r.status === "rate_limited") {
    return { status: r.status };
  }
  if (r.status !== "ok") {
    console.error("preboarding: preboarding_resolve unexpected status", r.status);
    throw new FileError("failed");
  }
  return {
    status: "ok",
    firstName: String(r.firstName ?? ""),
    orgName: String(r.orgName ?? ""),
    collectSensitive: r.collectSensitive === true,
    // Consent to an older text version does not count: the page asks again and the RPC
    // records the new version.
    consented: r.consented === true && r.consentVersion === PREBOARDING_CONSENT_VERSION,
    uploadsRemaining: num(r.uploadsRemaining),
    bytesRemaining: num(r.bytesRemaining),
  };
}

export async function consentPreboarding(
  input: { token: string; consentVersion: string; locale: ConsentLocale },
  meta: { ip: string | null; userAgent: string | null },
): Promise<{ ok: true }> {
  // The page shows a text; the server records the hash of the text it would show now.
  if (input.consentVersion !== PREBOARDING_CONSENT_VERSION) {
    throw new FileError("consent_outdated");
  }
  const tokenHash = await hashInviteToken(input.token);
  const r = await call("preboarding_consent", {
    p_token_hash: tokenHash,
    p_consent_version: PREBOARDING_CONSENT_VERSION,
    p_consent_locale: input.locale,
    p_consent_text_sha256: await consentHash(input.locale),
    p_user_agent: meta.userAgent ? meta.userAgent.slice(0, 300) : null,
    p_ip: meta.ip,
  });
  await ensureOk("preboarding_consent", r, tokenHash);
  return { ok: true };
}

export async function uploadPreboardingFile(
  input: { token: string; name: string; category: DocCategorySlug; file: File },
  ip: string | null,
): Promise<{ fileId: string }> {
  const upload = await validateUpload(input.file, PREBOARDING_FILE_TYPES);
  const tokenHash = await hashInviteToken(input.token);

  const reserved = await ensureOk(
    "preboarding_reserve_upload",
    await call("preboarding_reserve_upload", {
      p_token_hash: tokenHash,
      p_size_bytes: upload.sizeBytes,
      p_ip: ip,
    }),
    tokenHash,
  );
  const orgId = String(reserved.organizationId ?? "");
  const employeeId = String(reserved.employeeId ?? "");
  if (!orgId || !employeeId) {
    console.error("preboarding: reserve returned no path ids");
    throw new FileError("failed");
  }

  // Admin client: the link holder has no Supabase identity. Authorised by the reserve above.
  const path = employeeObjectPath(orgId, employeeId, upload.id);
  await uploadObject(path, upload.bytes, upload.mime);
  try {
    const committed = await ensureOk(
      "preboarding_commit_upload",
      await call("preboarding_commit_upload", {
        p_token_hash: tokenHash,
        p_file: rpcFile(upload),
        p_name: input.name,
        p_category: input.category,
        p_ip: ip,
      }),
      tokenHash,
    );
    return { fileId: String(committed.fileId ?? upload.id) };
  } catch (error) {
    await removeObject(path);
    throw error;
  }
}

/**
 * Encrypts the sensitive part of a submit (docs/B10-ENCRYPTION.md §5.3). The database first
 * validates the token (preboarding_resolve, rate limited) and hands the organization and
 * employee ids to the server only; then the org keys are read and the values are sealed for
 * that employee. Every field the person filled is sent (the form never shows stored values).
 */
async function sealPreboardingSensitive(
  tokenHash: string,
  ip: string | null,
  sensitive: z.output<typeof preboardingSensitive>,
): Promise<Record<string, unknown>> {
  const resolved = await call("preboarding_resolve", { p_token_hash: tokenHash, p_ip: ip });
  await ensureOk("preboarding_resolve", resolved, tokenHash);
  const orgId = typeof resolved.organizationId === "string" ? resolved.organizationId : "";
  const employeeId = typeof resolved.employeeId === "string" ? resolved.employeeId : "";
  if (!orgId || !employeeId) {
    console.error("preboarding: resolve returned no ids");
    throw new FileError("failed");
  }
  // A link without collect_sensitive is refused by preboarding_submit anyway; do not create keys.
  if (resolved.collectSensitive !== true) throw new FileError("invalid");
  try {
    const ring = await getOrgKeyring(createAdminClient(), orgId, { create: true });
    if (!ring) throw new EncryptionUnavailableError();
    const { documentType, ...plain } = sensitive;
    // The blind index covers type and number: use the type the row will have, and when only
    // the type changes on a row that has a number, re-send that number (as updateSensitive).
    const stored = await createAdminClient()
      .from("employee_sensitive")
      .select("document_type, document_number")
      .eq("organization_id", orgId)
      .eq("employee_id", employeeId)
      .maybeSingle<{ document_type: string | null; document_number: string | null }>();
    if (stored.error) {
      console.error("preboarding: employee_sensitive read failed", stored.error.code);
      throw new FileError("failed");
    }
    const storedType = stored.data?.document_type ?? null;
    const nextType = documentType !== undefined ? documentType : storedType;
    const toSeal = { ...plain };
    if (nextType !== storedType && !("documentNumber" in toSeal) && stored.data?.document_number) {
      const opened = await openSensitiveRow(orgId, employeeId, stored.data, keyLookup(ring));
      if (opened.values.documentNumber) toSeal.documentNumber = opened.values.documentNumber;
    }
    const sealed = await sealSensitive(ring, employeeId, toSeal, nextType);
    return documentType === undefined ? { ...sealed } : { documentType, ...sealed };
  } catch (error) {
    if (error instanceof EncryptionUnavailableError) {
      console.error("preboarding: encryption_unavailable");
      throw new FileError("encryption_unavailable");
    }
    throw error;
  }
}

export async function submitPreboarding(
  input: {
    token: string;
    personal: z.output<typeof preboardingPersonal>;
    sensitive?: z.output<typeof preboardingSensitive>;
  },
  ip: string | null,
): Promise<{ ok: true }> {
  const tokenHash = await hashInviteToken(input.token);
  const sensitive =
    input.sensitive && Object.keys(input.sensitive).length > 0
      ? await sealPreboardingSensitive(tokenHash, ip, input.sensitive)
      : null;
  const r = await call("preboarding_submit", {
    p_token_hash: tokenHash,
    p_personal: input.personal,
    p_sensitive: sensitive,
    p_ip: ip,
  });
  await ensureOk("preboarding_submit", r, tokenHash);
  return { ok: true };
}

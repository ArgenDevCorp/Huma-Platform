/**
 * Search by document number through the blind index (docs/B10-ENCRYPTION.md §3): exact match
 * only, never partial. Needs `records:edit` (the same permission that reads sensitive data).
 * The number never reaches the database nor the logs: only its HMACs, one per document type.
 */
import { DOCUMENT_TYPES } from "@/lib/people/types";
import { writeAudit } from "../auth/audit";
import { documentHmac, normalizeDocument } from "../crypto/blind-index";
import { EncryptionUnavailableError } from "../crypto/errors";
import { getOrgKeyring } from "../crypto/org-keys";
import { createAdminClient } from "../supabase";
import { PeopleError, failDb, meets, type PeopleContext } from "./context";

/** HMACs of a number for every document type, plus the empty type (preboarding without type). */
export async function documentHashes(indexKey: CryptoKey, number: string): Promise<string[]> {
  return Promise.all(["", ...DOCUMENT_TYPES].map((type) => documentHmac(indexKey, type, number)));
}

export async function findEmployeesByDocument(
  ctx: PeopleContext,
  number: string,
): Promise<{ employeeIds: string[] }> {
  if (!meets(ctx.access, ["records"], "edit")) throw new PeopleError("forbidden");
  if (normalizeDocument(number) === "") return { employeeIds: [] };
  let indexKey: CryptoKey;
  try {
    const ring = await getOrgKeyring(createAdminClient(), ctx.orgId);
    // No keys yet: the org has no encrypted documents to match.
    if (!ring) return { employeeIds: [] };
    indexKey = ring.index.key;
  } catch (error) {
    if (!(error instanceof EncryptionUnavailableError)) throw error;
    console.error("people: encryption_unavailable");
    throw new PeopleError("encryption_unavailable");
  }
  const hashes = await documentHashes(indexKey, number);
  // The user's client: RLS (records:edit on employee_sensitive) applies as well.
  const { data, error } = await ctx.db
    .from("employee_sensitive")
    .select("employee_id")
    .eq("organization_id", ctx.orgId)
    .in("document_hmac", hashes)
    .returns<{ employee_id: string }[]>();
  if (error) failDb(error, "employee_sensitive");
  const employeeIds = (data ?? []).map((r) => r.employee_id).sort();
  await writeAudit({
    organizationId: ctx.orgId,
    actorUserId: ctx.userId,
    action: "employee_sensitive.searched",
    targetType: "organization",
    targetId: ctx.orgId,
    metadata: { matches: employeeIds.length },
  });
  return { employeeIds };
}

/**
 * Payslip assignment (decisions 15, 16, 19 and 20). CUIL → DNI → HMAC (types "" and "dni") →
 * `payslip_match_candidates` (user token: permission, rate limit and audit in the database) →
 * CUIL confirmation of the candidates only (admin client, decrypted in the Worker, never
 * returned) → pure decision per item. Nothing here logs CUIL, names or mails.
 */
import type { SupabaseClient } from "@supabase/supabase-js";
import { dniVariantsFromCuil, isPersonCuil, normalizeCuil } from "@/lib/payslips/cuil";
import { MATCH_FALLBACK_MAX } from "@/lib/payslips/limits";
import type {
  MatchDecision,
  MatchMethodResult,
  PayslipCandidate,
  PayslipMatchMethod,
} from "@/lib/payslips/types";
import { documentHmac } from "../crypto/blind-index";
import { EncryptionUnavailableError } from "../crypto/errors";
import { getOrgKeyring, type OrgKeyring } from "../crypto/org-keys";
import { keyLookup, openSensitiveRow } from "../crypto/sensitive";
import type { PeopleContext } from "../people/context";
import { createAdminClient } from "../supabase";
import { PayslipError, failPayslip } from "./errors";

type Raw = Record<string, unknown>;

export type MatchInput = { key: string; cuil: string | null; fileNumber: number | null };

export type CuilCandidate = { candidate: PayslipCandidate; method: MatchMethodResult | "mismatch" };

/** HMAC types a CUIL can come from (decision 15): untyped legacy and DNI. */
const HMAC_TYPES = ["", "dni"] as const;

export async function cuilHmacs(indexKey: CryptoKey, cuil: string): Promise<string[]> {
  const out: string[] = [];
  for (const dni of dniVariantsFromCuil(cuil)) {
    for (const type of HMAC_TYPES) out.push(await documentHmac(indexKey, type, dni));
  }
  return [...new Set(out)];
}

function toCandidate(r: Raw): PayslipCandidate {
  return {
    employeeId: String(r.employee_id),
    fullName: String(r.full_name ?? ""),
    fileNumber: typeof r.file_number === "number" ? r.file_number : null,
    departmentName: typeof r.department_name === "string" ? r.department_name : null,
    stage: String(r.stage ?? ""),
    contractType: typeof r.contract_type === "string" ? r.contract_type : null,
    hasEmail: r.has_email === true,
    eligible: r.eligible === true,
    exitDate: typeof r.exit_date === "string" ? r.exit_date : null,
  };
}

/** Pure decision for one item (decision 16, 19). Tested with every reason. */
export function decideMatch(input: {
  cuil: string | null;
  fileNumber: number | null;
  cuilCandidates: CuilCandidate[];
  fileNumberCandidates: PayslipCandidate[];
}): MatchDecision {
  const { cuil, fileNumber, cuilCandidates, fileNumberCandidates } = input;
  if (!cuil && fileNumber === null) {
    return { status: "unassigned", reason: "no_identifier", candidate: null };
  }
  const byCuil = new Map(cuilCandidates.map((c) => [c.candidate.employeeId, c]));
  if (byCuil.size > 1) {
    return { status: "ambiguous", reason: "multiple_candidates", candidate: null };
  }
  const cuilHit = [...byCuil.values()][0] ?? null;
  if (cuilHit?.method === "mismatch") {
    return { status: "ambiguous", reason: "cuil_mismatch", candidate: cuilHit.candidate };
  }
  const fileIds = new Set(fileNumberCandidates.map((c) => c.employeeId));
  if (fileIds.size > 1 && !cuilHit) {
    return { status: "ambiguous", reason: "multiple_candidates", candidate: null };
  }
  const fileHit = fileNumberCandidates[0] ?? null;
  if (cuilHit && fileHit && fileHit.employeeId !== cuilHit.candidate.employeeId) {
    return { status: "ambiguous", reason: "conflict", candidate: cuilHit.candidate };
  }
  const chosen = cuilHit
    ? { candidate: cuilHit.candidate, method: cuilHit.method as MatchMethodResult }
    : fileHit
      ? { candidate: fileHit, method: "file_number" as const }
      : null;
  if (!chosen) return { status: "unassigned", reason: "not_found", candidate: null };
  if (!chosen.candidate.eligible) {
    return { status: "unassigned", reason: "not_eligible", candidate: chosen.candidate };
  }
  if (!chosen.candidate.hasEmail) {
    return { status: "unassigned", reason: "no_email", candidate: chosen.candidate };
  }
  const warnings: string[] = [];
  if (chosen.method === "cuil_dni") warnings.push("cuil_unconfirmed");
  if (chosen.candidate.stage === "exited") warnings.push("exited");
  if (chosen.candidate.contractType === "contractor") warnings.push("contractor");
  return { status: "matched", candidate: chosen.candidate, method: chosen.method, warnings };
}

async function keyring(orgId: string): Promise<OrgKeyring | null> {
  try {
    return await getOrgKeyring(createAdminClient() as unknown as SupabaseClient, orgId);
  } catch (error) {
    if (error instanceof EncryptionUnavailableError)
      throw new PayslipError("encryption_unavailable");
    throw error;
  }
}

/** Decrypted CUIL (digits) of each employee; null when not loaded or unreadable. */
async function decryptCuils(
  orgId: string,
  ring: OrgKeyring | null,
  employeeIds: string[],
): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (employeeIds.length === 0) return out;
  const admin = createAdminClient() as unknown as SupabaseClient;
  const lookup = keyLookup(ring, () =>
    getOrgKeyring(admin, orgId, { fresh: true }).catch(() => null),
  );
  for (let i = 0; i < employeeIds.length; i += 500) {
    const ids = employeeIds.slice(i, i + 500);
    const { data, error } = await admin
      .from("employee_sensitive")
      .select("employee_id, cuil")
      .eq("organization_id", orgId)
      .in("employee_id", ids)
      .returns<Raw[]>();
    if (error) failPayslip(error, "employee_sensitive");
    for (const row of data ?? []) {
      const id = String(row.employee_id);
      try {
        const opened = await openSensitiveRow(orgId, id, { cuil: row.cuil }, lookup);
        out.set(id, opened.values.cuil ? normalizeCuil(opened.values.cuil) : null);
      } catch (error) {
        if (error instanceof EncryptionUnavailableError) {
          throw new PayslipError("encryption_unavailable");
        }
        out.set(id, null);
      }
    }
  }
  return out;
}

export type MatchResult = { key: string; decision: MatchDecision };

export async function matchIdentifiers(
  ctx: PeopleContext,
  period: string,
  items: MatchInput[],
): Promise<{ results: MatchResult[]; fallbackTruncated: boolean }> {
  const ring = await keyring(ctx.orgId);
  const cuils = [
    ...new Set(items.map((i) => i.cuil).filter((c): c is string => !!c && isPersonCuil(c))),
  ];
  const hmacToCuil = new Map<string, string>();
  if (ring) {
    for (const cuil of cuils) {
      for (const h of await cuilHmacs(ring.index.key, cuil)) hmacToCuil.set(h, cuil);
    }
  }
  const fileNumbers = [
    ...new Set(items.map((i) => i.fileNumber).filter((n): n is number => n !== null)),
  ];
  const { data, error } = await ctx.db.rpc("payslip_match_candidates", {
    p_org: ctx.orgId,
    p_doc_hmacs: [...hmacToCuil.keys()],
    p_file_numbers: fileNumbers,
    p_period: period,
  });
  if (error) failPayslip(error, "payslip_match_candidates");
  const rows = (data ?? []) as Raw[];

  const byCuil = new Map<string, PayslipCandidate[]>();
  const byFileNumber = new Map<number, PayslipCandidate[]>();
  const all = new Map<string, PayslipCandidate>();
  for (const r of rows) {
    const c = toCandidate(r);
    all.set(c.employeeId, c);
    const cuil = typeof r.matched_hmac === "string" ? hmacToCuil.get(r.matched_hmac) : undefined;
    if (cuil) byCuil.set(cuil, [...(byCuil.get(cuil) ?? []), c]);
    if (c.fileNumber !== null && fileNumbers.includes(c.fileNumber)) {
      byFileNumber.set(c.fileNumber, [...(byFileNumber.get(c.fileNumber) ?? []), c]);
    }
  }

  // Fallback (decision 15): CUILs without a candidate, against employees whose CUIL the
  // HMAC cannot reach. Bounded by MATCH_FALLBACK_MAX.
  const missing = cuils.filter((c) => !byCuil.has(c));
  let fallbackTruncated = false;
  if (missing.length > 0) {
    const fb = await ctx.db.rpc("payslip_fallback_candidates", {
      p_org: ctx.orgId,
      p_period: period,
      p_limit: MATCH_FALLBACK_MAX,
    });
    if (fb.error) failPayslip(fb.error, "payslip_fallback_candidates");
    const ids = ((fb.data ?? []) as Raw[]).map((r) => String(r.employee_id));
    fallbackTruncated = ids.length >= MATCH_FALLBACK_MAX;
    if (ids.length > 0) {
      const decrypted = await decryptCuils(ctx.orgId, ring, ids);
      const hits = ids.filter((id) => {
        const v = decrypted.get(id);
        return v !== null && v !== undefined && missing.includes(v);
      });
      if (hits.length > 0) {
        const opts = await ctx.db.rpc("payslip_eligible_employees", {
          p_org: ctx.orgId,
          p_period: period,
        });
        if (opts.error) failPayslip(opts.error, "payslip_eligible_employees");
        const info = new Map(
          ((opts.data ?? []) as Raw[]).map((r) => [String(r.employee_id), toCandidate(r)]),
        );
        for (const id of hits) {
          const c = info.get(id);
          const cuil = decrypted.get(id);
          if (!c || !cuil) continue;
          all.set(id, c);
          byCuil.set(cuil, [...(byCuil.get(cuil) ?? []), c]);
        }
      }
    }
  }

  // Confirmation: decrypt the CUIL of the HMAC candidates only.
  const confirmIds = [...new Set([...byCuil.values()].flat().map((c) => c.employeeId))];
  const confirmed = await decryptCuils(ctx.orgId, ring, confirmIds);

  const results = items.map((item) => {
    const cuil = item.cuil && isPersonCuil(item.cuil) ? normalizeCuil(item.cuil) : null;
    const cuilCandidates: CuilCandidate[] = (cuil ? (byCuil.get(cuil) ?? []) : []).map((c) => {
      const real = confirmed.get(c.employeeId) ?? null;
      const method: CuilCandidate["method"] =
        real === null ? "cuil_dni" : real === cuil ? "cuil_confirmed" : "mismatch";
      return { candidate: c, method };
    });
    const fileNumberCandidates =
      item.fileNumber !== null ? (byFileNumber.get(item.fileNumber) ?? []) : [];
    return {
      key: item.key,
      decision: decideMatch({
        cuil,
        fileNumber: item.fileNumber,
        cuilCandidates,
        fileNumberCandidates,
      }),
    };
  });
  return { results, fallbackTruncated };
}

/**
 * 1:1 check of the upload (decision 20), without the oracle: HMACs of the declared CUIL plus
 * the decrypted CUIL of THAT employee. A decrypted CUIL that differs (or a "confirmed" claim
 * without one) sends no HMAC, so `add_payslip_item` counts the mismatch and returns null.
 */
export async function verifyIdentifier(
  ctx: PeopleContext,
  employeeId: string,
  declared: { method: PayslipMatchMethod; cuil?: string | null; fileNumber?: number | null },
): Promise<{ method: PayslipMatchMethod; docHmacs?: string[]; fileNumber?: number }> {
  if (declared.method === "manual") return { method: "manual" };
  if (declared.method === "file_number") {
    return { method: "file_number", fileNumber: declared.fileNumber ?? undefined };
  }
  const cuil = declared.cuil && isPersonCuil(declared.cuil) ? normalizeCuil(declared.cuil) : null;
  if (!cuil) return { method: declared.method, docHmacs: [] };
  const ring = await keyring(ctx.orgId);
  const real = (await decryptCuils(ctx.orgId, ring, [employeeId])).get(employeeId) ?? null;
  if (real !== null && real !== cuil) return { method: "cuil_dni", docHmacs: [] };
  if (real === null && declared.method === "cuil_confirmed") {
    return { method: "cuil_dni", docHmacs: ring ? await cuilHmacs(ring.index.key, cuil) : [] };
  }
  return { method: declared.method, docHmacs: ring ? await cuilHmacs(ring.index.key, cuil) : [] };
}

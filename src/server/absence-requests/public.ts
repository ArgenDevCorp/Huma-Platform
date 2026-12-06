/**
 * Public approval page (`/r/$token`, B14 decisions 19 and 20). No session: the derived token is
 * the credential. Anything that is not a 43-char base64url token is answered `invalid` without
 * touching the database; otherwise only `sha256(token)` reaches the `service_role`-only RPCs,
 * which rate limit by IP and link and answer the same for unknown, expired, consumed, escalated
 * and decided links. Resolving (GET) never decides. Tokens and hashes are never logged.
 */
import { ACTION_TOKEN } from "@/lib/absence-requests/schemas";
import type {
  PublicActionView,
  PublicDecisionResult,
  RequestPreview,
  TeamRow,
} from "@/lib/absence-requests/types";
import type { HalfDay } from "@/lib/absences/vacation-balance";
import { logoPublicUrl } from "../admin/branding";
import { hashLinkToken } from "../links";
import { PeopleError } from "../people/context";
import { createAdminClient } from "../supabase";
import { parseBalanceInputs, previewRequest } from "./balance";

type Raw = Record<string, unknown>;

export type ActionPublicDeps = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string } | null }>;
  logoUrl: (path: string | null) => string | null;
};

export const defaultActionDeps = (): ActionPublicDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  logoUrl: (path) => logoPublicUrl(path),
});

const str = (v: unknown) => (typeof v === "string" ? v : "");
const strOrNull = (v: unknown) => (typeof v === "string" && v ? v : null);
const half = (v: unknown): HalfDay => (v === "start" || v === "end" || v === "both" ? v : "none");

export async function resolveAbsenceAction(
  token: string,
  ip: string | null,
  deps: ActionPublicDeps = defaultActionDeps(),
): Promise<PublicActionView> {
  if (!ACTION_TOKEN.test(token)) return { status: "invalid" };
  const hash = await hashLinkToken(token);
  const { data, error } = await deps.rpc("absence_action_resolve", {
    p_token_hash: hash,
    p_ip: ip,
  });
  if (error) {
    console.error("absence_action.resolve_failed", error.code);
    throw new PeopleError("failed");
  }
  const r = (data ?? {}) as Raw;
  if (r.status === "rate_limited") return { status: "rate_limited" };
  if (r.status !== "ok") return { status: "invalid" };
  const org = (r.org ?? {}) as Raw;
  const q = (r.request ?? {}) as Raw;
  const today = str(r.today);
  const request = {
    employeeName: str(q.employeeName),
    position: strOrNull(q.position),
    kind: q.kind === "notice" ? ("notice" as const) : ("request" as const),
    typeName: strOrNull(q.typeName),
    startOn: str(q.startOn),
    endOn: str(q.endOn),
    halfDay: half(q.halfDay),
    hasNotes: q.hasNotes === true,
    hasProof: q.hasProof === true,
    minRequestDays:
      q.minRequestDays === null || q.minRequestDays === undefined ? null : Number(q.minRequestDays),
  };
  let preview: RequestPreview | null = null;
  if (q.countsAgainstBalance === true) {
    const { data: inputs, error: e2 } = await deps.rpc("absence_action_balance_inputs", {
      p_token_hash: hash,
    });
    const parsed = e2 ? null : parseBalanceInputs(inputs);
    if (e2) console.error("absence_action.balance_failed", e2.code);
    if (parsed) {
      preview = previewRequest({
        inputs: parsed,
        today,
        request,
        countsAgainstBalance: true,
        minRequestDays: request.minRequestDays ?? 0,
        vacationWarningsOn: r.vacationWarnings !== false,
        // The request itself is pending (its id never reaches the page): matched by its dates
        // so it is not counted twice. Two pending requests never overlap (decision 14).
        excludeRequestId:
          parsed.pending.find((p) => p.startOn === request.startOn && p.endOn === request.endOn)
            ?.id ?? null,
      });
    }
  }
  return {
    status: "ok",
    org: {
      name: str(org.displayName),
      logoUrl: deps.logoUrl(strOrNull(org.logoPath)),
      locale: org.locale === "en" ? "en" : "es",
    },
    today,
    request,
    onBehalfOfName: strOrNull(r.onBehalfOfName),
    team: (Array.isArray(r.team) ? (r.team as TeamRow[]) : []).slice(0, 10),
    preview,
  };
}

export async function decideAbsenceAction(
  input: { token: string; decision: "approve" | "reject"; comment?: string },
  ip: string | null,
  deps: ActionPublicDeps = defaultActionDeps(),
): Promise<PublicDecisionResult> {
  if (!ACTION_TOKEN.test(input.token)) return { status: "invalid" };
  const comment = input.comment?.trim() || null;
  if (input.decision === "reject" && !comment) return { status: "invalid_input" };
  const { data, error } = await deps.rpc("absence_action_decide", {
    p_token_hash: await hashLinkToken(input.token),
    p_decision: input.decision,
    p_comment: comment,
    p_ip: ip,
  });
  if (error) {
    console.error("absence_action.decide_failed", error.code);
    throw new PeopleError("failed");
  }
  const r = (data ?? {}) as Raw;
  switch (r.status) {
    case "ok":
      return { status: "ok", decision: r.decision === "rejected" ? "rejected" : "approved" };
    case "rate_limited":
      return { status: "rate_limited" };
    case "invalid_input":
      return { status: "invalid_input" };
    case "conflict": {
      const code = str(r.code);
      return {
        status: "conflict",
        code: code.includes("absence_overlap")
          ? "absence_overlap"
          : code.includes("self_approval")
            ? "self_approval"
            : "other",
      };
    }
    default:
      return { status: "invalid" };
  }
}

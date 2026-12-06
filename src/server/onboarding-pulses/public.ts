/**
 * Public pulse flow (`/p/$token`, B20 T4/T5). No session: the derived token is the credential.
 * Anything that is not a 43-char base64url token is answered `invalid` without touching the
 * database; otherwise only `sha256(token)` reaches the service_role-only RPCs, which rate limit
 * by IP and token. The token, its hash and the answers are never logged.
 */
import { PULSE_TOKEN } from "@/lib/onboarding-pulses/schemas";
import type {
  PulseQuestion,
  ResolvedPulse,
  SubmitPulseResult,
} from "@/lib/onboarding-pulses/types";
import { surveyQuestions } from "@/lib/surveys/schemas";
import { logoPublicUrl } from "../admin/branding";
import { hashLinkToken } from "../links";
import { createAdminClient } from "../supabase";
import { PulsePublicError } from "./errors";
import {
  isPulseAudience as isAudience,
  isPulseStage as isStage,
} from "@/lib/onboarding-pulses/catalog";

const SIMPLE = new Set(["responded", "invalid", "rate_limited"]);
const SUBMIT = new Set(["ok", "responded", "invalid", "rate_limited", "invalid_answers"]);

export type PulsePublicDeps = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string } | null }>;
  logoUrl: (path: string | null) => string | null;
};

export const defaultPulsePublicDeps = (): PulsePublicDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  logoUrl: (path) => logoPublicUrl(path),
});

const str = (v: unknown) => (typeof v === "string" ? v : "");

export async function resolvePulse(
  token: string,
  ip: string | null,
  deps: PulsePublicDeps = defaultPulsePublicDeps(),
): Promise<ResolvedPulse> {
  if (!PULSE_TOKEN.test(token)) return { status: "invalid" };
  const { data, error } = await deps.rpc("onboarding_pulse_resolve", {
    p_token_hash: await hashLinkToken(token),
    p_ip: ip,
  });
  if (error) {
    console.error("pulse.resolve_failed", error.code);
    throw new PulsePublicError("failed");
  }
  const r = (data ?? {}) as Record<string, unknown>;
  const status = str(r.status);
  if (status === "open") {
    const parsed = surveyQuestions.safeParse(r.questions);
    if (!parsed.success || !isAudience(r.audience) || !isStage(r.stage)) {
      console.error("pulse.resolve_bad_payload");
      throw new PulsePublicError("failed");
    }
    const org = (r.org ?? {}) as Record<string, unknown>;
    const logoPath = str(org.logoPath) || null;
    return {
      status: "open",
      org: {
        displayName: str(org.displayName),
        logoUrl: logoPath ? deps.logoUrl(logoPath) : null,
        locale: str(org.locale) || null,
      },
      respondentFirstName: str(r.respondentFirstName) || null,
      subjectFirstName: str(r.subjectFirstName) || null,
      audience: r.audience,
      stage: r.stage,
      questions: parsed.data as PulseQuestion[],
      expiresAt: str(r.expiresAt) || null,
    };
  }
  if (SIMPLE.has(status)) return { status } as ResolvedPulse;
  console.error("pulse.resolve_unexpected_status");
  throw new PulsePublicError("failed");
}

export async function submitPulse(
  token: string,
  answers: Record<string, number | boolean | string>,
  ip: string | null,
  deps: PulsePublicDeps = defaultPulsePublicDeps(),
): Promise<SubmitPulseResult> {
  if (!PULSE_TOKEN.test(token)) return { status: "invalid" };
  const { data, error } = await deps.rpc("onboarding_pulse_submit", {
    p_token_hash: await hashLinkToken(token),
    p_answers: answers,
    p_ip: ip,
  });
  if (error) {
    if (error.code === "22023") return { status: "invalid_answers" };
    console.error("pulse.submit_failed", error.code);
    throw new PulsePublicError("failed");
  }
  const status = str(((data ?? {}) as Record<string, unknown>).status);
  if (SUBMIT.has(status)) return { status } as SubmitPulseResult;
  console.error("pulse.submit_unexpected_status");
  throw new PulsePublicError("failed");
}

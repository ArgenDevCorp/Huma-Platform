/**
 * Public survey flow (`/s/$token`, docs/B5-DESIGN.md §2.5, §4.1). No session: the derived
 * token is the credential. Anything that is not a 43-char base64url token is answered
 * `invalid` without touching the database; otherwise only `sha256(token)` goes to the
 * `service_role`-only RPCs, which rate limit by IP and token and re-validate everything in
 * the same transaction. The token, its hash and the answers are never logged; the page never
 * receives data about the person.
 */
import { surveyQuestions, SURVEY_TOKEN } from "@/lib/surveys/schemas";
import type { ResolvedSurvey, SubmitSurveyResult, SurveyQuestion } from "@/lib/surveys/types";
import { logoPublicUrl } from "../admin/branding";
import { hashLinkToken } from "../links";
import { createAdminClient } from "../supabase";
import { SurveyError } from "./errors";
import { parseIdentity, parseMinGroup } from "@/lib/surveys/identity";

const RESOLVE_STATUSES = new Set(["responded", "closed", "invalid", "rate_limited"]);
const SUBMIT_STATUSES = new Set([
  "ok",
  "responded",
  "closed",
  "not_open",
  "invalid",
  "rate_limited",
  "invalid_answers",
]);

export type PublicDeps = {
  rpc: (
    fn: string,
    args: Record<string, unknown>,
  ) => Promise<{ data: unknown; error: { code?: string } | null }>;
  logoUrl: (path: string | null) => string | null;
};

export const defaultPublicDeps = (): PublicDeps => ({
  rpc: async (fn, args) => {
    const { data, error } = await createAdminClient().rpc(fn, args);
    return { data, error };
  },
  logoUrl: (path) => logoPublicUrl(path),
});

const str = (v: unknown) => (typeof v === "string" ? v : "");

export async function resolveSurvey(
  token: string,
  ip: string | null,
  deps: PublicDeps = defaultPublicDeps(),
): Promise<ResolvedSurvey> {
  if (!SURVEY_TOKEN.test(token)) return { status: "invalid" };
  const { data, error } = await deps.rpc("survey_resolve", {
    p_token_hash: await hashLinkToken(token),
    p_ip: ip,
  });
  if (error) {
    console.error("survey.resolve_failed", error.code);
    throw new SurveyError("failed");
  }
  const r = (data ?? {}) as Record<string, unknown>;
  const status = str(r.status);
  if (status === "open") {
    const parsed = surveyQuestions.safeParse(r.questions);
    if (!parsed.success) {
      console.error("survey.resolve_bad_questions");
      throw new SurveyError("failed");
    }
    const org = (r.org ?? {}) as Record<string, unknown>;
    const campaign = (r.campaign ?? {}) as Record<string, unknown>;
    const logoPath = str(org.logoPath) || null;
    return {
      status: "open",
      org: { displayName: str(org.displayName), logoUrl: logoPath ? deps.logoUrl(logoPath) : null },
      campaign: {
        name: str(campaign.name),
        closesAt: str(campaign.closesAt) || null,
        minGroup: parseMinGroup(campaign.minGroup),
        ...(({ mode, fields }) => ({ identityMode: mode, identityFields: fields }))(
          parseIdentity(campaign.identityMode, campaign.identityFields),
        ),
      },
      questions: parsed.data as SurveyQuestion[],
    };
  }
  if (status === "not_open") {
    const campaign = (r.campaign ?? {}) as Record<string, unknown>;
    return { status: "not_open", opensAt: str(r.opensAt) || str(campaign.opensAt) || null };
  }
  if (RESOLVE_STATUSES.has(status)) return { status } as ResolvedSurvey;
  console.error("survey.resolve_unexpected_status");
  throw new SurveyError("failed");
}

export async function submitSurvey(
  token: string,
  answers: Record<string, number | boolean | string>,
  ip: string | null,
  deps: PublicDeps = defaultPublicDeps(),
): Promise<SubmitSurveyResult> {
  if (!SURVEY_TOKEN.test(token)) return { status: "invalid" };
  const { data, error } = await deps.rpc("survey_submit", {
    p_token_hash: await hashLinkToken(token),
    p_answers: answers,
    p_ip: ip,
  });
  if (error) {
    // 22023 = answers that do not match the frozen questions.
    if (error.code === "22023") return { status: "invalid_answers" };
    console.error("survey.submit_failed", error.code);
    throw new SurveyError("failed");
  }
  const status = str(((data ?? {}) as Record<string, unknown>).status);
  if (SUBMIT_STATUSES.has(status)) return { status } as SubmitSurveyResult;
  console.error("survey.submit_unexpected_status");
  throw new SurveyError("failed");
}

/**
 * Survey services for signed-in users (docs/B5-DESIGN.md §4.1). Every query uses the user's
 * client (RLS applies); every write is a `security definer` RPC that checks the permission
 * again. Invitations and responses are never read here: only the aggregates the RPCs return.
 */
import type { Lang } from "@/lib/i18n";
import { translate } from "@/lib/i18n";
import {
  analyzeAggregated,
  climateFromAggregated,
  type SurveyAnalysis,
} from "@/lib/surveys/analysis";
import {
  LIFECYCLE_TEMPLATE_KEYS,
  catalogTemplate,
  catalogTemplates,
  findCatalogEntry,
} from "@/lib/surveys/catalog";
import { surveyResultsCsv } from "@/lib/surveys/csv";
import { TENURE_BANDS } from "@/lib/surveys/dimensions";
import type { LaunchSurveyInput } from "@/lib/surveys/schemas";
import { surveyQuestions } from "@/lib/surveys/schemas";
import {
  DEFAULT_ANALYTICS_GOALS,
  type AggregatedResults,
  type AnalyticsClimate,
  type AnalyticsGoals,
  type ArchivedSurveyTemplate,
  type CategoryKey,
  type SurveyAudience,
  type SurveyCampaignItem,
  type SurveyFeatures,
  type IdentifiedResponses,
  type SurveyCut,
  type SurveyKind,
  type SurveyLaunchPreview,
  type SurveyLaunchResult,
  type SurveyParticipation,
  type SurveyQuestion,
  type SurveySettings,
  type SurveyStatus,
  type SurveyTemplateItem,
} from "@/lib/surveys/types";
import { newDerivedLink } from "../links";
import { createAdminClient } from "../supabase";
import { meets, type PeopleContext } from "../people/context";
import { failSurvey, SurveyError } from "./errors";
import {
  audienceTooSmall,
  DEFAULT_MIN_GROUP,
  parseIdentity,
  parseMinGroup,
} from "@/lib/surveys/identity";

const CAMPAIGN_COLUMNS =
  "id, name, kind, category_key, template_id, status, questions, closed_at, opens_at, min_group, identity_mode, identity_fields";

type Ctx = Pick<PeopleContext, "db" | "orgId" | "ip" | "access">;

const MAX_INVITES = 1000;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

async function rpc<T>(ctx: Ctx, fn: string, args: Record<string, unknown>, where = fn) {
  const { data, error } = await ctx.db.rpc(fn, args);
  if (error) failSurvey(error, where);
  return data as T;
}

/** Organization language for stored texts (template copies). */
export async function orgLang(ctx: Ctx): Promise<Lang> {
  const { data } = await ctx.db
    .from("organizations")
    .select("default_locale")
    .eq("id", ctx.orgId)
    .maybeSingle();
  return (data as { default_locale?: string } | null)?.default_locale === "en" ? "en" : "es";
}

/** Questions of a stored jsonb copy; invalid rows (should not exist) become []. */
function parseQuestions(value: unknown): SurveyQuestion[] {
  const parsed = surveyQuestions.safeParse(value);
  return parsed.success ? (parsed.data as SurveyQuestion[]) : [];
}

/** Names of the groups of a cut, read with the user's token (never by the RPC). */
export async function groupLabels(
  ctx: Ctx,
  cut: SurveyCut,
  keys: readonly (string | null)[],
  lang: Lang,
): Promise<Record<string, string>> {
  const labels: Record<string, string> = {};
  const t = (k: string) => translate(k, undefined, lang);
  const wanted = keys.filter((k): k is string => typeof k === "string");
  if (wanted.includes("none")) labels.none = t("surveys.groupNone");
  if (cut === "tenure") {
    for (const band of TENURE_BANDS) labels[band] = t(`surveys.tenureBand.${band}`);
    return labels;
  }
  const ids = wanted.filter((k) => k !== "none");
  if (ids.length === 0 || cut === "none") return labels;
  if (cut === "department") {
    const { data } = await ctx.db
      .from("departments")
      .select("id, name")
      .eq("organization_id", ctx.orgId)
      .in("id", ids);
    for (const row of (data ?? []) as { id: string; name: string }[]) labels[row.id] = row.name;
  } else {
    const { data } = await ctx.db
      .from("locations")
      .select("id, country, city")
      .eq("organization_id", ctx.orgId)
      .in("id", ids);
    for (const row of (data ?? []) as { id: string; country: string; city: string }[]) {
      labels[row.id] = row.city ? `${row.city}, ${row.country}` : row.country;
    }
  }
  // Groups whose area/location was deleted after answering (no FK on purpose).
  for (const id of ids) labels[id] ??= t("surveys.groupDeleted");
  return labels;
}

function resultKeys(results: AggregatedResults): (string | null)[] {
  if (results.status !== "ok") return [];
  return results.questions.flatMap((q) => (q.groups ?? []).map((g) => g.key));
}

function translator(lang: Lang) {
  return (key: string, vars?: Record<string, string | number>) => translate(key, vars, lang);
}

// ---------------------------------------------------------------------------
// Templates
// ---------------------------------------------------------------------------

type TemplateRow = {
  id: string;
  source: "huma" | "custom";
  huma_key: string | null;
  category_key: CategoryKey;
  name: string;
  description: string | null;
  questions: unknown;
  updated_at: string;
};

/**
 * The continuous lifecycle campaigns (§4.4) are opened by `survey_lifecycle_due` from the
 * company copy of the HUMA lifecycle templates, so that copy has to exist. It is created
 * (idempotent RPC, audited once) the first time someone with `surveys:edit` lists templates or
 * saves the survey settings, and only for the kinds that are enabled.
 */
export async function ensureLifecycleTemplates(
  ctx: Ctx,
  existing?: ReadonlySet<string | null>,
): Promise<number> {
  if (!meets(ctx.access, ["surveys"], "edit")) return 0;
  let have = existing;
  if (!have) {
    const { data, error } = await ctx.db
      .from("survey_templates")
      .select("huma_key")
      .eq("organization_id", ctx.orgId)
      .in("huma_key", Object.values(LIFECYCLE_TEMPLATE_KEYS));
    if (error) failSurvey(error, "lifecycle_templates");
    have = new Set(((data ?? []) as { huma_key: string }[]).map((r) => r.huma_key));
  }
  const settings = await getSettings(ctx);
  const wanted = [
    settings.lifecycleOnboardingEnabled ? LIFECYCLE_TEMPLATE_KEYS.lifecycle_onboarding : null,
    settings.lifecycleExitEnabled ? LIFECYCLE_TEMPLATE_KEYS.lifecycle_exit : null,
  ].filter((k): k is NonNullable<typeof k> => k !== null && !have.has(k));
  for (const key of wanted) await copyHumaTemplate(ctx, key);
  return wanted.length;
}

/** Company templates plus the HUMA catalog entries the company has not copied yet. */
export async function listTemplates(ctx: Ctx, lang: Lang): Promise<SurveyTemplateItem[]> {
  const { data, error } = await ctx.db
    .from("survey_templates")
    .select("id, source, huma_key, category_key, name, description, questions, updated_at")
    .eq("organization_id", ctx.orgId)
    .is("archived_at", null)
    .order("updated_at", { ascending: false });
  if (error) failSurvey(error, "list_templates");
  const rows = (data ?? []) as TemplateRow[];
  // Archived rows also count: an archived lifecycle copy means "turned off on purpose".
  if (meets(ctx.access, ["surveys"], "edit")) {
    const { data: all } = await ctx.db
      .from("survey_templates")
      .select("huma_key")
      .eq("organization_id", ctx.orgId)
      .in("huma_key", Object.values(LIFECYCLE_TEMPLATE_KEYS));
    const have = new Set(((all ?? []) as { huma_key: string }[]).map((r) => r.huma_key));
    if ((await ensureLifecycleTemplates(ctx, have)) > 0) return listTemplates(ctx, lang);
  }
  const copied = new Set(rows.map((r) => r.huma_key).filter(Boolean));
  // A catalog entry whose company copy is archived points to it, so editing or using the entry
  // asks first: restore the company's version or replace it with HUMA's (never silently).
  const archivedCopies = new Map<string, string>();
  if (meets(ctx.access, ["surveys"], "edit")) {
    const { data: archived, error: archivedError } = await ctx.db
      .from("survey_templates")
      .select("id, huma_key")
      .eq("organization_id", ctx.orgId)
      .not("archived_at", "is", null)
      .not("huma_key", "is", null);
    if (archivedError) failSurvey(archivedError, "list_templates");
    for (const r of (archived ?? []) as { id: string; huma_key: string }[]) {
      archivedCopies.set(r.huma_key, r.id);
    }
  }
  const own: SurveyTemplateItem[] = rows.map((r) => ({
    id: r.id,
    source: r.source,
    humaKey: r.huma_key,
    categoryKey: r.category_key,
    name: r.name,
    description: r.description,
    questions: parseQuestions(r.questions),
    updatedAt: r.updated_at,
  }));
  const catalog: SurveyTemplateItem[] = catalogTemplates(lang)
    .filter((c) => !copied.has(c.humaKey) && c.categoryKey !== "lifecycle")
    .map((c) => ({
      id: null,
      source: "huma",
      humaKey: c.humaKey,
      categoryKey: c.categoryKey,
      name: c.name,
      description: c.description,
      questions: c.questions,
      updatedAt: null,
      archivedCopyId: archivedCopies.get(c.humaKey) ?? null,
    }));
  return [...own, ...catalog];
}

export async function upsertTemplate(
  ctx: Ctx,
  id: string | null,
  payload: {
    name: string;
    description?: string | null;
    categoryKey: CategoryKey;
    questions: SurveyQuestion[];
    humaKey?: string;
  },
): Promise<{ id: string }> {
  const newId = await rpc<string>(ctx, "upsert_survey_template", {
    p_org: ctx.orgId,
    p_id: id,
    p_payload: payload,
    p_ip: ctx.ip,
  });
  return { id: newId };
}

/** Company copy of a HUMA catalog template, with the texts in the organization's language. */
export async function copyHumaTemplate(ctx: Ctx, humaKey: string): Promise<{ id: string }> {
  const entry = findCatalogEntry(humaKey);
  if (!entry) throw new SurveyError("not_found");
  const tpl = catalogTemplate(entry, await orgLang(ctx));
  return upsertTemplate(ctx, null, {
    name: tpl.name,
    description: tpl.description,
    categoryKey: tpl.categoryKey,
    questions: tpl.questions,
    humaKey,
  });
}

export async function archiveTemplate(ctx: Ctx, id: string): Promise<{ ok: true }> {
  await rpc(ctx, "archive_survey_template", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true };
}

/** OPS-06: archived company templates, newest archive first ("Archivadas" in Encuestas). */
export async function listArchivedTemplates(ctx: Ctx): Promise<ArchivedSurveyTemplate[]> {
  const { data, error } = await ctx.db
    .from("survey_templates")
    .select("id, category_key, name, archived_at")
    .eq("organization_id", ctx.orgId)
    .not("archived_at", "is", null)
    .order("archived_at", { ascending: false })
    .limit(200);
  if (error) failSurvey(error, "list_archived_templates");
  return (
    (data ?? []) as { id: string; category_key: CategoryKey; name: string; archived_at: string }[]
  ).map((r) => ({
    id: r.id,
    categoryKey: r.category_key,
    name: r.name,
    archivedAt: r.archived_at,
  }));
}

export async function restoreTemplate(ctx: Ctx, id: string): Promise<{ ok: true }> {
  await rpc(ctx, "restore_survey_template", { p_org: ctx.orgId, p_id: id, p_ip: ctx.ip });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Launch
// ---------------------------------------------------------------------------

type PreviewRow = {
  eligible?: unknown;
  excludedNoEmail?: unknown;
  warning?: unknown;
  minGroup?: unknown;
};

async function previewRaw(ctx: Ctx, audience: SurveyAudience) {
  const r =
    (await rpc<PreviewRow>(ctx, "survey_launch_preview", {
      p_org: ctx.orgId,
      p_audience: audience,
    })) ?? {};
  const eligible = Array.isArray(r.eligible) ? r.eligible.map(String) : [];
  return {
    eligible,
    excludedNoEmail: Number(r.excludedNoEmail ?? 0) || 0,
    warning: r.warning === "similar_audience" ? ("similar_audience" as const) : null,
    minGroup: parseMinGroup(r.minGroup),
  };
}

/** Identified surveys and the minimum a new campaign gets (platform flag, off by default). */
export async function getFeatures(ctx: Ctx): Promise<SurveyFeatures> {
  const r =
    (await rpc<Record<string, unknown>>(ctx, "survey_features", { p_org: ctx.orgId })) ?? {};
  return {
    identifiedAvailable: r.identifiedAvailable === true,
    minGroup: parseMinGroup(r.minGroup),
  };
}

/** Counts only: employee ids never reach the browser. */
export async function previewAudience(
  ctx: Ctx,
  audience: SurveyAudience,
): Promise<SurveyLaunchPreview> {
  const p = await previewRaw(ctx, audience);
  return {
    eligible: p.eligible.length,
    excludedNoEmail: p.excludedNoEmail,
    warning: p.warning,
    minGroup: p.minGroup,
  };
}

export type LaunchDeps = {
  /** Derived link for one invitation (B4, decision 3); throws `link_secret_missing`. */
  newLink: () => Promise<{ nonce: string; tokenHash: string }>;
  /**
   * Stages the exact invite set with the service role (`survey_stage_invites`): `launch_survey`
   * only accepts a staged set, so a member calling it directly cannot choose the tokens.
   */
  stageInvites: (orgId: string, invites: unknown[]) => Promise<void>;
};

export const defaultLaunchDeps = (): LaunchDeps => ({
  newLink: async () => {
    const link = await newDerivedLink("survey");
    // The token itself is not kept: the worker derives it again from the nonce when sending.
    return { nonce: link.nonce, tokenHash: link.tokenHash };
  },
  stageInvites: async (orgId, invites) => {
    const { error } = await createAdminClient().rpc("survey_stage_invites", {
      p_organization_id: orgId,
      p_invites: invites,
    });
    if (error) failSurvey(error, "survey_stage_invites");
  },
});

/**
 * preview → one derived link per eligible employee → `launch_survey` (which re-validates the
 * whole set and enqueues the invitation mails). Retries once when the audience changed
 * between the preview and the launch.
 */
export async function launchSurvey(
  ctx: Ctx,
  input: LaunchSurveyInput,
  deps: LaunchDeps = defaultLaunchDeps(),
): Promise<SurveyLaunchResult> {
  // Fail before any write when the secret is missing (the mails could never be sent).
  try {
    await deps.newLink();
  } catch {
    throw new SurveyError("link_secret_missing");
  }
  const payload = {
    templateId: input.templateId,
    name: input.name,
    categoryKey: input.categoryKey,
    questions: input.questions,
    audience: input.audience,
    opensAt: input.opensAt ?? null,
    closesAt: input.closesAt,
    reminderOffsetsDays: input.reminderOffsetsDays,
    // The database refuses identified surveys while the platform flag is off.
    identityMode: input.identityMode ?? "anonymous",
    identityFields: input.identityMode === "identified" ? (input.identityFields ?? []) : [],
  };
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const preview = await previewRaw(ctx, input.audience);
    if (audienceTooSmall(preview.eligible.length, preview.minGroup)) {
      throw new SurveyError("audience_too_small");
    }
    if (preview.eligible.length > MAX_INVITES) throw new SurveyError("invalid");
    const invites = [];
    for (const employeeId of preview.eligible) {
      const link = await deps.newLink();
      invites.push({ employeeId, tokenNonce: link.nonce, tokenHash: link.tokenHash });
    }
    await deps.stageInvites(ctx.orgId, invites);
    const { data, error } = await ctx.db.rpc("launch_survey", {
      p_org: ctx.orgId,
      p_payload: payload,
      p_invites: invites,
      p_ip: ctx.ip,
    });
    if (error) {
      if (attempt === 0 && /\baudience_changed\b/.test(`${error.message ?? ""}`)) continue;
      failSurvey(error, "launch_survey");
    }
    const r = (data ?? {}) as Record<string, unknown>;
    console.info(`survey.launched campaign=${String(r.campaignId ?? "")}`);
    return {
      campaignId: String(r.campaignId ?? ""),
      invited: Number(r.invited ?? invites.length) || 0,
      excludedNoEmail: Number(r.excludedNoEmail ?? preview.excludedNoEmail) || 0,
      warning: r.warning === "similar_audience" ? "similar_audience" : null,
    };
  }
  throw new SurveyError("audience_changed");
}

export async function closeSurvey(ctx: Ctx, campaignId: string): Promise<{ ok: true }> {
  await rpc(ctx, "close_survey", { p_org: ctx.orgId, p_campaign: campaignId, p_ip: ctx.ip });
  return { ok: true };
}

export async function cancelSurvey(ctx: Ctx, campaignId: string): Promise<{ ok: true }> {
  await rpc(ctx, "cancel_survey", { p_org: ctx.orgId, p_campaign: campaignId, p_ip: ctx.ip });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Campaigns, participation, results
// ---------------------------------------------------------------------------

type CampaignListRow = {
  id: string;
  name: string;
  kind: SurveyKind;
  category_key: CategoryKey;
  status: SurveyStatus;
  opens_at: string;
  closes_at: string | null;
  closed_at: string | null;
  invited_count: number;
  excluded_no_email: number;
  created_at: string;
};

/** Calendar quarter `YYYY-Qn` of a date. */
export function quarterOf(date: Date): string {
  return `${date.getUTCFullYear()}-Q${Math.floor(date.getUTCMonth() / 3) + 1}`;
}

/** Closed calendar quarters from the one of `from` up to the one before `now`. */
export function closedQuarters(from: string, now: Date): string[] {
  const start = new Date(from);
  if (Number.isNaN(start.getTime())) return [];
  const out: string[] = [];
  let y = start.getUTCFullYear();
  let q = Math.floor(start.getUTCMonth() / 3);
  const current = now.getUTCFullYear() * 4 + Math.floor(now.getUTCMonth() / 3);
  while (y * 4 + q < current && out.length < 40) {
    out.push(`${y}-Q${q + 1}`);
    q += 1;
    if (q === 4) {
      q = 0;
      y += 1;
    }
  }
  return out.reverse();
}

function parseParticipation(raw: unknown): SurveyParticipation {
  const r = (raw ?? {}) as Record<string, unknown>;
  const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : null);
  const groups = Array.isArray(r.groups) ? r.groups : [];
  return {
    invited: num(r.invited) ?? 0,
    responded: num(r.responded),
    rate: num(r.rate),
    groups: groups.map((g) => {
      const x = (g ?? {}) as Record<string, unknown>;
      const suppressed = x.suppressed === true || x.key === null;
      return {
        key: suppressed ? null : String(x.key),
        label: null,
        invited: suppressed ? null : num(x.invited),
        responded: suppressed ? null : num(x.responded),
        ...(suppressed ? { suppressed: true } : {}),
      };
    }),
  };
}

export async function listCampaigns(ctx: Ctx, now = new Date()): Promise<SurveyCampaignItem[]> {
  const rows =
    (await rpc<CampaignListRow[]>(ctx, "list_survey_campaigns", { p_org: ctx.orgId })) ?? [];
  const terms = await campaignTerms(ctx);
  return Promise.all(
    rows.map(async (r) => {
      let participation: SurveyParticipation | null = null;
      if (r.status === "open") {
        participation = parseParticipation(
          await rpc(ctx, "survey_participation", {
            p_org: ctx.orgId,
            p_campaign: r.id,
            p_cut: "none",
          }),
        );
      }
      return {
        id: r.id,
        name: r.name,
        kind: r.kind,
        categoryKey: r.category_key,
        status: r.status,
        opensAt: r.opens_at,
        closesAt: r.closes_at,
        closedAt: r.closed_at,
        invitedCount: r.invited_count,
        excludedNoEmail: r.excluded_no_email,
        createdAt: r.created_at,
        participation,
        periods: r.kind === "one_off" ? [] : closedQuarters(r.opens_at, now),
        ...(terms.get(r.id) ?? DEFAULT_TERMS),
      };
    }),
  );
}

export async function getParticipation(
  ctx: Ctx,
  campaignId: string,
  cut: SurveyCut,
  lang: Lang,
): Promise<SurveyParticipation> {
  const p = parseParticipation(
    await rpc(ctx, "survey_participation", {
      p_org: ctx.orgId,
      p_campaign: campaignId,
      p_cut: cut,
    }),
  );
  const labels = await groupLabels(
    ctx,
    cut,
    p.groups.map((g) => g.key),
    lang,
  );
  return {
    ...p,
    groups: p.groups.map((g) => ({ ...g, label: g.key ? (labels[g.key] ?? null) : null })),
  };
}

type CampaignRow = {
  id: string;
  name: string;
  kind: SurveyKind;
  category_key: CategoryKey;
  template_id: string | null;
  status: SurveyStatus;
  questions: unknown;
  closed_at: string | null;
  opens_at: string;
  min_group: number;
  identity_mode: string;
  identity_fields: string[];
};

type CampaignTerms = Pick<SurveyCampaignItem, "minGroup" | "identityMode" | "identityFields">;
const DEFAULT_TERMS: CampaignTerms = {
  minGroup: DEFAULT_MIN_GROUP,
  identityMode: "anonymous",
  identityFields: [],
};

function termsOf(r: Pick<CampaignRow, "min_group" | "identity_mode" | "identity_fields">) {
  const identity = parseIdentity(r.identity_mode, r.identity_fields);
  return {
    minGroup: parseMinGroup(r.min_group),
    identityMode: identity.mode,
    identityFields: identity.fields,
  } satisfies CampaignTerms;
}

/** Privacy terms frozen at launch, by campaign (readable with surveys view). */
async function campaignTerms(ctx: Ctx): Promise<Map<string, CampaignTerms>> {
  const { data, error } = await ctx.db
    .from("survey_campaigns")
    .select("id, min_group, identity_mode, identity_fields")
    .eq("organization_id", ctx.orgId);
  if (error) failSurvey(error, "campaign_terms");
  type Row = Pick<CampaignRow, "id" | "min_group" | "identity_mode" | "identity_fields">;
  return new Map(((data ?? []) as Row[]).map((r) => [r.id, termsOf(r)]));
}

async function getCampaign(ctx: Ctx, campaignId: string): Promise<CampaignRow> {
  const { data, error } = await ctx.db
    .from("survey_campaigns")
    .select(CAMPAIGN_COLUMNS)
    .eq("organization_id", ctx.orgId)
    .eq("id", campaignId)
    .maybeSingle();
  if (error) failSurvey(error, "get_campaign");
  if (!data) throw new SurveyError("not_found");
  return data as CampaignRow;
}

async function results(
  ctx: Ctx,
  campaignId: string,
  cut: SurveyCut,
  period: string | null,
): Promise<AggregatedResults> {
  const raw = await rpc<AggregatedResults>(ctx, "survey_results", {
    p_org: ctx.orgId,
    p_campaign: campaignId,
    p_cut: cut,
    p_period: period,
  });
  if (!raw || typeof raw !== "object" || !("status" in raw)) throw new SurveyError("failed");
  return raw;
}

/** Previous closed one-off edition: same template, else same category (and kind). */
async function previousCampaign(ctx: Ctx, c: CampaignRow): Promise<CampaignRow | null> {
  if (c.kind !== "one_off" || !c.closed_at) return null;
  let query = ctx.db
    .from("survey_campaigns")
    .select(CAMPAIGN_COLUMNS)
    .eq("organization_id", ctx.orgId)
    .eq("kind", "one_off")
    .eq("status", "closed")
    .lt("closed_at", c.closed_at)
    .neq("id", c.id)
    .order("closed_at", { ascending: false })
    .limit(1);
  query = c.template_id
    ? query.eq("template_id", c.template_id)
    : query.eq("category_key", c.category_key);
  const { data, error } = await query;
  if (error) failSurvey(error, "previous_campaign");
  return ((data ?? []) as CampaignRow[])[0] ?? null;
}

export type SurveyReport =
  | {
      status: "insufficient" | "not_closed";
      campaign: { id: string; name: string };
      minGroup: number;
    }
  | {
      status: "ok";
      campaign: { id: string; name: string; categoryKey: CategoryKey; closedAt: string | null };
      analysis: SurveyAnalysis;
    };

export async function getResults(
  ctx: Ctx,
  input: { campaignId: string; cut: SurveyCut; period?: string | null },
  lang: Lang,
): Promise<SurveyReport> {
  const campaign = await getCampaign(ctx, input.campaignId);
  const period = campaign.kind === "one_off" ? null : (input.period ?? null);
  const current = await results(ctx, campaign.id, input.cut, period);
  const meta = { id: campaign.id, name: campaign.name };
  if (current.status !== "ok") {
    return { status: current.status, campaign: meta, minGroup: parseMinGroup(campaign.min_group) };
  }
  const questions = parseQuestions(campaign.questions);
  const prev = await previousCampaign(ctx, campaign);
  const previous = prev
    ? {
        name: prev.name,
        results: await results(ctx, prev.id, "none", null),
        questions: parseQuestions(prev.questions),
      }
    : undefined;
  const participationCut =
    input.cut === "department" || input.cut === "location" ? input.cut : "none";
  const participation =
    campaign.kind === "one_off"
      ? parseParticipation(
          await rpc(ctx, "survey_participation", {
            p_org: ctx.orgId,
            p_campaign: campaign.id,
            p_cut: participationCut,
          }),
        )
      : null;
  const labels = await groupLabels(ctx, input.cut, resultKeys(current), lang);
  const analysis = analyzeAggregated(
    {
      results: current,
      questions,
      categoryKey: campaign.category_key,
      groupLabels: labels,
      participation: participation
        ? {
            invited: participation.invited,
            groups: participationCut === input.cut ? participation.groups : [],
          }
        : null,
      previous,
    },
    translator(lang),
  );
  return {
    status: "ok",
    campaign: { ...meta, categoryKey: campaign.category_key, closedAt: campaign.closed_at },
    analysis,
  };
}

/** Aggregated CSV (§1): same suppression as the screen, no comments, no per-person rows. */
export async function exportResultsCsv(
  ctx: Ctx,
  input: { campaignId: string; cut: SurveyCut; period?: string | null },
  lang: Lang,
): Promise<{ filename: string; csv: string }> {
  const campaign = await getCampaign(ctx, input.campaignId);
  const period = campaign.kind === "one_off" ? null : (input.period ?? null);
  const current = await results(ctx, campaign.id, input.cut, period);
  if (current.status !== "ok") throw new SurveyError("invalid");
  const labels = await groupLabels(ctx, input.cut, resultKeys(current), lang);
  const csv = surveyResultsCsv(
    current,
    parseQuestions(campaign.questions),
    labels,
    translator(lang),
  );
  const slug =
    campaign.name
      .normalize("NFD")
      .replace(/[̀-ͯ]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 60) || "encuesta";
  return { filename: `${slug}-${input.cut}${period ? `-${period}` : ""}.csv`, csv };
}

// ---------------------------------------------------------------------------
// Settings and Analytics
// ---------------------------------------------------------------------------

export async function getSettings(ctx: Ctx): Promise<SurveySettings> {
  const { data, error } = await ctx.db
    .from("survey_settings")
    .select("lifecycle_onboarding_enabled, lifecycle_exit_enabled")
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  if (error) failSurvey(error, "get_settings");
  const row = data as {
    lifecycle_onboarding_enabled: boolean;
    lifecycle_exit_enabled: boolean;
  } | null;
  // No row = both on (decision "Encuestas del ciclo de vida": yes, can be turned off).
  return {
    lifecycleOnboardingEnabled: row?.lifecycle_onboarding_enabled ?? true,
    lifecycleExitEnabled: row?.lifecycle_exit_enabled ?? true,
  };
}

export async function saveSettings(
  ctx: Ctx,
  patch: Partial<SurveySettings>,
): Promise<SurveySettings> {
  await rpc(ctx, "save_survey_settings", { p_org: ctx.orgId, p_patch: patch, p_ip: ctx.ip });
  await ensureLifecycleTemplates(ctx);
  return getSettings(ctx);
}

type GoalsRow = {
  favorability_target: number;
  enps_target: number;
  turnover_target: number;
  early_exit_target: number;
  onboarding_target: number;
  cost_per_exit: number;
};

/** OPS-12: every goal and the cost per exit; no row = the suggested values. */
export async function getAnalyticsGoals(ctx: Ctx): Promise<AnalyticsGoals> {
  const { data, error } = await ctx.db
    .from("analytics_goals")
    .select(
      "favorability_target, enps_target, turnover_target, early_exit_target, onboarding_target, cost_per_exit",
    )
    .eq("organization_id", ctx.orgId)
    .maybeSingle();
  if (error) failSurvey(error, "get_goals");
  const row = data as GoalsRow | null;
  return row
    ? {
        favorabilityTarget: row.favorability_target,
        enpsTarget: row.enps_target,
        turnoverTarget: row.turnover_target,
        earlyExitTarget: row.early_exit_target,
        onboardingTarget: row.onboarding_target,
        costPerExit: row.cost_per_exit,
      }
    : { ...DEFAULT_ANALYTICS_GOALS };
}

export async function setAnalyticsGoals(ctx: Ctx, goals: AnalyticsGoals): Promise<AnalyticsGoals> {
  await rpc(ctx, "set_analytics_goals", {
    p_org: ctx.orgId,
    p_goals: {
      favorability: goals.favorabilityTarget,
      enps: goals.enpsTarget,
      turnover: goals.turnoverTarget,
      earlyExit: goals.earlyExitTarget,
      onboarding: goals.onboardingTarget,
      costPerExit: goals.costPerExit,
    },
    p_ip: ctx.ip,
  });
  return getAnalyticsGoals(ctx);
}

/**
 * Climate block of Analytics: the caller already passed `analytics:view`; without
 * `surveys:view` the block answers `forbidden_surveys` (not 403) so the rest still renders.
 */
export async function getAnalyticsClimate(ctx: Ctx, lang: Lang): Promise<AnalyticsClimate> {
  if (!meets(ctx.access, ["surveys"], "view")) return { status: "forbidden_surveys" };
  const { data, error } = await ctx.db
    .from("survey_campaigns")
    .select(CAMPAIGN_COLUMNS)
    .eq("organization_id", ctx.orgId)
    .eq("kind", "one_off")
    .eq("category_key", "climate")
    .eq("status", "closed")
    .eq("audience->>type", "all")
    .order("closed_at", { ascending: false })
    .limit(1);
  if (error) failSurvey(error, "climate_campaign");
  const campaign = ((data ?? []) as CampaignRow[])[0];
  if (!campaign) return { status: "none" };
  const current = await results(ctx, campaign.id, "department", null);
  if (current.status !== "ok") return { status: "none" };
  const labels = await groupLabels(ctx, "department", resultKeys(current), lang);
  return {
    status: "ok",
    campaign: { id: campaign.id, name: campaign.name, closedAt: campaign.closed_at },
    summary: climateFromAggregated(current, parseQuestions(campaign.questions), labels),
  };
}

/**
 * Individual responses of a closed identified campaign (surveys edit; the database refuses while
 * the platform flag is off and audits every read).
 */
export async function getIdentifiedResponses(
  ctx: Ctx,
  campaignId: string,
): Promise<IdentifiedResponses> {
  const campaign = await getCampaign(ctx, campaignId);
  if (termsOf(campaign).identityMode !== "identified") return { status: "anonymous" };
  const { data, error } = await ctx.db.rpc("survey_identified_responses", {
    p_org: ctx.orgId,
    p_campaign: campaignId,
    p_ip: ctx.ip,
  });
  if (error) {
    if (/\bidentified_unavailable\b/.test(`${error.message ?? ""}`))
      return { status: "unavailable" };
    failSurvey(error, "survey_identified_responses");
  }
  const r = (data ?? {}) as Record<string, unknown>;
  if (r.status !== "ok") return { status: r.status === "not_closed" ? "not_closed" : "anonymous" };
  const fields = parseIdentity("identified", r.fields).fields;
  const rows = Array.isArray(r.responses) ? (r.responses as Record<string, unknown>[]) : [];
  return {
    status: "ok",
    fields,
    questions: parseQuestions(campaign.questions).map((q) => ({
      id: q.id,
      text: q.text,
      type: q.type,
    })),
    responses: rows.map((row) => {
      const who = (row.respondent ?? {}) as Record<string, unknown>;
      const respondent: Partial<Record<(typeof fields)[number], string>> = {};
      for (const f of fields) if (typeof who[f] === "string") respondent[f] = who[f] as string;
      const answers: Record<string, string | number | boolean | null> = {};
      if (row.answers && typeof row.answers === "object") {
        for (const [k, v] of Object.entries(row.answers as Record<string, unknown>)) {
          if (typeof v === "string" || typeof v === "number" || typeof v === "boolean")
            answers[k] = v;
        }
      }
      return { respondent, answers };
    }),
  };
}

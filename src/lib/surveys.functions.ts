/**
 * Survey server functions for signed-in users (docs/B5-DESIGN.md §4.1). Guards run in
 * `requireModule` with the session that `authMiddleware` injected (403 before anything else);
 * the RPCs check the permission again. Server modules load inside handlers only.
 */
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth.functions";
import type { AppModule } from "@/lib/people/types";
import {
  analyticsGoalsInput,
  campaignIdInput,
  copyHumaTemplateInput,
  launchSurveyInput,
  participationInput,
  previewAudienceInput,
  resultsInput,
  surveySettingsPatch,
  templateIdInput,
  upsertTemplateInput,
} from "@/lib/surveys/schemas";
import type { PeopleContext } from "@/server/people/context";
import type { Session } from "@/server/auth/session";

type Service = typeof import("@/server/surveys/service");

const lang = z.enum(["es", "en"]).optional();
const participationWithLang = participationInput.extend({ lang });
const resultsWithLang = resultsInput.extend({ lang });

/** zod validation that answers 400 `invalid`. */
function validate<S extends z.ZodTypeAny>(schema: S) {
  return async (input: z.input<S>): Promise<z.output<S>> => {
    const parsed = schema.safeParse(input);
    if (parsed.success) return parsed.data;
    const { SurveyError } = await import("@/server/surveys/errors");
    throw new SurveyError("invalid");
  };
}

async function withSurveys<T>(
  session: Session,
  modules: readonly AppModule[],
  level: "view" | "edit",
  run: (s: Service, ctx: PeopleContext) => Promise<T>,
): Promise<T> {
  const [{ requireModule }, service] = await Promise.all([
    import("@/server/people/context"),
    import("@/server/surveys/service"),
  ]);
  return run(service, await requireModule(session, modules, level));
}

export const listSurveyTemplatesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ lang }).default({})))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "view", async (s, ctx) =>
      s.listTemplates(ctx, data.lang ?? (await s.orgLang(ctx))),
    ),
  );

export const upsertSurveyTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(upsertTemplateInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) =>
      s.upsertTemplate(ctx, data.id, data.payload),
    ),
  );

/** Company copy of a HUMA catalog template (texts in the organization's language). */
export const copyHumaSurveyTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(copyHumaTemplateInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) =>
      s.copyHumaTemplate(ctx, data.humaKey),
    ),
  );

export const archiveSurveyTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(templateIdInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) => s.archiveTemplate(ctx, data.id)),
  );

/** OPS-06: the archived templates and their restore (surveys:edit, like archiving). */
export const listArchivedSurveyTemplatesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) => s.listArchivedTemplates(ctx)),
  );

export const restoreSurveyTemplateFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(templateIdInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) => s.restoreTemplate(ctx, data.id)),
  );

export const previewSurveyAudienceFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(previewAudienceInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) =>
      s.previewAudience(ctx, data.audience),
    ),
  );

export const launchSurveyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(launchSurveyInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) => s.launchSurvey(ctx, data)),
  );

export const closeSurveyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(campaignIdInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) =>
      s.closeSurvey(ctx, data.campaignId),
    ),
  );

export const cancelSurveyFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(campaignIdInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) =>
      s.cancelSurvey(ctx, data.campaignId),
    ),
  );

export const listSurveyCampaignsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withSurveys(context.session, ["surveys"], "view", (s, ctx) => s.listCampaigns(ctx)),
  );

export const getSurveyParticipationFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(participationWithLang))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "view", async (s, ctx) =>
      s.getParticipation(ctx, data.campaignId, data.cut, data.lang ?? (await s.orgLang(ctx))),
    ),
  );

export const getSurveyResultsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(resultsWithLang))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "view", async (s, ctx) =>
      s.getResults(ctx, data, data.lang ?? (await s.orgLang(ctx))),
    ),
  );

export const exportSurveyResultsCsvFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(resultsWithLang))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "view", async (s, ctx) =>
      s.exportResultsCsv(ctx, data, data.lang ?? (await s.orgLang(ctx))),
    ),
  );

/** Identified surveys and the minimum for new campaigns (platform flag `survey_privacy_v2`). */
export const getSurveyFeaturesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withSurveys(context.session, ["surveys"], "view", (s, ctx) => s.getFeatures(ctx)),
  );

/** Individual responses of a closed identified campaign (surveys edit, audited, flag on). */
export const getIdentifiedResponsesFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(campaignIdInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) =>
      s.getIdentifiedResponses(ctx, data.campaignId),
    ),
  );

export const getSurveySettingsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withSurveys(context.session, ["surveys"], "view", (s, ctx) => s.getSettings(ctx)),
  );

export const saveSurveySettingsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(surveySettingsPatch))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["surveys"], "edit", (s, ctx) => s.saveSettings(ctx, data)),
  );

/** Needs `analytics:view`; without `surveys:view` answers `forbidden_surveys` (not 403). */
export const getAnalyticsClimateFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .validator(validate(z.object({ lang }).default({})))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["analytics"], "view", async (s, ctx) =>
      s.getAnalyticsClimate(ctx, data.lang ?? (await s.orgLang(ctx))),
    ),
  );

/** Goals and cost per exit of Analytics (`analytics_goals`), apart from the climate block. */
export const getAnalyticsGoalsFn = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(({ context }) =>
    withSurveys(context.session, ["analytics"], "view", (s, ctx) => s.getAnalyticsGoals(ctx)),
  );

export const setAnalyticsGoalsFn = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator(validate(analyticsGoalsInput))
  .handler(({ data, context }) =>
    withSurveys(context.session, ["analytics"], "edit", (s, ctx) => s.setAnalyticsGoals(ctx, data)),
  );

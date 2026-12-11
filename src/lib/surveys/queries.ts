/** Survey query keys (always scoped by organization) and queryOptions factories. */
import { queryOptions } from "@tanstack/react-query";
import {
  getAnalyticsClimateFn,
  getAnalyticsGoalsFn,
  getIdentifiedResponsesFn,
  getSurveyFeaturesFn,
  getSurveyParticipationFn,
  getSurveyResultsFn,
  getSurveySettingsFn,
  listArchivedSurveyTemplatesFn,
  listSurveyCampaignsFn,
  listSurveyTemplatesFn,
} from "@/lib/surveys.functions";
import type { SurveyCut } from "./types";

type Lang = "es" | "en";

export const surveyKeys = {
  all: (orgId: string) => ["surveys", orgId] as const,
  templates: (orgId: string, lang: Lang) => ["surveys", orgId, "templates", lang] as const,
  archivedTemplates: (orgId: string) => ["surveys", orgId, "archived-templates"] as const,
  campaigns: (orgId: string) => ["surveys", orgId, "campaigns"] as const,
  participation: (orgId: string, campaignId: string, cut: SurveyCut) =>
    ["surveys", orgId, "participation", campaignId, cut] as const,
  results: (orgId: string, campaignId: string, cut: SurveyCut, period: string | null, lang: Lang) =>
    ["surveys", orgId, "results", campaignId, cut, period, lang] as const,
  settings: (orgId: string) => ["surveys", orgId, "settings"] as const,
  features: (orgId: string) => ["surveys", orgId, "features"] as const,
  identified: (orgId: string, campaignId: string) =>
    ["surveys", orgId, "identified", campaignId] as const,
  climate: (orgId: string, lang: Lang) => ["surveys", orgId, "climate", lang] as const,
  // Under "surveys" so every survey mutation (and set_analytics_goals) refreshes it; no lang.
  analyticsGoals: (orgId: string) => ["surveys", orgId, "analytics-goals"] as const,
};

export const surveyTemplatesQueryOptions = (orgId: string, lang: Lang) =>
  queryOptions({
    queryKey: surveyKeys.templates(orgId, lang),
    queryFn: () => listSurveyTemplatesFn({ data: { lang } }),
  });

export const archivedSurveyTemplatesQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: surveyKeys.archivedTemplates(orgId),
    queryFn: () => listArchivedSurveyTemplatesFn(),
  });

export const surveyCampaignsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: surveyKeys.campaigns(orgId), queryFn: () => listSurveyCampaignsFn() });

export const surveyParticipationQueryOptions = (
  orgId: string,
  campaignId: string,
  cut: SurveyCut,
) =>
  queryOptions({
    queryKey: surveyKeys.participation(orgId, campaignId, cut),
    queryFn: () => getSurveyParticipationFn({ data: { campaignId, cut } }),
  });

export const surveyResultsQueryOptions = (
  orgId: string,
  campaignId: string,
  cut: SurveyCut,
  period: string | null,
  lang: Lang,
) =>
  queryOptions({
    queryKey: surveyKeys.results(orgId, campaignId, cut, period, lang),
    queryFn: () => getSurveyResultsFn({ data: { campaignId, cut, period, lang } }),
  });

export const surveyFeaturesQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: surveyKeys.features(orgId), queryFn: () => getSurveyFeaturesFn() });

export const identifiedResponsesQueryOptions = (orgId: string, campaignId: string) =>
  queryOptions({
    queryKey: surveyKeys.identified(orgId, campaignId),
    queryFn: () => getIdentifiedResponsesFn({ data: { campaignId } }),
  });

export const surveySettingsQueryOptions = (orgId: string) =>
  queryOptions({ queryKey: surveyKeys.settings(orgId), queryFn: () => getSurveySettingsFn() });

export const analyticsClimateQueryOptions = (orgId: string, lang: Lang) =>
  queryOptions({
    queryKey: surveyKeys.climate(orgId, lang),
    queryFn: () => getAnalyticsClimateFn({ data: { lang } }),
  });

export const analyticsGoalsQueryOptions = (orgId: string) =>
  queryOptions({
    queryKey: surveyKeys.analyticsGoals(orgId),
    queryFn: () => getAnalyticsGoalsFn(),
  });

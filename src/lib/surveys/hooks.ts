/**
 * Survey hooks (B5). Must be used under the `/dashboard` route (active organization from its
 * context). Mutations invalidate the survey caches of the organization.
 */
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import {
  archiveSurveyTemplateFn,
  cancelSurveyFn,
  closeSurveyFn,
  copyHumaSurveyTemplateFn,
  exportSurveyResultsCsvFn,
  launchSurveyFn,
  previewSurveyAudienceFn,
  restoreSurveyTemplateFn,
  saveSurveySettingsFn,
  setAnalyticsGoalsFn,
  upsertSurveyTemplateFn,
} from "@/lib/surveys.functions";
import {
  analyticsClimateQueryOptions,
  analyticsGoalsQueryOptions,
  archivedSurveyTemplatesQueryOptions,
  surveyCampaignsQueryOptions,
  identifiedResponsesQueryOptions,
  surveyFeaturesQueryOptions,
  surveyKeys,
  surveyParticipationQueryOptions,
  surveyResultsQueryOptions,
  surveySettingsQueryOptions,
  surveyTemplatesQueryOptions,
} from "./queries";
import type { LaunchSurveyInput } from "./schemas";
import type {
  AnalyticsGoals,
  CategoryKey,
  SurveyAudience,
  SurveyCut,
  SurveyQuestion,
  SurveySettings,
} from "./types";

export function useSurveyTemplates(enabled = true) {
  const { orgId } = useActiveOrg();
  const { lang } = useT();
  return useQuery({ ...surveyTemplatesQueryOptions(orgId, lang), enabled: enabled && !!orgId });
}

/** Archived company templates (surveys:edit only; the server checks again). */
export function useArchivedSurveyTemplates(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...archivedSurveyTemplatesQueryOptions(orgId), enabled: enabled && !!orgId });
}

/** Identified surveys and the minimum for new campaigns (off until the legal texts change). */
export function useSurveyFeatures(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...surveyFeaturesQueryOptions(orgId), enabled: enabled && !!orgId });
}

/** Individual responses of a closed identified campaign (surveys edit). */
export function useIdentifiedResponses(campaignId: string | null, enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...identifiedResponsesQueryOptions(orgId, campaignId ?? ""),
    enabled: enabled && !!orgId && !!campaignId,
  });
}

export function useSurveyCampaigns(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...surveyCampaignsQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useSurveyParticipation(campaignId: string | null, cut: SurveyCut = "none") {
  const { orgId } = useActiveOrg();
  return useQuery({
    ...surveyParticipationQueryOptions(orgId, campaignId ?? "", cut),
    enabled: !!orgId && !!campaignId,
  });
}

export function useSurveyResults(
  campaignId: string | null,
  cut: SurveyCut = "none",
  period: string | null = null,
) {
  const { orgId } = useActiveOrg();
  const { lang } = useT();
  return useQuery({
    ...surveyResultsQueryOptions(orgId, campaignId ?? "", cut, period, lang),
    enabled: !!orgId && !!campaignId,
  });
}

export function useSurveySettings(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...surveySettingsQueryOptions(orgId), enabled: enabled && !!orgId });
}

export function useAnalyticsClimate(enabled = true) {
  const { orgId } = useActiveOrg();
  const { lang } = useT();
  return useQuery({ ...analyticsClimateQueryOptions(orgId, lang), enabled: enabled && !!orgId });
}

export function useAnalyticsGoals(enabled = true) {
  const { orgId } = useActiveOrg();
  return useQuery({ ...analyticsGoalsQueryOptions(orgId), enabled: enabled && !!orgId });
}

function useInvalidateSurveys() {
  const { orgId } = useActiveOrg();
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: surveyKeys.all(orgId) });
}

export function useSurveyTemplateMutations() {
  const invalidate = useInvalidateSurveys();
  const upsert = useMutation({
    mutationFn: (input: {
      id: string | null;
      payload: {
        name: string;
        description?: string | null;
        categoryKey: CategoryKey;
        questions: SurveyQuestion[];
        humaKey?: string;
      };
    }) => upsertSurveyTemplateFn({ data: input }),
    onSuccess: invalidate,
  });
  const copyHuma = useMutation({
    mutationFn: (humaKey: string) => copyHumaSurveyTemplateFn({ data: { humaKey } }),
    onSuccess: invalidate,
  });
  const archive = useMutation({
    mutationFn: (id: string) => archiveSurveyTemplateFn({ data: { id } }),
    onSuccess: invalidate,
  });
  const restore = useMutation({
    mutationFn: (id: string) => restoreSurveyTemplateFn({ data: { id } }),
    onSuccess: invalidate,
  });
  return { upsert, copyHuma, archive, restore };
}

export function usePreviewSurveyAudience() {
  return useMutation({
    mutationFn: (audience: SurveyAudience) => previewSurveyAudienceFn({ data: { audience } }),
  });
}

export function useSurveyCampaignMutations() {
  const invalidate = useInvalidateSurveys();
  const launch = useMutation({
    mutationFn: (input: LaunchSurveyInput) => launchSurveyFn({ data: input }),
    onSuccess: invalidate,
  });
  const close = useMutation({
    mutationFn: (campaignId: string) => closeSurveyFn({ data: { campaignId } }),
    onSuccess: invalidate,
  });
  const cancel = useMutation({
    mutationFn: (campaignId: string) => cancelSurveyFn({ data: { campaignId } }),
    onSuccess: invalidate,
  });
  return { launch, close, cancel };
}

export function useSaveSurveySettings() {
  const invalidate = useInvalidateSurveys();
  return useMutation({
    mutationFn: (patch: Partial<SurveySettings>) => saveSurveySettingsFn({ data: patch }),
    onSuccess: invalidate,
  });
}

export function useSetAnalyticsGoals() {
  const invalidate = useInvalidateSurveys();
  return useMutation({
    mutationFn: (goals: AnalyticsGoals) => setAnalyticsGoalsFn({ data: goals }),
    onSuccess: invalidate,
  });
}

/** Downloads the aggregated CSV (§1) as a file in the browser. */
export function useExportSurveyCsv() {
  const { lang } = useT();
  return useMutation({
    mutationFn: async (input: { campaignId: string; cut: SurveyCut; period?: string | null }) => {
      const { filename, csv } = await exportSurveyResultsCsvFn({ data: { ...input, lang } });
      const blob = new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
      return { filename };
    },
  });
}

/**
 * Minimum group size and identified surveys (platform flag `survey_privacy_v2`). Read only: the
 * flag is operator-only (on since migration 20270207000000, owner decision).
 */
import { useT } from "@/lib/i18n";
import { useSurveyFeatures } from "@/lib/surveys/hooks";

export function SurveyPrivacySection() {
  const { t } = useT();
  const features = useSurveyFeatures();
  if (features.isPending) return <p className="text-sm text-muted-foreground">…</p>;
  if (features.isError || !features.data) {
    return <p className="text-sm text-destructive">{t("surveyReport.screen.errors.failed")}</p>;
  }
  const { minGroup, identifiedAvailable } = features.data;
  return (
    <div className="space-y-2 text-sm">
      <p className="font-medium">{t("surveyReport.screen.privacy.minGroup", { min: minGroup })}</p>
      <p className="text-muted-foreground">{t("surveyReport.screen.privacy.minGroupHint")}</p>
      <p className="rounded-xl bg-muted/60 p-3 text-xs text-muted-foreground">
        {identifiedAvailable
          ? t("surveyReport.screen.privacy.identifiedOn")
          : t("surveyReport.screen.privacy.identifiedOff")}
      </p>
    </div>
  );
}

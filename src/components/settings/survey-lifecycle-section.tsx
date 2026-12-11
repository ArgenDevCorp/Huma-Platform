/**
 * Ajustes → Encuestas (OPS-11): the automatic onboarding and exit surveys, turned on or off for
 * the whole company. Visible with surveys:view (read only), editable with surveys:edit; the
 * server function and `save_survey_settings` check again. It used to live in the Resultados tab
 * of Encuestas, under the filters.
 */
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { useT } from "@/lib/i18n";
import { useSaveSurveySettings, useSurveySettings } from "@/lib/surveys/hooks";
import { surveyErrorCode } from "@/lib/surveys/types";

const ROWS = [
  {
    key: "lifecycleOnboardingEnabled",
    label: "surveyReport.screen.lifecycle.onboarding",
    hint: "surveyReport.screen.lifecycle.onboardingHint",
  },
  {
    key: "lifecycleExitEnabled",
    label: "surveyReport.screen.lifecycle.exit",
    hint: "surveyReport.screen.lifecycle.exitHint",
  },
] as const;

export function SurveyLifecycleSection({ canEdit }: { canEdit: boolean }) {
  const { t } = useT();
  const settings = useSurveySettings();
  const save = useSaveSurveySettings();
  if (settings.isError) {
    return (
      <Card className="space-y-3 p-5 text-sm">
        <p className="text-muted-foreground">{t("surveyReport.screen.loadFailed")}</p>
        <Button variant="outline" size="sm" onClick={() => settings.refetch()}>
          {t("surveyReport.screen.retry")}
        </Button>
      </Card>
    );
  }
  if (!settings.data) return <div className="h-24 animate-pulse rounded-md bg-muted" />;
  const data = settings.data;
  return (
    <Card className="divide-y p-0">
      {ROWS.map((r) => (
        <div key={r.key} className="flex items-start justify-between gap-4 p-4">
          <div className="min-w-0">
            <label htmlFor={`survey-${r.key}`} className="text-sm font-medium">
              {t(r.label)}
            </label>
            <p className="mt-0.5 text-xs text-muted-foreground">{t(r.hint)}</p>
          </div>
          <Switch
            id={`survey-${r.key}`}
            checked={data[r.key]}
            disabled={!canEdit || save.isPending}
            onCheckedChange={(v) =>
              save.mutate(
                { [r.key]: v },
                {
                  onSuccess: () => toast.success(t("surveyReport.screen.lifecycle.saved")),
                  onError: (e) =>
                    toast.error(t(`surveyReport.screen.errors.${surveyErrorCode(e)}`)),
                },
              )
            }
          />
        </div>
      ))}
    </Card>
  );
}

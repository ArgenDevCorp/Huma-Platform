/**
 * Individual responses of an identified campaign (platform flag `survey_privacy_v2`). Only for
 * surveys edit; the database refuses while the flag is off and audits every read.
 */
import { answerCell, joinList } from "@/lib/surveys/identity";
import { useIdentifiedResponses } from "@/lib/surveys/hooks";
import { surveyErrorCode, type SurveyCampaignItem } from "@/lib/surveys/types";
import { useT } from "@/lib/i18n";

export function SurveyIdentifiedResponses({ campaign }: { campaign: SurveyCampaignItem }) {
  const { t, lang } = useT();
  const q = useIdentifiedResponses(campaign.id, campaign.identityMode === "identified");
  if (campaign.identityMode !== "identified") return null;
  const fields = campaign.identityFields.map((f) => t(`surveyReport.screen.identity.fields.${f}`));
  const body = (() => {
    if (q.isPending) return <p className="text-sm text-muted-foreground">…</p>;
    if (q.isError || !q.data) {
      return (
        <p className="text-sm text-destructive">
          {t(`surveyReport.screen.errors.${surveyErrorCode(q.error)}`)}
        </p>
      );
    }
    const data = q.data;
    if (data.status === "not_closed") {
      return <p className="text-sm">{t("surveyReport.screen.identity.reportNotClosed")}</p>;
    }
    if (data.status === "unavailable") {
      return <p className="text-sm">{t("surveyReport.screen.identity.reportUnavailable")}</p>;
    }
    if (data.status !== "ok") return null;
    if (data.responses.length === 0) {
      return <p className="text-sm">{t("surveyReport.screen.identity.reportEmpty")}</p>;
    }
    return (
      <div className="overflow-x-auto">
        <table className="w-full min-w-[480px] text-left text-xs">
          <thead>
            <tr className="border-b border-border">
              <th className="p-2 font-semibold">{t("surveyReport.screen.identity.respondent")}</th>
              {data.questions.map((question) => (
                <th key={question.id} className="p-2 font-semibold">
                  {question.text}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.responses.map((row, i) => (
              <tr key={i} className="border-b border-border/60 align-top">
                <td className="p-2">
                  {data.fields
                    .map((f) => row.respondent[f])
                    .filter(Boolean)
                    .join(" · ") || t("surveyReport.screen.identity.noAnswer")}
                </td>
                {data.questions.map((question) => {
                  const cell = answerCell(question.type, row.answers[question.id]);
                  return (
                    <td key={question.id} className="p-2">
                      {cell.kind === "text"
                        ? cell.text
                        : cell.kind === "yes"
                          ? t("surveyReport.screen.identity.yes")
                          : cell.kind === "no"
                            ? t("surveyReport.screen.identity.no")
                            : t("surveyReport.screen.identity.noAnswer")}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  })();
  return (
    <section className="space-y-2 rounded-2xl border border-border bg-card p-4">
      <h3 className="font-semibold">{t("surveyReport.screen.identity.reportTitle")}</h3>
      <p className="text-xs text-muted-foreground">
        {t("surveyReport.screen.identity.reportHint", { fields: joinList(fields, lang) })}
      </p>
      {body}
    </section>
  );
}

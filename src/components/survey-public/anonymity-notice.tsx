import { ShieldCheck, UserRound } from "lucide-react";
import { useT } from "@/lib/i18n";
import { DEFAULT_MIN_GROUP, joinList } from "@/lib/surveys/identity";
import type { SurveyIdentityField, SurveyIdentityMode } from "@/lib/surveys/types";

// DRAFT_LEGAL: the texts are a draft pending legal review (docs/plan/PENDIENTES-USUARIO.md, B5).
// Identified campaigns (platform flag survey_privacy_v2) replace the anonymity promise with a
// clear notice of what is attached, before the first question.
export function AnonymityNotice({
  minGroup = DEFAULT_MIN_GROUP,
  identityMode = "anonymous",
  identityFields = [],
  company = "",
}: {
  minGroup?: number;
  identityMode?: SurveyIdentityMode;
  identityFields?: SurveyIdentityField[];
  company?: string;
}) {
  const { t, lang } = useT();
  if (identityMode === "identified" && identityFields.length > 0) {
    const fields = identityFields.map((f) => t(`surveyReport.screen.identity.fields.${f}`));
    return (
      <section
        aria-labelledby="survey-anonymity-title"
        className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-sm"
      >
        <h2
          id="survey-anonymity-title"
          className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200"
        >
          <UserRound className="h-4 w-4 shrink-0" aria-hidden="true" />
          {t("surveyPublic.identified.title")}
        </h2>
        <p className="mt-2 text-muted-foreground">
          {t("surveyPublic.identified.body", { company, fields: joinList(fields, lang) })}
        </p>
        <p className="mt-2 text-muted-foreground">{t("surveyPublic.identified.note")}</p>
        <p className="mt-2 text-xs italic text-muted-foreground">
          {t("surveyPublic.anonymity.draft")}
        </p>
      </section>
    );
  }
  return (
    <section
      aria-labelledby="survey-anonymity-title"
      className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-4 text-sm"
    >
      <h2
        id="survey-anonymity-title"
        className="flex items-center gap-2 font-semibold text-emerald-800 dark:text-emerald-200"
      >
        <ShieldCheck className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t("surveyPublic.anonymity.title")}
      </h2>
      <p className="mt-2 text-muted-foreground">
        {t("surveyPublic.anonymity.body", { min: minGroup })}
      </p>
      <p className="mt-2 text-muted-foreground">{t("surveyPublic.anonymity.limit")}</p>
      <p className="mt-2 text-xs italic text-muted-foreground">
        {t("surveyPublic.anonymity.draft")}
      </p>
    </section>
  );
}

import { ShieldCheck, UserRound } from "lucide-react";
import { useT } from "@/lib/i18n";
import { DEFAULT_MIN_GROUP, joinList } from "@/lib/surveys/identity";
import type { SurveyIdentityField, SurveyIdentityMode } from "@/lib/surveys/types";

// Texts approved by owner decision (2026-12-11, without a lawyer review; privacy.tsx section 4).
// Identified campaigns (platform flag survey_privacy_v2) replace the anonymity promise with a
// prominent notice, before the first question, that the survey is NOT anonymous and of exactly
// which data travels with the answer.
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
        role="note"
        aria-labelledby="survey-anonymity-title"
        data-testid="survey-identified-notice"
        className="rounded-xl border-2 border-amber-500 bg-amber-500/15 p-4 text-sm sm:p-5"
      >
        <h2
          id="survey-anonymity-title"
          className="flex items-center gap-2 text-base font-bold text-amber-950 dark:text-amber-100 sm:text-lg"
        >
          <UserRound className="h-5 w-5 shrink-0" aria-hidden="true" />
          {t("surveyPublic.identified.title")}
        </h2>
        <p className="mt-3 font-semibold text-foreground">
          {t("surveyPublic.identified.sharedLabel")}
        </p>
        <ul
          className="mt-2 flex flex-wrap gap-2"
          aria-label={t("surveyPublic.identified.sharedLabel")}
        >
          {fields.map((f) => (
            <li
              key={f}
              className="rounded-full border border-amber-600/50 bg-background px-3 py-1 font-semibold capitalize text-foreground"
            >
              {f}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-foreground/80">
          {t("surveyPublic.identified.body", { company, fields: joinList(fields, lang) })}
        </p>
        <p className="mt-2 text-foreground/80">{t("surveyPublic.identified.note")}</p>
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
    </section>
  );
}

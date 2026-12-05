import { ShieldCheck } from "lucide-react";
import { useT } from "@/lib/i18n";

// DRAFT_LEGAL: the texts are a draft pending legal review (docs/plan/PENDIENTES-USUARIO.md, B5).
export function AnonymityNotice() {
  const { t } = useT();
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
      <p className="mt-2 text-muted-foreground">{t("surveyPublic.anonymity.body")}</p>
      <p className="mt-2 text-muted-foreground">{t("surveyPublic.anonymity.limit")}</p>
      <p className="mt-2 text-xs italic text-muted-foreground">
        {t("surveyPublic.anonymity.draft")}
      </p>
    </section>
  );
}

import { Info } from "lucide-react";
import { useT } from "@/lib/i18n";

// DRAFT_LEGAL: the texts are a draft pending legal review (docs/plan/PENDIENTES-USUARIO.md, B20).
// Shown always (duty to inform, Ley 25.326 art. 6), with the "under legal review" mark.
export function IdentifiedNotice({
  company,
  subjectFirstName,
}: {
  company: string;
  /** Set on buddy and leader pulses (about the new hire); null on the new hire's own pulse. */
  subjectFirstName: string | null;
}) {
  const { t } = useT();
  const vars = {
    company: company || t("pulsePublic.notice.companyFallback"),
    name: subjectFirstName || t("pulsePublic.notice.nameFallback"),
  };
  const about = subjectFirstName !== null;
  return (
    <section
      aria-labelledby="pulse-identified-title"
      className="rounded-xl border border-amber-500/40 bg-amber-500/5 p-4 text-sm"
    >
      <h2
        id="pulse-identified-title"
        className="flex items-center gap-2 font-semibold text-amber-900 dark:text-amber-200"
      >
        <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
        {t("pulsePublic.notice.title")}
      </h2>
      <p className="mt-2 text-muted-foreground">
        {about ? t("pulsePublic.notice.about", vars) : t("pulsePublic.notice.newHire", vars)}
      </p>
      <p className="mt-2 text-xs italic text-muted-foreground">{t("pulsePublic.notice.draft")}</p>
    </section>
  );
}

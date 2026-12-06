/**
 * Sensitive data on demand (B22 decision 14): only records editors see the button; data shows
 * only while `revealed` is true and the server answered; hiding drops it from the cache.
 */
import { useState } from "react";
import { Eye, EyeOff, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DetailField } from "@/components/person/record-fields";
import { useT } from "@/lib/i18n";
import { useEmployeeSensitiveReveal } from "@/lib/people/hooks";
import { DOCUMENT_TYPE_LABEL, EMERGENCY_RELATION_LABEL } from "@/lib/people/mapping";
import { peopleErrorCode } from "@/lib/people/types";

export function SensitiveReveal({ employeeId }: { employeeId: string }) {
  const { t } = useT();
  const [revealed, setRevealed] = useState(false);
  const q = useEmployeeSensitiveReveal(employeeId, revealed);
  const hide = () => {
    setRevealed(false);
    q.hide();
  };
  const s = q.data?.sensitive ?? null;
  const dash = "—";
  return (
    <section className="space-y-3 rounded-lg border p-4" aria-labelledby="sensitive-title">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h3 id="sensitive-title" className="text-sm font-bold uppercase tracking-wider">
            {t("personPage.sensitive.title")}
          </h3>
          <p className="text-xs text-muted-foreground">{t("personPage.sensitive.hint")}</p>
        </div>
        {revealed ? (
          <Button variant="outline" size="sm" className="gap-1.5" onClick={hide}>
            <EyeOff className="h-3.5 w-3.5" /> {t("personPage.sensitive.hide")}
          </Button>
        ) : (
          <Button size="sm" className="gap-1.5" onClick={() => setRevealed(true)}>
            <Eye className="h-3.5 w-3.5" /> {t("personPage.sensitive.show")}
          </Button>
        )}
      </div>
      {revealed && q.isError && (
        <div className="flex flex-wrap items-center gap-2">
          <p role="alert" className="text-sm text-destructive">
            {peopleErrorCode(q.error) === "failed"
              ? t("personPage.sensitive.error")
              : t(`people.errors.${peopleErrorCode(q.error)}`)}
          </p>
          <Button variant="outline" size="sm" onClick={() => void q.refetch()}>
            <RotateCcw className="h-3.5 w-3.5" /> {t("personPage.sensitive.retry")}
          </Button>
        </div>
      )}
      {revealed && q.isFetching && !q.data && (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {t("personPage.sensitive.loading")}
        </p>
      )}
      {revealed && q.data?.sensitiveUnavailable && (
        <p role="status" className="text-sm text-muted-foreground">
          {t("people.errors.encryption_unavailable")}
        </p>
      )}
      {revealed && q.data && !q.data.sensitiveUnavailable && (
        <>
          {q.data.sensitiveErrors && q.data.sensitiveErrors.length > 0 && (
            <p role="status" className="text-xs text-muted-foreground">
              {t("personPage.sensitive.partial")}
            </p>
          )}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            <DetailField
              label={t("personPage.sensitive.document")}
              value={
                s?.documentNumber
                  ? `${s.documentType ? `${DOCUMENT_TYPE_LABEL[s.documentType]} ` : ""}${s.documentNumber}`
                  : dash
              }
            />
            <DetailField label={t("personPage.sensitive.cuil")} value={s?.cuil || dash} />
            <DetailField label={t("personPage.sensitive.taxId")} value={s?.taxId || dash} />
            <DetailField label={t("personPage.sensitive.bank")} value={s?.bankName || dash} />
            <DetailField
              label={t("personPage.sensitive.bankAccount")}
              value={s?.bankAccount || dash}
            />
            <DetailField label={t("personPage.sensitive.bankAlias")} value={s?.bankAlias || dash} />
          </div>
          <DetailField
            label={t("personPage.sensitive.emergency")}
            value={
              s && s.emergencyContacts.length > 0
                ? s.emergencyContacts
                    .map((c) => `${c.name} (${EMERGENCY_RELATION_LABEL[c.relation]}) ${c.phone}`)
                    .join(" · ")
                : dash
            }
          />
        </>
      )}
    </section>
  );
}

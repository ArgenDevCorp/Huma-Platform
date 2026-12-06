/** "As of <date>" card (B19 decision 22). Personal and sensitive data keep no history. */
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { absenceTypeLabel } from "@/components/absences/shared";
import { formatMoney } from "@/lib/compensation/money";
import { JOB_FIELDS } from "@/lib/job-history/types";
import { formatDate } from "@/lib/people/display";
import { useT } from "@/lib/i18n";
import { useEmployeeSnapshot } from "@/lib/timeline/hooks";

export function SnapshotCard({
  employeeId,
  on,
  onClose,
}: {
  employeeId: string;
  on: string;
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const q = useEmployeeSnapshot(employeeId, on);
  const s = q.data;
  const enumValue = (x: string | null) =>
    x ? t(`timeline.values.${x}`) : t("timeline.detail.none");
  return (
    <Card className="space-y-3 p-4" aria-live="polite">
      <div className="flex items-start justify-between gap-2">
        <h3 className="text-sm font-semibold">
          {t("timeline.snapshot.title", { date: formatDate(on, lang) })}
        </h3>
        <Button
          variant="ghost"
          size="icon"
          className="h-7 w-7"
          aria-label={t("timeline.snapshot.close")}
          onClick={onClose}
        >
          <X className="h-4 w-4" />
        </Button>
      </div>
      {q.isLoading && <p className="text-sm text-muted-foreground">{t("timeline.loading")}</p>}
      {q.isError && <p className="text-sm text-destructive">{t("timeline.error")}</p>}
      {s && (
        <>
          {s.approximate && s.cutoverOn && (
            <p className="rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
              {t("timeline.snapshot.approximate", { date: formatDate(s.cutoverOn, lang) })}
            </p>
          )}
          <dl className="grid gap-2 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-muted-foreground">{t("timeline.snapshot.status")}</dt>
              <dd>{t(`timeline.snapshot.statuses.${s.status}`)}</dd>
            </div>
            {s.status !== "not_hired" && (
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t("timeline.snapshot.seniority")}
                </dt>
                <dd>
                  {t(
                    Math.floor(s.seniorityDays / 365) === 1
                      ? "timeline.snapshot.seniorityValueOne"
                      : "timeline.snapshot.seniorityValue",
                    {
                      years: Math.floor(s.seniorityDays / 365),
                      days: s.seniorityDays % 365,
                    },
                  )}
                </dd>
              </div>
            )}
            {JOB_FIELDS.map((f) => (
              <div key={f}>
                <dt className="text-xs text-muted-foreground">{t(`timeline.fields.${f}`)}</dt>
                <dd>
                  {["modality", "contract_type", "work_schedule"].includes(f)
                    ? enumValue(s.job[f])
                    : (s.job[f] ?? t("timeline.detail.none"))}
                </dd>
              </div>
            ))}
            {"compensation" in s || s.unavailable.includes("compensation") ? (
              <div>
                <dt className="text-xs text-muted-foreground">{t("timeline.snapshot.salary")}</dt>
                <dd>
                  {s.unavailable.includes("compensation")
                    ? t("timeline.snapshot.salaryUnavailable")
                    : s.compensation
                      ? `${formatMoney(s.compensation.amount, s.compensation.currency, lang)} · ${t(`compensation.periods.${s.compensation.period}`)}`
                      : t("timeline.snapshot.noSalary")}
                </dd>
              </div>
            ) : null}
            {"absence" in s && (
              <div>
                <dt className="text-xs text-muted-foreground">{t("timeline.snapshot.absence")}</dt>
                <dd>
                  {s.absence
                    ? absenceTypeLabel(t, {
                        key: s.absence.typeKey,
                        name: s.absence.typeName ?? "",
                      })
                    : t("timeline.snapshot.notAbsent")}
                </dd>
              </div>
            )}
            {s.signedDocuments !== undefined && (
              <div>
                <dt className="text-xs text-muted-foreground">
                  {t("timeline.snapshot.signedDocuments")}
                </dt>
                <dd>{s.signedDocuments}</dd>
              </div>
            )}
            {s.files !== undefined && (
              <div>
                <dt className="text-xs text-muted-foreground">{t("timeline.snapshot.files")}</dt>
                <dd>{s.files}</dd>
              </div>
            )}
          </dl>
          {s.rehired && (
            <p className="text-xs text-muted-foreground">{t("timeline.snapshot.rehiredNote")}</p>
          )}
          <p className="text-xs text-muted-foreground">
            {t("timeline.snapshot.noPersonalHistory")}
          </p>
        </>
      )}
    </Card>
  );
}

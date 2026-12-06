/**
 * "Check-ins" block of the person's onboarding tab (B20 T7 with B22). Statuses with
 * onboarding:view (never answers); answers with onboarding:edit, fetched (and audited) only
 * when the user asks for them.
 */
import { useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { usePulseResponses, usePulseStatus } from "@/lib/onboarding-pulses/hooks";

export function CheckinsBlock({ employeeId, canEdit }: { employeeId: string; canEdit: boolean }) {
  const { t } = useT();
  const status = usePulseStatus(employeeId);
  const [show, setShow] = useState(false);
  const responses = usePulseResponses(employeeId, canEdit && show);
  const pulses = status.data?.find((e) => e.employeeId === employeeId)?.pulses ?? [];

  return (
    <div className="space-y-3 rounded-lg border p-4 text-sm">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold">{t("onboardingHealth.tab.title")}</p>
        {canEdit && pulses.some((p) => p.status === "responded") && (
          <Button variant="outline" size="sm" onClick={() => setShow((v) => !v)}>
            {show ? t("onboardingHealth.tab.hideAnswers") : t("onboardingHealth.tab.showAnswers")}
          </Button>
        )}
      </div>
      {pulses.length === 0 ? (
        <p className="text-muted-foreground">{t("onboardingHealth.tab.none")}</p>
      ) : (
        <div className="flex flex-wrap gap-1">
          {pulses.map((p, i) => (
            <Badge key={i} variant="outline" className="font-normal">
              {t(`onboardingPulses.audience.${p.audience}`)} {p.offsetDays}:{" "}
              {t(`onboardingPulses.status.${p.status}`)}
            </Badge>
          ))}
        </div>
      )}
      {canEdit && show && (
        <div className="space-y-3">
          <p className="text-xs text-muted-foreground">{t("onboardingHealth.detail.audit")}</p>
          {responses.isLoading ? (
            <p className="text-muted-foreground">{t("onboardingHealth.detail.loading")}</p>
          ) : responses.isError ? (
            <p className="text-destructive">{t("onboardingHealth.detail.error")}</p>
          ) : (
            (responses.data ?? []).map((r) => (
              <section key={r.responseId} className="rounded-md border p-3">
                <p className="font-medium">
                  {t(`onboardingPulses.stage.${r.stage}`)} ·{" "}
                  {t(`onboardingPulses.audience.${r.audience}`)} · {r.respondentName}
                </p>
                <dl className="mt-2 space-y-1">
                  {r.questions.map((q) => {
                    const v = r.answers[q.id];
                    return (
                      <div key={q.id}>
                        <dt className="text-muted-foreground">{q.text}</dt>
                        <dd className="whitespace-pre-wrap break-words">
                          {v === undefined
                            ? t("onboardingHealth.detail.noAnswer")
                            : typeof v === "boolean"
                              ? t(v ? "onboardingHealth.detail.yes" : "onboardingHealth.detail.no")
                              : String(v)}
                        </dd>
                      </div>
                    );
                  })}
                </dl>
              </section>
            ))
          )}
        </div>
      )}
    </div>
  );
}

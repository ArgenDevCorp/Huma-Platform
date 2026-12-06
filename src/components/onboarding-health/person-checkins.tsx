/**
 * Check-in answers of one person (B20 T7, onboarding:edit only). The answers are fetched when
 * the sheet opens (the RPC audits each read) and are rendered as text (React escapes them;
 * never dangerouslySetInnerHTML). Pending links can be revoked here.
 */
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useT } from "@/lib/i18n";
import { usePulseMutations, usePulseResponses } from "@/lib/onboarding-pulses/hooks";
import type { HealthPerson } from "@/lib/onboarding-health/types";

function answerText(
  value: number | boolean | string | undefined,
  t: (k: string) => string,
): string {
  if (value === undefined) return t("onboardingHealth.detail.noAnswer");
  if (typeof value === "boolean")
    return value ? t("onboardingHealth.detail.yes") : t("onboardingHealth.detail.no");
  return String(value);
}

export function PersonCheckins({
  person,
  onClose,
}: {
  person: HealthPerson | null;
  onClose: () => void;
}) {
  const { t, lang } = useT();
  const responses = usePulseResponses(person?.employeeId ?? null, person !== null);
  const { revoke } = usePulseMutations();
  const pending = (person?.pulses ?? []).filter((p) => p.status === "sent" && p.invitationId);
  const date = (iso: string) => {
    const d = new Date(iso);
    return Number.isNaN(d.getTime())
      ? iso
      : d.toLocaleDateString(lang === "en" ? "en-US" : "es-AR", { dateStyle: "medium" });
  };

  return (
    <Sheet open={person !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle>
            {t("onboardingHealth.detail.title", { name: person?.name ?? "" })}
          </SheetTitle>
          <SheetDescription>{t("onboardingHealth.detail.audit")}</SheetDescription>
        </SheetHeader>

        {person?.risk && person.risk.reasons.length > 0 && (
          <div className="mt-4 rounded-lg border p-3 text-sm">
            <p className="font-semibold">{t("onboardingHealth.detail.reasonsTitle")}</p>
            <ul className="mt-1 list-disc pl-5 text-muted-foreground">
              {person.risk.reasons.map((r) => (
                <li key={r}>{t(`onboardingHealth.reasons.${r}`)}</li>
              ))}
            </ul>
          </div>
        )}

        {pending.length > 0 && (
          <div className="mt-4 space-y-2 text-sm">
            <p className="font-semibold">{t("onboardingHealth.detail.pending")}</p>
            {pending.map((p) => (
              <div
                key={p.invitationId}
                className="flex items-center justify-between gap-2 rounded-md border px-3 py-2"
              >
                <span>
                  {t(`onboardingPulses.audience.${p.audience}`)} · {p.offsetDays}
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={revoke.isPending}
                  onClick={() =>
                    revoke.mutate(p.invitationId as string, {
                      onSuccess: () => toast.success(t("onboardingHealth.detail.revoked")),
                      onError: () => toast.error(t("onboardingHealth.detail.revokeError")),
                    })
                  }
                >
                  {t("onboardingHealth.detail.revoke")}
                </Button>
              </div>
            ))}
          </div>
        )}

        <div className="mt-6 space-y-4 text-sm">
          {responses.isLoading ? (
            <p className="text-muted-foreground">{t("onboardingHealth.detail.loading")}</p>
          ) : responses.isError ? (
            <p className="text-destructive">{t("onboardingHealth.detail.error")}</p>
          ) : (responses.data ?? []).length === 0 ? (
            <p className="text-muted-foreground">{t("onboardingHealth.detail.noResponses")}</p>
          ) : (
            (responses.data ?? []).map((r) => (
              <section key={r.responseId} className="space-y-2 rounded-lg border p-3">
                <p className="font-semibold">
                  {t(`onboardingPulses.stage.${r.stage}`)} ·{" "}
                  {t(`onboardingPulses.audience.${r.audience}`)}
                </p>
                <p className="text-xs text-muted-foreground">
                  {t("onboardingHealth.detail.respondent", {
                    name: r.respondentName,
                    audience: t(`onboardingPulses.audience.${r.audience}`),
                    date: date(r.submittedAt),
                  })}
                </p>
                <dl className="space-y-2">
                  {r.questions.map((q) => (
                    <div key={q.id}>
                      <dt className="text-muted-foreground">{q.text}</dt>
                      <dd className="whitespace-pre-wrap break-words font-medium">
                        {answerText(r.answers[q.id], t)}
                      </dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}

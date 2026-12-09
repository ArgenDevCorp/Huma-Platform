import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { useT } from "@/lib/i18n";
import {
  getRecruitingApplicationIntakeFn,
  type ApplicationIntake as Intake,
} from "@/lib/recruiting-public-form.functions";

type Props = { orgId: string; jobId: string; applicationId: string; userId: string };

function answerText(answer: Intake["answers"][number], t: (key: string) => string) {
  if (answer.value === null || answer.value === "") return t("ats.intake.empty");
  if (typeof answer.value === "boolean")
    return answer.value ? t("ats.intake.yes") : t("ats.intake.no");
  return String(answer.value);
}

/** Answers given on the public form, with the questions of the version that was answered. */
export function ApplicationIntake({ orgId, jobId, applicationId, userId }: Props) {
  const { t, lang } = useT();
  const prefix = useId();
  const query = useQuery({
    queryKey: ["recruiting-application-intake", orgId, jobId, applicationId, userId],
    queryFn: () => getRecruitingApplicationIntakeFn({ data: { orgId, jobId, applicationId } }),
    retry: false,
    gcTime: 0,
  });
  if (query.isSuccess && !query.data) return null;
  return (
    <section aria-labelledby={`${prefix}-title`} className="mb-5 space-y-3">
      <h2 id={`${prefix}-title`} className="text-sm font-semibold">
        {t("ats.intake.title")}
      </h2>
      {query.isPending && <p role="status">{t("ats.common.loading")}</p>}
      {query.isError && (
        <p role="alert" className="text-sm text-destructive">
          {t("ats.intake.loadError")}
        </p>
      )}
      {query.data && (
        <>
          <dl className="grid gap-3 text-sm">
            {query.data.answers.map((answer) => (
              <div key={answer.id} className="min-w-0">
                <dt className="text-muted-foreground">{answer.label}</dt>
                <dd className="font-medium whitespace-pre-wrap wrap-anywhere">
                  {answerText(answer, t)}
                </dd>
              </div>
            ))}
          </dl>
          <p className="text-xs text-muted-foreground">
            {t("ats.intake.accepted", {
              version: String(query.data.privacyVersion),
              date: new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
                dateStyle: "long",
              }).format(new Date(query.data.acceptedAt)),
            })}
          </p>
        </>
      )}
    </section>
  );
}

import { useQuery } from "@tanstack/react-query";
import { useId } from "react";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/recruiting/recruiting-ui";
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
    <Card role="region" aria-labelledby={`${prefix}-title`} className="space-y-4 p-5">
      <h2 id={`${prefix}-title`} className="text-sm font-bold uppercase tracking-wider">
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
          <dl className="grid gap-4 sm:grid-cols-2">
            {query.data.answers.map((answer) => (
              <Field key={answer.id} label={answer.label}>
                <span className="whitespace-pre-wrap">{answerText(answer, t)}</span>
              </Field>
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
    </Card>
  );
}

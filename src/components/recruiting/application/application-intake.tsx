import { useQuery } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import { useId } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field } from "@/components/recruiting/recruiting-ui";
import { useT } from "@/lib/i18n";
import {
  getRecruitingApplicationIntakeFn,
  type ApplicationIntake as Intake,
} from "@/lib/recruiting-public-form.functions";
import { CONTACT_FIELDS, type ContactField } from "@/lib/recruiting/posting-facts";

const CONTACT_LABEL: Record<ContactField, string> = {
  phone: "atsUi.form.contactPhone",
  linkedin: "atsUi.form.contactLinkedin",
  portfolio: "atsUi.form.contactPortfolio",
};

type Props = { orgId: string; jobId: string; applicationId: string; userId: string };

/** One query for the answers and the contact card (same key, one request). */
function useIntake({ orgId, jobId, applicationId, userId }: Props) {
  return useQuery({
    queryKey: ["recruiting-application-intake", orgId, jobId, applicationId, userId],
    queryFn: () => getRecruitingApplicationIntakeFn({ data: { orgId, jobId, applicationId } }),
    retry: false,
    gcTime: 0,
  });
}

function answerText(answer: Intake["answers"][number], t: (key: string) => string) {
  if (answer.value === null || answer.value === "") return t("ats.intake.empty");
  if (typeof answer.value === "boolean")
    return answer.value ? t("ats.intake.yes") : t("ats.intake.no");
  return String(answer.value);
}

/**
 * P1.6 contact values for the "Datos de contacto" card, next to the e-mail. The LinkedIn and
 * portfolio URLs come from an anonymous form: they are shown as selectable text with a copy
 * button, never as links (P1.6: HUMA does not open or preview them).
 */
export function ApplicationIntakeContact(props: Props) {
  const { t } = useT();
  const query = useIntake(props);
  const contact = query.data?.contact ?? {};
  async function copy(field: ContactField, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(t("atsUi.application.copied", { field: t(CONTACT_LABEL[field]) }));
    } catch {
      toast.error(t("atsUi.application.copyFailed"));
    }
  }
  return (
    <>
      {CONTACT_FIELDS.map((field) => {
        const text = contact[field];
        if (!text) return null;
        return (
          <Field key={field} label={t(CONTACT_LABEL[field])}>
            {field === "phone" ? (
              <a className="text-primary hover:underline" href={`tel:${text.replace(/\s/g, "")}`}>
                {text}
              </a>
            ) : (
              <span className="flex items-start gap-1">
                <span className="min-w-0 flex-1 select-all break-all font-normal">{text}</span>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="-mt-2 h-9 w-9 shrink-0"
                  aria-label={t("atsUi.application.copyValue", { field: t(CONTACT_LABEL[field]) })}
                  title={t("atsUi.application.copyValue", { field: t(CONTACT_LABEL[field]) })}
                  onClick={() => void copy(field, text)}
                >
                  <Copy className="h-4 w-4" aria-hidden="true" />
                </Button>
              </span>
            )}
          </Field>
        );
      })}
    </>
  );
}

/** Answers given on the public form, with the questions of the version that was answered. */
export function ApplicationIntake(props: Props) {
  const { t, lang } = useT();
  const prefix = useId();
  const query = useIntake(props);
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

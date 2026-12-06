/**
 * Public survey form (docs/B5-DESIGN.md §6): every question on one page, grouped by
 * dimension, one submit. Answers live only in component state (never localStorage).
 * Native radios inside `fieldset`/`legend` so it works with keyboard and screen readers.
 */
import { useId, useMemo, useState, type FormEvent } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Textarea } from "@/components/ui/textarea";
import { MAX_TEXT_ANSWER } from "@/lib/surveys/schemas";
import type { SubmitSurveyResult, SurveyQuestion } from "@/lib/surveys/types";
import { useT } from "@/lib/i18n";
import { cn } from "@/lib/utils";
import { buildPayload, groupByDimension, type SurveyAnswer, type SurveyAnswers } from "./model";

export function SurveyForm({
  questions,
  onSubmit,
  textWarning,
}: {
  questions: SurveyQuestion[];
  onSubmit: (answers: SurveyAnswers) => Promise<SubmitSurveyResult["status"] | "error">;
  /** B20: replaces `surveyPublic.form.textWarning` under text answers (B5 does not pass it). */
  textWarning?: string;
}) {
  const { t } = useT();
  const groups = useMemo(() => groupByDimension(questions), [questions]);
  const [answers, setAnswers] = useState<SurveyAnswers>({});
  const [missing, setMissing] = useState<ReadonlySet<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const hasRequired = questions.some((q) => q.required);

  const setAnswer = (id: string, value: SurveyAnswer) => {
    setAnswers((prev) => ({ ...prev, [id]: value }));
    if (missing.has(id)) {
      setMissing((prev) => {
        const next = new Set(prev);
        next.delete(id);
        return next;
      });
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    const { payload, missing: miss } = buildPayload(questions, answers);
    if (miss.length > 0) {
      setMissing(new Set(miss));
      setError(t("surveyPublic.form.missing", { count: miss.length }));
      document.getElementById(`q-${miss[0]}`)?.focus();
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const status = await onSubmit(payload);
      if (status === "invalid_answers") setError(t("surveyPublic.form.invalidAnswers"));
      else if (status === "error") setError(t("surveyPublic.form.submitError"));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={submit} noValidate className="space-y-6">
      {hasRequired && (
        <p className="text-xs text-muted-foreground">{t("surveyPublic.form.requiredHint")}</p>
      )}
      {groups.map((g) => (
        <Card key={g.key ?? "_general"} className="p-5 sm:p-6">
          <h2 className="text-lg font-bold tracking-tight">
            {g.key ? t(`surveys.dimension.${g.key}`) : t("surveyPublic.form.general")}
          </h2>
          <div className="mt-4 space-y-6">
            {g.questions.map((q) => (
              <QuestionField
                key={q.id}
                question={q}
                value={answers[q.id]}
                invalid={missing.has(q.id)}
                onChange={(v) => setAnswer(q.id, v)}
                textWarning={textWarning}
              />
            ))}
          </div>
        </Card>
      ))}
      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}
      <Button type="submit" size="lg" className="w-full" disabled={submitting}>
        {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
        {submitting ? t("surveyPublic.form.submitting") : t("surveyPublic.form.submit")}
      </Button>
    </form>
  );
}

function QuestionField({
  question: q,
  value,
  invalid,
  onChange,
  textWarning,
}: {
  question: SurveyQuestion;
  value: SurveyAnswer | undefined;
  invalid: boolean;
  onChange: (v: SurveyAnswer) => void;
  textWarning?: string;
}) {
  const { t } = useT();
  const uid = useId();
  const label = (
    <>
      {q.text}
      {q.required && (
        <>
          <span aria-hidden="true" className="ml-1 text-destructive">
            *
          </span>
          <span className="sr-only"> ({t("surveyPublic.form.required")})</span>
        </>
      )}
    </>
  );

  if (q.type === "text") {
    const text = typeof value === "string" ? value : "";
    return (
      <div>
        <label htmlFor={`q-${q.id}`} className="block text-sm font-medium">
          {label}
        </label>
        <Textarea
          id={`q-${q.id}`}
          className="mt-2"
          rows={4}
          maxLength={MAX_TEXT_ANSWER}
          placeholder={q.required ? undefined : t("surveyPublic.form.textPlaceholder")}
          value={text}
          aria-invalid={invalid || undefined}
          aria-describedby={`${uid}-hint`}
          onChange={(e) => onChange(e.target.value)}
        />
        <p
          id={`${uid}-hint`}
          className="mt-1 flex justify-between gap-4 text-xs text-muted-foreground"
        >
          <span>{textWarning ?? t("surveyPublic.form.textWarning")}</span>
          <span className="shrink-0">
            {t("surveyPublic.form.charCount", { count: text.length, max: MAX_TEXT_ANSWER })}
          </span>
        </p>
      </div>
    );
  }

  const options: { value: SurveyAnswer; label: string }[] =
    q.type === "yes_no"
      ? [
          { value: true, label: t("surveyPublic.form.yes") },
          { value: false, label: t("surveyPublic.form.no") },
        ]
      : Array.from({ length: q.type === "nps" ? 11 : 5 }, (_, i) => {
          const n = q.type === "nps" ? i : i + 1;
          return { value: n, label: String(n) };
        });
  const ends =
    q.type === "nps"
      ? {
          lo: "0",
          hi: "10",
          low: t("surveyPublic.form.npsLow"),
          high: t("surveyPublic.form.npsHigh"),
        }
      : q.type === "scale"
        ? {
            lo: "1",
            hi: "5",
            low: t("surveyPublic.form.scaleLow"),
            high: t("surveyPublic.form.scaleHigh"),
          }
        : null;

  return (
    <fieldset aria-describedby={ends ? `${uid}-ends` : undefined}>
      <legend className="text-sm font-medium">{label}</legend>
      <div
        className={cn(
          "mt-3 grid gap-2",
          q.type === "nps"
            ? "grid-cols-6 sm:grid-cols-11"
            : q.type === "scale"
              ? "grid-cols-5"
              : "grid-cols-2",
          invalid && "rounded-lg ring-2 ring-destructive ring-offset-2",
        )}
      >
        {options.map((o, i) => {
          const id = i === 0 ? `q-${q.id}` : `${uid}-${i}`;
          const checked = value === o.value;
          return (
            <div key={id}>
              <input
                type="radio"
                id={id}
                name={`q-${q.id}`}
                className="peer sr-only"
                checked={checked}
                aria-invalid={invalid || undefined}
                onChange={() => onChange(o.value)}
              />
              <label
                htmlFor={id}
                className={cn(
                  "flex h-11 cursor-pointer items-center justify-center rounded-lg border text-sm font-semibold transition-colors",
                  "hover:bg-muted peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2",
                  checked && "border-primary bg-primary text-primary-foreground hover:bg-primary",
                )}
              >
                {o.label}
              </label>
            </div>
          );
        })}
      </div>
      {ends && (
        <p
          id={`${uid}-ends`}
          className="mt-2 flex justify-between gap-4 text-xs text-muted-foreground"
        >
          <span>
            {ends.lo} = {ends.low}
          </span>
          <span className="text-right">
            {ends.hi} = {ends.high}
          </span>
        </p>
      )}
    </fieldset>
  );
}

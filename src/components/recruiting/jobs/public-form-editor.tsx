import { useMutation, useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { useEffect, useId, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToneBadge } from "@/components/recruiting/recruiting-ui";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { useT } from "@/lib/i18n";
import {
  getRecruitingPublicFormFn,
  saveRecruitingPublicFormFn,
  type PublicForm,
  type PublicQuestion,
  type PublicQuestionType,
} from "@/lib/recruiting-public-form.functions";
import {
  CONTACT_FIELDS,
  type ContactField,
  type ContactFieldsConfig,
  type ContactMode,
  readContactFields,
} from "@/lib/recruiting/posting-facts";
import { getDefaultPrivacyNoticeFn } from "@/lib/recruiting-settings.functions";
import { initialPrivacyNotice } from "@/lib/recruiting/privacy-notice";

const CONTACT_LABEL: Record<ContactField, string> = {
  phone: "atsUi.form.contactPhone",
  linkedin: "atsUi.form.contactLinkedin",
  portfolio: "atsUi.form.contactPortfolio",
};
const HIDDEN = "hidden";

type Props = {
  orgId: string;
  jobId: string;
  userId: string;
  onDirtyChange?: (dirty: boolean) => void;
  /** Back to the "Aviso público" tab when the posting has to be saved first. */
  onGoToPosting?: () => void;
  /** ATS-16: readers of the vacancy see the form without editing it. */
  readOnly?: boolean;
};
type DraftQuestion = Omit<PublicQuestion, "options"> & { options: string };

const TYPES: PublicQuestionType[] = ["short_text", "long_text", "single_choice", "yes_no"];
const MAX_QUESTIONS = 20;

/** `defaultNotice`: the company default (ATS-13), the starting notice of a form not saved yet. */
function toDraft(form: PublicForm | null | undefined, defaultNotice?: string | null) {
  return {
    questionsVersion: form?.questionsVersion ?? 0,
    privacyVersion: form?.privacyVersion ?? 0,
    privacyNotice: initialPrivacyNotice(form, defaultNotice),
    contactFields: readContactFields(form?.contactFields) as ContactFieldsConfig,
    questions: (form?.questions ?? []).map(
      (question): DraftQuestion => ({ ...question, options: (question.options ?? []).join("\n") }),
    ),
  };
}

function nextId(questions: readonly DraftQuestion[]) {
  const used = new Set(questions.map(({ id }) => id));
  let index = questions.length + 1;
  while (used.has(`q${index}`)) index += 1;
  return `q${index}`;
}

function toQuestion(draft: DraftQuestion): PublicQuestion {
  const options = draft.options
    .split("\n")
    .map((option) => option.trim())
    .filter(Boolean);
  return {
    id: draft.id,
    label: draft.label.trim(),
    ...(draft.help?.trim() ? { help: draft.help.trim() } : {}),
    required: draft.required,
    type: draft.type,
    ...(draft.type === "single_choice" ? { options: [...new Set(options)] } : {}),
  };
}

/**
 * Questions and privacy notice of the public application form, per posting. Each saved change
 * makes a new version; answers are always shown with the questions of their version.
 */
export function PublicFormEditor({
  orgId,
  jobId,
  userId,
  onDirtyChange,
  onGoToPosting,
  readOnly = false,
}: Props) {
  const { t } = useT();
  const prefix = useId();
  const [draft, setDraft] = useState<ReturnType<typeof toDraft>>();
  const [problem, setProblem] = useState<"conflict" | "posting_required">();
  const query = useQuery({
    queryKey: ["recruiting-public-form", orgId, jobId, userId],
    queryFn: () => getRecruitingPublicFormFn({ data: { orgId, jobId } }),
    retry: false,
    gcTime: 0,
  });
  // ATS-13: a form that does not exist yet starts from the company default notice (the baseline,
  // so it is not an unsaved change). A failed read starts empty, as before.
  const needsDefault = !readOnly && query.isSuccess && !query.data;
  // ATS-16: a reader of a vacancy without a saved form sees that, not an empty form.
  const readerEmpty = readOnly && query.isSuccess && !query.data;
  const defaults = useQuery({
    queryKey: ["recruiting-default-privacy", orgId, userId],
    queryFn: () => getDefaultPrivacyNoticeFn({ data: { orgId } }),
    enabled: needsDefault,
    retry: false,
  });
  const defaultNotice = needsDefault ? defaults.data : undefined;
  const value = draft ?? toDraft(query.data, defaultNotice);
  const dirty =
    Boolean(draft) && JSON.stringify(draft) !== JSON.stringify(toDraft(query.data, defaultNotice));
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  const change = (next: Partial<ReturnType<typeof toDraft>>) => {
    setDraft({ ...value, ...next });
  };
  const changeQuestion = (index: number, next: Partial<DraftQuestion>) =>
    change({
      questions: value.questions.map((question, at) =>
        at === index ? { ...question, ...next } : question,
      ),
    });
  const move = (index: number, offset: number) => {
    const questions = [...value.questions];
    const [question] = questions.splice(index, 1);
    questions.splice(index + offset, 0, question);
    change({ questions });
  };
  const save = useMutation({
    mutationFn: () =>
      saveRecruitingPublicFormFn({
        data: {
          orgId,
          jobId,
          expectedQuestionsVersion: value.questionsVersion,
          expectedPrivacyVersion: value.privacyVersion,
          privacyNotice: value.privacyNotice,
          questions: value.questions.map(toQuestion),
          contactFields: value.contactFields,
        },
      }),
    onSuccess: async (result) => {
      if (result.kind === "ok") {
        setDraft(toDraft(result.form));
        setProblem(undefined);
        toast.success(t("atsUi.form.saved"));
      } else setProblem(result.kind);
      await query.refetch();
    },
  });

  return (
    <Card role="region" aria-labelledby={`${prefix}-title`} className="grid gap-4 p-5">
      <div className="space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id={`${prefix}-title`} className="text-lg font-semibold">
            {t("ats.publicForm.title")}
          </h2>
          {query.isSuccess && !readerEmpty && (
            <ToneBadge tone={query.data ? "success" : "warning"}>
              {query.data ? t("atsUi.form.savedBadge") : t("atsUi.form.unsavedBadge")}
            </ToneBadge>
          )}
        </div>
        <p className="text-sm text-muted-foreground">{t("ats.publicForm.description")}</p>
      </div>
      {readOnly && query.isSuccess && (
        <p className="text-sm text-muted-foreground">
          {t(readerEmpty ? "atsUi.form.readOnlyEmpty" : "atsUi.form.readOnly")}
        </p>
      )}
      {query.isPending || (needsDefault && defaults.isPending) ? (
        <p role="status">{t("ats.common.loading")}</p>
      ) : query.isError ? (
        <p role="alert">{t("ats.publicForm.loadError")}</p>
      ) : readerEmpty ? null : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            if (readOnly) return;
            if (problem !== "conflict" && !save.isPending) save.mutate();
          }}
        >
          <fieldset disabled={readOnly} className="grid min-w-0 gap-4">
            {value.questions.length === 0 && (
              <p className="text-sm text-muted-foreground">{t("atsUi.form.noQuestions")}</p>
            )}
            <ol className="grid gap-3">
              {value.questions.map((question, index) => {
                const id = `${prefix}-q-${question.id}`;
                return (
                  <li key={question.id} className="grid gap-3 rounded-md border p-3">
                    <div className="grid gap-1.5">
                      <Label htmlFor={`${id}-label`} required>
                        {t("ats.publicForm.question", { number: String(index + 1) })}
                      </Label>
                      <Input
                        id={`${id}-label`}
                        required
                        maxLength={300}
                        value={question.label}
                        onChange={(event) => changeQuestion(index, { label: event.target.value })}
                      />
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="grid gap-1.5">
                        <Label htmlFor={`${id}-type`}>{t("ats.publicForm.type")}</Label>
                        <Select
                          value={question.type}
                          onValueChange={(type) =>
                            changeQuestion(index, { type: type as PublicQuestionType })
                          }
                        >
                          <SelectTrigger id={`${id}-type`} className="w-full">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            {TYPES.map((type) => (
                              <SelectItem key={type} value={type}>
                                {t(`ats.publicForm.types.${type}`)}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </div>
                      <div className="flex items-center gap-2 sm:pt-6">
                        <Checkbox
                          id={`${id}-required`}
                          checked={question.required}
                          onCheckedChange={(checked) =>
                            changeQuestion(index, { required: checked === true })
                          }
                        />
                        <Label htmlFor={`${id}-required`}>{t("ats.publicForm.required")}</Label>
                      </div>
                    </div>
                    {question.type === "single_choice" && (
                      <div className="grid gap-1.5">
                        <Label htmlFor={`${id}-options`} required>
                          {t("ats.publicForm.options")}
                        </Label>
                        <Textarea
                          id={`${id}-options`}
                          required
                          rows={3}
                          aria-describedby={`${id}-options-hint`}
                          value={question.options}
                          onChange={(event) =>
                            changeQuestion(index, { options: event.target.value })
                          }
                        />
                        <p id={`${id}-options-hint`} className="text-xs text-muted-foreground">
                          {t("ats.publicForm.optionsHint")}
                        </p>
                      </div>
                    )}
                    <div className="grid gap-1.5">
                      <Label htmlFor={`${id}-help`}>{t("ats.publicForm.help")}</Label>
                      <Input
                        id={`${id}-help`}
                        maxLength={500}
                        value={question.help ?? ""}
                        onChange={(event) => changeQuestion(index, { help: event.target.value })}
                      />
                    </div>
                    <div className={readOnly ? "hidden" : "flex flex-wrap gap-2"}>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={index === 0}
                        onClick={() => move(index, -1)}
                      >
                        <ArrowUp aria-hidden="true" />
                        {t("ats.publicForm.moveUp")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={index === value.questions.length - 1}
                        onClick={() => move(index, 1)}
                      >
                        <ArrowDown aria-hidden="true" />
                        {t("ats.publicForm.moveDown")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          change({ questions: value.questions.filter((_, at) => at !== index) })
                        }
                      >
                        <Trash2 aria-hidden="true" />
                        {t("ats.publicForm.remove")}
                      </Button>
                    </div>
                  </li>
                );
              })}
            </ol>
            <div className={readOnly ? "hidden" : undefined}>
              <Button
                type="button"
                variant="outline"
                disabled={value.questions.length >= MAX_QUESTIONS}
                onClick={() =>
                  change({
                    questions: [
                      ...value.questions,
                      {
                        id: nextId(value.questions),
                        label: "",
                        required: false,
                        type: "short_text",
                        options: "",
                      },
                    ],
                  })
                }
              >
                <Plus aria-hidden="true" />
                {t("ats.publicForm.add")}
              </Button>
            </div>
            <fieldset
              className="grid gap-3 rounded-xl border p-4"
              aria-describedby={`${prefix}-contact-hint`}
            >
              <legend className="px-1 text-sm font-semibold">{t("atsUi.form.contactTitle")}</legend>
              <p id={`${prefix}-contact-hint`} className="-mt-1 text-xs text-muted-foreground">
                {t("atsUi.form.contactHint")}
              </p>
              <div className="grid gap-4 sm:grid-cols-3">
                {CONTACT_FIELDS.map((field) => (
                  <div key={field} className="grid gap-1.5">
                    <Label htmlFor={`${prefix}-contact-${field}`}>{t(CONTACT_LABEL[field])}</Label>
                    <Select
                      value={value.contactFields[field] ?? HIDDEN}
                      onValueChange={(mode) => {
                        const contactFields = { ...value.contactFields };
                        if (mode === HIDDEN) delete contactFields[field];
                        else contactFields[field] = mode as ContactMode;
                        // Keys in CONTACT_FIELDS order, so hiding and asking again is not a change.
                        change({ contactFields: readContactFields(contactFields) });
                      }}
                    >
                      <SelectTrigger id={`${prefix}-contact-${field}`}>
                        <SelectValue />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value={HIDDEN}>{t("atsUi.form.modeHidden")}</SelectItem>
                        <SelectItem value="optional">{t("atsUi.form.modeOptional")}</SelectItem>
                        <SelectItem value="required">{t("atsUi.form.modeRequired")}</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                ))}
              </div>
            </fieldset>
            <div className="grid gap-1.5">
              <Label htmlFor={`${prefix}-privacy`} required>
                {t("ats.publicForm.privacy")}
              </Label>
              <Textarea
                id={`${prefix}-privacy`}
                required
                rows={6}
                maxLength={20000}
                aria-describedby={`${prefix}-privacy-hint`}
                value={value.privacyNotice}
                onChange={(event) => change({ privacyNotice: event.target.value })}
              />
              <p id={`${prefix}-privacy-hint`} className="text-xs text-muted-foreground">
                {t("ats.publicForm.privacyHint")}
              </p>
              {!query.data && defaultNotice && (
                <p role="status" className="text-xs text-muted-foreground">
                  {t("atsUi.form.defaultPrefilled")}
                </p>
              )}
            </div>
          </fieldset>
          {problem === "conflict" && (
            <div role="alert" className="space-y-2 text-sm">
              <p>{t("ats.publicForm.conflict")}</p>
              <Button
                type="button"
                variant="outline"
                onClick={() => {
                  setDraft(undefined);
                  setProblem(undefined);
                }}
              >
                {t("ats.posting.reload")}
              </Button>
            </div>
          )}
          {problem === "posting_required" && (
            <div role="alert" className="flex flex-wrap items-center gap-3 text-sm">
              <p className="text-destructive">{t("ats.publicForm.postingRequired")}</p>
              {onGoToPosting && (
                <Button type="button" size="sm" variant="outline" onClick={onGoToPosting}>
                  {t("ats.publicForm.goToPosting")}
                </Button>
              )}
            </div>
          )}
          {save.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t("ats.publicForm.saveError")}
            </p>
          )}
          {!readOnly && (
            <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-3 rounded-xl border bg-card/95 px-4 py-3 shadow-sm backdrop-blur">
              {dirty && (
                <p className="mr-auto text-sm text-muted-foreground">{t("atsUi.common.unsaved")}</p>
              )}
              <Button
                type="submit"
                disabled={
                  problem === "conflict" || save.isPending || (!dirty && Boolean(query.data))
                }
              >
                {t("atsUi.common.saveChanges")}
              </Button>
            </div>
          )}
        </form>
      )}
    </Card>
  );
}

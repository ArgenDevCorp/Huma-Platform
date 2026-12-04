import { useEffect, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/lib/i18n";
import { ALL_AREAS } from "@/lib/survey-results";
import {
  QUESTION_TYPE_LABEL_KEYS,
  categoryLabel,
  type Question,
  type QuestionType,
  type SurveyCategory,
  type SurveyTemplate,
} from "@/lib/survey-model";

/** View (read-only), edit or create a survey template. */
export function SurveyTemplateDialog({
  mode,
  template,
  categoryId,
  categories,
  onClose,
  onSave,
}: {
  mode: "view" | "edit" | "create" | null;
  template?: SurveyTemplate;
  categoryId?: string;
  categories: SurveyCategory[];
  onClose: () => void;
  onSave: (categoryId: string, t: SurveyTemplate) => void;
}) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [cat, setCat] = useState("");
  const [questions, setQuestions] = useState<Question[]>([]);

  useEffect(() => {
    if (!mode) return;
    setName(template?.name ?? "");
    setDesc(template?.desc ?? "");
    setCat(categoryId ?? categories[0]?.id ?? "");
    setQuestions(
      template?.questions.map((q) => ({ ...q })) ?? [
        { id: `q-${Date.now()}`, text: "", type: "escala" },
      ],
    );
  }, [mode, template, categoryId, categories]);

  const readOnly = mode === "view";
  const setQ = (i: number, patch: Partial<Question>) =>
    setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  const save = () => {
    const clean = questions
      .filter((q) => q.text.trim())
      .map((q) => ({ ...q, text: q.text.trim() }));
    if (!name.trim()) {
      toast.error(t("surveys.errors.nameRequired"));
      return;
    }
    if (!clean.length) {
      toast.error(t("surveys.errors.questionRequired"));
      return;
    }
    onSave(cat, {
      id: template?.id ?? `custom-${Date.now()}`,
      name: name.trim(),
      desc: desc.trim(),
      questions: clean,
      custom: template?.custom ?? mode === "create",
    });
  };

  return (
    <Dialog open={!!mode} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-2xl overflow-y-auto">
        <DialogHeader>
          <DialogTitle>
            {mode === "create"
              ? t("surveys.createSurvey")
              : mode === "edit"
                ? t("surveys.templateDialog.editTitle", { name: template?.name ?? "" })
                : template?.name}
          </DialogTitle>
          <DialogDescription>
            {readOnly
              ? t("surveys.templateDialog.viewDescription", {
                  desc: String(template?.desc),
                  count: String(template?.questions.length),
                })
              : t("surveys.templateDialog.editDescription")}
          </DialogDescription>
        </DialogHeader>

        {readOnly ? (
          <ol className="space-y-2">
            {template?.questions.map((q, i) => (
              <li
                key={q.id}
                className="flex items-start justify-between gap-3 rounded-xl border border-border p-3"
              >
                <span className="text-sm">
                  <span className="mr-2 font-semibold">{i + 1}.</span>
                  {q.text}
                </span>
                <span className="flex shrink-0 flex-wrap justify-end gap-1">
                  {q.dimension && <Badge variant="outline">{q.dimension}</Badge>}
                  <Badge variant="secondary">{t(QUESTION_TYPE_LABEL_KEYS[q.type])}</Badge>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="sv-name">{t("surveys.templateDialog.name")}</Label>
                <Input
                  id="sv-name"
                  className="mt-1"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("surveys.templateDialog.namePlaceholder")}
                />
              </div>
              <div>
                <Label htmlFor="sv-cat">{t("surveys.templateDialog.category")}</Label>
                <Select value={cat} onValueChange={setCat}>
                  <SelectTrigger id="sv-cat" className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categories.map((c) => (
                      <SelectItem key={c.id} value={c.id}>
                        {categoryLabel(c, t)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <div>
              <Label htmlFor="sv-desc">{t("surveys.templateDialog.description")}</Label>
              <Input
                id="sv-desc"
                className="mt-1"
                value={desc}
                onChange={(e) => setDesc(e.target.value)}
                placeholder={t("surveys.templateDialog.descriptionPlaceholder")}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("surveys.templateDialog.questions")}</Label>
              {questions.map((q, i) => (
                <div key={q.id} className="flex flex-wrap items-center gap-2">
                  <span className="w-5 text-sm font-semibold">{i + 1}.</span>
                  <Input
                    className="min-w-48 flex-1"
                    value={q.text}
                    onChange={(e) => setQ(i, { text: e.target.value })}
                    placeholder={t("surveys.templateDialog.questionPlaceholder")}
                    aria-label={t("surveys.templateDialog.questionLabel", { n: i + 1 })}
                  />
                  <Select
                    value={q.type}
                    onValueChange={(v) => setQ(i, { type: v as QuestionType })}
                  >
                    <SelectTrigger
                      className="w-40"
                      aria-label={t("surveys.templateDialog.questionTypeLabel", { n: i + 1 })}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {Object.entries(QUESTION_TYPE_LABEL_KEYS).map(([k, l]) => (
                        <SelectItem key={k} value={k}>
                          {t(l)}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {/* The topic groups questions in the results (for example, Leadership). */}
                  {q.type !== "texto" && (
                    <Input
                      className="w-32"
                      value={q.dimension ?? ""}
                      onChange={(e) => setQ(i, { dimension: e.target.value || undefined })}
                      placeholder={t("surveys.templateDialog.topicPlaceholder")}
                      aria-label={t("surveys.templateDialog.topicLabel", { n: i + 1 })}
                    />
                  )}
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    aria-label={t("surveys.templateDialog.removeQuestion", { n: i + 1 })}
                    disabled={questions.length === 1}
                    onClick={() => setQuestions((qs) => qs.filter((_, j) => j !== i))}
                  >
                    <Trash2 className="h-4 w-4" />
                  </Button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-1.5"
                onClick={() =>
                  setQuestions((qs) => [...qs, { id: `q-${Date.now()}`, text: "", type: "escala" }])
                }
              >
                <Plus className="h-3.5 w-3.5" /> {t("surveys.templateDialog.addQuestion")}
              </Button>
            </div>
          </div>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={onClose}>
            {readOnly ? t("surveys.templateDialog.close") : t("surveys.templateDialog.cancel")}
          </Button>
          {!readOnly && (
            <Button onClick={save}>
              {mode === "create"
                ? t("surveys.templateDialog.create")
                : t("surveys.templateDialog.saveChanges")}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Launch a template: who it goes to and until when it can be answered. */
export function LaunchSurveyDialog({
  template,
  areas,
  countFor,
  onClose,
  onLaunch,
}: {
  template: SurveyTemplate | null;
  areas: string[];
  countFor: (area: string) => number;
  onClose: () => void;
  onLaunch: (area: string, closesAt: string, name: string) => void;
}) {
  const { t } = useT();
  const inTwoWeeks = () => new Date(Date.now() + 14 * 86400000).toLocaleDateString("sv-SE");
  const [area, setArea] = useState(ALL_AREAS);
  const [closesAt, setClosesAt] = useState(inTwoWeeks());
  const [name, setName] = useState("");
  useEffect(() => {
    if (!template) return;
    setArea(ALL_AREAS);
    setClosesAt(inTwoWeeks());
    setName(`${template.name} ${new Date().getFullYear()}`);
  }, [template]);
  const today = new Date().toLocaleDateString("sv-SE");
  const n = countFor(area);
  return (
    <Dialog open={!!template} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("surveys.launchDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("surveys.launchDialog.description", {
              name: String(template?.name),
              count: String(template?.questions.length),
            })}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (!name.trim()) {
              toast.error(t("surveys.errors.nameRequired"));
              return;
            }
            if (closesAt <= today) {
              toast.error(t("surveys.errors.closeDateAfterToday"));
              return;
            }
            onLaunch(area, closesAt, name.trim());
          }}
        >
          <div>
            <Label htmlFor="ls-name">{t("surveys.launchDialog.editionName")}</Label>
            <Input
              id="ls-name"
              className="mt-1"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <div>
            <Label htmlFor="ls-area">{t("surveys.launchDialog.recipients")}</Label>
            <Select value={area} onValueChange={setArea}>
              <SelectTrigger id="ls-area" className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={ALL_AREAS}>{t("surveys.allCompany")}</SelectItem>
                {areas.map((a) => (
                  <SelectItem key={a} value={a}>
                    {a}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="mt-1 text-xs text-muted-foreground">
              {t("surveys.launchDialog.recipientsCount", { count: n })}
            </p>
          </div>
          <div>
            <Label htmlFor="ls-close">{t("surveys.launchDialog.closeDate")}</Label>
            <Input
              id="ls-close"
              className="mt-1"
              type="date"
              min={today}
              value={closesAt}
              onChange={(e) => setClosesAt(e.target.value)}
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("surveys.launchDialog.cancel")}
            </Button>
            <Button type="submit" disabled={n === 0}>
              {t("surveys.launchDialog.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

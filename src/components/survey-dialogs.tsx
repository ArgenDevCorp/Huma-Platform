import { useEffect, useMemo, useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { DateInput } from "@/components/date-input";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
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
import { dateBoundsError } from "@/lib/date-bounds";
import { useT } from "@/lib/i18n";
import { useOrgCatalog } from "@/lib/people/hooks";
import {
  CATEGORY_KEYS,
  DIMENSION_KEYS,
  QUESTION_TYPES,
  categoryLabelKey,
  dimensionLabelKey,
} from "@/lib/surveys/dimensions";
import { usePreviewSurveyAudience, useSurveyFeatures } from "@/lib/surveys/hooks";
import { MAX_QUESTIONS } from "@/lib/surveys/schemas";
import type {
  CategoryKey,
  QuestionType,
  SurveyAudience,
  SurveyLaunchPreview,
  SurveyQuestion,
  SurveyTemplateItem,
} from "@/lib/surveys/types";
import {
  ANONYMOUS,
  audienceTooSmall,
  DEFAULT_MIN_GROUP,
  joinList,
  launchIdentity,
  type SurveyIdentity,
} from "@/lib/surveys/identity";
import { SURVEY_IDENTITY_FIELDS, type SurveyIdentityField } from "@/lib/surveys/types";

const NAME_MAX = 120;
const DESCRIPTION_MAX = 500;
const QUESTION_MAX = 300;
/** Sending limit of the free mail plan (docs/B5-DESIGN.md §3). */
const SLOW_SENDING_OVER = 90;
const REMINDER_CHOICES = [1, 3, 7] as const;

const QUESTION_TYPE_LABEL_KEYS: Record<QuestionType, string> = {
  scale: "surveys.questionTypes.scale",
  nps: "surveys.questionTypes.nps",
  text: "surveys.questionTypes.text",
  yes_no: "surveys.questionTypes.yesNo",
};

/** Categories a company template can use (lifecycle ones come only from the HUMA catalog). */
const EDITABLE_CATEGORIES = CATEGORY_KEYS.filter((c) => c !== "lifecycle");

let questionSeq = 0;
/** New stable question id (`^[a-z0-9_-]{1,40}$`), never derived from the position. */
const newQuestionId = () =>
  `q-${Date.now().toString(36)}-${(questionSeq++).toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

const singleLine = (s: string) => !/[\r\n]/.test(s);

/** View (read-only), edit or create a survey template. */
export function SurveyTemplateDialog({
  mode,
  template,
  categoryKey,
  saving,
  onClose,
  onSave,
}: {
  mode: "view" | "edit" | "create" | null;
  template?: SurveyTemplateItem;
  categoryKey?: CategoryKey;
  saving?: boolean;
  onClose: () => void;
  onSave: (payload: {
    name: string;
    description: string | null;
    categoryKey: CategoryKey;
    questions: SurveyQuestion[];
  }) => void;
}) {
  const { t } = useT();
  const [name, setName] = useState("");
  const [desc, setDesc] = useState("");
  const [cat, setCat] = useState<CategoryKey>("pulse");
  const [questions, setQuestions] = useState<SurveyQuestion[]>([]);

  useEffect(() => {
    if (!mode) return;
    setName(template?.name ?? "");
    setDesc(template?.description ?? "");
    setCat(template?.categoryKey ?? categoryKey ?? "pulse");
    setQuestions(
      template?.questions.map((q) => ({ ...q })) ?? [
        { id: newQuestionId(), text: "", type: "scale" },
      ],
    );
  }, [mode, template, categoryKey]);

  const readOnly = mode === "view";
  const setQ = (i: number, patch: Partial<SurveyQuestion>) =>
    setQuestions((qs) => qs.map((q, j) => (j === i ? { ...q, ...patch } : q)));

  const save = () => {
    const clean = questions
      .filter((q) => q.text.trim())
      .map((q) => {
        const next: SurveyQuestion = { ...q, text: q.text.trim() };
        if (!next.dimension) delete next.dimension;
        return next;
      });
    const n = name.trim();
    if (!n) return void toast.error(t("surveys.errors.nameRequired"));
    if (n.length > NAME_MAX || !singleLine(n)) {
      return void toast.error(t("surveyReport.screen.templates.nameTooLong", { max: NAME_MAX }));
    }
    if (desc.trim().length > DESCRIPTION_MAX) {
      return void toast.error(
        t("surveyReport.screen.templates.descriptionTooLong", { max: DESCRIPTION_MAX }),
      );
    }
    if (!clean.length) return void toast.error(t("surveys.errors.questionRequired"));
    if (clean.length > MAX_QUESTIONS) {
      return void toast.error(
        t("surveyReport.screen.templates.tooManyQuestions", { max: MAX_QUESTIONS }),
      );
    }
    if (clean.some((q) => q.text.length > QUESTION_MAX || !singleLine(q.text))) {
      return void toast.error(
        t("surveyReport.screen.templates.questionTooLong", { max: QUESTION_MAX }),
      );
    }
    onSave({
      name: n,
      description: desc.trim() || null,
      categoryKey: cat,
      questions: clean,
    });
  };

  const categoryOptions: readonly CategoryKey[] =
    template?.categoryKey === "lifecycle" ? ["lifecycle"] : EDITABLE_CATEGORIES;

  return (
    <Dialog open={!!mode} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-3xl overflow-y-auto">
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
                  desc: template?.description ?? "",
                  count: String(template?.questions.length ?? 0),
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
                  {q.dimension && (
                    <Badge variant="outline">{t(dimensionLabelKey(q.dimension))}</Badge>
                  )}
                  <Badge variant="secondary">{t(QUESTION_TYPE_LABEL_KEYS[q.type])}</Badge>
                </span>
              </li>
            ))}
          </ol>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="sv-name" required>
                  {t("surveys.templateDialog.name")}
                </Label>
                <Input
                  id="sv-name"
                  className="mt-1"
                  value={name}
                  maxLength={NAME_MAX}
                  onChange={(e) => setName(e.target.value)}
                  placeholder={t("surveys.templateDialog.namePlaceholder")}
                />
              </div>
              <div>
                <Label htmlFor="sv-cat">{t("surveys.templateDialog.category")}</Label>
                <Select value={cat} onValueChange={(v) => setCat(v as CategoryKey)}>
                  <SelectTrigger id="sv-cat" className="mt-1">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categoryOptions.map((c) => (
                      <SelectItem key={c} value={c}>
                        {t(categoryLabelKey(c))}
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
                maxLength={DESCRIPTION_MAX}
                onChange={(e) => setDesc(e.target.value)}
                placeholder={t("surveys.templateDialog.descriptionPlaceholder")}
              />
            </div>
            <div className="space-y-2">
              <Label>{t("surveys.templateDialog.questions")}</Label>
              {questions.map((q, i) => (
                <div key={q.id} className="flex items-center gap-2">
                  <span className="w-5 text-sm font-semibold">{i + 1}.</span>
                  <Input
                    className="min-w-0 flex-1"
                    value={q.text}
                    maxLength={QUESTION_MAX}
                    onChange={(e) => setQ(i, { text: e.target.value })}
                    placeholder={t("surveys.templateDialog.questionPlaceholder")}
                    aria-label={t("surveys.templateDialog.questionLabel", { n: i + 1 })}
                  />
                  <Select
                    value={q.type}
                    onValueChange={(v) => setQ(i, { type: v as QuestionType })}
                  >
                    <SelectTrigger
                      className="w-40 shrink-0"
                      aria-label={t("surveys.templateDialog.questionTypeLabel", { n: i + 1 })}
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {QUESTION_TYPES.map((k) => (
                        <SelectItem key={k} value={k}>
                          {t(QUESTION_TYPE_LABEL_KEYS[k])}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                  {/* The dimension groups questions in the results (for example, Leadership). */}
                  {q.type !== "text" && (
                    <Select
                      value={q.dimension ?? "none"}
                      onValueChange={(v) =>
                        setQ(i, {
                          dimension: v === "none" ? undefined : (v as SurveyQuestion["dimension"]),
                        })
                      }
                    >
                      <SelectTrigger
                        className="w-40 shrink-0"
                        aria-label={t("surveys.templateDialog.topicLabel", { n: i + 1 })}
                      >
                        <SelectValue placeholder={t("surveyReport.screen.templates.dimension")} />
                      </SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">
                          {t("surveyReport.screen.templates.noDimension")}
                        </SelectItem>
                        {DIMENSION_KEYS.map((d) => (
                          <SelectItem key={d} value={d}>
                            {t(dimensionLabelKey(d))}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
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
                disabled={questions.length >= MAX_QUESTIONS}
                onClick={() =>
                  setQuestions((qs) => [...qs, { id: newQuestionId(), text: "", type: "scale" }])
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
            <Button onClick={save} disabled={saving}>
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

/** Offset (ms) of a time zone at a given instant: local wall time minus UTC. */
function zoneOffsetMs(instant: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(instant));
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  const asUtc = Date.UTC(
    get("year"),
    get("month") - 1,
    get("day"),
    get("hour"),
    get("minute"),
    get("second"),
  );
  return asUtc - instant;
}

/** ISO instant of a wall-clock date and time in the organization's time zone. */
function zonedIso(date: string, time: string, timeZone: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const wall = Date.UTC(y, m - 1, d, hh, mm);
  let tz = timeZone;
  try {
    zoneOffsetMs(wall, tz);
  } catch {
    tz = "UTC";
  }
  // Two passes handle a DST change between the guess and the real instant.
  let instant = wall - zoneOffsetMs(wall, tz);
  instant = wall - zoneOffsetMs(instant, tz);
  return new Date(instant).toISOString();
}

/** "YYYY-MM-DD" plus n days. */
const addDays = (date: string, n: number) => {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};

type AudienceType = SurveyAudience["type"];

export type LaunchRequest = {
  name: string;
  audience: SurveyAudience;
  opensAt: string | null;
  closesAt: string;
  reminderOffsetsDays: number[];
  identityMode: SurveyIdentity["mode"];
  identityFields: SurveyIdentityField[];
};

/** Launch a template: audience, dates and reminders, with the server's recipient preview. */
export function LaunchSurveyDialog({
  template,
  today,
  timeZone,
  launching,
  onClose,
  onLaunch,
}: {
  template: SurveyTemplateItem | null;
  /** Organization's "today" (YYYY-MM-DD). */
  today: string;
  timeZone: string;
  launching?: boolean;
  onClose: () => void;
  onLaunch: (req: LaunchRequest) => void;
}) {
  const { t, lang } = useT();
  const catalog = useOrgCatalog();
  const preview = usePreviewSurveyAudience();
  const [name, setName] = useState("");
  const [type, setType] = useState<AudienceType>("all");
  const [deptIds, setDeptIds] = useState<string[]>([]);
  const [locIds, setLocIds] = useState<string[]>([]);
  const [days, setDays] = useState(90);
  const [opensOn, setOpensOn] = useState("");
  const [closesOn, setClosesOn] = useState(addDays(today, 14));
  const [reminders, setReminders] = useState<number[]>([3]);
  const [counts, setCounts] = useState<SurveyLaunchPreview | null>(null);
  // Identified surveys only appear when the platform flag allows them (on since 20270207000000).
  const features = useSurveyFeatures(!!template);
  const identifiedAvailable = features.data?.identifiedAvailable === true;
  const [identity, setIdentity] = useState<SurveyIdentity>(ANONYMOUS);

  useEffect(() => {
    if (!template) return;
    setName(`${template.name} ${today.slice(0, 4)}`.slice(0, NAME_MAX));
    setType("all");
    setDeptIds([]);
    setLocIds([]);
    setDays(90);
    setOpensOn("");
    setClosesOn(addDays(today, 14));
    setReminders([3]);
    setCounts(null);
    setIdentity(ANONYMOUS);
  }, [template, today]);

  const audience = useMemo<SurveyAudience | null>(() => {
    if (type === "all") return { type: "all" };
    if (type === "departments") return deptIds.length ? { type, ids: deptIds } : null;
    if (type === "locations") return locIds.length ? { type, ids: locIds } : null;
    return days >= 1 && days <= 365 ? { type: "recent_hires", days } : null;
  }, [type, deptIds, locIds, days]);
  const audienceKey = JSON.stringify(audience);

  // Recount on every audience change (the server returns counts only, never people).
  const { mutate: runPreview } = preview;
  useEffect(() => {
    if (!template || !audience) {
      setCounts(null);
      return;
    }
    let live = true;
    const handle = setTimeout(() => {
      runPreview(audience, {
        onSuccess: (r) => live && setCounts(r),
        onError: () => live && setCounts(null),
      });
    }, 250);
    return () => {
      live = false;
      clearTimeout(handle);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- audienceKey is the audience identity
  }, [template, audienceKey, runPreview]);

  const opensAt = opensOn ? zonedIso(opensOn, "00:00", timeZone) : null;
  const closesAt = closesOn ? zonedIso(closesOn, "23:59", timeZone) : "";
  const windowOk = (() => {
    if (!closesAt) return false;
    const opens = opensAt ? Date.parse(opensAt) : Date.now();
    const closes = Date.parse(closesAt);
    return closes > opens + 3_600_000 && closes <= opens + 90 * 86_400_000;
  })();
  const datesOk =
    dateBoundsError(opensOn, { min: today, required: false }) === null &&
    dateBoundsError(closesOn, { min: opensOn || today }) === null;
  const tooSmall = counts !== null && audienceTooSmall(counts.eligible, counts.minGroup);
  const identityOk = identity.mode === "anonymous" || identity.fields.length > 0;
  const sent = launchIdentity(features.data, identity);
  const fieldList = sent.identityFields.map((f) => t(`surveyReport.screen.identity.fields.${f}`));
  const canSubmit =
    !!audience &&
    counts !== null &&
    !tooSmall &&
    windowOk &&
    datesOk &&
    identityOk &&
    !launching &&
    !preview.isPending;

  const toggle = (list: string[], id: string) =>
    list.includes(id) ? list.filter((x) => x !== id) : [...list, id];

  const pickList =
    type === "departments"
      ? catalog.departments.map((d) => ({ id: d.id, label: d.name }))
      : type === "locations"
        ? catalog.locations.map((l) => ({
            id: l.id,
            label: [l.city, l.country].filter(Boolean).join(", "),
          }))
        : [];
  const picked = type === "departments" ? deptIds : locIds;
  const setPicked = type === "departments" ? setDeptIds : setLocIds;

  return (
    <Dialog open={!!template} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{t("surveys.launchDialog.title")}</DialogTitle>
          <DialogDescription>
            {t("surveys.launchDialog.description", {
              name: template?.name ?? "",
              count: String(template?.questions.length ?? 0),
            })}
          </DialogDescription>
        </DialogHeader>
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            const n = name.trim();
            if (!n) return void toast.error(t("surveys.errors.nameRequired"));
            if (n.length > NAME_MAX || !singleLine(n)) {
              return void toast.error(
                t("surveyReport.screen.templates.nameTooLong", { max: NAME_MAX }),
              );
            }
            if (!audience) {
              return void toast.error(t("surveyReport.screen.launch.pickAtLeastOne"));
            }
            if (!windowOk) return void toast.error(t("surveyReport.screen.launch.invalidWindow"));
            onLaunch({
              name: n,
              audience,
              opensAt,
              closesAt,
              reminderOffsetsDays: [...reminders].sort((a, b) => b - a),
              ...sent,
            });
          }}
        >
          <div>
            <Label htmlFor="ls-name" required>
              {t("surveys.launchDialog.editionName")}
            </Label>
            <Input
              id="ls-name"
              className="mt-1"
              value={name}
              maxLength={NAME_MAX}
              onChange={(e) => setName(e.target.value)}
            />
          </div>

          <div>
            <Label htmlFor="ls-audience" required>
              {t("surveyReport.screen.launch.audience")}
            </Label>
            <Select value={type} onValueChange={(v) => setType(v as AudienceType)}>
              <SelectTrigger id="ls-audience" className="mt-1">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">{t("surveyReport.screen.launch.audienceAll")}</SelectItem>
                <SelectItem value="departments">
                  {t("surveyReport.screen.launch.audienceDepartments")}
                </SelectItem>
                <SelectItem value="locations">
                  {t("surveyReport.screen.launch.audienceLocations")}
                </SelectItem>
                <SelectItem value="recent_hires">
                  {t("surveyReport.screen.launch.audienceRecentHires")}
                </SelectItem>
              </SelectContent>
            </Select>
            {(type === "departments" || type === "locations") && (
              <fieldset className="mt-2 max-h-40 space-y-1.5 overflow-y-auto rounded-xl border border-border p-3">
                <legend className="sr-only">{t("surveyReport.screen.launch.audience")}</legend>
                {pickList.length === 0 && (
                  <p className="text-xs text-muted-foreground">
                    {t("surveyReport.screen.launch.noOptions")}
                  </p>
                )}
                {pickList.map((o) => (
                  <label key={o.id} className="flex items-center gap-2 text-sm">
                    <Checkbox
                      aria-label={o.label}
                      checked={picked.includes(o.id)}
                      onCheckedChange={() => setPicked((list) => toggle(list, o.id))}
                    />
                    {o.label}
                  </label>
                ))}
              </fieldset>
            )}
            {type === "recent_hires" && (
              <div className="mt-2">
                <Label htmlFor="ls-days" className="text-xs">
                  {t("surveyReport.screen.launch.recentHiresDays")}
                </Label>
                <Input
                  id="ls-days"
                  type="number"
                  min={1}
                  max={365}
                  className="mt-1 w-28"
                  value={days}
                  onChange={(e) => setDays(Math.trunc(Number(e.target.value) || 0))}
                />
              </div>
            )}
            <div className="mt-2 space-y-1 text-xs" aria-live="polite">
              {!audience ? (
                <p className="text-muted-foreground">
                  {t("surveyReport.screen.launch.pickAtLeastOne")}
                </p>
              ) : preview.isPending || counts === null ? (
                <p className="text-muted-foreground">
                  {t("surveyReport.screen.launch.previewLoading")}
                </p>
              ) : (
                <>
                  <p className="font-medium">
                    {t("surveyReport.screen.launch.eligible", { count: String(counts.eligible) })}
                  </p>
                  {counts.excludedNoEmail > 0 && (
                    <p className="text-muted-foreground">
                      {t("surveyReport.screen.launch.excludedNoEmail", {
                        count: String(counts.excludedNoEmail),
                      })}
                    </p>
                  )}
                  {tooSmall && (
                    <p className="text-destructive">
                      {t("surveyReport.screen.launch.tooSmall", { min: counts.minGroup })}
                    </p>
                  )}
                  {counts.warning === "similar_audience" && (
                    <p className="rounded-lg bg-rosa/20 p-2 text-ciruela">
                      {t("surveyReport.screen.launch.similarAudience")}
                    </p>
                  )}
                  {counts.eligible > SLOW_SENDING_OVER && (
                    <p className="rounded-lg bg-celeste/50 p-2 text-ciruela">
                      {t("surveyReport.screen.launch.slowSending")}
                    </p>
                  )}
                </>
              )}
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <Label htmlFor="ls-open">{t("surveyReport.screen.launch.opensAt")}</Label>
              <DateInput
                id="ls-open"
                wrapperClassName="mt-1"
                min={today}
                required={false}
                value={opensOn}
                onChange={setOpensOn}
              />
              <p className="mt-1 text-[11px] text-muted-foreground">
                {t("surveyReport.screen.launch.opensAtHint")}
              </p>
            </div>
            <div>
              <Label htmlFor="ls-close" required>
                {t("surveyReport.screen.launch.closesAt")}
              </Label>
              <DateInput
                id="ls-close"
                wrapperClassName="mt-1"
                min={opensOn || today}
                value={closesOn}
                onChange={setClosesOn}
              />
            </div>
          </div>
          {!windowOk && datesOk && (
            <p className="text-xs text-destructive">
              {t("surveyReport.screen.launch.invalidWindow")}
            </p>
          )}

          <fieldset>
            <legend className="text-sm font-medium">
              {t("surveyReport.screen.launch.reminders")}
            </legend>
            <div className="mt-2 flex flex-wrap gap-3">
              {REMINDER_CHOICES.map((d) => (
                <label key={d} className="flex items-center gap-2 text-sm">
                  <Checkbox
                    aria-label={t("surveyReport.screen.launch.reminderDays", { count: d })}
                    checked={reminders.includes(d)}
                    onCheckedChange={() =>
                      setReminders((r) => (r.includes(d) ? r.filter((x) => x !== d) : [...r, d]))
                    }
                  />
                  {t("surveyReport.screen.launch.reminderDays", { count: d })}
                </label>
              ))}
            </div>
            {reminders.length === 0 && (
              <p className="mt-1 text-xs text-muted-foreground">
                {t("surveyReport.screen.launch.noReminders")}
              </p>
            )}
          </fieldset>

          {identifiedAvailable && (
            <fieldset className="space-y-2">
              <legend className="text-sm font-medium">
                {t("surveyReport.screen.launch.identityTitle")}
              </legend>
              {(["anonymous", "identified"] as const).map((mode) => (
                <label key={mode} className="flex items-start gap-2 text-sm">
                  <input
                    type="radio"
                    name="ls-identity"
                    className="mt-1"
                    checked={identity.mode === mode}
                    onChange={() => setIdentity((cur) => ({ ...cur, mode }))}
                  />
                  <span>
                    <span className="font-medium">
                      {t(
                        mode === "anonymous"
                          ? "surveyReport.screen.launch.identityAnonymous"
                          : "surveyReport.screen.launch.identityIdentified",
                      )}
                    </span>
                    <span className="block text-xs text-muted-foreground">
                      {t(
                        mode === "anonymous"
                          ? "surveyReport.screen.launch.identityAnonymousHint"
                          : "surveyReport.screen.launch.identityIdentifiedHint",
                      )}
                    </span>
                  </span>
                </label>
              ))}
              {identity.mode === "identified" && (
                <div className="ml-6 space-y-1">
                  <p className="text-xs text-muted-foreground">
                    {t("surveyReport.screen.launch.identityFieldsLabel")}
                  </p>
                  <div className="flex flex-wrap gap-3">
                    {SURVEY_IDENTITY_FIELDS.map((f) => (
                      <label key={f} className="flex items-center gap-2 text-sm">
                        <Checkbox
                          checked={identity.fields.includes(f)}
                          onCheckedChange={() =>
                            setIdentity((cur) => ({
                              ...cur,
                              fields: cur.fields.includes(f)
                                ? cur.fields.filter((x) => x !== f)
                                : [...cur.fields, f],
                            }))
                          }
                        />
                        {t(`surveyReport.screen.identity.fields.${f}`)}
                      </label>
                    ))}
                  </div>
                  {!identityOk && (
                    <p className="text-xs text-destructive">
                      {t("surveyReport.screen.launch.identityNoFields")}
                    </p>
                  )}
                </div>
              )}
            </fieldset>
          )}

          <p className="rounded-xl bg-muted/60 p-3 text-[11px] leading-relaxed text-muted-foreground">
            {sent.identityMode === "identified"
              ? t("surveyReport.screen.launch.identifiedNotice", {
                  fields: joinList(fieldList, lang),
                })
              : t("surveyReport.screen.anonymityNotice", {
                  min: counts?.minGroup ?? features.data?.minGroup ?? DEFAULT_MIN_GROUP,
                })}
          </p>

          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose}>
              {t("surveys.launchDialog.cancel")}
            </Button>
            <Button type="submit" disabled={!canSubmit}>
              {launching
                ? t("surveyReport.screen.launch.submitting")
                : t("surveyReport.screen.launch.submit")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

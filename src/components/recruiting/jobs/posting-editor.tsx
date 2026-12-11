import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useId, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ToneBadge } from "@/components/recruiting/recruiting-ui";
import { getRecruitingPublicFormFn } from "@/lib/recruiting-public-form.functions";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useT } from "@/lib/i18n";
import {
  getRecruitingPostingFn,
  getRecruitingPostingViewFn,
  saveRecruitingPostingFn,
  type SavedPosting,
} from "@/lib/recruiting-posting.functions";
import {
  EMPLOYMENT_TYPES,
  parseSalaryAmount,
  SALARY_CURRENCIES,
  SALARY_PERIODS,
  SENIORITIES,
  WORK_MODES,
  type EmploymentType,
  type SalaryPeriod,
  type Seniority,
  type WorkMode,
} from "@/lib/recruiting/posting-facts";
import { getRecruitingPublicLinksFn } from "@/lib/recruiting-links.functions";
import {
  ApplyBlockedNotice,
  CareersPortalNotice,
  PublicLinkField,
} from "@/components/recruiting/public-link";
import {
  canSavePublished,
  isPostingVisible,
  postingFormNotice,
  postingPath,
  postingVisibility,
} from "@/lib/recruiting/public-links";
import { addDays, DEFAULT_TIMEZONE, orgDayStart, orgToday } from "@/lib/org-today";

type Props = {
  orgId: string;
  jobId: string;
  userId: string;
  /** Organization slug, for the link to the public posting. */
  orgSlug?: string;
  defaultTitle: string;
  /** Vacancy status: a posting is public only while the vacancy is open. */
  jobStatus: string;
  /** ATS-16: readers of the vacancy see the posting without the salary and cannot save. */
  readOnly?: boolean;
  /** Owners and admins: may change the careers portal setting. */
  canConfigure: boolean;
  /** Organization time zone: the closing date ends at its midnight. */
  timeZone?: string;
  onDirtyChange?: (dirty: boolean) => void;
  onGoToForm?: () => void;
};
type Fields = {
  slug: string;
  title: string;
  description: string;
  version: number;
  /** Last day that accepts applications (YYYY-MM-DD in the org zone), "" for none. */
  closesOn: string;
  workMode: WorkMode | "";
  employmentType: EmploymentType | "";
  seniority: Seniority | "";
  requirements: string;
  benefits: string;
  /** Salary amounts as typed ("" = none). */
  salaryMin: string;
  salaryMax: string;
  salaryCurrency: string;
  salaryPeriod: SalaryPeriod;
  salaryPublished: boolean;
};
const NONE = "none";

function emptyFields(title: string): Fields {
  return {
    slug: "",
    title,
    description: "",
    version: 0,
    closesOn: "",
    workMode: "",
    employmentType: "",
    seniority: "",
    requirements: "",
    benefits: "",
    salaryMin: "",
    salaryMax: "",
    salaryCurrency: "ARS",
    salaryPeriod: "month",
    salaryPublished: false,
  };
}

type SalaryInput = {
  min: number;
  max: number | null;
  currency: string;
  period: SalaryPeriod;
  published: boolean;
} | null;

/** The salary to save, null when there is none, or "invalid". */
function salaryOf(fields: Fields, lang: string): SalaryInput | "invalid" {
  if (!fields.salaryMin.trim() && !fields.salaryMax.trim()) return null;
  const min = parseSalaryAmount(fields.salaryMin, lang);
  const max = fields.salaryMax.trim() ? parseSalaryAmount(fields.salaryMax, lang) : null;
  if (!(min > 0) || min >= 1e12 || (max !== null && !(max >= min && max < 1e12))) return "invalid";
  return {
    min,
    max,
    currency: fields.salaryCurrency,
    period: fields.salaryPeriod,
    published: fields.salaryPublished,
  };
}

/** closes_at is the first instant after the last day: show that day. */
function closesOnOf(closesAt: string | null, timeZone: string): string {
  return closesAt ? orgToday(timeZone, new Date(Date.parse(closesAt) - 1)) : "";
}

export function PostingEditor({
  orgId,
  jobId,
  userId,
  orgSlug,
  defaultTitle,
  jobStatus,
  readOnly = false,
  canConfigure,
  timeZone = DEFAULT_TIMEZONE,
  onDirtyChange,
  onGoToForm,
}: Props) {
  const { t, lang } = useT();
  const prefix = useId();
  const [draft, setDraft] = useState<Fields>();
  const [problem, setProblem] = useState<"conflict" | "slug_taken" | "invalid" | "salary">();
  const queryClient = useQueryClient();
  const data = { orgId, jobId };
  const query = useQuery({
    queryKey: ["recruiting-posting", orgId, jobId, userId, readOnly],
    queryFn: () =>
      readOnly ? getRecruitingPostingViewFn({ data }) : getRecruitingPostingFn({ data }),
    retry: false,
    gcTime: 0,
  });
  const toFields = (saved: SavedPosting): Fields => ({
    slug: saved.slug,
    title: saved.title,
    description: saved.description,
    version: saved.version,
    closesOn: closesOnOf(saved.closes_at, timeZone),
    workMode: saved.work_mode ?? "",
    employmentType: saved.employment_type ?? "",
    seniority: saved.seniority ?? "",
    requirements: saved.requirements ?? "",
    benefits: saved.benefits ?? "",
    salaryMin: saved.salary_min === null ? "" : String(saved.salary_min),
    salaryMax: saved.salary_max === null ? "" : String(saved.salary_max),
    salaryCurrency: saved.salary_currency ?? "ARS",
    salaryPeriod: saved.salary_period ?? "month",
    salaryPublished: saved.salary_published,
  });
  const loaded = query.data ? toFields(query.data) : undefined;
  const fields = draft ?? loaded ?? emptyFields(defaultTitle);
  const salary = salaryOf(fields, lang);
  const set = (next: Partial<Fields>) => setDraft({ ...fields, ...next });
  const today = orgToday(timeZone);
  const closesPast = Boolean(fields.closesOn) && fields.closesOn < today;
  const save = useMutation({
    mutationFn: (published: boolean) =>
      saveRecruitingPostingFn({
        data: {
          ...data,
          slug: fields.slug,
          title: fields.title,
          description: fields.description,
          expectedVersion: fields.version,
          published,
          workMode: fields.workMode || null,
          employmentType: fields.employmentType || null,
          seniority: fields.seniority || null,
          requirements: fields.requirements,
          benefits: fields.benefits,
          salary: salary === "invalid" ? null : salary,
          closesAt: fields.closesOn
            ? orgDayStart(timeZone, addDays(fields.closesOn, 1)).toISOString()
            : null,
        },
      }),
    onSuccess: async (result, publish) => {
      if (result.kind === "ok") {
        setDraft(toFields(result.posting));
        setProblem(undefined);
        toast.success(
          publish
            ? t(published ? "atsUi.posting.saved" : "atsUi.posting.publishedToast")
            : t(published ? "atsUi.posting.unpublishedToast" : "atsUi.posting.saved"),
        );
      } else setProblem(result.kind);
      // The jobs list reads its "public posting" column from this cache.
      await Promise.all([
        query.refetch(),
        queryClient.invalidateQueries({ queryKey: ["recruiting-posting-links", orgId] }),
      ]);
    },
  });
  const links = useQuery({
    queryKey: ["recruiting-public-links", orgId, userId],
    queryFn: () => getRecruitingPublicLinksFn({ data: { orgId } }),
    retry: false,
  });
  const published = query.data?.published === true;
  // ATS-08: a published posting of a paused vacancy keeps "Guardar cambios".
  const canPublish = canSavePublished(jobStatus, published);
  const form = useQuery({
    queryKey: ["recruiting-public-form", orgId, jobId, userId],
    queryFn: () => getRecruitingPublicFormFn({ data: { orgId, jobId } }),
    retry: false,
    gcTime: 0,
  });
  const baseline = loaded ?? emptyFields(defaultTitle);
  const dirty =
    Boolean(draft) &&
    JSON.stringify({ ...fields, version: 0 }) !== JSON.stringify({ ...baseline, version: 0 });
  useEffect(() => onDirtyChange?.(dirty), [dirty, onDirtyChange]);
  // The form can only be saved once the posting exists (recruiting_save_public_form answers
  // posting_required): before that, say so instead of sending the user to the form.
  const formNotice = postingFormNotice({
    formLoaded: form.isSuccess,
    hasForm: Boolean(form.data),
    postingLoaded: query.isSuccess,
    hasPosting: Boolean(query.data),
  });
  const visibility = postingVisibility(
    links.data,
    query.data ? { published: query.data.published, closesAt: query.data.closes_at } : undefined,
    jobStatus,
  );
  const slug = links.data?.orgSlug ?? orgSlug;
  // ATS-16: a reader of a vacancy without a saved posting sees that, not an empty form.
  const readerEmpty = readOnly && query.isSuccess && !query.data;
  const publicPath =
    isPostingVisible(visibility) && slug && query.data
      ? postingPath(slug, query.data.slug)
      : undefined;

  return (
    <Card aria-labelledby={`${prefix}-title`} role="region" className="grid gap-4 p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id={`${prefix}-title`} className="text-lg font-semibold">
          {t("ats.posting.title")}
        </h2>
        {query.isSuccess && !readerEmpty && (
          <ToneBadge tone={published ? "success" : "neutral"}>
            {published ? t("atsUi.posting.published") : t("atsUi.posting.unpublished")}
          </ToneBadge>
        )}
      </div>
      {query.isPending ? (
        <p role="status">{t("ats.common.loading")}</p>
      ) : query.isError ? (
        <p role="alert">{t("ats.posting.loadError")}</p>
      ) : readerEmpty ? (
        <p className="text-sm text-muted-foreground">{t("atsUi.posting.readOnlyEmpty")}</p>
      ) : (
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            const action = (event.nativeEvent as SubmitEvent).submitter?.getAttribute("value");
            const publish = action === "publish";
            if (publish && closesPast) {
              setProblem("invalid");
              return;
            }
            if (salary === "invalid") {
              setProblem("salary");
              document.getElementById(`${prefix}-salary-min`)?.focus();
              return;
            }
            if (problem !== "conflict" && !save.isPending) save.mutate(publish);
          }}
        >
          {formNotice && !readOnly && (
            <div
              role="status"
              className="flex flex-wrap items-start gap-3 rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-900"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              <p className="min-w-0 flex-1">{t(formNotice.key)}</p>
              {onGoToForm && formNotice.goToForm && (
                <Button type="button" size="sm" variant="outline" onClick={onGoToForm}>
                  {t("atsUi.posting.goToForm")}
                </Button>
              )}
            </div>
          )}
          {publicPath && (
            <div className="rounded-xl border bg-muted/20 p-3">
              <PublicLinkField label={t("ats.links.jobUrl")} path={publicPath} />
            </div>
          )}
          {links.data && !links.data.publicCareersEnabled && (
            <CareersPortalNotice links={links.data} canConfigure={canConfigure} />
          )}
          {links.data && visibility === "no_apply" && (
            <ApplyBlockedNotice
              links={links.data}
              canConfigure={canConfigure}
              timeZone={timeZone}
            />
          )}
          {published && links.isError && (
            <div role="alert" className="flex flex-wrap items-center gap-2 text-sm">
              <span>{t("ats.links.loadError")}</span>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => void links.refetch()}
              >
                {t("ats.links.retry")}
              </Button>
            </div>
          )}
          {links.data && published && visibility === "expired" && (
            <p className="text-sm text-muted-foreground">{t("ats.links.jobExpired")}</p>
          )}
          {links.data &&
            published &&
            visibility === "not_open" &&
            (jobStatus === "paused" && !readOnly ? (
              <p role="status" className="text-sm text-muted-foreground">
                {t("atsUi.posting.pausedPublished")}
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">{t("ats.links.jobNotOpen")}</p>
            ))}
          {links.data && isPostingVisible(visibility) && loaded?.closesOn && (
            <p className="text-sm text-muted-foreground">
              {t("atsUi.posting.closesUntil", {
                date: new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
                  day: "numeric",
                  month: "long",
                  year: "numeric",
                  timeZone: "UTC",
                }).format(new Date(`${loaded.closesOn}T12:00:00Z`)),
              })}
            </p>
          )}
          {!readOnly && !canPublish && !published && (
            <p className="text-sm text-muted-foreground">{t("atsUi.posting.openFirst")}</p>
          )}
          {readOnly && (
            <p className="text-sm text-muted-foreground">{t("atsUi.posting.readOnly")}</p>
          )}
          <fieldset disabled={readOnly} className="grid min-w-0 gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor={`${prefix}-public-title`} required>
                  {t("ats.posting.publicTitle")}
                </Label>
                <Input
                  id={`${prefix}-public-title`}
                  required
                  maxLength={120}
                  value={fields.title}
                  onChange={(event) => setDraft({ ...fields, title: event.target.value })}
                />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor={`${prefix}-slug`} required>
                  {t("ats.posting.slug")}
                </Label>
                <Input
                  id={`${prefix}-slug`}
                  required
                  maxLength={120}
                  pattern="[a-z0-9]+(-[a-z0-9]+)*"
                  aria-describedby={`${prefix}-slug-hint`}
                  value={fields.slug}
                  onChange={(event) => setDraft({ ...fields, slug: event.target.value })}
                />
                <p id={`${prefix}-slug-hint`} className="text-xs text-muted-foreground">
                  {t("ats.posting.slugHint")}
                </p>
              </div>
            </div>
            <fieldset className="grid gap-3">
              <legend className="text-sm font-semibold">{t("atsUi.posting.factsTitle")}</legend>
              <p className="-mt-1 text-xs text-muted-foreground">{t("atsUi.posting.factsHint")}</p>
              <div className="grid gap-4 sm:grid-cols-3">
                <FactSelect
                  id={`${prefix}-work-mode`}
                  label={t("atsUi.posting.workMode")}
                  noneLabel={t("atsUi.posting.notSet")}
                  value={fields.workMode}
                  options={WORK_MODES.map((value) => ({
                    value,
                    label: t(`atsUi.facts.workMode.${value}`),
                  }))}
                  onChange={(workMode) => set({ workMode })}
                />
                <FactSelect
                  id={`${prefix}-employment-type`}
                  label={t("atsUi.posting.employmentType")}
                  noneLabel={t("atsUi.posting.notSet")}
                  value={fields.employmentType}
                  options={EMPLOYMENT_TYPES.map((value) => ({
                    value,
                    label: t(`atsUi.facts.employmentType.${value}`),
                  }))}
                  onChange={(employmentType) => set({ employmentType })}
                />
                <FactSelect
                  id={`${prefix}-seniority`}
                  label={t("atsUi.posting.seniority")}
                  noneLabel={t("atsUi.posting.notSet")}
                  value={fields.seniority}
                  options={SENIORITIES.map((value) => ({
                    value,
                    label: t(`atsUi.facts.seniority.${value}`),
                  }))}
                  onChange={(seniority) => set({ seniority })}
                />
              </div>
            </fieldset>
            <div className="grid gap-1.5">
              <Label htmlFor={`${prefix}-description`} required>
                {t("ats.posting.publicDescription")}
              </Label>
              <Textarea
                id={`${prefix}-description`}
                required
                rows={12}
                maxLength={20000}
                aria-describedby={`${prefix}-description-hint`}
                value={fields.description}
                onChange={(event) => setDraft({ ...fields, description: event.target.value })}
              />
              <p id={`${prefix}-description-hint`} className="text-xs text-muted-foreground">
                {t("atsUi.posting.descriptionHint")}
              </p>
            </div>
            <div className="grid gap-4 lg:grid-cols-2">
              {(["requirements", "benefits"] as const).map((section) => (
                <div key={section} className="grid gap-1.5">
                  <Label htmlFor={`${prefix}-${section}`}>{t(`atsUi.posting.${section}`)}</Label>
                  <Textarea
                    id={`${prefix}-${section}`}
                    rows={6}
                    maxLength={10000}
                    aria-describedby={`${prefix}-${section}-hint`}
                    value={fields[section]}
                    onChange={(event) => set({ [section]: event.target.value })}
                  />
                  <p id={`${prefix}-${section}-hint`} className="text-xs text-muted-foreground">
                    {t(`atsUi.posting.${section}Hint`)}
                  </p>
                </div>
              ))}
            </div>
            {!readOnly && (
              <fieldset
                className="grid gap-3 rounded-xl border p-4"
                aria-describedby={`${prefix}-salary-hint`}
              >
                <legend className="px-1 text-sm font-semibold">
                  {t("atsUi.posting.salaryTitle")}
                </legend>
                <p id={`${prefix}-salary-hint`} className="-mt-1 text-xs text-muted-foreground">
                  {t("atsUi.posting.salaryHint")}
                </p>
                <div className="grid gap-4 sm:grid-cols-4">
                  {(["salaryMin", "salaryMax"] as const).map((key) => (
                    <div key={key} className="grid gap-1.5">
                      <Label
                        htmlFor={`${prefix}-${key === "salaryMin" ? "salary-min" : "salary-max"}`}
                      >
                        {t(`atsUi.posting.${key}`)}
                      </Label>
                      <Input
                        id={`${prefix}-${key === "salaryMin" ? "salary-min" : "salary-max"}`}
                        inputMode="decimal"
                        autoComplete="off"
                        maxLength={20}
                        aria-invalid={problem === "salary"}
                        aria-describedby={
                          problem === "salary" ? `${prefix}-salary-error` : undefined
                        }
                        value={fields[key]}
                        onChange={(event) => {
                          if (problem === "salary") setProblem(undefined);
                          const other = key === "salaryMin" ? fields.salaryMax : fields.salaryMin;
                          // Without amounts there is nothing to show: the box unticks with them.
                          set(
                            !event.target.value.trim() && !other.trim()
                              ? { [key]: event.target.value, salaryPublished: false }
                              : { [key]: event.target.value },
                          );
                        }}
                      />
                    </div>
                  ))}
                  <FactSelect
                    id={`${prefix}-salary-currency`}
                    label={t("atsUi.posting.salaryCurrency")}
                    value={fields.salaryCurrency}
                    options={[
                      ...new Set<string>([...SALARY_CURRENCIES, fields.salaryCurrency]),
                    ].map((value) => ({ value, label: value }))}
                    onChange={(salaryCurrency) => set({ salaryCurrency: salaryCurrency || "ARS" })}
                  />
                  <FactSelect
                    id={`${prefix}-salary-period`}
                    label={t("atsUi.posting.salaryPeriod")}
                    value={fields.salaryPeriod}
                    options={SALARY_PERIODS.map((value) => ({
                      value,
                      label: t(`atsUi.facts.period.${value}`),
                    }))}
                    onChange={(salaryPeriod) => set({ salaryPeriod: salaryPeriod || "month" })}
                  />
                </div>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <label className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
                    <Checkbox
                      checked={fields.salaryPublished && salary !== null}
                      disabled={salary === null}
                      onCheckedChange={(checked) => set({ salaryPublished: checked === true })}
                    />
                    {t("atsUi.posting.salaryPublish")}
                  </label>
                  {(fields.salaryMin || fields.salaryMax) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      onClick={() => {
                        if (problem === "salary") setProblem(undefined);
                        set({ salaryMin: "", salaryMax: "", salaryPublished: false });
                      }}
                    >
                      {t("atsUi.posting.clearSalary")}
                    </Button>
                  )}
                </div>
                {problem === "salary" && (
                  <p
                    id={`${prefix}-salary-error`}
                    role="alert"
                    className="text-sm text-destructive"
                  >
                    {t("atsUi.posting.salaryInvalid")}
                  </p>
                )}
              </fieldset>
            )}
            <div className="grid max-w-md gap-1.5">
              <Label htmlFor={`${prefix}-closes`}>{t("atsUi.posting.closesOn")}</Label>
              <div className="flex flex-wrap items-center gap-2">
                <Input
                  id={`${prefix}-closes`}
                  type="date"
                  className="max-w-48"
                  aria-describedby={`${prefix}-closes-hint`}
                  aria-invalid={problem === "invalid" && closesPast}
                  value={fields.closesOn}
                  onChange={(event) => {
                    if (problem === "invalid") setProblem(undefined);
                    setDraft({ ...fields, closesOn: event.target.value });
                  }}
                />
                {fields.closesOn && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      if (problem === "invalid") setProblem(undefined);
                      setDraft({ ...fields, closesOn: "" });
                    }}
                  >
                    {t("atsUi.posting.clearCloses")}
                  </Button>
                )}
              </div>
              <p id={`${prefix}-closes-hint`} className="text-xs text-muted-foreground">
                {t("atsUi.posting.closesOnHint")}
              </p>
            </div>
          </fieldset>
          {problem === "invalid" && (
            <p role="alert" className="text-sm text-destructive">
              {/* The database also answers 22023 when the vacancy is no longer open. */}
              {t(closesPast ? "atsUi.posting.closesPast" : "atsUi.posting.notPublishable")}
            </p>
          )}
          {problem === "conflict" && (
            <div role="alert" className="space-y-2 text-sm">
              <p>{t("ats.posting.conflict")}</p>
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
          {problem === "slug_taken" && (
            <p role="alert" className="text-sm text-destructive">
              {t("ats.posting.slugTaken")}
            </p>
          )}
          {save.isError && (
            <p role="alert" className="text-sm text-destructive">
              {t("ats.posting.saveError")}
            </p>
          )}
          {!readOnly && (
            <div className="sticky bottom-0 z-10 flex flex-wrap items-center justify-end gap-2 rounded-xl border bg-card/95 px-4 py-3 shadow-sm backdrop-blur">
              {dirty && (
                <p className="mr-auto text-sm text-muted-foreground">{t("atsUi.common.unsaved")}</p>
              )}
              <Button
                type="submit"
                value="draft"
                variant="outline"
                disabled={
                  problem === "conflict" ||
                  save.isPending ||
                  (!published && !dirty && Boolean(query.data))
                }
              >
                {published ? t("atsUi.posting.unpublish") : t("atsUi.posting.saveUnpublished")}
              </Button>
              <Button
                type="submit"
                value="publish"
                disabled={
                  problem === "conflict" || save.isPending || !canPublish || (published && !dirty)
                }
              >
                {published ? t("atsUi.posting.saveChanges") : t("atsUi.posting.publish")}
              </Button>
            </div>
          )}
        </form>
      )}
    </Card>
  );
}

/** Native-feeling select for a closed list, with "Sin indicar" when noneLabel is given. */
function FactSelect<T extends string>({
  id,
  label,
  noneLabel,
  value,
  options,
  onChange,
}: {
  id: string;
  label: string;
  noneLabel?: string;
  value: T | "";
  options: { value: T; label: string }[];
  onChange: (value: T | "") => void;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Select
        value={value || NONE}
        onValueChange={(next) => onChange(next === NONE ? "" : (next as T))}
      >
        <SelectTrigger id={id}>
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {noneLabel && <SelectItem value={NONE}>{noneLabel}</SelectItem>}
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </div>
  );
}

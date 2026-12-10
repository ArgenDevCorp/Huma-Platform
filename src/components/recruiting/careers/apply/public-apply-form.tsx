import { ArrowLeft } from "lucide-react";
import { translate } from "@/lib/i18n";
import { useEffect, useId, useRef, useState, type ChangeEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import {
  applyFieldErrors,
  applyLabels,
  DEFAULT_CV_MAX_BYTES,
  EMAIL_LIMIT,
  NAME_LIMIT,
  prepareApplySubmission,
  type ApplyDefinition,
  type ApplyErrorCode,
  type ApplyField,
  type ApplyFieldErrors,
  type ApplyFormStatus,
  type ApplyLocale,
  type ApplySubmission,
  type ApplyValue,
} from "./apply-model";
import { ApplySteps } from "./apply-steps";
import { CompanyMark } from "../careers-layout";
import {
  CONTACT_URL_MAX,
  dialCode,
  OTHER_PHONE_COUNTRY,
  PHONE_PREFIXES,
} from "@/lib/recruiting/posting-facts";

export type PublicApplyFormProps = {
  locale: ApplyLocale;
  company: string;
  jobTitle: string;
  jobHref: string;
  /** Compact summary of the vacancy: company logo and location. */
  logoUrl?: string | null;
  location?: string | null;
  definition: ApplyDefinition;
  value: ApplyValue;
  status: ApplyFormStatus;
  cvEnabled?: boolean;
  captcha?: { widget: ReactNode; token?: string };
  onChange: (value: ApplyValue) => void;
  onSubmit: (submission: ApplySubmission) => Promise<void>;
  onReviewUpdatedForm?: () => void;
  /** P1.11 discreet line about the draft kept on this device. */
  draftNotice?: ReactNode;
};

export function PublicApplyForm({
  locale,
  company,
  jobTitle,
  jobHref,
  logoUrl,
  location,
  definition,
  value,
  status,
  cvEnabled = true,
  captcha,
  onChange,
  onSubmit,
  onReviewUpdatedForm,
  draftNotice,
}: PublicApplyFormProps) {
  const labels = applyLabels(locale);
  const prefix = useId();
  const summary = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const fileTrigger = useRef<HTMLButtonElement>(null);
  const attempt = useRef<ReturnType<typeof prepareApplySubmission>["attempt"] | undefined>(
    undefined,
  );
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  const [localErrors, setLocalErrors] = useState<ApplyFieldErrors>({});
  const fieldErrors = { ...(status.kind === "invalid" ? status.fields : {}), ...localErrors };
  const messageName = {
    required: labels.missing,
    invalid: labels.invalid,
    email: labels.invalidEmail,
    pdf: labels.invalidPdf,
    file_too_large: labels.fileTooLarge,
  } satisfies Record<ApplyErrorCode, string>;
  const fieldMessage = (field: ApplyField, code: ApplyErrorCode) =>
    field === "privacy" && code === "required"
      ? translate("atsUi.careers.acceptPrivacy", undefined, locale)
      : code === "invalid" && field === "phone"
        ? value.phoneCountry === OTHER_PHONE_COUNTRY &&
          !dialCode(OTHER_PHONE_COUNTRY, value.phoneDial)
          ? labels.invalidDial
          : labels.invalidPhone
        : code === "invalid" && field === "linkedin"
          ? labels.invalidLinkedin
          : code === "invalid" && field === "portfolio"
            ? labels.invalidUrl
            : messageName[code];
  const regionNames = (() => {
    try {
      return new Intl.DisplayNames([locale === "en" ? "en" : "es"], { type: "region" });
    } catch {
      return undefined;
    }
  })();
  const errors = Object.entries(fieldErrors).flatMap(([field, code]) =>
    code ? [[field as ApplyField, fieldMessage(field as ApplyField, code)] as const] : [],
  );
  const errorSignal = JSON.stringify(errors);
  const busy = pending || status.kind === "submitting";
  const locked = status.kind === "job_closed" || status.kind === "form_changed";
  const wait = status.kind === "rate_limited" ? status.retryAfterSeconds : undefined;
  const cannotSubmit = busy || locked || Boolean(wait && wait > 0);
  const notice =
    status.kind === "form_changed"
      ? labels.formChanged
      : status.kind === "job_closed"
        ? labels.jobClosed
        : status.kind === "captcha_required"
          ? labels.captcha
          : status.kind === "rate_limited"
            ? labels.rateLimited
            : status.kind === "file_too_large"
              ? labels.fileTooLargeHelp
              : status.kind === "failed" || failed
                ? labels.tryAgain
                : undefined;
  const id = (field: ApplyField) => `${prefix}-${encodeURIComponent(field)}`;
  const nameOf = (field: ApplyField) =>
    field.startsWith("question:")
      ? (definition.questions.find((question) => `question:${question.id}` === field)?.label ??
        labels.questions)
      : labels[field as Exclude<ApplyField, `question:${string}`>];
  const fieldAttrs = (field: ApplyField, help?: string) => ({
    id: id(field),
    "aria-invalid": Boolean(fieldErrors[field]),
    "aria-describedby":
      [help, fieldErrors[field] ? `${id(field)}-error` : undefined].filter(Boolean).join(" ") ||
      undefined,
  });
  const showError = (field: ApplyField) =>
    fieldErrors[field] && (
      <p id={`${id(field)}-error`} className="text-sm text-destructive">
        {fieldMessage(field, fieldErrors[field])}
      </p>
    );

  useEffect(() => {
    if (notice || errorSignal !== "[]") summary.current?.focus();
  }, [notice, errorSignal]);

  function update(field: ApplyField, next: ApplyValue) {
    setLocalErrors((current) =>
      field === "cv"
        ? { ...current, cv: applyFieldErrors(definition, next).cv }
        : current[field]
          ? { ...current, [field]: undefined }
          : current,
    );
    setFailed(false);
    onChange(next);
  }

  async function submit() {
    if (cannotSubmit || submitting.current) return;
    const validation = applyFieldErrors(definition, value);
    setLocalErrors(validation);
    if (Object.keys(validation).length) {
      requestAnimationFrame(() => summary.current?.focus());
      return;
    }
    submitting.current = true;
    setPending(true);
    setFailed(false);
    try {
      const next = prepareApplySubmission(definition, value, captcha?.token, attempt.current, () =>
        crypto.randomUUID(),
      );
      attempt.current = next.attempt;
      await onSubmit(next.submission);
    } catch {
      setFailed(true);
    } finally {
      submitting.current = false;
      setPending(false);
    }
  }

  return (
    <div className="mx-auto w-full max-w-2xl">
      <a
        href={jobHref}
        className="inline-flex items-center gap-1 text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
        {labels.backToJob}
      </a>
      <div className="mt-6">
        <ApplySteps current={1} locale={locale} />
      </div>
      <header className="my-7 space-y-4">
        <h1 className="break-words text-3xl font-semibold tracking-tight sm:text-4xl">
          {translate("atsUi.careers.applyTitle", undefined, locale)}
        </h1>
        <div className="flex items-center gap-3 rounded-xl border bg-card p-3">
          <CompanyMark company={company} logoUrl={logoUrl} />
          <div className="min-w-0">
            <p className="font-semibold wrap-anywhere">{jobTitle}</p>
            <p className="text-sm text-muted-foreground wrap-anywhere">
              {[company, location].filter(Boolean).join(" · ")}
            </p>
          </div>
        </div>
        {draftNotice}
      </header>
      {(notice || errors.length > 0) && (
        <div
          ref={summary}
          tabIndex={-1}
          role="alert"
          className="mb-6 space-y-2 rounded-lg border border-destructive p-4 text-sm"
        >
          {notice && <p>{notice}</p>}
          {status.kind === "job_closed" && <p>{labels.captureRetained}</p>}
          {status.kind === "rate_limited" && wait !== undefined && wait > 0 && (
            <p>{labels.retryWait.replace("{seconds}", String(Math.ceil(wait)))}</p>
          )}
          {status.kind === "form_changed" && onReviewUpdatedForm && (
            <Button type="button" variant="outline" onClick={onReviewUpdatedForm}>
              {labels.review}
            </Button>
          )}
          {errors.length > 0 && (
            <>
              <p className="font-semibold">{labels.correct}</p>
              <ul className="list-disc space-y-1 pl-5">
                {errors.map(([field, message]) => (
                  <li key={field}>
                    <a
                      href={`#${id(field)}`}
                      className="underline"
                      onClick={(event) => {
                        const target =
                          field === "cv" ? fileTrigger.current : document.getElementById(id(field));
                        if (target) {
                          event.preventDefault();
                          target.focus();
                        }
                      }}
                    >
                      {nameOf(field)} · {message}
                    </a>
                  </li>
                ))}
              </ul>
            </>
          )}
        </div>
      )}
      <form
        noValidate
        aria-busy={busy}
        className="space-y-7"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <fieldset disabled={busy || locked} className="space-y-4 border-t pt-4">
          <legend className="pr-3 text-lg font-semibold">{labels.contact}</legend>
          {(["firstName", "lastName", "email"] as const).map((field) => (
            <div key={field} className="grid gap-1.5">
              <label className="font-medium" htmlFor={id(field)}>
                {labels[field]}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  · {labels.required}
                </span>
              </label>
              <Input
                {...fieldAttrs(field)}
                className="min-h-11"
                type={field === "email" ? "email" : "text"}
                autoComplete={
                  field === "firstName"
                    ? "given-name"
                    : field === "lastName"
                      ? "family-name"
                      : "email"
                }
                autoCapitalize={field === "email" ? "none" : "words"}
                value={value[field]}
                required
                maxLength={field === "email" ? EMAIL_LIMIT : NAME_LIMIT}
                onChange={(event) => update(field, { ...value, [field]: event.target.value })}
              />
              {showError(field)}
            </div>
          ))}
          {definition.contactFields.phone && (
            <div className="grid gap-1.5">
              <label className="font-medium" htmlFor={id("phone")}>
                {labels.phone}{" "}
                <span className="text-sm font-normal text-muted-foreground">
                  ·{" "}
                  {definition.contactFields.phone === "required"
                    ? labels.required
                    : labels.optional}
                </span>
              </label>
              <p id={`${id("phone")}-help`} className="text-sm text-muted-foreground">
                {labels.phoneHelp}
              </p>
              <div className="flex flex-wrap gap-2">
                <select
                  aria-label={labels.phonePrefix}
                  autoComplete="country"
                  className="min-h-11 w-32 shrink-0 rounded-md border bg-background px-2 text-sm sm:w-44"
                  value={value.phoneCountry}
                  onChange={(event) =>
                    update("phone", { ...value, phoneCountry: event.target.value })
                  }
                >
                  {PHONE_PREFIXES.map((prefix) => (
                    <option key={prefix.code} value={prefix.code}>
                      {`${regionNames?.of(prefix.code) ?? prefix.code} (+${prefix.dial})`}
                    </option>
                  ))}
                  <option value={OTHER_PHONE_COUNTRY}>{`${labels.phoneOther} (+…)`}</option>
                </select>
                {value.phoneCountry === OTHER_PHONE_COUNTRY && (
                  <div className="flex min-h-11 w-20 shrink-0 items-center rounded-md border bg-background pl-2 focus-within:ring-2 focus-within:ring-ring">
                    <span aria-hidden="true" className="text-sm text-muted-foreground">
                      +
                    </span>
                    <input
                      id={`${id("phone")}-dial`}
                      aria-label={labels.phoneDial}
                      aria-invalid={
                        Boolean(fieldErrors.phone) &&
                        !dialCode(OTHER_PHONE_COUNTRY, value.phoneDial)
                      }
                      className="h-full w-full min-w-0 bg-transparent px-1 text-base outline-none"
                      inputMode="numeric"
                      autoComplete="tel-country-code"
                      maxLength={4}
                      value={value.phoneDial}
                      onChange={(event) =>
                        update("phone", { ...value, phoneDial: event.target.value })
                      }
                    />
                  </div>
                )}
                <Input
                  {...fieldAttrs("phone", `${id("phone")}-help`)}
                  className="min-h-11 min-w-40 flex-1"
                  type="tel"
                  inputMode="tel"
                  autoComplete="tel-national"
                  maxLength={24}
                  required={definition.contactFields.phone === "required"}
                  value={value.phone}
                  onChange={(event) => update("phone", { ...value, phone: event.target.value })}
                />
              </div>
              {showError("phone")}
            </div>
          )}
          {(["linkedin", "portfolio"] as const).map(
            (field) =>
              definition.contactFields[field] && (
                <div key={field} className="grid gap-1.5">
                  <label className="font-medium" htmlFor={id(field)}>
                    {labels[field]}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      ·{" "}
                      {definition.contactFields[field] === "required"
                        ? labels.required
                        : labels.optional}
                    </span>
                  </label>
                  <p id={`${id(field)}-help`} className="text-sm text-muted-foreground">
                    {labels[`${field}Help`]}
                  </p>
                  <Input
                    {...fieldAttrs(field, `${id(field)}-help`)}
                    className="min-h-11"
                    type="url"
                    inputMode="url"
                    autoComplete="url"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="https://"
                    maxLength={CONTACT_URL_MAX}
                    required={definition.contactFields[field] === "required"}
                    value={value[field]}
                    onChange={(event) => update(field, { ...value, [field]: event.target.value })}
                  />
                  {showError(field)}
                </div>
              ),
          )}
        </fieldset>
        {cvEnabled && (
          <fieldset disabled={busy || locked} className="space-y-2 border-t pt-4">
            <legend className="pr-3 text-lg font-semibold">
              {labels.cv}{" "}
              <span className="text-sm font-normal text-muted-foreground">· {labels.optional}</span>
            </legend>
            <p id={`${id("cv")}-help`} className="text-sm text-muted-foreground">
              {labels.pdf.replace(
                "{size}",
                new Intl.NumberFormat(locale).format(
                  (definition.maxCvBytes ?? DEFAULT_CV_MAX_BYTES) / 1048576,
                ),
              )}
            </p>
            {value.cv && <p className="break-all text-sm font-medium">{value.cv.name}</p>}
            <input
              ref={fileInput}
              type="file"
              hidden
              accept=".pdf,application/pdf"
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = "";
                if (file) update("cv", { ...value, cv: file });
              }}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                {...fieldAttrs("cv", `${id("cv")}-help`)}
                ref={fileTrigger}
                type="button"
                variant="outline"
                className="min-h-11"
                onClick={() => fileInput.current?.click()}
              >
                {value.cv ? labels.change : labels.attach}
              </Button>
              {value.cv && (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-11"
                  onClick={() => {
                    update("cv", { ...value, cv: null });
                    fileTrigger.current?.focus();
                  }}
                >
                  {labels.remove}
                </Button>
              )}
            </div>
            {showError("cv")}
          </fieldset>
        )}
        {definition.questions.length > 0 && (
          <fieldset disabled={busy || locked} className="space-y-4 border-t pt-4">
            <legend className="pr-3 text-lg font-semibold">{labels.questions}</legend>
            {definition.questions.map((question) => {
              const field = `question:${question.id}` as const;
              const helpId = question.help ? `${id(field)}-help` : undefined;
              const common = {
                ...fieldAttrs(field, helpId),
                value: value.answers[question.id] ?? "",
                required: question.required,
                onChange: (
                  event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>,
                ) =>
                  update(field, {
                    ...value,
                    answers: { ...value.answers, [question.id]: event.target.value },
                  }),
              };
              return (
                <div key={question.id} className="grid gap-1.5">
                  <label className="font-medium" htmlFor={id(field)}>
                    {question.label}{" "}
                    <span className="text-sm font-normal text-muted-foreground">
                      · {question.required ? labels.required : labels.optional}
                    </span>
                  </label>
                  {question.help && (
                    <p id={helpId} className="text-sm text-muted-foreground">
                      {question.help}
                    </p>
                  )}
                  {question.type === "long_text" ? (
                    <Textarea {...common} rows={4} maxLength={question.maxLength} />
                  ) : question.type === "short_text" ? (
                    <Input {...common} className="min-h-11" maxLength={question.maxLength} />
                  ) : (
                    <select
                      {...common}
                      className="min-h-11 w-full rounded-md border bg-background px-3 text-sm"
                    >
                      <option value="">{labels.choose}</option>
                      {question.type === "single_choice" ? (
                        question.options.map((option) => (
                          <option key={option.id} value={option.id}>
                            {option.label}
                          </option>
                        ))
                      ) : (
                        <>
                          <option value="yes">{labels.yes}</option>
                          <option value="no">{labels.no}</option>
                        </>
                      )}
                    </select>
                  )}
                  {showError(field)}
                </div>
              );
            })}
          </fieldset>
        )}
        <fieldset disabled={busy || locked} className="space-y-3 border-t pt-4">
          <legend className="pr-3 text-lg font-semibold">{labels.privacy}</legend>
          <p
            id={`${id("privacy")}-help`}
            className="whitespace-pre-wrap break-words text-sm leading-relaxed"
          >
            {definition.privacyText}
          </p>
          <label className="flex min-h-11 cursor-pointer items-start gap-3 pt-2 text-sm">
            <input
              {...fieldAttrs("privacy", `${id("privacy")}-help`)}
              className="mt-0.5 size-5 shrink-0 accent-primary"
              type="checkbox"
              required
              checked={value.acceptedPrivacy}
              onChange={(event) =>
                update("privacy", { ...value, acceptedPrivacy: event.target.checked })
              }
            />
            {labels.accept}
          </label>
          {showError("privacy")}
        </fieldset>
        {!locked && captcha?.widget}
        <div className="space-y-2">
          <Button
            type="submit"
            disabled={cannotSubmit}
            aria-describedby={`${prefix}-submit-hint`}
            className="min-h-11 w-full sm:w-auto"
          >
            {busy ? labels.submitting : labels.submit}
          </Button>
          <p id={`${prefix}-submit-hint`} className="text-sm text-muted-foreground">
            {translate("atsUi.careers.submitHint", undefined, locale)}
          </p>
        </div>
      </form>
    </div>
  );
}

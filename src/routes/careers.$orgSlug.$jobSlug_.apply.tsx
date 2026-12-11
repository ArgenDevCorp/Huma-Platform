import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AuthTurnstile } from "@/components/auth-turnstile";
import {
  applyLabels,
  emptyApplyValue,
  type ApplyDefinition,
  type ApplyFormStatus,
  type ApplySubmission,
  type ApplyValue,
} from "@/components/recruiting/careers/apply/apply-model";
import {
  clearDraft,
  draftKey,
  draftStorage,
  hasDraftContent,
  loadDraft,
  saveDraft,
} from "@/lib/recruiting/apply-draft";
import { PublicApplyConfirmation } from "@/components/recruiting/careers/apply/public-apply-confirmation";
import { PublicApplyForm } from "@/components/recruiting/careers/apply/public-apply-form";
import { CareersNotFound, CareersShell } from "@/components/recruiting/careers/careers-layout";
import { useT } from "@/lib/i18n";
import { careersSearch } from "@/lib/recruiting/careers-seo";
import { getCareerPostings } from "@/lib/recruiting-careers.functions";
import {
  capturePublicApplicationFn,
  getPublicApplyDefinitionFn,
} from "@/lib/recruiting-public-apply.functions";
import {
  captureFormData,
  captureState,
  maskApplyEmail,
  publicApplyState,
  readApplyDefinition,
  retainCompatibleAnswers,
  reviewedApplyDefinition,
} from "@/lib/recruiting/public-apply-view";

export const Route = createFileRoute("/careers/$orgSlug/$jobSlug_/apply")({
  validateSearch: careersSearch,
  loaderDeps: ({ search }) => ({ source: search.source }),
  loader: async ({ params, deps }) => {
    const [page, raw] = await Promise.all([
      getCareerPostings({ data: params }),
      getPublicApplyDefinitionFn({ data: params }),
    ]);
    const posting = page?.jobs[0];
    // While applications are paused the posting says so (atsUi.careers.applyPaused): a direct
    // link, a reload or "back" lands there instead of a "not found".
    if (posting && publicApplyState(raw) === "paused")
      throw redirect({
        to: "/careers/$orgSlug/$jobSlug",
        params,
        search: deps.source ? { source: deps.source } : {},
        replace: true,
      });
    const form = readApplyDefinition(raw);
    if (!posting || !form) throw notFound();
    return {
      company: posting.org_name,
      jobTitle: posting.title,
      location: posting.location,
      workMode: posting.work_mode,
      logoUrl: page.logoUrl,
      branding: page.branding,
      form,
    };
  },
  headers: () => ({ "Cache-Control": "private, no-store" }),
  head: ({ loaderData }) => ({
    meta: [
      { title: loaderData ? `${loaderData.jobTitle} · ${loaderData.company}` : "Postulación" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
  component: ApplyRoute,
  notFoundComponent: PostingNotFound,
});

function ApplyRoute() {
  const params = Route.useParams();
  return <ApplyPage key={`${params.orgSlug}/${params.jobSlug}`} {...params} />;
}

function ApplyPage({ orgSlug, jobSlug }: { orgSlug: string; jobSlug: string }) {
  const {
    company,
    jobTitle,
    location,
    workMode,
    logoUrl,
    branding,
    form: initialForm,
  } = Route.useLoaderData();
  const { source } = Route.useSearch();
  const { lang, t } = useT();
  const labels = applyLabels(lang);
  const [form, setForm] = useState(initialForm);
  const [value, setValue] = useState(emptyApplyValue);
  const [status, setStatus] = useState<ApplyFormStatus>({ kind: "editing" });
  const [receipt, setReceipt] = useState<{ maskedEmail?: string }>();
  const [captchaToken, setCaptchaToken] = useState("");
  const [resetKey, resetCaptcha] = useState(0);
  const [reviewError, setReviewError] = useState<"paused" | "failed">();
  const [attemptGeneration, setAttemptGeneration] = useState(0);
  const [retryAt, setRetryAt] = useState<number>();
  const [remaining, setRemaining] = useState<number>();
  const reviewing = useRef(false);
  const draft = useApplyDraft(orgSlug, jobSlug, form.definition, value, setValue);
  const portalHref = `/careers/${encodeURIComponent(orgSlug)}`;
  // The origin (?source=) stays on the way back too.
  const query = source ? `?source=${source}` : "";
  const jobHref = `${portalHref}/${encodeURIComponent(jobSlug)}${query}`;

  useEffect(() => {
    if (!retryAt) return;
    const timer = window.setInterval(() => {
      const next = Math.max(0, Math.ceil((retryAt - Date.now()) / 1000));
      setRemaining(next);
      if (next === 0) window.clearInterval(timer);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [retryAt]);

  async function submit(submission: ApplySubmission) {
    if (form.siteKey && !submission.captchaToken) {
      setStatus({ kind: "captcha_required" });
      return;
    }
    setStatus({ kind: "submitting" });
    setRetryAt(undefined);
    setRemaining(undefined);
    try {
      const response = await capturePublicApplicationFn({
        data: captureFormData(orgSlug, jobSlug, submission, form.definition, source),
      });
      const next = captureState(response, form.definition);
      if (next.kind === "check_email") {
        setReceipt({ maskedEmail: maskApplyEmail(submission.email) });
        draft.clear();
        setValue(emptyApplyValue);
      } else {
        if (response.status === "request_conflict" || response.status === "link_unavailable") {
          setAttemptGeneration((generation) => generation + 1);
        }
        if (next.kind === "rate_limited" && next.retryAfterSeconds) {
          setRetryAt(Date.now() + next.retryAfterSeconds * 1000);
          setRemaining(next.retryAfterSeconds);
        }
        setStatus(next);
      }
    } catch {
      setStatus({ kind: "failed" });
    } finally {
      setCaptchaToken("");
      resetCaptcha((key) => key + 1);
    }
  }

  async function reviewUpdatedForm() {
    if (reviewing.current) return;
    reviewing.current = true;
    setReviewError(undefined);
    try {
      const reviewed = reviewedApplyDefinition(
        await getPublicApplyDefinitionFn({ data: { orgSlug, jobSlug } }),
      );
      if (reviewed.kind === "job_closed") {
        setStatus({ kind: "job_closed" });
        return;
      }
      if (reviewed.kind !== "ok") {
        setReviewError(reviewed.kind);
        return;
      }
      const refreshed = reviewed.form;
      setValue((current) =>
        retainCompatibleAnswers(current, form.definition, refreshed.definition),
      );
      setForm(refreshed);
      setStatus({ kind: "editing" });
    } catch {
      setReviewError("failed");
    } finally {
      reviewing.current = false;
    }
  }

  if (receipt)
    return (
      <CareersShell
        company={company}
        logoUrl={logoUrl}
        orgSlug={orgSlug}
        source={source}
        branding={branding}
      >
        <PublicApplyConfirmation
          locale={lang}
          portalHref={portalHref}
          jobHref={jobHref}
          state={{ kind: "check_email", ...receipt }}
        />
      </CareersShell>
    );

  const displayedStatus =
    status.kind === "rate_limited" ? { ...status, retryAfterSeconds: remaining } : status;
  return (
    <CareersShell
      company={company}
      logoUrl={logoUrl}
      orgSlug={orgSlug}
      source={source}
      branding={branding}
      help
    >
      {reviewError && (
        <p role="alert" className="mx-auto max-w-2xl px-5 pt-5 text-sm text-destructive">
          {reviewError === "paused" ? t("atsUi.careers.applyPaused") : labels.tryAgain}
        </p>
      )}
      <PublicApplyForm
        key={attemptGeneration}
        locale={lang}
        jobTitle={jobTitle}
        company={company}
        jobHref={jobHref}
        logoUrl={logoUrl}
        location={[location, workMode && t(`atsUi.facts.workMode.${workMode}`)]
          .filter(Boolean)
          .join(" · ")}
        definition={form.definition}
        cvEnabled={false}
        value={value}
        status={displayedStatus}
        onChange={(next) => {
          setValue(next);
          if (
            status.kind === "invalid" ||
            status.kind === "failed" ||
            status.kind === "file_too_large"
          )
            setStatus({ kind: "editing" });
        }}
        captcha={
          form.siteKey
            ? {
                token: captchaToken || undefined,
                widget: (
                  <AuthTurnstile
                    siteKey={form.siteKey}
                    resetKey={resetKey}
                    onToken={setCaptchaToken}
                    theme="light"
                  />
                ),
              }
            : undefined
        }
        onSubmit={submit}
        onReviewUpdatedForm={() => void reviewUpdatedForm()}
        draftNotice={
          draft.state !== "none" && (
            <p
              role="status"
              className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground"
            >
              <span>
                {draft.state === "restored"
                  ? t("careersPortal.draft.restored")
                  : t("careersPortal.draft.saved")}
              </span>
              <button
                type="button"
                className="inline-flex min-h-11 items-center font-medium text-foreground underline underline-offset-4"
                onClick={() => {
                  draft.clear();
                  setValue(emptyApplyValue);
                }}
              >
                {t("careersPortal.draft.discard")}
              </button>
            </p>
          )
        }
      />
    </CareersShell>
  );
}

/**
 * P1.11 local autosave: the draft is read after mount (never on the server) and written a moment
 * after each change, only to this tab's sessionStorage. Without storage it simply does nothing.
 */
function useApplyDraft(
  orgSlug: string,
  jobSlug: string,
  definition: ApplyDefinition,
  value: ApplyValue,
  setValue: (value: ApplyValue) => void,
) {
  const key = draftKey(orgSlug, jobSlug);
  const [state, setState] = useState<"none" | "saved" | "restored">("none");
  const [loaded, setLoaded] = useState(false);
  const skipNext = useRef(false);
  useEffect(() => {
    const storage = draftStorage();
    const restored = storage ? loadDraft(storage, key, definition) : null;
    if (restored) {
      skipNext.current = true;
      setValue(restored);
      setState("restored");
    }
    setLoaded(true);
    // Only once per page: later definition changes are reconciled by "form_changed".
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  useEffect(() => {
    if (!loaded) return;
    if (skipNext.current) {
      skipNext.current = false;
      return;
    }
    const timer = window.setTimeout(() => {
      const storage = draftStorage();
      if (!storage) return;
      saveDraft(storage, key, definition, value);
      setState(hasDraftContent(value) ? "saved" : "none");
    }, 500);
    return () => window.clearTimeout(timer);
  }, [loaded, key, definition, value]);
  return {
    state,
    clear: () => {
      const storage = draftStorage();
      if (storage) clearDraft(storage, key);
      skipNext.current = true;
      setState("none");
    },
  };
}

function PostingNotFound() {
  const { orgSlug } = Route.useParams();
  return <CareersNotFound orgSlug={orgSlug} />;
}

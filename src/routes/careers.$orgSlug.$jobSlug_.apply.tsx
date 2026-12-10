import { createFileRoute, notFound } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { AuthTurnstile } from "@/components/auth-turnstile";
import {
  applyLabels,
  emptyApplyValue,
  type ApplyFormStatus,
  type ApplySubmission,
} from "@/components/recruiting/careers/apply/apply-model";
import { PublicApplyConfirmation } from "@/components/recruiting/careers/apply/public-apply-confirmation";
import { PublicApplyForm } from "@/components/recruiting/careers/apply/public-apply-form";
import { CareersNotFound, CareersShell } from "@/components/recruiting/careers/careers-layout";
import { useT } from "@/lib/i18n";
import { getCareerPostings } from "@/lib/recruiting-careers.functions";
import {
  capturePublicApplicationFn,
  getPublicApplyDefinitionFn,
} from "@/lib/recruiting-public-apply.functions";
import {
  captureFormData,
  captureState,
  maskApplyEmail,
  readApplyDefinition,
  retainCompatibleAnswers,
} from "@/lib/recruiting/public-apply-view";

export const Route = createFileRoute("/careers/$orgSlug/$jobSlug_/apply")({
  loader: async ({ params }) => {
    const [[posting], raw] = await Promise.all([
      getCareerPostings({ data: params }),
      getPublicApplyDefinitionFn({ data: params }),
    ]);
    const form = readApplyDefinition(raw);
    if (!posting || !form) throw notFound();
    return { company: posting.org_name, jobTitle: posting.title, form };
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
  const { company, jobTitle, form: initialForm } = Route.useLoaderData();
  const { lang } = useT();
  const labels = applyLabels(lang);
  const [form, setForm] = useState(initialForm);
  const [value, setValue] = useState(emptyApplyValue);
  const [status, setStatus] = useState<ApplyFormStatus>({ kind: "editing" });
  const [receipt, setReceipt] = useState<{ maskedEmail?: string }>();
  const [captchaToken, setCaptchaToken] = useState("");
  const [resetKey, resetCaptcha] = useState(0);
  const [reviewError, setReviewError] = useState(false);
  const [attemptGeneration, setAttemptGeneration] = useState(0);
  const [retryAt, setRetryAt] = useState<number>();
  const [remaining, setRemaining] = useState<number>();
  const reviewing = useRef(false);
  const portalHref = `/careers/${encodeURIComponent(orgSlug)}`;
  const jobHref = `${portalHref}/${encodeURIComponent(jobSlug)}`;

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
        data: captureFormData(orgSlug, jobSlug, submission, form.definition),
      });
      const next = captureState(response, form.definition);
      if (next.kind === "check_email") {
        setReceipt({ maskedEmail: maskApplyEmail(submission.email) });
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
    setReviewError(false);
    try {
      const raw = await getPublicApplyDefinitionFn({ data: { orgSlug, jobSlug } });
      if (raw === null) {
        setStatus({ kind: "job_closed" });
        return;
      }
      const refreshed = readApplyDefinition(raw);
      if (!refreshed) {
        setReviewError(true);
        return;
      }
      setValue((current) =>
        retainCompatibleAnswers(current, form.definition, refreshed.definition),
      );
      setForm(refreshed);
      setStatus({ kind: "editing" });
    } catch {
      setReviewError(true);
    } finally {
      reviewing.current = false;
    }
  }

  if (receipt)
    return (
      <CareersShell company={company}>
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
    <CareersShell company={company}>
      {reviewError && (
        <p role="alert" className="mx-auto max-w-2xl px-5 pt-5 text-sm text-destructive">
          {labels.tryAgain}
        </p>
      )}
      <PublicApplyForm
        key={attemptGeneration}
        locale={lang}
        jobTitle={jobTitle}
        company={company}
        jobHref={jobHref}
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
      />
    </CareersShell>
  );
}

function PostingNotFound() {
  const { orgSlug } = Route.useParams();
  return <CareersNotFound orgSlug={orgSlug} />;
}

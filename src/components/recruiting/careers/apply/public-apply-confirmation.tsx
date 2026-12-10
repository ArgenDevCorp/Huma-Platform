import { CircleCheck, MailCheck } from "lucide-react";
import { translate } from "@/lib/i18n";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { applyLabels, type ApplyLocale } from "./apply-model";
import { ApplySteps } from "./apply-steps";

type ConfirmedCv =
  | { kind: "quarantined" }
  | { kind: "replacement_required"; replacementHref?: string };

/** Vacancy and company of a live link (shown before and after confirming). */
export type ConfirmationPosting = {
  company?: string;
  jobTitle?: string;
  orgSlug?: string;
  logoUrl?: string;
};
export type PublicApplyConfirmationState =
  | { kind: "check_email"; maskedEmail?: string; retryAfterSeconds?: number; reemitted?: boolean }
  | ({ kind: "ready" } & ConfirmationPosting)
  | { kind: "confirming" | "job_closed" }
  | { kind: "link_unavailable"; retryAfterSeconds?: number }
  | { kind: "failed"; retry: "confirm" | "view" }
  | ({
      kind: "confirmed";
      confirmedAt?: string;
      timeZone?: string;
      cv?: ConfirmedCv;
    } & ConfirmationPosting);
export type PublicApplyConfirmationProps = {
  locale: ApplyLocale;
  state: PublicApplyConfirmationState;
  /** Vacancy shown while confirming (the "ready" state carries it, "confirming" does not). */
  posting?: ConfirmationPosting;
  portalHref?: string;
  jobHref?: string;
  onConfirm?: () => Promise<void>;
  onResend?: () => Promise<void>;
  resendCooldown?: { retryAfterSeconds?: number };
  onRetryView?: () => Promise<void>;
};

export function PublicApplyConfirmation({
  locale,
  state,
  posting,
  portalHref,
  jobHref,
  onConfirm,
  onResend,
  resendCooldown,
  onRetryView,
}: PublicApplyConfirmationProps) {
  const labels = applyLabels(locale);
  const heading = useRef<HTMLHeadingElement>(null);
  const locking = useRef(false);
  const [pending, setPending] = useState<"confirm" | "resend" | "view">();
  const [failure, setFailure] = useState(false);
  const stateKind = state.kind;
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const retryAfter = resendCooldown?.retryAfterSeconds;
  const step =
    stateKind === "check_email" || stateKind === "ready" || stateKind === "confirming"
      ? 2
      : stateKind === "confirmed"
        ? 3
        : undefined;
  const shown = state.kind === "ready" ? state : posting;
  useEffect(() => {
    heading.current?.focus();
    setFailure(false);
  }, [stateKind]);

  async function act(type: "confirm" | "resend" | "view", fn?: () => Promise<void>) {
    if (!fn || locking.current || state.kind === "confirming") return;
    locking.current = true;
    setPending(type);
    setFailure(false);
    try {
      await fn();
    } catch {
      setFailure(true);
    } finally {
      locking.current = false;
      setPending(undefined);
    }
  }

  const title =
    stateKind === "check_email"
      ? labels.checkEmail
      : stateKind === "confirmed"
        ? labels.confirmed
        : stateKind === "link_unavailable"
          ? labels.unavailable
          : stateKind === "job_closed"
            ? labels.jobClosed
            : stateKind === "failed"
              ? labels.tryAgain
              : labels.confirm;
  const canResend = Boolean(onResend && stateKind === "ready");
  const busy = Boolean(pending || stateKind === "confirming");
  const date =
    stateKind === "confirmed" && state.confirmedAt ? new Date(state.confirmedAt) : undefined;
  // Without a zone from the server, the date is the reader's own day: formatted after mount
  // so the server render (UTC) never shows the previous or next day.
  const formattedDate =
    mounted && date && Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          ...(stateKind === "confirmed" && state.timeZone ? { timeZone: state.timeZone } : {}),
        }).format(date)
      : undefined;

  return (
    <div className="mx-auto w-full max-w-lg space-y-6">
      {step && <ApplySteps current={step} locale={locale} />}
      <div
        className="w-full space-y-6 rounded-2xl border bg-card p-6 text-center sm:p-10"
        aria-busy={busy}
      >
        {stateKind === "check_email" && (
          <MailCheck className="mx-auto h-10 w-10 text-primary" aria-hidden="true" />
        )}
        {stateKind === "confirmed" && (
          <CircleCheck className="mx-auto h-10 w-10 text-emerald-700" aria-hidden="true" />
        )}
        <h1
          ref={heading}
          tabIndex={-1}
          className="text-2xl font-semibold tracking-tight outline-none sm:text-3xl"
        >
          {title}
        </h1>
        {stateKind === "check_email" && (
          <div className="space-y-3 leading-relaxed">
            <p>
              {state.maskedEmail
                ? translate("atsUi.careers.checkEmailBody", { email: state.maskedEmail }, locale)
                : translate("atsUi.careers.checkEmailGeneric", undefined, locale)}
            </p>
            {state.reemitted && <p role="status">{labels.reemitted}</p>}
            <p className="text-sm text-muted-foreground">
              {translate("atsUi.careers.noMail", undefined, locale)}
            </p>
          </div>
        )}
        {(stateKind === "ready" || stateKind === "confirming") && (
          <div className="space-y-4">
            {shown?.jobTitle && shown.company ? (
              <p className="wrap-anywhere">
                {translate(
                  "atsUi.careers.confirmFor",
                  { job: shown.jobTitle, company: shown.company },
                  locale,
                  // A company name ending in a period ("S.A.") must not end the sentence in "..".
                ).replace(/\.\.$/, ".")}
              </p>
            ) : (
              <p>{labels.confirmBody}</p>
            )}
            {onConfirm && (
              <Button
                className="min-h-11 w-full"
                disabled={busy}
                onClick={() => void act("confirm", onConfirm)}
              >
                {busy ? labels.confirming : labels.confirm}
              </Button>
            )}
          </div>
        )}
        {stateKind === "confirmed" && (
          <div className="space-y-4">
            {(state.company || state.jobTitle) && (
              <p className="font-semibold">
                {[state.company, state.jobTitle].filter(Boolean).join(" · ")}
              </p>
            )}
            {formattedDate && (
              <p className="text-sm text-muted-foreground">
                {labels.confirmedAt} · <time dateTime={state.confirmedAt}>{formattedDate}</time>
              </p>
            )}
            <p>{labels.confirmedBody}</p>
            {state.cv?.kind === "quarantined" && (
              <p className="text-sm text-muted-foreground">{labels.scannedLater}</p>
            )}
            {state.cv?.kind === "replacement_required" && (
              <>
                <p className="text-sm">{labels.cvReplacement}</p>
                {state.cv.replacementHref && (
                  <Button type="button" asChild variant="outline">
                    <a href={state.cv.replacementHref} rel="noreferrer">
                      {labels.replace}
                    </a>
                  </Button>
                )}
              </>
            )}
          </div>
        )}
        {stateKind === "link_unavailable" && <p>{labels.unavailableBody}</p>}
        {stateKind === "job_closed" && <p>{labels.confirmationClosed}</p>}
        {stateKind === "failed" && (state.retry === "confirm" ? onConfirm : onRetryView) && (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => {
              if (state.retry === "confirm") void act("confirm", onConfirm);
              else void act("view", onRetryView);
            }}
          >
            {labels.retry}
          </Button>
        )}
        {failure && (
          <p role="alert" className="text-sm text-destructive">
            {labels.tryAgain}
          </p>
        )}
        {canResend && (
          <div className="space-y-2 text-sm">
            <Button
              className="h-auto p-0"
              variant="link"
              disabled={busy || Boolean(retryAfter && retryAfter > 0)}
              onClick={() => void act("resend", onResend)}
            >
              {pending === "resend" ? labels.resending : labels.resend}
            </Button>
            {resendCooldown && (
              <p role="status" className="text-sm text-muted-foreground">
                {labels.rateLimited}
              </p>
            )}
            {retryAfter !== undefined && retryAfter > 0 && (
              <p className="text-sm text-muted-foreground">
                {labels.resendWait.replace("{seconds}", String(Math.ceil(retryAfter)))}
              </p>
            )}
          </div>
        )}
        <nav className="flex flex-wrap justify-center gap-4 text-sm">
          {jobHref && stateKind !== "job_closed" && stateKind !== "link_unavailable" && (
            <a href={jobHref} rel="noreferrer" className="underline underline-offset-4">
              {labels.backToJob}
            </a>
          )}
          {portalHref && (
            <a href={portalHref} rel="noreferrer" className="underline underline-offset-4">
              {stateKind === "link_unavailable" || stateKind === "job_closed"
                ? translate("atsUi.careers.toPortal", undefined, locale)
                : labels.portal}
            </a>
          )}
        </nav>
      </div>
    </div>
  );
}

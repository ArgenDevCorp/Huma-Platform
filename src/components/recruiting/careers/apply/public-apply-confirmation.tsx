import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { applyLabels, type ApplyLocale } from "./apply-model";

type ConfirmedCv =
  | { kind: "quarantined" }
  | { kind: "replacement_required"; replacementHref?: string };

export type PublicApplyConfirmationState =
  | { kind: "check_email"; maskedEmail?: string; retryAfterSeconds?: number; reemitted?: boolean }
  | { kind: "ready" | "confirming" | "job_closed" }
  | { kind: "link_unavailable"; retryAfterSeconds?: number }
  | { kind: "failed"; retry: "confirm" | "view" }
  | {
      kind: "confirmed";
      company?: string;
      jobTitle?: string;
      confirmedAt?: string;
      timeZone?: string;
      cv?: ConfirmedCv;
    };
export type PublicApplyConfirmationProps = {
  locale: ApplyLocale;
  state: PublicApplyConfirmationState;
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
  const retryAfter = resendCooldown?.retryAfterSeconds;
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
  const formattedDate =
    date && Number.isFinite(date.getTime())
      ? new Intl.DateTimeFormat(locale, {
          dateStyle: "medium",
          timeZone: stateKind === "confirmed" ? (state.timeZone ?? "UTC") : "UTC",
        }).format(date)
      : undefined;

  return (
    <main className="mx-auto w-full max-w-2xl space-y-6 px-5 py-12 sm:px-8" aria-busy={busy}>
      <h1 ref={heading} tabIndex={-1} className="text-3xl font-semibold tracking-tight sm:text-4xl">
        {title}
      </h1>
      {stateKind === "check_email" && (
        <div className="space-y-3 leading-relaxed">
          <p>{labels.checkEmailBody}</p>
          {state.maskedEmail && (
            <p className="text-sm text-muted-foreground">
              {labels.sentTo} · {state.maskedEmail}
            </p>
          )}
          {state.reemitted && <p role="status">{labels.reemitted}</p>}
        </div>
      )}
      {(stateKind === "ready" || stateKind === "confirming") && (
        <div className="space-y-4">
          <p>{labels.confirmBody}</p>
          {onConfirm && (
            <Button
              className="min-h-11 w-full sm:w-auto"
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
        <div className="space-y-2">
          <Button
            className="min-h-11 w-full sm:w-auto"
            variant="outline"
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
      <nav className="flex flex-wrap gap-4 text-sm">
        {jobHref && stateKind !== "job_closed" && (
          <a href={jobHref} rel="noreferrer" className="underline underline-offset-4">
            {labels.backToJob}
          </a>
        )}
        {portalHref && (
          <a href={portalHref} rel="noreferrer" className="underline underline-offset-4">
            {labels.portal}
          </a>
        )}
      </nav>
    </main>
  );
}

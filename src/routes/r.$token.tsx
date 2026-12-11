import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { CheckCircle2, Clock, XCircle } from "lucide-react";
import { HumaLogo } from "@/components/huma-logo";
import { SurveyMessageCard } from "@/components/survey-public/message-card";
import {
  DateRange,
  HalfDayNote,
  PreviewBlock,
  TeamAround,
} from "@/components/absence-requests/request-bits";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  decideAbsenceActionFn,
  resolveAbsenceActionFn,
} from "@/lib/absence-requests-public.functions";
import { ACTION_TOKEN } from "@/lib/absence-requests/schemas";
import type { PublicActionView, PublicDecisionResult } from "@/lib/absence-requests/types";
import { translate, useT } from "@/lib/i18n";

type LoaderResult = PublicActionView | { status: "error" };
type OpenView = Extract<PublicActionView, { status: "ok" }>;

export const Route = createFileRoute("/r/$token")({
  // Public route (B14 decisions 19 and 20): no session, the derived token is the credential.
  // Opening the page (GET, also a mail scanner) never decides: only the POST of a button does.
  // Malformed tokens are answered `invalid` without a server round trip.
  loader: async ({ params }): Promise<LoaderResult> => {
    if (!ACTION_TOKEN.test(params.token)) return { status: "invalid" };
    try {
      return await resolveAbsenceActionFn({ data: { token: params.token } });
    } catch {
      return { status: "error" };
    }
  },
  component: AbsenceActionPage,
  head: () => ({
    meta: [
      { title: translate("absenceAction.metaTitle") },
      { name: "description", content: translate("absenceAction.metaDescription") },
      // The URL carries the link token (security-headers.ts also sends no-referrer for /r/*).
      { name: "referrer", content: "no-referrer" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function AbsenceActionPage() {
  const { t } = useT();
  const router = useRouter();
  const state = Route.useLoaderData();
  return (
    <div className="min-h-screen bg-muted/30 px-4 py-8 sm:py-10">
      <main className="mx-auto max-w-xl">
        {state.status === "ok" ? (
          <ActionView view={state} />
        ) : (
          <>
            <div className="mb-8 flex justify-center">
              <HumaLogo />
            </div>
            {state.status === "rate_limited" ? (
              <SurveyMessageCard
                icon={<Clock className="h-8 w-8" />}
                title={t("absenceAction.rateLimitedTitle")}
                description={t("absenceAction.rateLimitedBody")}
              />
            ) : state.status === "error" ? (
              <div className="space-y-4 text-center">
                <SurveyMessageCard
                  title={t("absenceAction.errorTitle")}
                  description={t("absenceAction.errorBody")}
                />
                <Button variant="outline" onClick={() => void router.invalidate()}>
                  {t("absenceAction.retry")}
                </Button>
              </div>
            ) : (
              <SurveyMessageCard
                title={t("absenceAction.invalidTitle")}
                description={t("absenceAction.invalidBody")}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

function ActionView({ view }: { view: OpenView }) {
  const { t, lang, setLanguage } = useT();
  const { token } = Route.useParams();
  const [mode, setMode] = useState<"idle" | "rejecting">("idle");
  const [comment, setComment] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmOver, setConfirmOver] = useState(false);
  const [result, setResult] = useState<PublicDecisionResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const r = view.request;

  // Texts follow the company language (the approver may have no session here).
  useEffect(() => {
    if (view.org.locale !== lang) setLanguage(view.org.locale);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view.org.locale]);

  const decide = async (decision: "approve" | "reject") => {
    setBusy(true);
    setError(null);
    try {
      const out = await decideAbsenceActionFn({
        data: { token, decision, comment: comment.trim() || undefined },
      });
      if (out.status === "conflict") setError(t(`absenceAction.conflict_${out.code}`));
      else if (out.status === "invalid_input") setError(t("absenceAction.invalidInput"));
      else setResult(out);
    } catch {
      setError(t("absenceAction.failed"));
    } finally {
      setBusy(false);
      setConfirmOver(false);
    }
  };

  if (result && result.status !== "conflict" && result.status !== "invalid_input") {
    if (result.status === "ok") {
      const approved = result.decision === "approved";
      return (
        <SurveyMessageCard
          icon={approved ? <CheckCircle2 className="h-8 w-8" /> : <XCircle className="h-8 w-8" />}
          title={t(approved ? "absenceAction.approvedTitle" : "absenceAction.rejectedTitle")}
          description={t(approved ? "absenceAction.approvedBody" : "absenceAction.rejectedBody", {
            name: r.employeeName,
          })}
        />
      );
    }
    return (
      <SurveyMessageCard
        title={t(
          result.status === "rate_limited"
            ? "absenceAction.rateLimitedTitle"
            : "absenceAction.invalidTitle",
        )}
        description={t(
          result.status === "rate_limited"
            ? "absenceAction.rateLimitedBody"
            : "absenceAction.invalidBody",
        )}
      />
    );
  }

  const over = view.preview?.exceeds === true;
  const heading =
    r.kind === "notice"
      ? t("absenceAction.noticeHeading", { name: r.employeeName })
      : t("absenceAction.heading", {
          name: r.employeeName,
          type: r.typeName ?? t("absenceAction.absenceFallback"),
        });

  return (
    <div className="space-y-6">
      <header className="flex flex-col items-center gap-3 text-center">
        {view.org.logoUrl ? (
          <img
            src={view.org.logoUrl}
            alt=""
            className="h-12 max-w-[180px] object-contain"
            referrerPolicy="no-referrer"
          />
        ) : (
          <HumaLogo />
        )}
        {view.org.name && (
          <p className="text-sm font-semibold text-muted-foreground">{view.org.name}</p>
        )}
        <h1 className="text-xl font-black tracking-tight break-words sm:text-2xl">{heading}</h1>
        {r.position && <p className="text-sm text-muted-foreground">{r.position}</p>}
      </header>

      <Card className="space-y-4 p-5">
        <div className="space-y-1 text-sm">
          <p className="font-medium">{t("absenceAction.dates")}</p>
          <p>
            <DateRange startOn={r.startOn} endOn={r.endOn} />
          </p>
          <HalfDayNote halfDay={r.halfDay} />
        </div>
        {r.hasNotes && (
          <p className="text-sm text-muted-foreground">{t("absenceAction.hasNotes")}</p>
        )}
        {r.hasProof && (
          <p className="text-sm text-muted-foreground">{t("absenceAction.hasProof")}</p>
        )}
        {view.onBehalfOfName && (
          <p className="text-sm">{t("absenceAction.onBehalf", { name: view.onBehalfOfName })}</p>
        )}
        <PreviewBlock preview={view.preview} />
        <TeamAround team={view.team} />
      </Card>

      {error && (
        <p role="alert" className="text-sm font-medium text-destructive">
          {error}
        </p>
      )}

      {mode === "rejecting" ? (
        <Card className="space-y-3 p-5">
          <Label htmlFor="reject-comment" required>
            {t("absenceAction.rejectComment")}
          </Label>
          <Textarea
            id="reject-comment"
            value={comment}
            maxLength={500}
            onChange={(e) => setComment(e.target.value)}
          />
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button
              variant="destructive"
              disabled={busy || !comment.trim()}
              onClick={() => void decide("reject")}
            >
              {t("absenceAction.confirmReject")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setMode("idle")}>
              {t("absenceAction.back")}
            </Button>
          </div>
        </Card>
      ) : (
        <div className="space-y-3">
          <div className="space-y-1">
            <Label htmlFor="approve-comment">{t("absenceAction.comment")}</Label>
            <Textarea
              id="approve-comment"
              value={comment}
              maxLength={500}
              onChange={(e) => setComment(e.target.value)}
            />
          </div>
          <div className="flex flex-col gap-2 sm:flex-row-reverse">
            <Button
              disabled={busy}
              onClick={() => (over ? setConfirmOver(true) : void decide("approve"))}
            >
              {t("absenceAction.approve")}
            </Button>
            <Button variant="outline" disabled={busy} onClick={() => setMode("rejecting")}>
              {t("absenceAction.reject")}
            </Button>
          </div>
        </div>
      )}

      <AlertDialog open={confirmOver} onOpenChange={setConfirmOver}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("absenceAction.overTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("absenceAction.overBody", { days: view.preview?.availableAfter ?? 0 })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("absenceAction.back")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void decide("approve")}>
              {t("absenceAction.overConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

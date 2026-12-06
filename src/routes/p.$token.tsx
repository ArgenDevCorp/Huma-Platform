import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Clock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HumaLogo } from "@/components/huma-logo";
import { IdentifiedNotice } from "@/components/pulse-public/identified-notice";
import { SurveyMessageCard } from "@/components/survey-public/message-card";
import { SurveyForm } from "@/components/survey-public/survey-form";
import { formatSurveyDate, type SurveyAnswers } from "@/components/survey-public/model";
import { resolvePulseFn, submitPulseFn } from "@/lib/onboarding-pulse-public.functions";
import { PULSE_TOKEN } from "@/lib/onboarding-pulses/schemas";
import type { ResolvedPulse } from "@/lib/onboarding-pulses/types";
import { translate, useT } from "@/lib/i18n";

type LoaderResult = ResolvedPulse | { status: "error" };
type PageState = LoaderResult | { status: "done"; help: boolean };
type OpenPulse = Extract<ResolvedPulse, { status: "open" }>;

export const Route = createFileRoute("/p/$token")({
  // Public route (B20 T5): no session, the derived token is the credential and is checked
  // server-side by a rate-limited RPC. The page only learns the company name and logo, first
  // names, the stage and the frozen questions. Pulses are identified: never the B5 anonymity
  // notice or texts. Malformed tokens are answered `invalid` without a server round trip.
  loader: async ({ params }): Promise<LoaderResult> => {
    if (!PULSE_TOKEN.test(params.token)) return { status: "invalid" };
    try {
      return await resolvePulseFn({ data: { token: params.token } });
    } catch {
      return { status: "error" };
    }
  },
  component: PulsePage,
  head: () => ({
    meta: [
      { title: translate("pulsePublic.meta.title") },
      { name: "description", content: translate("pulsePublic.meta.description") },
      // The URL carries the link token (also Referrer-Policy from src/security-headers.ts).
      { name: "referrer", content: "no-referrer" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function PulsePage() {
  const { t, lang } = useT();
  const router = useRouter();
  const { token } = Route.useParams();
  const resolved = Route.useLoaderData();
  const [override, setOverride] = useState<PageState | null>(null);
  const [retrying, setRetrying] = useState(false);
  const state: PageState = override ?? resolved;

  const retry = async () => {
    setRetrying(true);
    try {
      setOverride(null);
      await router.invalidate();
    } finally {
      setRetrying(false);
    }
  };

  const submit = async (answers: SurveyAnswers) => {
    try {
      const { status } = await submitPulseFn({ data: { token, answers } });
      if (status === "ok") setOverride({ status: "done", help: answers.nh_help === true });
      else if (status !== "invalid_answers") setOverride({ status } as PageState);
      return status;
    } catch {
      return "error" as const;
    }
  };

  const retryButton = (
    <Button className="mt-6" variant="outline" onClick={retry} disabled={retrying}>
      {retrying ? t("pulsePublic.error.retrying") : t("pulsePublic.error.retry")}
    </Button>
  );

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-8 sm:py-10">
      <main className="mx-auto max-w-2xl">
        {state.status === "open" ? (
          <OpenPulseView pulse={state} lang={lang} onSubmit={submit} />
        ) : (
          <>
            <div className="mb-8 flex justify-center">
              <HumaLogo />
            </div>
            {state.status === "done" ? (
              <SurveyMessageCard
                icon={<CheckCircle2 className="h-8 w-8" />}
                title={t("pulsePublic.done.title")}
                description={
                  state.help
                    ? `${t("pulsePublic.done.help")} ${t("pulsePublic.done.description")}`
                    : t("pulsePublic.done.description")
                }
              />
            ) : state.status === "responded" ? (
              <SurveyMessageCard
                icon={<CheckCircle2 className="h-8 w-8" />}
                title={t("pulsePublic.responded.title")}
                description={t("pulsePublic.responded.description")}
              />
            ) : state.status === "rate_limited" ? (
              <SurveyMessageCard
                icon={<Clock className="h-8 w-8" />}
                title={t("pulsePublic.rateLimited.title")}
                description={t("pulsePublic.rateLimited.description")}
              >
                {retryButton}
              </SurveyMessageCard>
            ) : state.status === "error" ? (
              <SurveyMessageCard
                title={t("pulsePublic.error.title")}
                description={t("pulsePublic.error.description")}
              >
                {retryButton}
              </SurveyMessageCard>
            ) : (
              <SurveyMessageCard
                title={t("pulsePublic.invalid.title")}
                description={t("pulsePublic.invalid.description")}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

function OpenPulseView({
  pulse,
  lang,
  onSubmit,
}: {
  pulse: OpenPulse;
  lang: string;
  onSubmit: (answers: SurveyAnswers) => ReturnType<Parameters<typeof SurveyForm>[0]["onSubmit"]>;
}) {
  const { t } = useT();
  const stage = t(`pulsePublic.stage.${pulse.stage}`);
  const about = pulse.audience !== "new_hire";
  const subject = about ? pulse.subjectFirstName || t("pulsePublic.notice.nameFallback") : null;
  return (
    <div className="space-y-6">
      <header className="flex flex-col items-center gap-3 text-center">
        {pulse.org.logoUrl ? (
          <img
            src={pulse.org.logoUrl}
            alt=""
            className="h-14 max-w-[200px] object-contain"
            referrerPolicy="no-referrer"
          />
        ) : (
          <HumaLogo />
        )}
        {pulse.org.displayName && (
          <p className="text-sm font-semibold text-muted-foreground">{pulse.org.displayName}</p>
        )}
        <p className="text-base">
          {pulse.respondentFirstName
            ? t("pulsePublic.header.greeting", { name: pulse.respondentFirstName })
            : t("pulsePublic.header.greetingNoName")}
        </p>
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
          {about
            ? t("pulsePublic.header.titleAbout", { name: subject ?? "", stage })
            : t("pulsePublic.header.titleNewHire", { stage })}
        </h1>
        {pulse.expiresAt && (
          <p className="text-sm text-muted-foreground" suppressHydrationWarning>
            {t("pulsePublic.header.expires", { date: formatSurveyDate(pulse.expiresAt, lang) })}
          </p>
        )}
      </header>
      <IdentifiedNotice company={pulse.org.displayName} subjectFirstName={subject} />
      <SurveyForm
        questions={pulse.questions}
        onSubmit={onSubmit}
        textWarning={t("pulsePublic.form.textWarning")}
      />
    </div>
  );
}

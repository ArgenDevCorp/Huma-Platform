import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState } from "react";
import { CheckCircle2, Clock, Lock } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HumaLogo } from "@/components/huma-logo";
import { AnonymityNotice } from "@/components/survey-public/anonymity-notice";
import { SurveyMessageCard } from "@/components/survey-public/message-card";
import { SurveyForm } from "@/components/survey-public/survey-form";
import { formatSurveyDate, type SurveyAnswers } from "@/components/survey-public/model";
import { resolveSurveyFn, submitSurveyFn } from "@/lib/survey-public.functions";
import { SURVEY_TOKEN } from "@/lib/surveys/schemas";
import { joinList } from "@/lib/surveys/identity";
import type { ResolvedSurvey, SurveyIdentityField } from "@/lib/surveys/types";
import { translate, useT } from "@/lib/i18n";

type LoaderResult = ResolvedSurvey | { status: "error" };
type PageState = LoaderResult | { status: "done"; identityFields: SurveyIdentityField[] };
type OpenSurvey = Extract<ResolvedSurvey, { status: "open" }>;

export const Route = createFileRoute("/s/$token")({
  // Public route (docs/B5-DESIGN.md §6): no session, the derived token is the credential and
  // is checked server-side by a rate-limited RPC. The page only learns the company name and
  // logo, the campaign name, its closing date and the frozen questions: nothing about the
  // person. Malformed tokens are answered `invalid` without a server round trip.
  loader: async ({ params }): Promise<LoaderResult> => {
    if (!SURVEY_TOKEN.test(params.token)) return { status: "invalid" };
    try {
      return await resolveSurveyFn({ data: { token: params.token } });
    } catch {
      return { status: "error" };
    }
  },
  component: SurveyPage,
  head: () => ({
    meta: [
      { title: translate("surveyPublic.meta.title") },
      { name: "description", content: translate("surveyPublic.meta.description") },
      // The URL carries the link token: hardening on top of the Referrer-Policy header that
      // src/security-headers.ts already sends for /s/*. Also keeps the page out of indexes.
      { name: "referrer", content: "no-referrer" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function SurveyPage() {
  const { t, lang } = useT();
  const router = useRouter();
  const { token } = Route.useParams();
  const resolved = Route.useLoaderData();
  // Local override after a submit (done / responded / closed…); answers never leave memory.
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
      const { status } = await submitSurveyFn({ data: { token, answers } });
      if (status === "ok")
        setOverride({
          status: "done",
          // Identified campaigns never get the "nothing identifies you" closing text.
          identityFields:
            state.status === "open" && state.campaign.identityMode === "identified"
              ? state.campaign.identityFields
              : [],
        });
      else if (status !== "invalid_answers") setOverride({ status } as PageState);
      return status;
    } catch {
      return "error" as const;
    }
  };

  const retryButton = (
    <Button className="mt-6" variant="outline" onClick={retry} disabled={retrying}>
      {retrying ? t("surveyPublic.error.retrying") : t("surveyPublic.error.retry")}
    </Button>
  );

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-8 sm:py-10">
      <main className="mx-auto max-w-2xl">
        {state.status === "open" ? (
          <OpenSurveyView survey={state} lang={lang} onSubmit={submit} />
        ) : (
          <>
            <div className="mb-8 flex justify-center">
              <HumaLogo />
            </div>
            {state.status === "done" ? (
              <SurveyMessageCard
                icon={<CheckCircle2 className="h-8 w-8" />}
                title={t("surveyPublic.done.title")}
                description={
                  state.identityFields.length > 0
                    ? t("surveyPublic.done.descriptionIdentified", {
                        fields: joinList(
                          state.identityFields.map((f) =>
                            t(`surveyReport.screen.identity.fields.${f}`),
                          ),
                          lang,
                        ),
                      })
                    : t("surveyPublic.done.description")
                }
              />
            ) : state.status === "responded" ? (
              <SurveyMessageCard
                icon={<CheckCircle2 className="h-8 w-8" />}
                title={t("surveyPublic.responded.title")}
                description={t("surveyPublic.responded.description")}
              />
            ) : state.status === "closed" ? (
              <SurveyMessageCard
                icon={<Lock className="h-8 w-8" />}
                title={t("surveyPublic.closed.title")}
                description={t("surveyPublic.closed.description")}
              />
            ) : state.status === "not_open" ? (
              <SurveyMessageCard
                icon={<Clock className="h-8 w-8" />}
                title={t("surveyPublic.notOpen.title")}
                description={
                  state.opensAt
                    ? t("surveyPublic.notOpen.description", {
                        date: formatSurveyDate(state.opensAt, lang),
                      })
                    : t("surveyPublic.notOpen.descriptionNoDate")
                }
              />
            ) : state.status === "rate_limited" ? (
              <SurveyMessageCard
                icon={<Clock className="h-8 w-8" />}
                title={t("surveyPublic.rateLimited.title")}
                description={t("surveyPublic.rateLimited.description")}
              >
                {retryButton}
              </SurveyMessageCard>
            ) : state.status === "error" ? (
              <SurveyMessageCard
                title={t("surveyPublic.error.title")}
                description={t("surveyPublic.error.description")}
              >
                {retryButton}
              </SurveyMessageCard>
            ) : (
              <SurveyMessageCard
                title={t("surveyPublic.invalid.title")}
                description={t("surveyPublic.invalid.description")}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

function OpenSurveyView({
  survey,
  lang,
  onSubmit,
}: {
  survey: OpenSurvey;
  lang: string;
  onSubmit: (answers: SurveyAnswers) => ReturnType<Parameters<typeof SurveyForm>[0]["onSubmit"]>;
}) {
  const { t } = useT();
  const closes = survey.campaign.closesAt;
  return (
    <div className="space-y-6">
      <header className="flex flex-col items-center gap-3 text-center">
        {survey.org.logoUrl ? (
          <img
            src={survey.org.logoUrl}
            alt=""
            className="h-14 max-w-[200px] object-contain"
            referrerPolicy="no-referrer"
          />
        ) : (
          <HumaLogo />
        )}
        {survey.org.displayName && (
          <p className="text-sm font-semibold text-muted-foreground">{survey.org.displayName}</p>
        )}
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">{survey.campaign.name}</h1>
        {closes && (
          <p className="text-sm text-muted-foreground" suppressHydrationWarning>
            {t("surveyPublic.form.closesAt", { date: formatSurveyDate(closes, lang) })}
          </p>
        )}
      </header>
      <AnonymityNotice
        minGroup={survey.campaign.minGroup}
        identityMode={survey.campaign.identityMode}
        identityFields={survey.campaign.identityFields}
        company={survey.org.displayName}
      />
      <SurveyForm
        questions={survey.questions}
        onSubmit={onSubmit}
        textWarning={
          survey.campaign.identityMode === "identified"
            ? t("surveyPublic.form.textWarningIdentified")
            : undefined
        }
      />
    </div>
  );
}

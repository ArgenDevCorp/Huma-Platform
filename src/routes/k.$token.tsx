import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { Clock, Download, ExternalLink, FileText } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HumaLogo } from "@/components/huma-logo";
import { SurveyMessageCard } from "@/components/survey-public/message-card";
import { buddyKitFileFn, resolveBuddyKitFn } from "@/lib/buddy-kit-public.functions";
import { KIT_TOKEN } from "@/lib/buddy/schemas";
import type { ResolvedBuddyKit } from "@/lib/buddy/types";
import { translate, useT } from "@/lib/i18n";

type LoaderResult = ResolvedBuddyKit | { status: "error" };
type OpenKit = Extract<ResolvedBuddyKit, { status: "ok" }>;

export const Route = createFileRoute("/k/$token")({
  // Public route (B13 decision 9): no session, the derived token is the credential and is
  // checked server-side by a rate-limited RPC. The page only learns the company name and logo
  // and the kit: nothing about the new hire or the buddy. Malformed tokens are answered
  // `invalid` without a server round trip.
  loader: async ({ params }): Promise<LoaderResult> => {
    if (!KIT_TOKEN.test(params.token)) return { status: "invalid" };
    try {
      return await resolveBuddyKitFn({ data: { token: params.token } });
    } catch {
      return { status: "error" };
    }
  },
  component: BuddyKitPage,
  head: () => ({
    meta: [
      { title: translate("onboarding.buddyKitPage.metaTitle") },
      { name: "description", content: translate("onboarding.buddyKitPage.metaDescription") },
      // The URL carries the link token (security-headers.ts also sends no-referrer for /k/*).
      { name: "referrer", content: "no-referrer" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function BuddyKitPage() {
  const { t } = useT();
  const state = Route.useLoaderData();
  return (
    <div className="min-h-screen bg-muted/30 px-4 py-8 sm:py-10">
      <main className="mx-auto max-w-2xl">
        {state.status === "ok" ? (
          <KitView kit={state} />
        ) : (
          <>
            <div className="mb-8 flex justify-center">
              <HumaLogo />
            </div>
            {state.status === "rate_limited" ? (
              <SurveyMessageCard
                icon={<Clock className="h-8 w-8" />}
                title={t("onboarding.buddyKitPage.rateLimitedTitle")}
                description={t("onboarding.buddyKitPage.rateLimitedDescription")}
              />
            ) : state.status === "error" ? (
              <SurveyMessageCard
                title={t("onboarding.buddyKitPage.errorTitle")}
                description={t("onboarding.buddyKitPage.errorDescription")}
              />
            ) : (
              <SurveyMessageCard
                title={t("onboarding.buddyKitPage.invalidTitle")}
                description={t("onboarding.buddyKitPage.invalidDescription")}
              />
            )}
          </>
        )}
      </main>
    </div>
  );
}

function KitView({ kit }: { kit: OpenKit }) {
  const { t, lang } = useT();
  const { token } = Route.useParams();
  const [busy, setBusy] = useState<string | null>(null);
  const expires = kit.expiresAt
    ? new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", { dateStyle: "long" }).format(
        new Date(kit.expiresAt),
      )
    : null;
  const empty = !kit.kit.body && kit.kit.links.length === 0 && kit.files.length === 0;

  const download = async (fileId: string) => {
    setBusy(fileId);
    try {
      const r = await buddyKitFileFn({ data: { token, fileId } });
      if (r.status !== "ok") throw new Error(r.status);
      // 60-second signed URL on the storage origin, served as an attachment.
      window.location.assign(r.url);
    } catch {
      toast.error(t("onboarding.buddyKitPage.downloadError"));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-6">
      <header className="flex flex-col items-center gap-3 text-center">
        {kit.org.logoUrl ? (
          <img
            src={kit.org.logoUrl}
            alt=""
            className="h-14 max-w-[200px] object-contain"
            referrerPolicy="no-referrer"
          />
        ) : (
          <HumaLogo />
        )}
        {kit.org.displayName && (
          <p className="text-sm font-semibold text-muted-foreground">{kit.org.displayName}</p>
        )}
        <h1 className="text-2xl font-black tracking-tight sm:text-3xl">
          {kit.kit.title || t("onboarding.buddyKitPage.heading")}
        </h1>
      </header>

      <Card className="space-y-6 p-6">
        {empty && (
          <p className="text-sm text-muted-foreground">{t("onboarding.buddyKitPage.empty")}</p>
        )}
        {kit.kit.body && <p className="whitespace-pre-line text-sm">{kit.kit.body}</p>}

        {kit.kit.links.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">{t("onboarding.buddyKitPage.links")}</h2>
            <ul className="space-y-1">
              {kit.kit.links.map((l, i) => (
                <li key={i}>
                  <a
                    href={l.url}
                    target="_blank"
                    rel="noopener noreferrer nofollow"
                    className="inline-flex items-center gap-1.5 text-sm text-primary underline-offset-4 hover:underline"
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    {l.label}
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        {kit.files.length > 0 && (
          <section className="space-y-2">
            <h2 className="text-sm font-semibold">{t("onboarding.buddyKitPage.files")}</h2>
            <ul className="space-y-1">
              {kit.files.map((f) => (
                <li
                  key={f.id}
                  className="flex items-center justify-between gap-2 rounded-md border border-border px-3 py-2 text-sm"
                >
                  <span className="flex min-w-0 items-center gap-2">
                    <FileText className="h-4 w-4 shrink-0 text-muted-foreground" />
                    <span className="truncate">{f.name}</span>
                    <span className="shrink-0 text-xs text-muted-foreground">
                      {formatSize(f.sizeBytes)}
                    </span>
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    disabled={busy !== null}
                    onClick={() => void download(f.id)}
                  >
                    <Download />
                    {busy === f.id
                      ? t("onboarding.buddyKitPage.downloading")
                      : t("onboarding.buddyKitPage.download")}
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </Card>

      {expires && (
        <p className="text-center text-xs text-muted-foreground" suppressHydrationWarning>
          {t("onboarding.buddyKitPage.expires", { date: expires })}
        </p>
      )}
    </div>
  );
}

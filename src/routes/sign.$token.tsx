import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useState, type ReactNode } from "react";
import { CheckCircle2, Clock, FileSignature, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HumaLogo } from "@/components/huma-logo";
import { SurveyMessageCard as MessageCard } from "@/components/survey-public/message-card";
import { SigningFlow, type FlowOutcome } from "@/components/signature-public/signing-flow";
import { downloadSignatureEvidenceFn, resolveSignatureFn } from "@/lib/signature-public.functions";
import { SIGNATURE_TOKEN } from "@/lib/signatures/schemas";
import { shortSha, withoutTrailingPeriod } from "@/lib/signatures/status";
import type { ResolvedSignature } from "@/lib/signatures/types";
import { translate, useT } from "@/lib/i18n";

type LoaderResult = ResolvedSignature | { status: "error" };

export const Route = createFileRoute("/sign/$token")({
  // Public route (docs/B6-DESIGN.md §8): no session, the derived token is the credential and
  // is checked server-side by a rate-limited RPC. Only the first name and a masked address
  // reach the page. Malformed tokens are answered `invalid` without a server round trip.
  loader: async ({ params }): Promise<LoaderResult> => {
    if (!SIGNATURE_TOKEN.test(params.token)) return { status: "invalid" };
    try {
      return await resolveSignatureFn({ data: { token: params.token } });
    } catch {
      return { status: "error" };
    }
  },
  component: SignPage,
  head: () => ({
    meta: [
      { title: translate("signaturePublic.meta.title") },
      { name: "description", content: translate("signaturePublic.meta.description") },
      // The URL carries the link token (Referrer-Policy is also sent by security-headers.ts).
      { name: "referrer", content: "no-referrer" },
      { name: "robots", content: "noindex, nofollow" },
    ],
  }),
});

function formatDateTime(iso: string | null, lang: string, timeZone: string): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(lang === "en" ? "en-US" : "es-AR", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone,
    }).format(d);
  } catch {
    return d.toISOString();
  }
}

function SignPage() {
  const { t, lang } = useT();
  const router = useRouter();
  const { token } = Route.useParams();
  const resolved = Route.useLoaderData();
  const [outcome, setOutcome] = useState<FlowOutcome | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  const retry = async () => {
    setBusy(true);
    try {
      setOutcome(null);
      await router.invalidate();
    } finally {
      setBusy(false);
    }
  };

  const downloadEvidence = async () => {
    setBusy(true);
    setNotice(null);
    try {
      const r = await downloadSignatureEvidenceFn({ data: { token } });
      if (r.status === "ok") window.open(r.url, "_blank", "noopener,noreferrer");
      else setNotice(t("signaturePublic.done.evidencePending"));
    } catch {
      setNotice(t("signaturePublic.states.error"));
    } finally {
      setBusy(false);
    }
  };

  const status = outcome?.status ?? resolved.status;
  const open = "org" in resolved ? resolved : null;
  const tz = open?.org.timezone ?? "America/Argentina/Buenos_Aires";
  const retryButton = (
    <Button className="mt-6" variant="outline" onClick={retry} disabled={busy}>
      {t("signaturePublic.states.retry")}
    </Button>
  );

  let body: ReactNode;
  if (status === "pending" && open) {
    body = <SigningFlow token={token} signature={open} onOutcome={setOutcome} />;
  } else if (status === "signed" && open) {
    const signedAt = outcome?.status === "signed" ? outcome.signedAt : open.signedAt;
    body = (
      <MessageCard
        icon={<CheckCircle2 className="h-8 w-8" />}
        title={t("signaturePublic.done.title")}
        description={t("signaturePublic.done.signedAt", {
          date: withoutTrailingPeriod(formatDateTime(signedAt, lang, tz)),
        })}
      >
        <p className="mt-2 font-mono text-xs text-muted-foreground">
          {t("signaturePublic.done.sha", { sha: shortSha(open.document.sha256) })}
        </p>
        <p className="mt-2 text-sm text-muted-foreground">{t("signaturePublic.done.receipt")}</p>
        <Button className="mt-6" onClick={downloadEvidence} disabled={busy}>
          {t("signaturePublic.done.downloadEvidence")}
        </Button>
        {notice && <p className="mt-3 text-sm text-muted-foreground">{notice}</p>}
      </MessageCard>
    );
  } else if (status === "declined") {
    body = (
      <MessageCard
        icon={<XCircle className="h-8 w-8" />}
        title={t("signaturePublic.states.declinedTitle")}
        description={t("signaturePublic.states.declined")}
      />
    );
  } else if (status === "signed_offline") {
    body = (
      <MessageCard
        icon={<FileSignature className="h-8 w-8" />}
        title={t("signaturePublic.states.signedOfflineTitle")}
        description={t("signaturePublic.states.signedOffline")}
      />
    );
  } else if (status === "document_changed") {
    body = (
      <MessageCard
        title={t("signaturePublic.states.documentChangedTitle")}
        description={t("signaturePublic.states.documentChanged")}
      />
    );
  } else if (status === "rate_limited") {
    body = (
      <MessageCard
        icon={<Clock className="h-8 w-8" />}
        title={t("signaturePublic.states.rateLimitedTitle")}
        description={t("signaturePublic.states.rateLimited")}
      >
        {retryButton}
      </MessageCard>
    );
  } else if (status === "error") {
    body = (
      <MessageCard
        title={t("signaturePublic.states.errorTitle")}
        description={t("signaturePublic.states.error")}
      >
        {retryButton}
      </MessageCard>
    );
  } else {
    body = (
      <MessageCard
        title={t("signaturePublic.states.invalidTitle")}
        description={t("signaturePublic.states.invalid")}
      />
    );
  }

  return (
    <div className="min-h-screen bg-muted/30 px-4 py-8 sm:py-10">
      <main className="mx-auto max-w-2xl space-y-6">
        <header className="flex flex-col items-center gap-3 text-center">
          {open?.org.logoUrl ? (
            <img
              src={open.org.logoUrl}
              alt=""
              className="h-14 max-w-[200px] object-contain"
              referrerPolicy="no-referrer"
            />
          ) : (
            <HumaLogo />
          )}
          {open && (
            <>
              {open.org.displayName && (
                <p className="text-sm font-semibold text-muted-foreground">
                  {open.org.displayName}
                </p>
              )}
              <h1 className="text-2xl font-black tracking-tight">
                {t("signaturePublic.header.title")}
              </h1>
              <p className="text-sm text-muted-foreground">
                {open.signer.firstName
                  ? t("signaturePublic.header.hello", { name: open.signer.firstName })
                  : t("signaturePublic.header.helloNoName")}
                {" · "}
                {t("signaturePublic.header.sentTo", { email: open.signer.emailMasked })}
              </p>
            </>
          )}
        </header>
        {body}
      </main>
    </div>
  );
}

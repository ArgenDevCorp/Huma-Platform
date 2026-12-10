import { CareersShell } from "@/components/recruiting/careers/careers-layout";
import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  PublicApplyConfirmation,
  type ConfirmationPosting,
} from "@/components/recruiting/careers/apply/public-apply-confirmation";
import { useT } from "@/lib/i18n";
import {
  confirmPublicApplicationFn,
  inspectPublicApplicationFn,
  resendPublicApplicationFn,
} from "@/lib/recruiting-public-apply.functions";
import { confirmationState } from "@/lib/recruiting/public-apply-view";
import { clearCompanyDrafts, draftStorage } from "@/lib/recruiting/apply-draft";
import { EMPTY_BRANDING } from "@/lib/recruiting/portal-branding";

async function inspect(token: string) {
  // Same base64url shape as the P04 server-function boundary.
  if (!/^[A-Za-z0-9_-]{43}$/.test(token)) return { kind: "link_unavailable" } as const;
  try {
    return confirmationState(await inspectPublicApplicationFn({ data: { token } }), "view");
  } catch {
    return { kind: "failed", retry: "view" } as const;
  }
}

export const Route = createFileRoute("/careers/confirm/$token")({
  loader: ({ params }) => inspect(params.token),
  staleTime: 0,
  gcTime: 0,
  headers: () => ({ "Cache-Control": "private, no-store", "Referrer-Policy": "no-referrer" }),
  head: () => ({
    meta: [
      { title: "Confirmar postulación · HUMA" },
      { name: "robots", content: "noindex, nofollow" },
      { name: "referrer", content: "no-referrer" },
    ],
  }),
  component: ConfirmRoute,
});

function postingOf(state: ConfirmationPosting): ConfirmationPosting | undefined {
  const { company, jobTitle, orgSlug, logoUrl, accent, responseDays, contactEmail } = state;
  return company || jobTitle
    ? { company, jobTitle, orgSlug, logoUrl, accent, responseDays, contactEmail }
    : undefined;
}

function ConfirmRoute() {
  const { token } = Route.useParams();
  return <ConfirmPage key={token} token={token} />;
}

function ConfirmPage({ token }: { token: string }) {
  const initial = Route.useLoaderData();
  const [state, setState] = useState(initial);
  // Vacancy and company of the live link: kept while confirming and after (P0.9).
  // Initialized from the loader for both live states so the server render already has the header.
  const [posting, setPosting] = useState<ConfirmationPosting | undefined>(() =>
    initial.kind === "ready" || initial.kind === "confirmed" ? postingOf(initial) : undefined,
  );
  useEffect(() => {
    if (state.kind === "ready" || state.kind === "confirmed") {
      const next = postingOf(state);
      if (next) setPosting(next);
    }
    // P1.11: once confirmed, no draft of this company stays in this tab.
    if (state.kind === "confirmed" && state.orgSlug) {
      const storage = draftStorage();
      if (storage) clearCompanyDrafts(storage, state.orgSlug);
    }
  }, [state]);
  const [resendCooldown, setResendCooldown] = useState<{
    deadline?: number;
    retryAfterSeconds?: number;
  }>();
  const { lang } = useT();

  const deadline = resendCooldown?.deadline;
  useEffect(() => {
    if (deadline === undefined || state.kind !== "ready") return;
    const timer = window.setInterval(() => {
      const remaining = Math.ceil((deadline - Date.now()) / 1000);
      if (remaining <= 0) {
        setResendCooldown(undefined);
      } else {
        setResendCooldown({ deadline, retryAfterSeconds: remaining });
      }
    }, 1000);
    return () => window.clearInterval(timer);
  }, [deadline, state.kind]);

  async function confirm() {
    setState({ kind: "confirming" });
    try {
      const response = await confirmPublicApplicationFn({ data: { token } });
      setState(confirmationState(response, "confirm"));
    } catch {
      setState({ kind: "failed", retry: "confirm" });
    }
  }

  async function resend() {
    if (state.kind !== "ready" || (deadline !== undefined && deadline > Date.now())) return;
    setResendCooldown(undefined);
    const response = await resendPublicApplicationFn({ data: { token } });
    switch (response.status) {
      case "check_email":
        setState({ kind: "check_email", reemitted: true });
        return;
      case "rate_limited": {
        const seconds = response.retryAfterSeconds;
        if (typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0) {
          setResendCooldown({
            deadline: Date.now() + seconds * 1000,
            retryAfterSeconds: Math.ceil(seconds),
          });
        } else {
          setResendCooldown({});
        }
        return;
      }
      case "job_closed":
      case "link_unavailable":
        setState({ kind: response.status });
        return;
      case "unavailable":
        throw new Error("unavailable");
    }
  }

  const portalHref = posting?.orgSlug ? `/careers/${posting.orgSlug}` : undefined;
  return (
    <CareersShell
      company={posting?.company}
      logoUrl={posting?.logoUrl}
      orgSlug={posting?.orgSlug}
      branding={posting?.accent ? { ...EMPTY_BRANDING, accent: posting.accent } : undefined}
    >
      <PublicApplyConfirmation
        locale={lang}
        state={state}
        posting={posting}
        portalHref={portalHref}
        onConfirm={confirm}
        onResend={state.kind === "ready" ? resend : undefined}
        resendCooldown={resendCooldown}
        onRetryView={async () => setState(await inspect(token))}
      />
    </CareersShell>
  );
}

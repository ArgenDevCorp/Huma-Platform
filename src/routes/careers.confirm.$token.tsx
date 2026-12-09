import { createFileRoute } from "@tanstack/react-router";
import { useState } from "react";
import { PublicApplyConfirmation } from "@/components/recruiting/careers/apply/public-apply-confirmation";
import { useT } from "@/lib/i18n";
import {
  confirmPublicApplicationFn,
  inspectPublicApplicationFn,
} from "@/lib/recruiting-public-apply.functions";
import { confirmationState } from "@/lib/recruiting/public-apply-view";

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

function ConfirmRoute() {
  const { token } = Route.useParams();
  return <ConfirmPage key={token} token={token} />;
}

function ConfirmPage({ token }: { token: string }) {
  const initial = Route.useLoaderData();
  const [state, setState] = useState(initial);
  const { lang } = useT();

  async function confirm() {
    setState({ kind: "confirming" });
    try {
      const response = await confirmPublicApplicationFn({ data: { token } });
      setState(confirmationState(response, "confirm"));
    } catch {
      setState({ kind: "failed", retry: "confirm" });
    }
  }

  return (
    <PublicApplyConfirmation
      locale={lang}
      state={state}
      onConfirm={confirm}
      onRetryView={async () => setState(await inspect(token))}
    />
  );
}

import { useState } from "react";
import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { humaHead } from "@/lib/page-head";
import { translate, useT } from "@/lib/i18n";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { MfaEnrollForm } from "@/components/mfa-setup";
import { PasskeysSection } from "@/components/account/passkeys-section";
import { SessionsSection } from "@/components/account/sessions-section";
import { IdentitiesSection } from "@/components/account/identities-section";
import { getMfaStatusFn, mfaUnenrollFn, setMfaEnforcementFn } from "@/lib/auth.functions";

export const Route = createFileRoute("/dashboard/account")({
  head: () =>
    humaHead(translate("auth.account.metaTitle"), translate("auth.account.metaDescription")),
  // B21 decision 21 bis: `?notice=credentials_reset` after an identity link.
  validateSearch: (search: Record<string, unknown>): { notice?: string } => ({
    notice: search.notice === "credentials_reset" ? "credentials_reset" : undefined,
  }),
  component: Account,
});

/** "Mi cuenta" (B10 A4): sign-in data and TOTP. B8 adds the ICS feed here. */
function Account() {
  const { t, lang } = useT();
  const { session } = useRouteContext({ from: "/dashboard" });
  const { notice } = Route.useSearch();
  const queryClient = useQueryClient();
  const statusKey = ["auth", "mfa-status", session.user.id, session.activeOrganizationId];
  const { data: status, refetch } = useQuery({
    queryKey: statusKey,
    queryFn: () => getMfaStatusFn(),
  });
  const [enrolling, setEnrolling] = useState(false);
  const [busy, setBusy] = useState(false);

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  const signedIn = status?.signedIn ? status : null;
  const hasFactor = !!signedIn?.factorId;
  const isOwner = signedIn?.role === "owner";

  const refresh = async () => {
    await queryClient.invalidateQueries({ queryKey: statusKey });
    await refetch();
  };

  const disable = async () => {
    if (!signedIn?.factorId || !window.confirm(t("auth.account.disableConfirm"))) return;
    setBusy(true);
    try {
      const result = await mfaUnenrollFn({ data: { factorId: signedIn.factorId } });
      if (!result.ok) toast.error(t(`auth.mfa.errors.${result.error}`));
      else toast.success(t("auth.account.disabled"));
      await refresh();
    } catch {
      toast.error(t("auth.mfa.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  const setEnforcement = async (enabled: boolean) => {
    if (!session.activeOrganizationId) return;
    if (enabled && !window.confirm(t("auth.account.enforcementConfirm"))) return;
    setBusy(true);
    try {
      const result = await setMfaEnforcementFn({
        data: { organizationId: session.activeOrganizationId, enabled },
      });
      if (!result.ok) toast.error(t(`auth.mfa.errors.${result.error}`));
      else toast.success(t("auth.account.enforcementSaved"));
      await refresh();
    } catch {
      toast.error(t("auth.mfa.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-2xl space-y-8">
      <div>
        <h1 className="text-3xl font-black uppercase tracking-tight">{t("auth.account.title")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t("auth.account.subtitle")}</p>
      </div>

      <section className="space-y-1 rounded-lg border p-5">
        <p className="text-xs uppercase text-muted-foreground">{t("auth.account.emailLabel")}</p>
        <p className="text-sm font-medium">{session.user.email}</p>
      </section>

      <section className="space-y-4 rounded-lg border p-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-bold">{t("auth.account.mfaTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">{t("auth.account.mfaDescription")}</p>
          </div>
          {signedIn ? (
            <Badge variant={hasFactor ? "default" : "secondary"}>
              {hasFactor ? t("auth.account.mfaOn") : t("auth.account.mfaOff")}
            </Badge>
          ) : null}
        </div>
        {!status ? (
          <p className="text-sm text-muted-foreground" aria-busy="true">
            …
          </p>
        ) : null}
        {signedIn?.required && signedIn.enforcedAt ? (
          <p className="text-sm text-muted-foreground">
            {signedIn.inForce
              ? t("auth.account.mfaRequiredNote")
              : t("auth.account.mfaGraceNote", { date: formatDate(signedIn.enforcedAt) })}
          </p>
        ) : null}
        {signedIn && !hasFactor ? (
          enrolling ? (
            <div className="space-y-3">
              <MfaEnrollForm
                autoStart
                onVerified={async () => {
                  toast.success(t("auth.mfa.enrolled"));
                  setEnrolling(false);
                  await refresh();
                }}
              />
              <Button type="button" variant="ghost" onClick={() => setEnrolling(false)}>
                {t("auth.account.cancel")}
              </Button>
            </div>
          ) : (
            <Button type="button" onClick={() => setEnrolling(true)}>
              {t("auth.account.enable")}
            </Button>
          )
        ) : null}
        {signedIn && hasFactor && !signedIn.required ? (
          <Button type="button" variant="outline" onClick={disable} disabled={busy}>
            {t("auth.account.disable")}
          </Button>
        ) : null}
      </section>

      <PasskeysSection userId={session.user.id} />

      <IdentitiesSection userId={session.user.id} notice={notice} />

      <SessionsSection userId={session.user.id} />

      {isOwner && signedIn ? (
        <section className="space-y-4 rounded-lg border p-5">
          <div>
            <h2 className="text-lg font-bold">{t("auth.account.enforcementTitle")}</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              {t("auth.account.enforcementDescription")}
            </p>
          </div>
          <p className="text-sm">
            {signedIn.enforcedAt
              ? t("auth.account.enforcementOn", { date: formatDate(signedIn.enforcedAt) })
              : t("auth.account.enforcementOff")}
          </p>
          {signedIn.aal !== "aal2" ? (
            <p className="text-sm text-muted-foreground">{t("auth.account.enforcementNeedsMfa")}</p>
          ) : signedIn.enforcedAt ? (
            <Button
              type="button"
              variant="outline"
              onClick={() => setEnforcement(false)}
              disabled={busy}
            >
              {t("auth.account.enforcementDisable")}
            </Button>
          ) : (
            <Button type="button" onClick={() => setEnforcement(true)} disabled={busy}>
              {t("auth.account.enforcementEnable")}
            </Button>
          )}
        </section>
      ) : null}
    </div>
  );
}

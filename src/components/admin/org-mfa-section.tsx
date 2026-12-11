/**
 * Administración → Seguridad de la organización (PL-08): the company-wide two-step verification
 * requirement, next to SSO. It used to sit on the personal "Mi cuenta" page. Owners and admins
 * see it; only the owner changes it (`set_mfa_enforcement` checks owner and aal2 again).
 */
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { getMfaStatusFn, setMfaEnforcementFn } from "@/lib/auth.functions";

export function OrgMfaSection(props: { organizationId: string; userId: string; isOwner: boolean }) {
  const { t, lang } = useT();
  const queryClient = useQueryClient();
  // Same key as "Mi cuenta", so a change here also refreshes the personal notes there.
  const statusKey = ["auth", "mfa-status", props.userId, props.organizationId];
  const statusQuery = useQuery({ queryKey: statusKey, queryFn: () => getMfaStatusFn() });
  const status = statusQuery.data;
  const [busy, setBusy] = useState(false);
  const signedIn = status?.signedIn ? status : null;

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  const setEnforcement = async (enabled: boolean) => {
    if (enabled && !window.confirm(t("auth.account.enforcementConfirm"))) return;
    setBusy(true);
    try {
      const result = await setMfaEnforcementFn({
        data: { organizationId: props.organizationId, enabled },
      });
      if (!result.ok) toast.error(t(`auth.mfa.errors.${result.error}`));
      else toast.success(t("auth.account.enforcementSaved"));
      await queryClient.invalidateQueries({ queryKey: ["auth", "mfa-status"] });
    } catch {
      toast.error(t("auth.mfa.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="space-y-4 p-6">
      <div>
        <h3 className="text-lg font-bold uppercase tracking-tight">
          {t("auth.account.enforcementTitle")}
        </h3>
        <p className="text-sm text-muted-foreground">{t("auth.account.enforcementDescription")}</p>
        {!props.isOwner && (
          <p className="mt-1 text-xs text-muted-foreground">{t("admin.orgSecurity.ownerOnly")}</p>
        )}
      </div>
      {statusQuery.isError && !status ? (
        <div role="alert" className="space-y-2 text-sm">
          <p className="text-destructive">{t("admin.orgSecurity.loadError")}</p>
          <Button type="button" size="sm" variant="outline" onClick={() => statusQuery.refetch()}>
            {t("settings.retry")}
          </Button>
        </div>
      ) : !signedIn ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          …
        </p>
      ) : (
        <>
          <p className="text-sm">
            {signedIn.enforcedAt
              ? t("auth.account.enforcementOn", { date: formatDate(signedIn.enforcedAt) })
              : t("auth.account.enforcementOff")}
          </p>
          {props.isOwner &&
            (signedIn.aal !== "aal2" ? (
              <p className="text-sm text-muted-foreground">
                {t("auth.account.enforcementNeedsMfa")}{" "}
                <Link
                  to="/dashboard/account"
                  hash="mfa"
                  className="font-medium text-primary underline-offset-4 hover:underline"
                >
                  {t("admin.orgSecurity.enableOwnMfa")}
                </Link>
              </p>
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
            ))}
        </>
      )}
    </Card>
  );
}

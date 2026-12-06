import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { getLoginMethodsFn } from "@/lib/auth.functions";
import { useT } from "@/lib/i18n";
import { listMyIdentitiesFn, sendOwnPasswordSetupFn } from "@/lib/oauth.functions";

/**
 * "Mi cuenta" → linked sign-in methods (B21 T7, read-only in v1), plus the notice of decision
 * 21 bis (`?notice=credentials_reset`) with "Crear contraseña". Hidden when the environment
 * enables neither Google nor Microsoft and there is no notice.
 */
export function IdentitiesSection({ userId, notice }: { userId: string; notice?: string }) {
  const { t, lang } = useT();
  const [enabled, setEnabled] = useState(false);
  const [busy, setBusy] = useState(false);
  const showNotice = notice === "credentials_reset";

  useEffect(() => {
    getLoginMethodsFn()
      .then((r) => setEnabled(r.methods.includes("google") || r.methods.includes("microsoft")))
      .catch(() => {});
  }, []);

  const { data: identities } = useQuery({
    queryKey: ["auth", "identities", userId],
    queryFn: () => listMyIdentitiesFn(),
    enabled: enabled || showNotice,
  });

  if (!enabled && !showNotice) return null;

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  const createPassword = async () => {
    setBusy(true);
    try {
      const result = await sendOwnPasswordSetupFn();
      if (!result.ok) toast.error(t(`sso.errors.${result.error}`));
      else toast.success(t("sso.identities.createPasswordSent"));
    } catch {
      toast.error(t("sso.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="space-y-4 rounded-lg border p-5">
      <div>
        <h2 className="text-lg font-bold">{t("sso.identities.sectionTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {t("sso.identities.sectionDescription")}
        </p>
      </div>
      {showNotice ? (
        <div className="space-y-2 rounded-md bg-muted p-3" role="status">
          <p className="text-sm font-medium">{t("sso.identities.noticeTitle")}</p>
          <p className="text-sm text-muted-foreground">{t("sso.identities.noticeBody")}</p>
          <Button type="button" size="sm" onClick={createPassword} disabled={busy}>
            {t("sso.identities.createPassword")}
          </Button>
        </div>
      ) : null}
      {identities && identities.length > 0 ? (
        <ul className="divide-y rounded-md border">
          {identities.map((i, index) => (
            <li key={`${i.provider}-${index}`} className="p-3">
              <p className="text-sm font-medium">{t(`sso.identities.${i.provider}`)}</p>
              <p className="text-xs text-muted-foreground">
                {i.createdAt
                  ? t("sso.identities.linkedAt", { date: formatDate(i.createdAt) })
                  : null}
                {i.lastSignInAt
                  ? ` · ${t("sso.identities.lastUsed", { date: formatDate(i.lastSignInAt) })}`
                  : null}
              </p>
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}

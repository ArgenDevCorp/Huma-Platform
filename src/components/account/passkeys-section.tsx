import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import { getLoginMethodsFn, logoutFn } from "@/lib/auth.functions";
import {
  deletePasskeyFn,
  listPasskeysFn,
  passkeyRegisterOptionsFn,
  passkeyRegisterVerifyFn,
  renamePasskeyFn,
} from "@/lib/passkeys.functions";
import { createCredential, isCancellation, webauthnSupported } from "@/lib/passkeys/webauthn-json";

/** "Mi cuenta" → Passkeys (B21 T5). Hidden when the environment does not enable passkeys. */
export function PasskeysSection({ userId }: { userId: string }) {
  const { t, lang } = useT();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const [enabled, setEnabled] = useState(false);
  const [supported, setSupported] = useState(true);
  const [busy, setBusy] = useState(false);
  const [reauth, setReauth] = useState(false);
  const key = ["auth", "passkeys", userId];

  useEffect(() => {
    setSupported(webauthnSupported());
    getLoginMethodsFn()
      .then((r) => setEnabled(r.methods.includes("passkey")))
      .catch(() => {});
  }, []);

  const { data: passkeys, isLoading } = useQuery({
    queryKey: key,
    queryFn: () => listPasskeysFn(),
    enabled,
  });

  if (!enabled) return null;

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const add = async () => {
    const name = window.prompt(t("passkeys.namePrompt"), t("passkeys.defaultName"));
    if (name === null) return;
    setBusy(true);
    try {
      const options = await passkeyRegisterOptionsFn();
      if (!options.ok) {
        if (options.error === "reauth_required") setReauth(true);
        else toast.error(t(`passkeys.errors.${options.error}`));
        return;
      }
      let credential: Record<string, unknown>;
      try {
        credential = await createCredential(options.options);
      } catch (error) {
        if (!isCancellation(error)) toast.error(t("passkeys.errors.failed"));
        return;
      }
      const trimmed = name.trim().slice(0, 120);
      const result = await passkeyRegisterVerifyFn({
        data: {
          challengeId: options.challengeId,
          credential,
          friendlyName: trimmed || undefined,
        },
      });
      if (!result.ok) {
        if (result.error === "reauth_required") setReauth(true);
        else toast.error(t(`passkeys.errors.${result.error}`));
        return;
      }
      toast.success(t("passkeys.added"));
      await refresh();
    } catch {
      toast.error(t("passkeys.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  const rename = async (id: string, current: string) => {
    const name = window.prompt(t("passkeys.namePrompt"), current)?.trim();
    if (!name || name === current) return;
    setBusy(true);
    try {
      const result = await renamePasskeyFn({
        data: { passkeyId: id, friendlyName: name.slice(0, 120) },
      });
      if (!result.ok) toast.error(t("passkeys.errors.failed"));
      else toast.success(t("passkeys.renamed"));
      await refresh();
    } catch {
      toast.error(t("passkeys.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string, label: string) => {
    if (!window.confirm(t("passkeys.removeConfirm", { name: label }))) return;
    setBusy(true);
    try {
      const result = await deletePasskeyFn({ data: { passkeyId: id } });
      if (!result.ok) toast.error(t("passkeys.errors.failed"));
      else toast.success(t("passkeys.removed"));
      await refresh();
    } catch {
      toast.error(t("passkeys.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  // Decision 11: sign out and come back through /login (no email in the URL).
  const signInAgain = async () => {
    try {
      await logoutFn();
    } catch {}
    await navigate({ href: "/login?redirect=/dashboard/account", replace: true });
  };

  return (
    <section className="space-y-4 rounded-lg border p-5">
      <div>
        <h2 className="text-lg font-bold">{t("passkeys.sectionTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("passkeys.sectionDescription")}</p>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {t("passkeys.loading")}
        </p>
      ) : passkeys && passkeys.length > 0 ? (
        <ul className="divide-y rounded-md border">
          {passkeys.map((p) => {
            const label = p.friendlyName || t("passkeys.defaultName");
            return (
              <li
                key={p.id}
                className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium">{label}</p>
                  <p className="text-xs text-muted-foreground">
                    {t("passkeys.createdAt", { date: formatDate(p.createdAt) })} ·{" "}
                    {p.lastUsedAt
                      ? t("passkeys.lastUsedAt", { date: formatDate(p.lastUsedAt) })
                      : t("passkeys.neverUsed")}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={busy}
                    onClick={() => rename(p.id, p.friendlyName ?? "")}
                  >
                    {t("passkeys.rename")}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => remove(p.id, label)}
                  >
                    {t("passkeys.remove")}
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t("passkeys.empty")}</p>
      )}
      {reauth ? (
        <div className="space-y-2 rounded-md bg-muted p-3">
          <p className="text-sm">{t("passkeys.reauthTitle")}</p>
          <Button type="button" size="sm" onClick={signInAgain}>
            {t("passkeys.reauthAction")}
          </Button>
        </div>
      ) : null}
      {supported ? (
        <Button type="button" onClick={add} disabled={busy}>
          {busy ? t("passkeys.adding") : t("passkeys.add")}
        </Button>
      ) : (
        <p className="text-sm text-muted-foreground">{t("passkeys.unsupported")}</p>
      )}
    </section>
  );
}

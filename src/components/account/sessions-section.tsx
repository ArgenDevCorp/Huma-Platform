import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { useT } from "@/lib/i18n";
import {
  listMySessionsFn,
  revokeMySessionFn,
  revokeOtherSessionsFn,
} from "@/lib/sessions.functions";
import { describeUserAgent } from "@/lib/sessions/user-agent";

/** "Mi cuenta" → open sessions (B21 T3). Stacked list, no wide table, so it works on phones. */
export function SessionsSection({ userId }: { userId: string }) {
  const { t, lang } = useT();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const key = ["auth", "sessions", userId];
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => listMySessionsFn() });

  const formatDate = (iso: string) =>
    new Date(iso).toLocaleString(lang === "en" ? "en-US" : "es-AR", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  const refresh = () => queryClient.invalidateQueries({ queryKey: key });

  const run = async (action: () => Promise<{ ok: boolean; error?: string }>, done: string) => {
    setBusy(true);
    try {
      const result = await action();
      if (!result.ok) toast.error(t(`sessions.errors.${result.error ?? "failed"}`));
      else toast.success(done);
      await refresh();
    } catch {
      toast.error(t("sessions.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  const revoke = (id: string) => {
    if (!window.confirm(t("sessions.revokeConfirm"))) return;
    void run(() => revokeMySessionFn({ data: { sessionId: id } }), t("sessions.revoked"));
  };
  const revokeOthers = () => {
    if (!window.confirm(t("sessions.revokeOthersConfirm"))) return;
    void run(() => revokeOtherSessionsFn(), t("sessions.revokedOthers"));
  };

  const sessions = data?.ok ? data.sessions : [];

  return (
    <section className="space-y-4 rounded-lg border p-5">
      <div>
        <h2 className="text-lg font-bold">{t("sessions.sectionTitle")}</h2>
        <p className="mt-1 text-sm text-muted-foreground">{t("sessions.sectionDescription")}</p>
      </div>
      {isLoading ? (
        <p className="text-sm text-muted-foreground" aria-busy="true">
          {t("sessions.loading")}
        </p>
      ) : data && !data.ok ? (
        <p className="text-sm text-muted-foreground">
          {data.error === "forbidden" ? t("sessions.needsMfa") : t("sessions.errors.failed")}
        </p>
      ) : (
        <ul className="divide-y rounded-md border">
          {sessions.map((s) => {
            const device = describeUserAgent(s.userAgent);
            const label = device
              ? device.os
                ? t("sessions.deviceOn", { browser: device.browser, os: device.os })
                : device.browser
              : t("sessions.unknownDevice");
            return (
              <li
                key={s.id}
                className="flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0 space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-sm font-medium">
                    <span className="truncate">{label}</span>
                    {s.current ? <Badge variant="secondary">{t("sessions.current")}</Badge> : null}
                  </div>
                  <p className="text-xs text-muted-foreground">
                    {t("sessions.lastUsed", { date: formatDate(s.lastUsedAt) })} ·{" "}
                    {t("sessions.started", { date: formatDate(s.createdAt) })}
                    {s.ip ? <> · {t("sessions.ip", { ip: s.ip })}</> : null}
                  </p>
                </div>
                {s.current ? null : (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={busy}
                    onClick={() => revoke(s.id)}
                  >
                    {t("sessions.revoke")}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {sessions.length > 1 ? (
        <Button type="button" variant="outline" onClick={revokeOthers} disabled={busy}>
          {t("sessions.revokeOthers")}
        </Button>
      ) : null}
    </section>
  );
}

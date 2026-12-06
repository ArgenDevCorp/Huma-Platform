/**
 * B21 part C (T10): corporate sign-in settings of the active organization. Owners and admins
 * see it; only the owner changes it (the RPCs check owner + aal2 again).
 */
import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SsoButtons } from "@/components/auth/sso-buttons";
import { useT } from "@/lib/i18n";
import {
  disableSsoConnectionFn,
  getSsoReadinessFn,
  getSsoSettingsFn,
  resetSsoIdentityFn,
  resolveEntraTenantFn,
  saveSsoConnectionFn,
  setSsoEnforcementFn,
} from "@/lib/sso.functions";

type Provider = "google" | "microsoft";

export function SsoSection(props: { organizationId: string; isOwner: boolean }) {
  const { t, lang } = useT();
  const queryClient = useQueryClient();
  const settingsKey = ["sso", "settings", props.organizationId];
  const readinessKey = ["sso", "readiness", props.organizationId];
  const settings = useQuery({ queryKey: settingsKey, queryFn: () => getSsoSettingsFn() });
  const readiness = useQuery({ queryKey: readinessKey, queryFn: () => getSsoReadinessFn() });
  const [busy, setBusy] = useState(false);
  const [domains, setDomains] = useState<string | null>(null);
  const [msDomain, setMsDomain] = useState("");
  const [tenant, setTenant] = useState<string | null>(null);
  const [hours, setHours] = useState<string | null>(null);

  // The test sign-in comes back here with `?sso_error=` when it fails.
  useEffect(() => {
    const error = new URLSearchParams(window.location.search).get("sso_error");
    if (error && /^[a-z_]{1,40}$/.test(error)) toast.error(t(`sso.errors.${error}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const data = settings.data?.ok ? settings.data.value : null;
  if (settings.isPending) return null;
  if (!data) return null;

  const conn = (p: Provider) => data.connections.find((c) => c.provider === p) ?? null;
  const google = conn("google");
  const microsoft = conn("microsoft");
  const locked = !!data.requiredAt;
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString(lang === "en" ? "en-US" : "es-AR", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  const run = async (fn: () => Promise<{ ok: boolean; error?: string }>, success: string) => {
    setBusy(true);
    try {
      const result = await fn();
      if (!result.ok) toast.error(t(`sso.policy.errors.${result.error ?? "failed"}`));
      else toast.success(t(success));
      await queryClient.invalidateQueries({ queryKey: ["sso"] });
    } catch {
      toast.error(t("sso.policy.errors.failed"));
    } finally {
      setBusy(false);
    }
  };

  const status = (c: typeof google) => (
    <Badge variant={c?.status === "active" ? "default" : "outline"}>
      {t(`sso.policy.status.${c?.status ?? "none"}`)}
    </Badge>
  );

  const resolve = async () => {
    setBusy(true);
    try {
      const r = await resolveEntraTenantFn({ data: { domain: msDomain } });
      if (r.ok) setTenant(r.tenantId);
      else toast.error(t("sso.policy.microsoftResolveFailed"));
    } catch {
      toast.error(t("sso.policy.microsoftResolveFailed"));
    } finally {
      setBusy(false);
    }
  };

  const canEdit = props.isOwner && !locked;
  const googleValue = domains ?? (google?.googleDomains ?? []).join(", ");
  const tenantValue = tenant ?? microsoft?.microsoftTenantId ?? "";
  const hoursValue = hours ?? String(data.sessionMaxHours);
  const anyPending = data.connections.some((c) => c.status === "pending");

  return (
    <section>
      <Card className="space-y-6 p-6">
        <div>
          <h3 className="text-lg font-bold uppercase tracking-tight">
            {t("sso.policy.sectionTitle")}
          </h3>
          <p className="text-sm text-muted-foreground">{t("sso.policy.sectionDescription")}</p>
          {!props.isOwner && (
            <p className="mt-1 text-xs text-muted-foreground">{t("sso.policy.ownerOnly")}</p>
          )}
        </div>

        <div className="grid gap-4 md:grid-cols-2">
          <div className="space-y-2 rounded-lg border p-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{t("sso.policy.google")}</span>
              {status(google)}
            </div>
            <Label htmlFor="sso-google-domains">{t("sso.policy.googleDomains")}</Label>
            <Input
              id="sso-google-domains"
              value={googleValue}
              placeholder={t("sso.policy.googleDomainsHint")}
              disabled={!canEdit || busy}
              onChange={(e) => setDomains(e.target.value)}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={!canEdit || busy}
                onClick={() =>
                  run(
                    () =>
                      saveSsoConnectionFn({
                        data: {
                          provider: "google",
                          googleDomains: googleValue
                            .split(",")
                            .map((d) => d.trim())
                            .filter(Boolean),
                          microsoftTenantId: null,
                        },
                      }),
                    "sso.policy.saved",
                  )
                }
              >
                {t("sso.policy.save")}
              </Button>
              {google && google.status !== "disabled" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!props.isOwner || busy}
                  onClick={() =>
                    run(
                      () => disableSsoConnectionFn({ data: { provider: "google" } }),
                      "sso.policy.disabled",
                    )
                  }
                >
                  {t("sso.policy.disable")}
                </Button>
              )}
            </div>
          </div>

          <div className="space-y-2 rounded-lg border p-4">
            <div className="flex items-center justify-between">
              <span className="font-semibold">{t("sso.policy.microsoft")}</span>
              {status(microsoft)}
            </div>
            <Label htmlFor="sso-ms-domain">{t("sso.policy.microsoftDomain")}</Label>
            <div className="flex gap-2">
              <Input
                id="sso-ms-domain"
                value={msDomain}
                disabled={!canEdit || busy}
                onChange={(e) => setMsDomain(e.target.value)}
              />
              <Button
                size="sm"
                variant="outline"
                disabled={!canEdit || busy || !msDomain}
                onClick={resolve}
              >
                {t("sso.policy.microsoftResolve")}
              </Button>
            </div>
            <Label htmlFor="sso-ms-tenant">{t("sso.policy.microsoftTenant")}</Label>
            <Input
              id="sso-ms-tenant"
              value={tenantValue}
              disabled={!canEdit || busy}
              onChange={(e) => setTenant(e.target.value.trim())}
            />
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                disabled={!canEdit || busy || !tenantValue}
                onClick={() =>
                  run(
                    () =>
                      saveSsoConnectionFn({
                        data: {
                          provider: "microsoft",
                          googleDomains: [],
                          microsoftTenantId: tenantValue,
                        },
                      }),
                    "sso.policy.saved",
                  )
                }
              >
                {t("sso.policy.save")}
              </Button>
              {microsoft && microsoft.status !== "disabled" && (
                <Button
                  size="sm"
                  variant="outline"
                  disabled={!props.isOwner || busy}
                  onClick={() =>
                    run(
                      () => disableSsoConnectionFn({ data: { provider: "microsoft" } }),
                      "sso.policy.disabled",
                    )
                  }
                >
                  {t("sso.policy.disable")}
                </Button>
              )}
            </div>
          </div>
        </div>

        {anyPending && (
          <div className="space-y-2">
            <p className="text-sm text-muted-foreground">{t("sso.policy.pendingHint")}</p>
            <SsoButtons
              intent="test"
              only={data.connections.filter((c) => c.status === "pending").map((c) => c.provider)}
            />
          </div>
        )}

        <div className="space-y-3 rounded-lg border p-4">
          <h4 className="font-semibold">{t("sso.policy.enforceTitle")}</h4>
          <p className="text-sm text-muted-foreground">{t("sso.policy.enforceDescription")}</p>
          {data.requiredAt && (
            <p className="text-sm font-medium">
              {t("sso.policy.enforcedFrom", { date: fmt(data.requiredAt) })}
            </p>
          )}
          <div className="flex max-w-xs flex-col gap-1">
            <Label htmlFor="sso-hours">{t("sso.policy.sessionHours")}</Label>
            <Input
              id="sso-hours"
              type="number"
              min={1}
              max={168}
              value={hoursValue}
              disabled={!props.isOwner || busy}
              onChange={(e) => setHours(e.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2">
            {data.requiredAt ? (
              <Button
                variant="outline"
                disabled={!props.isOwner || busy}
                onClick={() =>
                  run(
                    () =>
                      setSsoEnforcementFn({
                        data: { enabled: false, immediate: false, sessionMaxHours: null },
                      }),
                    "sso.policy.enforcementSaved",
                  )
                }
              >
                {t("sso.policy.enforceOff")}
              </Button>
            ) : null}
            {(["grace", "now"] as const).map((mode) => (
              <Button
                key={mode}
                variant={mode === "now" ? "outline" : "default"}
                disabled={!props.isOwner || busy}
                onClick={() =>
                  run(
                    () =>
                      setSsoEnforcementFn({
                        data: {
                          enabled: true,
                          immediate: mode === "now",
                          sessionMaxHours: Number(hoursValue) || null,
                        },
                      }),
                    "sso.policy.enforcementSaved",
                  )
                }
              >
                {t(mode === "now" ? "sso.policy.enforceNow" : "sso.policy.enforceOn")}
              </Button>
            ))}
          </div>
        </div>

        {readiness.data?.ok && readiness.data.value.length > 0 && (
          <div className="overflow-x-auto">
            <h4 className="mb-2 font-semibold">{t("sso.policy.readinessTitle")}</h4>
            <table className="w-full text-sm">
              <thead className="text-left text-xs uppercase text-muted-foreground">
                <tr>
                  <th className="py-1">{t("sso.policy.readinessName")}</th>
                  <th className="py-1">{t("sso.policy.readinessDomain")}</th>
                  <th className="py-1">{t("sso.policy.readinessLinked")}</th>
                  <th className="py-1">{t("sso.policy.readinessLast")}</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {readiness.data.value.map((r) => (
                  <tr key={r.userId} className="border-t">
                    <td className="py-1.5">
                      {[r.firstName, r.lastName].filter(Boolean).join(" ") || r.email}
                    </td>
                    <td>
                      {r.domainMatches === null
                        ? "-"
                        : t(r.domainMatches ? "sso.policy.yes" : "sso.policy.no")}
                    </td>
                    <td>{t(r.linked ? "sso.policy.yes" : "sso.policy.no")}</td>
                    <td>{r.lastVerifiedAt ? fmt(r.lastVerifiedAt) : t("sso.policy.never")}</td>
                    <td className="text-right">
                      {r.linked && props.isOwner && (
                        <Button
                          size="sm"
                          variant="ghost"
                          disabled={busy}
                          onClick={() =>
                            run(
                              () => resetSsoIdentityFn({ data: { userId: r.userId } }),
                              "sso.policy.readinessResetDone",
                            )
                          }
                        >
                          {t("sso.policy.readinessReset")}
                        </Button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </section>
  );
}

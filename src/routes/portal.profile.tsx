import { createFileRoute, useRouteContext } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { PersonAvatar } from "@/components/portal/person-avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { useDirectoryProfile, useSaveDirectoryProfile } from "@/lib/directory/hooks";
import {
  birthdayLabel,
  fullName,
  isValidWhatsapp,
  PROFILE_TOGGLES,
  profileFieldMissing,
  type ProfileToggle,
} from "@/lib/directory/logic";
import type { DirectoryProfile } from "@/lib/directory/types";
import { translate, useT } from "@/lib/i18n";
import { humaHead } from "@/lib/page-head";

export const Route = createFileRoute("/portal/profile")({
  head: () => humaHead(translate("directory.meta.profile"), translate("directory.meta.profile")),
  component: PortalProfilePage,
});

function PortalProfilePage() {
  const { t } = useT();
  const { portalOrgId } = useRouteContext({ from: "/portal" });
  const orgId = portalOrgId ?? "";
  const profile = useDirectoryProfile(orgId);

  if (profile.isPending)
    return <p className="text-sm text-muted-foreground">{t("portal.loading")}</p>;
  if (profile.isError || !profile.data) {
    return (
      <div className="rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-6 text-center">
        <p className="text-sm">{t("directory.errors.load")}</p>
        <button
          type="button"
          className="mt-3 text-sm font-semibold text-primary hover:underline"
          onClick={() => void profile.refetch()}
        >
          {t("directory.errors.retry")}
        </button>
      </div>
    );
  }
  return <ProfileForm orgId={orgId} profile={profile.data} />;
}

function ProfileForm({ orgId, profile }: { orgId: string; profile: DirectoryProfile }) {
  const { t, lang } = useT();
  const save = useSaveDirectoryProfile(orgId);
  const [whatsapp, setWhatsapp] = useState(profile.whatsapp ?? "");
  useEffect(() => setWhatsapp(profile.whatsapp ?? ""), [profile.whatsapp]);
  const trimmed = whatsapp.trim();
  const invalid = trimmed !== "" && !isValidWhatsapp(trimmed);
  const dirty = trimmed !== (profile.whatsapp ?? "");

  const onError = () => toast.error(t("directory.errors.save"));
  const toggle = (key: ProfileToggle["key"], value: boolean) =>
    save.mutate({ [key]: value }, { onError });
  const saveWhatsapp = () =>
    save.mutate(
      { whatsapp: trimmed === "" ? null : trimmed },
      { onSuccess: () => toast.success(t("directory.profile.saved")), onError },
    );

  const e = profile.entry;
  const preview = e
    ? [
        e.position,
        e.department,
        e.managerName ? t("directory.directory.leader", { name: e.managerName }) : null,
        e.office,
        e.modality ? t(`directory.modality.${e.modality}`) : null,
        e.region || e.country
          ? t("directory.directory.place", {
              value: [e.region, e.country].filter(Boolean).join(", "),
            })
          : null,
        e.workEmail,
        e.birthday
          ? t("directory.directory.birthday", { date: birthdayLabel(e.birthday, lang) })
          : null,
        e.nationality ? t("directory.directory.nationality", { value: e.nationality }) : null,
        e.languages?.map((c) => t(`employeeEdit.language.${c}`)).join(", ") ?? null,
        e.whatsapp,
      ].filter((x): x is string => !!x)
    : [];

  return (
    <section className="mx-auto max-w-3xl space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t("directory.profile.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("directory.profile.subtitle")}</p>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-5">
        <h2 className="text-base font-semibold">{t("directory.profile.contact")}</h2>
        <form
          className="flex flex-col gap-2 sm:flex-row sm:items-end"
          onSubmit={(ev) => {
            ev.preventDefault();
            if (!invalid && dirty) saveWhatsapp();
          }}
        >
          <div className="flex-1 space-y-1">
            <Label htmlFor="dir-whatsapp">{t("directory.profile.whatsapp")}</Label>
            <Input
              id="dir-whatsapp"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={whatsapp}
              maxLength={24}
              onChange={(ev) => setWhatsapp(ev.target.value)}
              aria-invalid={invalid}
              aria-describedby="dir-whatsapp-hint"
            />
          </div>
          <Button type="submit" disabled={!dirty || invalid || save.isPending}>
            {t("directory.profile.save")}
          </Button>
        </form>
        <p
          id="dir-whatsapp-hint"
          className={invalid ? "text-xs text-destructive" : "text-xs text-muted-foreground"}
        >
          {invalid ? t("directory.profile.whatsappInvalid") : t("directory.profile.whatsappHint")}
        </p>
      </div>

      <div className="space-y-3 rounded-xl border border-border bg-card shadow-[0_1px_2px_rgb(58_23_71/0.06)] p-5">
        <h2 className="text-base font-semibold">{t("directory.profile.show")}</h2>
        <ul className="space-y-3">
          {PROFILE_TOGGLES.map((item) => {
            const { key, field } = item;
            const companyOff = !profile.fields.includes(field);
            const id = `dir-${key}`;
            return (
              <li key={key} className="space-y-1">
                <div className="flex items-center justify-between gap-3">
                  <Label htmlFor={id} className="text-sm font-normal">
                    {t(`directory.profile.toggles.${key}`)}
                  </Label>
                  <Switch
                    id={id}
                    checked={profile[key]}
                    disabled={save.isPending || companyOff}
                    aria-describedby={companyOff ? `${id}-off` : undefined}
                    onCheckedChange={(v) => toggle(key, v)}
                  />
                </div>
                {companyOff && (
                  <p id={`${id}-off`}>
                    <span className="inline-flex rounded-full bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
                      {t("directory.profile.companyOff")}
                    </span>
                  </p>
                )}
                {profileFieldMissing(profile, item) && (
                  <p className="text-xs text-muted-foreground">
                    {field === "whatsapp"
                      ? t("directory.profile.noWhatsapp")
                      : t("directory.profile.noData")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      </div>

      {e && (
        <div className="space-y-3 rounded-xl border border-dashed border-border p-5 text-sm">
          <h2 className="text-base font-semibold">{t("directory.profile.preview")}</h2>
          <div className="flex items-center gap-3">
            <PersonAvatar firstName={e.firstName} lastName={e.lastName} size="md" />
            <p className="font-semibold">{fullName(e)}</p>
          </div>
          {preview.length === 0 ? (
            <p className="text-muted-foreground">{t("directory.profile.nothing")}</p>
          ) : (
            <ul className="space-y-0.5 text-muted-foreground">
              {preview.map((line, i) => (
                <li key={i} className="[overflow-wrap:anywhere]">
                  {line}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}

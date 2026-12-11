import { useId, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { PublicLinkField } from "@/components/recruiting/public-link";
import { SaveBar, SectionError } from "@/components/recruiting/recruiting-ui";
import { useT } from "@/lib/i18n";
import {
  ABOUT_MAX,
  accentContrast,
  AA_CONTRAST,
  isValidLinkedin,
  isValidWebsite,
  normalizeHex,
  RESPONSE_DAYS_MAX,
  WELCOME_MAX,
} from "@/lib/recruiting/portal-branding";
import { careersSitemapPath } from "@/lib/recruiting/careers-sitemap";
import {
  getPortalSettingsFn,
  removePortalCoverFn,
  savePortalSettingsFn,
  uploadPortalCoverFn,
  type PortalSettings,
} from "@/lib/recruiting-portal.functions";

/** HUMA primary (light theme): what the portal uses without a company accent. */
const HUMA_PRIMARY = "#3a1747";
const MAX_COVER_BYTES = 512 * 1024;

/**
 * Configuración → Selección → Portal (P1.3, P1.7, P1.8): cover, accent with a live AA check (the
 * server checks it again), welcome line, Sobre nosotros, links, response time and the sitemap
 * address. Its own query and form, so editing it never resets the general settings.
 */
export function PortalSettingsSection({ orgId }: { orgId: string }) {
  const { t } = useT();
  const prefix = useId();
  const settings = useQuery({
    queryKey: ["recruiting-portal-settings", orgId],
    queryFn: () => getPortalSettingsFn({ data: { orgId } }),
    retry: false,
  });
  if (!settings.data) {
    // ATS-10: a failed load says so with a retry instead of hiding the whole card.
    if (!settings.isError) return null;
    return (
      <section aria-labelledby={`${prefix}-title`} className="space-y-4 rounded-lg border p-5">
        <h3 id={`${prefix}-title`} className="text-lg font-semibold">
          {t("careersPortal.settings.title")}
        </h3>
        <SectionError
          message={t("atsUi.settings.loadError")}
          retrying={settings.isFetching}
          onRetry={() => void settings.refetch()}
        />
      </section>
    );
  }
  return (
    <section aria-labelledby={`${prefix}-title`} className="space-y-5 rounded-lg border p-5">
      <div className="space-y-1">
        <h3 id={`${prefix}-title`} className="text-lg font-semibold">
          {t("careersPortal.settings.title")}
        </h3>
        <p className="text-sm text-muted-foreground">{t("careersPortal.settings.description")}</p>
        {!settings.data.publicCareersEnabled && (
          <p className="text-sm text-muted-foreground">{t("careersPortal.settings.portalOff")}</p>
        )}
      </div>
      <CoverEditor orgId={orgId} coverUrl={settings.data.coverUrl} />
      <PortalForm key={formKey(settings.data)} orgId={orgId} initial={settings.data} />
      {settings.data.publicCareersEnabled && (
        <div className="grid gap-1.5 border-t pt-5">
          <PublicLinkField
            label={t("careersPortal.settings.sitemap")}
            path={careersSitemapPath(settings.data.orgSlug)}
          />
          <p className="text-xs text-muted-foreground">{t("careersPortal.settings.sitemapHint")}</p>
        </div>
      )}
    </section>
  );
}

/**
 * Remounts the form only when a saved field of its own changes (after its own save): toggling the
 * public portal in the general form or changing the cover must not drop unsaved edits.
 */
function formKey({
  accentColor,
  welcome,
  about,
  websiteUrl,
  linkedinUrl,
  responseDays,
}: PortalSettings) {
  return JSON.stringify([accentColor, welcome, about, websiteUrl, linkedinUrl, responseDays]);
}

function CoverEditor({ orgId, coverUrl }: { orgId: string; coverUrl: string | null }) {
  const { t } = useT();
  const prefix = useId();
  const input = useRef<HTMLInputElement>(null);
  const queryClient = useQueryClient();
  const [error, setError] = useState(false);
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ["recruiting-portal-settings", orgId] });
  const upload = useMutation({
    mutationFn: (file: File) => {
      const form = new FormData();
      form.set("orgId", orgId);
      form.set("file", file);
      return uploadPortalCoverFn({ data: form });
    },
    onSuccess: async () => {
      setError(false);
      toast.success(t("careersPortal.settings.coverSaved"));
      await refresh();
    },
    onError: () => setError(true),
  });
  const remove = useMutation({
    mutationFn: () => removePortalCoverFn({ data: { orgId } }),
    onSuccess: async () => {
      toast.success(t("careersPortal.settings.coverRemoved"));
      await refresh();
    },
    onError: () => toast.error(t("ats.settings.saveError")),
  });
  const busy = upload.isPending || remove.isPending;
  return (
    <div className="grid gap-2">
      <span id={`${prefix}-label`} className="text-sm font-medium">
        {t("careersPortal.settings.cover")}
      </span>
      {coverUrl && (
        <div className="h-28 overflow-hidden rounded-md border bg-muted">
          <img
            src={coverUrl}
            alt={t("careersPortal.settings.coverAlt")}
            className="h-full w-full object-cover"
          />
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            if (file.size > MAX_COVER_BYTES || !/^image\/(png|jpeg|webp)$/.test(file.type)) {
              setError(true);
              return;
            }
            upload.mutate(file);
          }}
        />
        <Button
          type="button"
          variant="outline"
          disabled={busy}
          aria-describedby={`${prefix}-hint`}
          onClick={() => input.current?.click()}
        >
          <ImagePlus className="h-4 w-4" aria-hidden="true" />
          {coverUrl
            ? t("careersPortal.settings.coverReplace")
            : t("careersPortal.settings.coverUpload")}
        </Button>
        {coverUrl && (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => remove.mutate()}>
            <Trash2 className="h-4 w-4" aria-hidden="true" />
            {t("careersPortal.settings.coverRemove")}
          </Button>
        )}
      </div>
      <p id={`${prefix}-hint`} className="text-xs text-muted-foreground">
        {t("careersPortal.settings.coverHint")}
      </p>
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {t("careersPortal.settings.coverError")}
        </p>
      )}
    </div>
  );
}

function PortalForm({ orgId, initial }: { orgId: string; initial: PortalSettings }) {
  const { t } = useT();
  const prefix = useId();
  const queryClient = useQueryClient();
  const saved = {
    accentColor: initial.accentColor ?? "",
    welcome: initial.welcome ?? "",
    about: initial.about ?? "",
    websiteUrl: initial.websiteUrl ?? "",
    linkedinUrl: initial.linkedinUrl ?? "",
    responseDays: initial.responseDays === null ? "" : String(initial.responseDays),
  };
  const [value, setValue] = useState(saved);
  const [touched, setTouched] = useState(false);
  const dirty = JSON.stringify(value) !== JSON.stringify(saved);
  const accent = value.accentColor ? normalizeHex(value.accentColor) : null;
  const ratio = accent ? accentContrast(accent) : null;
  const accentOk = !value.accentColor || (ratio !== null && ratio >= AA_CONTRAST);
  const website = value.websiteUrl.trim();
  const linkedin = value.linkedinUrl.trim();
  const days = value.responseDays.trim() === "" ? null : Number(value.responseDays);
  const valid = {
    accent: accentOk,
    website: website === "" || isValidWebsite(website),
    linkedin: linkedin === "" || isValidLinkedin(linkedin),
    days: days === null || (Number.isInteger(days) && days >= 1 && days <= RESPONSE_DAYS_MAX),
    welcome: value.welcome.trim().length <= WELCOME_MAX,
    about: value.about.trim().length <= ABOUT_MAX,
  };
  const allValid = Object.values(valid).every(Boolean);
  const save = useMutation({
    mutationFn: () =>
      savePortalSettingsFn({
        data: {
          orgId,
          accentColor: accent,
          welcome: value.welcome,
          about: value.about,
          websiteUrl: website,
          linkedinUrl: linkedin,
          responseDays: days,
        },
      }),
    onSuccess: async () => {
      toast.success(t("atsUi.common.saved"));
      await queryClient.invalidateQueries({ queryKey: ["recruiting-portal-settings", orgId] });
    },
  });
  const set = (key: keyof typeof value) => (next: string) =>
    setValue((current) => ({ ...current, [key]: next }));
  const id = (key: string) => `${prefix}-${key}`;
  const show = (ok: boolean) => touched && !ok;

  return (
    <form
      className="grid gap-5"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        setTouched(true);
        if (allValid && !save.isPending) save.mutate();
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor={id("accent")}>{t("careersPortal.settings.accent")}</Label>
        <div className="flex flex-wrap items-center gap-3">
          <input
            type="color"
            aria-label={t("careersPortal.settings.accent")}
            className="h-11 w-14 cursor-pointer rounded-md border bg-card p-1"
            value={accent ?? HUMA_PRIMARY}
            onChange={(event) => set("accentColor")(event.target.value)}
          />
          <Input
            id={id("accent")}
            className="w-32 font-mono"
            maxLength={7}
            placeholder={HUMA_PRIMARY}
            aria-describedby={`${id("accent")}-hint ${id("accent")}-ratio`}
            aria-invalid={!valid.accent}
            value={value.accentColor}
            onChange={(event) => set("accentColor")(event.target.value)}
          />
          <span
            aria-hidden="true"
            className="inline-flex h-11 items-center rounded-md px-4 text-sm font-semibold text-white"
            style={{ backgroundColor: accent ?? HUMA_PRIMARY }}
          >
            Aa
          </span>
          {value.accentColor && (
            <Button
              type="button"
              variant="link"
              className="px-0"
              onClick={() => set("accentColor")("")}
            >
              {t("careersPortal.settings.accentReset")}
            </Button>
          )}
        </div>
        <p id={`${id("accent")}-hint`} className="text-xs text-muted-foreground">
          {t("careersPortal.settings.accentHint")}
        </p>
        <p
          id={`${id("accent")}-ratio`}
          role="status"
          className={`text-xs ${valid.accent ? "text-muted-foreground" : "text-destructive"}`}
        >
          {ratio !== null &&
            t("careersPortal.settings.accentContrast", {
              ratio: ratio.toFixed(1).replace(".", t("careersPortal.settings.decimal")),
            })}
          {!valid.accent && ` ${t("careersPortal.settings.accentFails")}`}
        </p>
      </div>
      <TextField
        id={id("welcome")}
        label={t("careersPortal.settings.welcome")}
        hint={t("careersPortal.settings.welcomeHint", { max: WELCOME_MAX })}
        max={WELCOME_MAX}
        value={value.welcome}
        onChange={set("welcome")}
      />
      <TextField
        id={id("about")}
        label={t("careersPortal.settings.about")}
        hint={t("careersPortal.settings.aboutHint", { max: ABOUT_MAX })}
        max={ABOUT_MAX}
        value={value.about}
        onChange={set("about")}
        multiline
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <UrlField
          id={id("website")}
          label={t("careersPortal.settings.website")}
          placeholder="https://"
          hint={t("careersPortal.settings.urlHint")}
          error={show(valid.website) ? t("careersPortal.settings.invalidWebsite") : undefined}
          value={value.websiteUrl}
          onChange={set("websiteUrl")}
        />
        <UrlField
          id={id("linkedin")}
          label={t("careersPortal.settings.linkedin")}
          placeholder="https://www.linkedin.com/company/"
          hint={t("careersPortal.settings.urlHint")}
          error={show(valid.linkedin) ? t("careersPortal.settings.invalidLinkedin") : undefined}
          value={value.linkedinUrl}
          onChange={set("linkedinUrl")}
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor={id("days")}>{t("careersPortal.settings.responseDays")}</Label>
        <Input
          id={id("days")}
          inputMode="numeric"
          className="max-w-32"
          aria-describedby={`${id("days")}-hint`}
          aria-invalid={show(valid.days)}
          value={value.responseDays}
          onChange={(event) => set("responseDays")(event.target.value)}
        />
        <p id={`${id("days")}-hint`} className="text-xs text-muted-foreground">
          {t("careersPortal.settings.responseDaysHint", { max: RESPONSE_DAYS_MAX })}
        </p>
        {show(valid.days) && (
          <p role="alert" className="text-sm text-destructive">
            {t("careersPortal.settings.invalidResponseDays", { max: RESPONSE_DAYS_MAX })}
          </p>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        {initial.contactEmail
          ? t("careersPortal.settings.contactHint", { email: initial.contactEmail })
          : t("careersPortal.settings.contactMissing")}
      </p>
      {(save.isError || (touched && !allValid)) && (
        <p role="alert" className="text-sm text-destructive">
          {t("careersPortal.settings.saveError")}
        </p>
      )}
      <SaveBar
        dirty={dirty}
        pending={save.isPending}
        label={save.isPending ? t("atsUi.common.saving") : t("atsUi.common.saveChanges")}
        hint={dirty ? t("atsUi.common.unsaved") : undefined}
      />
    </form>
  );
}

function TextField({
  id,
  label,
  hint,
  max,
  value,
  onChange,
  multiline = false,
}: {
  id: string;
  label: string;
  hint: string;
  max: number;
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean;
}) {
  const { t } = useT();
  const props = {
    id,
    maxLength: max,
    "aria-describedby": `${id}-hint ${id}-count`,
    value,
  };
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {multiline ? (
        <Textarea {...props} rows={6} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <Input
          {...props}
          onChange={(event) => onChange(event.target.value.replace(/[\r\n]+/g, " "))}
        />
      )}
      <div className="flex justify-between gap-3 text-xs text-muted-foreground">
        <p id={`${id}-hint`}>{hint}</p>
        <p id={`${id}-count`} className="shrink-0 tabular-nums">
          {t("careersPortal.settings.count", { count: value.length, max })}
        </p>
      </div>
    </div>
  );
}

function UrlField({
  id,
  label,
  placeholder,
  hint,
  error,
  value,
  onChange,
}: {
  id: string;
  label: string;
  placeholder: string;
  hint: string;
  error?: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type="url"
        inputMode="url"
        maxLength={500}
        placeholder={placeholder}
        aria-describedby={`${id}-hint${error ? ` ${id}-error` : ""}`}
        aria-invalid={Boolean(error)}
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <p id={`${id}-hint`} className="text-xs text-muted-foreground">
        {hint}
      </p>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  );
}

/**
 * "Empresa" (B9, decision 9 / T4): display name, logo, timezone, default language and fiscal
 * data. Rendered only for owners/admins; the server functions enforce the role again.
 */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { ImageIcon, Upload } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useT } from "@/lib/i18n";
import { useActiveOrg } from "@/lib/people/hooks";
import {
  useOrganizationSettings,
  useUpdateOrganizationSettings,
  useUploadOrganizationLogo,
} from "@/lib/admin/hooks";
import { MAX_LOGO_BYTES, validCuit, type OrganizationSettingsPatch } from "@/lib/admin/schemas";
import { adminErrorCode, type OrganizationSettings } from "@/lib/admin/types";

const LOGO_MIME = ["image/png", "image/jpeg", "image/webp"];
const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** Countries offered in the selector (ISO 3166-1 alpha-2); names come from Intl. */
const COUNTRIES = [
  "AR",
  "BO",
  "BR",
  "CL",
  "CO",
  "CR",
  "DO",
  "EC",
  "ES",
  "GT",
  "HN",
  "MX",
  "NI",
  "PA",
  "PE",
  "PY",
  "SV",
  "US",
  "UY",
  "VE",
];

const selectClass =
  "h-10 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring";

type Form = {
  displayName: string;
  timezone: string;
  defaultLocale: "es" | "en";
  legalName: string;
  taxId: string;
  countryCode: string;
  replyToEmail: string;
};

function toForm(s: OrganizationSettings): Form {
  return {
    displayName: s.customDisplayName ?? "",
    timezone: s.timezone,
    defaultLocale: s.defaultLocale,
    legalName: s.fiscal?.legalName ?? "",
    taxId: s.fiscal?.taxId ?? "",
    countryCode: s.fiscal?.countryCode ?? "",
    replyToEmail: s.fiscal?.replyToEmail ?? "",
  };
}

/** Only the changed keys; empty strings clear the column on the server. */
function diff(before: Form, after: Form): OrganizationSettingsPatch {
  const patch: Record<string, string> = {};
  for (const key of Object.keys(after) as (keyof Form)[]) {
    if (after[key].trim() !== before[key].trim()) patch[key] = after[key];
  }
  return patch as OrganizationSettingsPatch;
}

function timeZones(current: string): string[] {
  let zones: string[];
  try {
    zones = Intl.supportedValuesOf("timeZone");
  } catch {
    zones = [];
  }
  return zones.includes(current) ? zones : [current, ...zones];
}

function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string | null;
  children: ReactNode;
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-xs text-destructive">{error}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function LogoField({ settings }: { settings: OrganizationSettings }) {
  const { t } = useT();
  const upload = useUploadOrganizationLogo();
  const input = useRef<HTMLInputElement>(null);
  const onFile = (file: File) => {
    // Precheck only; the server validates size, type and magic bytes again.
    if (!LOGO_MIME.includes(file.type)) {
      toast.error(t("admin.apiErrors.unsupported_type"));
      return;
    }
    if (file.size > MAX_LOGO_BYTES) {
      toast.error(t("admin.apiErrors.too_large"));
      return;
    }
    upload.mutate(file, {
      onSuccess: () => toast.success(t("settings.companyData.logoUploaded")),
      onError: (err) => toast.error(t(`admin.apiErrors.${adminErrorCode(err)}`)),
    });
  };
  return (
    <div className="space-y-1.5">
      <Label>{t("settings.companyData.logo")}</Label>
      <div className="flex flex-wrap items-center gap-4">
        <div className="grid h-20 w-20 shrink-0 place-items-center overflow-hidden rounded-xl border border-dashed border-border bg-muted/40">
          {settings.logoUrl ? (
            <img
              src={settings.logoUrl}
              alt={t("settings.companyData.logoAlt")}
              className="max-h-full max-w-full object-contain"
            />
          ) : (
            <ImageIcon className="h-6 w-6 text-muted-foreground" />
          )}
        </div>
        <input
          ref={input}
          type="file"
          accept={LOGO_MIME.join(",")}
          className="hidden"
          data-testid="org-logo-input"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) onFile(f);
          }}
        />
        <Button
          type="button"
          variant="outline"
          className="gap-1.5"
          disabled={upload.isPending}
          onClick={() => input.current?.click()}
        >
          <Upload className="h-4 w-4" />
          {upload.isPending
            ? t("settings.companyData.logoUploading")
            : t("settings.companyData.logoUpload")}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{t("settings.companyData.logoHint")}</p>
    </div>
  );
}

function CompanyForm({ settings }: { settings: OrganizationSettings }) {
  const { t, lang } = useT();
  const { orgId } = useActiveOrg();
  const update = useUpdateOrganizationSettings();
  const initial = useMemo(() => toForm(settings), [settings]);
  const [form, setForm] = useState<Form>(initial);
  // Reset when the saved data (or the active organization) changes.
  useEffect(() => setForm(initial), [initial, orgId]);
  // Intl data differs between the SSR runtime and the browser: build the lists only after
  // mount so hydration sees the same markup (current value / ISO codes only).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const zones = useMemo(
    () => (mounted ? timeZones(form.timezone) : [form.timezone]),
    [mounted, form.timezone],
  );
  const countryNames = useMemo(() => {
    if (!mounted) return null;
    try {
      return new Intl.DisplayNames([lang], { type: "region" });
    } catch {
      return null;
    }
  }, [mounted, lang]);

  const taxDigits = form.taxId.replace(/[\s.-]/g, "");
  const taxError =
    taxDigits !== "" && !validCuit(taxDigits) ? t("settings.companyData.taxIdInvalid") : null;
  const email = form.replyToEmail.trim();
  const emailError =
    email !== "" && (email.length > 255 || !EMAIL_RE.test(email))
      ? t("settings.companyData.emailInvalid")
      : null;
  const patch = diff(initial, form);
  const dirty = Object.keys(patch).length > 0;
  const set = <K extends keyof Form>(key: K, value: Form[K]) =>
    setForm((f) => ({ ...f, [key]: value }));

  const onSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!dirty || taxError || emailError) return;
    update.mutate(patch, {
      onSuccess: () => toast.success(t("settings.companyData.saved")),
      onError: (err) => toast.error(t(`admin.apiErrors.${adminErrorCode(err)}`)),
    });
  };

  const countries = COUNTRIES.includes(form.countryCode)
    ? COUNTRIES
    : form.countryCode
      ? [form.countryCode, ...COUNTRIES]
      : COUNTRIES;

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2 [&>*]:min-w-0">
        <Card id="identity" className="scroll-mt-24 space-y-4 p-5">
          <h3 className="text-base font-semibold">{t("settings.companyData.identityTitle")}</h3>
          <Field
            id="org-display-name"
            label={t("settings.companyData.displayName")}
            hint={t("settings.companyData.displayNameHint", { name: settings.displayName })}
          >
            <Input
              id="org-display-name"
              maxLength={80}
              value={form.displayName}
              onChange={(e) => set("displayName", e.target.value)}
            />
          </Field>
          <LogoField settings={settings} />
        </Card>

        <Card id="region" className="scroll-mt-24 space-y-4 p-5">
          <h3 className="text-base font-semibold">{t("settings.companyData.regionTitle")}</h3>
          <Field
            id="org-timezone"
            label={t("settings.companyData.timezone")}
            hint={t("settings.companyData.timezoneHint")}
          >
            <select
              id="org-timezone"
              className={selectClass}
              value={form.timezone}
              onChange={(e) => set("timezone", e.target.value)}
            >
              {zones.map((z) => (
                <option key={z} value={z}>
                  {z}
                </option>
              ))}
            </select>
          </Field>
          <Field
            id="org-locale"
            label={t("settings.companyData.defaultLocale")}
            hint={t("settings.companyData.defaultLocaleHint")}
          >
            <select
              id="org-locale"
              className={selectClass}
              value={form.defaultLocale}
              onChange={(e) => set("defaultLocale", e.target.value as Form["defaultLocale"])}
            >
              <option value="es">{t("settings.language.es")}</option>
              <option value="en">{t("settings.language.en")}</option>
            </select>
          </Field>
        </Card>

        <Card id="fiscal" className="scroll-mt-24 space-y-4 p-5 lg:col-span-2">
          <h3 className="text-base font-semibold">{t("settings.companyData.fiscalTitle")}</h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
            <Field id="org-legal-name" label={t("settings.companyData.legalName")}>
              <Input
                id="org-legal-name"
                maxLength={150}
                value={form.legalName}
                onChange={(e) => set("legalName", e.target.value)}
              />
            </Field>
            <Field id="org-tax-id" label={t("settings.companyData.taxId")} error={taxError}>
              <Input
                id="org-tax-id"
                inputMode="numeric"
                maxLength={13}
                placeholder={t("settings.companyData.taxIdPlaceholder")}
                value={form.taxId}
                onChange={(e) => set("taxId", e.target.value)}
              />
            </Field>
            <Field id="org-country" label={t("settings.companyData.country")}>
              <select
                id="org-country"
                className={selectClass}
                value={form.countryCode}
                onChange={(e) => set("countryCode", e.target.value)}
              >
                <option value="">{t("settings.companyData.countryNone")}</option>
                {countries.map((c) => (
                  <option key={c} value={c}>
                    {countryNames?.of(c) ?? c}
                  </option>
                ))}
              </select>
            </Field>
            <Field
              id="org-reply-to"
              label={t("settings.companyData.replyToEmail")}
              hint={t("settings.companyData.replyToEmailHint")}
              error={emailError}
            >
              <Input
                id="org-reply-to"
                type="email"
                maxLength={255}
                value={form.replyToEmail}
                onChange={(e) => set("replyToEmail", e.target.value)}
              />
            </Field>
          </div>
        </Card>
      </div>
      <div className="flex justify-end">
        <Button
          type="submit"
          disabled={!dirty || Boolean(taxError) || Boolean(emailError) || update.isPending}
        >
          {update.isPending ? t("settings.companyData.saving") : t("settings.companyData.save")}
        </Button>
      </div>
    </form>
  );
}

export function CompanySection() {
  const { t } = useT();
  const query = useOrganizationSettings();
  if (query.isPending) return <div className="h-40 animate-pulse rounded-2xl bg-muted/50" />;
  if (query.isError || !query.data)
    return <p className="text-sm text-destructive">{t("settings.companyData.loadError")}</p>;
  return <CompanyForm settings={query.data} />;
}

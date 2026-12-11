import { useEffect, useId, useMemo, useRef, useState } from "react";
import { Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RequiredLegend } from "@/components/ui/required-mark";
import { Textarea } from "@/components/ui/textarea";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { CalendarDays, CheckCircle2 } from "lucide-react";
import { HumaIsotype } from "@/components/huma-logo";
import { HumiAvatar } from "@/components/humi-avatar";
import { HandArrow, HandUnderline } from "@/components/brand";
import {
  getContactFormConfig,
  submitContactForm,
  type ContactErrorCode,
} from "@/lib/contact.functions";
import { INTEREST_OPTIONS } from "@/lib/pricing";
import { useT } from "@/lib/i18n";
import { loadTurnstile, type TurnstileApi } from "@/lib/turnstile-loader";

// Values are sent as-is to the internal lead inbox; only the labels are translated.
const COUNTRIES = [
  { value: "Argentina 🇦🇷", labelKey: "landing.contact.countries.argentina" },
  { value: "Chile 🇨🇱", labelKey: "landing.contact.countries.chile" },
  { value: "México 🇲🇽", labelKey: "landing.contact.countries.mexico" },
  { value: "Colombia 🇨🇴", labelKey: "landing.contact.countries.colombia" },
  { value: "Perú 🇵🇪", labelKey: "landing.contact.countries.peru" },
  { value: "Ecuador 🇪🇨", labelKey: "landing.contact.countries.ecuador" },
  { value: "Uruguay 🇺🇾", labelKey: "landing.contact.countries.uruguay" },
  { value: "Otro", labelKey: "landing.contact.countries.other" },
] as const;
const SOURCES = [
  { value: "RRSS", labelKey: "landing.contact.sources.social" },
  { value: "LinkedIn", labelKey: "landing.contact.sources.linkedin" },
  { value: "Recomendación", labelKey: "landing.contact.sources.referral" },
  { value: "Búsqueda en Google", labelKey: "landing.contact.sources.google" },
  { value: "Evento", labelKey: "landing.contact.sources.event" },
  { value: "Otro", labelKey: "landing.contact.sources.other" },
] as const;
const CONTACT_METHODS = [
  { value: "Llamada", labelKey: "landing.contact.contactMethods.call" },
  { value: "Videollamada", labelKey: "landing.contact.contactMethods.videoCall" },
  { value: "WhatsApp", labelKey: "landing.contact.contactMethods.whatsapp" },
  { value: "Correo electrónico", labelKey: "landing.contact.contactMethods.email" },
] as const;
const TIME_SLOTS = [
  { value: "Mañana", labelKey: "landing.contact.timeSlots.morning" },
  { value: "Tarde", labelKey: "landing.contact.timeSlots.afternoon" },
  { value: "Noche", labelKey: "landing.contact.timeSlots.evening" },
] as const;
const COMPANY_SIZES = ["1–30", "31–100", "101–200", "+200"];
// Same options as the plans in the Pricing section (src/lib/pricing.ts).
export const PLAN_OPTIONS = INTEREST_OPTIONS;

/** Lets the pricing buttons preselect a plan and scroll. */
export function selectPlanAndScroll(plan: string) {
  window.dispatchEvent(new CustomEvent("huma-select-plan", { detail: plan }));
  document.getElementById("contact")?.scrollIntoView({ behavior: "smooth", block: "start" });
}

/**
 * Labelled field. `htmlFor` must name the control's id (the SelectTrigger for a Select) so the
 * label, and its "(obligatorio)" hint, become the control's accessible name.
 */
function Field({
  label,
  htmlFor,
  required,
  children,
}: {
  label: string;
  htmlFor?: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-1">
      <Label
        htmlFor={htmlFor}
        required={required}
        className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
      >
        {label}
      </Label>
      {children}
    </div>
  );
}

/** Thank-you modal after sending a request. */
function ThanksDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { t } = useT();
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="sr-only">{t("landing.contact.thanks.title")}</DialogTitle>
          <DialogDescription className="sr-only">
            {t("landing.contact.thanks.description")}
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <CheckCircle2 className="h-12 w-12 text-success" />
          <p className="text-lg font-semibold leading-relaxed text-foreground">
            {t("landing.contact.thanks.message")}
          </p>
          <Button className="mt-2" onClick={() => onOpenChange(false)}>
            {t("landing.contact.thanks.close")}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Demo request modal ---------- */

type DemoRequest = { day: string; slot: "morning" | "afternoon" };

/** Local calendar date as yyyy-mm-dd (never `toISOString()`, which shifts to UTC). */
function localDay(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function dayFromKey(key: string): Date {
  const [y, m, d] = key.split("-").map(Number);
  return new Date(y, m - 1, d);
}

const DEMO_SLOT_OPTIONS = [
  { value: "morning", labelKey: "landing.contact.timeSlots.morning" },
  { value: "afternoon", labelKey: "landing.contact.timeSlots.afternoon" },
] as const;

/** Picks a preferred day and range; it is sent inside the lead, nothing is booked. */
function DemoScheduler({
  open,
  onOpenChange,
  onSave,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  onSave: (value: DemoRequest) => void;
}) {
  const { t, lang } = useT();
  const locale = lang === "en" ? "en-US" : "es-AR";
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<DemoRequest["slot"] | null>(null);

  const days = useMemo(() => {
    const out: Date[] = [];
    const d = new Date();
    while (out.length < 12) {
      d.setDate(d.getDate() + 1);
      const wd = d.getDay();
      if (wd !== 0 && wd !== 6) out.push(new Date(d));
    }
    return out;
  }, []);

  const reset = () => {
    setDay(null);
    setSlot(null);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => {
        onOpenChange(v);
        if (!v) reset();
      }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="text-2xl tracking-tight">
            {t("landing.contact.demo.title")}
          </DialogTitle>
          <DialogDescription>{t("landing.contact.demoRequest.description")}</DialogDescription>
        </DialogHeader>

        <div className="grid gap-6 md:grid-cols-2">
          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("landing.contact.demo.pickDay")}
            </p>
            <div className="grid grid-cols-3 gap-2">
              {days.map((d) => {
                const key = localDay(d);
                const active = day === key;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => setDay(key)}
                    className={`rounded-xl border p-2 text-center transition-colors ${
                      active
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border hover:border-primary/50 hover:bg-secondary"
                    }`}
                  >
                    <span className="block text-[10px] uppercase text-muted-foreground">
                      {d.toLocaleDateString(locale, { weekday: "short" })}
                    </span>
                    <span className="block text-lg font-bold">{d.getDate()}</span>
                    <span className="block text-[10px] text-muted-foreground">
                      {d.toLocaleDateString(locale, { month: "short" })}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              {t("landing.contact.demoRequest.pickSlot")}
            </p>
            {day ? (
              <div className="grid grid-cols-2 gap-2">
                {DEMO_SLOT_OPTIONS.map((s) => (
                  <button
                    key={s.value}
                    type="button"
                    onClick={() => setSlot(s.value)}
                    className={`rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                      slot === s.value
                        ? "border-primary bg-primary/15 text-primary"
                        : "border-border hover:border-primary/50 hover:bg-secondary"
                    }`}
                  >
                    {t(s.labelKey)}
                  </button>
                ))}
              </div>
            ) : (
              <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
                {t("landing.contact.demo.pickDayFirst")}
              </p>
            )}

            <Button
              className="mt-6 w-full"
              disabled={!day || !slot}
              onClick={() => {
                if (!day || !slot) return;
                onSave({ day, slot });
                onOpenChange(false);
                reset();
              }}
            >
              {t("landing.contact.demoRequest.save")}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/** Summary of the saved demo preference inside the hire form. */
function DemoSummary({
  value,
  onChange,
  onRemove,
}: {
  value: DemoRequest;
  onChange: () => void;
  onRemove: () => void;
}) {
  const { t, lang } = useT();
  const locale = lang === "en" ? "en-US" : "es-AR";
  const date = dayFromKey(value.day).toLocaleDateString(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  const slot = t(
    value.slot === "morning"
      ? "landing.contact.timeSlots.morning"
      : "landing.contact.timeSlots.afternoon",
  );
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4">
      <p className="text-sm font-medium">
        {t("landing.contact.demoRequest.selected", { date, slot })}
      </p>
      <div className="flex gap-2">
        <Button type="button" variant="secondary" size="sm" onClick={onChange}>
          {t("landing.contact.demoRequest.change")}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
          {t("landing.contact.demoRequest.remove")}
        </Button>
      </div>
    </div>
  );
}

/* ---------- Turnstile ---------- */

/** Site key from the server (undefined = loading, null = not configured here). */
function useContactConfig() {
  const [siteKey, setSiteKey] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let alive = true;
    getContactFormConfig()
      .then((c) => {
        if (alive) setSiteKey(c.turnstileSiteKey);
      })
      .catch(() => {
        if (alive) setSiteKey(null);
      });
    return () => {
      alive = false;
    };
  }, []);
  return siteKey;
}

/** Renders the widget and reports the token; a `resetKey` change forces a fresh token. */
function TurnstileWidget({
  siteKey,
  resetKey,
  onToken,
}: {
  siteKey: string;
  resetKey: number;
  onToken: (token: string) => void;
}) {
  const { lang } = useT();
  const ref = useRef<HTMLDivElement>(null);
  const widgetId = useRef<string | null>(null);
  const apiRef = useRef<TurnstileApi | null>(null);
  const tokenCb = useRef(onToken);
  useEffect(() => {
    tokenCb.current = onToken;
  }, [onToken]);

  useEffect(() => {
    let cancelled = false;
    loadTurnstile()
      .then((api) => {
        if (cancelled || !ref.current) return;
        apiRef.current = api;
        widgetId.current = api.render(ref.current, {
          sitekey: siteKey,
          language: lang === "en" ? "en" : "es",
          callback: (token) => tokenCb.current(token),
          "expired-callback": () => tokenCb.current(""),
          "error-callback": () => tokenCb.current(""),
        });
      })
      .catch(() => tokenCb.current(""));
    return () => {
      cancelled = true;
      if (widgetId.current && apiRef.current) apiRef.current.remove(widgetId.current);
      widgetId.current = null;
      tokenCb.current("");
    };
  }, [siteKey, lang]);

  useEffect(() => {
    if (resetKey === 0 || !widgetId.current || !apiRef.current) return;
    tokenCb.current("");
    apiRef.current.reset(widgetId.current);
  }, [resetKey]);

  return <div ref={ref} className="min-h-[65px]" />;
}

/* ---------- Shared form protections ---------- */

const ERROR_KEYS: Record<ContactErrorCode, string> = {
  rate_limited: "landing.contact.errorsV2.rateLimited",
  captcha_missing: "landing.contact.errorsV2.captcha",
  captcha_invalid: "landing.contact.errorsV2.captcha",
  captcha_unavailable: "landing.contact.errorsV2.captchaUnavailable",
  failed: "landing.contact.errors.sendFailed",
};

/** Consent, honeypot and Turnstile state; the token is single use, so every attempt resets it. */
function useFormProtections() {
  const siteKey = useContactConfig();
  const [consent, setConsent] = useState(false);
  const [token, setToken] = useState("");
  const [resetKey, setResetKey] = useState(0);
  return {
    siteKey,
    consent,
    setConsent,
    token,
    resetKey,
    setToken,
    afterAttempt: () => setResetKey((k) => k + 1),
  };
}

type Protections = ReturnType<typeof useFormProtections>;

/** Client-side check before sending; returns the i18n key of the error, if any. */
function protectionError(p: Protections): string | null {
  if (!p.consent) return "landing.contact.errorsV2.consent";
  if (p.siteKey === null) return "landing.contact.errorsV2.captchaUnavailable";
  if (!p.token) return "landing.contact.errorsV2.captcha";
  return null;
}

function ProtectionFields({ p }: { p: Protections }) {
  const { t } = useT();
  const id = useId();
  return (
    <div className="space-y-3">
      {/* Honeypot: off-screen and not focusable; people never fill it. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label htmlFor={`${id}-website`}>{t("landing.contact.honeypotLabel")}</label>
        <input
          id={`${id}-website`}
          name="website"
          type="text"
          tabIndex={-1}
          autoComplete="off"
          defaultValue=""
        />
      </div>
      <div className="flex items-start gap-2">
        <Checkbox
          id={`${id}-consent`}
          checked={p.consent}
          onCheckedChange={(v) => p.setConsent(v === true)}
          className="mt-0.5"
        />
        <label htmlFor={`${id}-consent`} className="text-sm leading-snug text-muted-foreground">
          {t("landing.contact.consentStart")}{" "}
          <Link to="/privacy" target="_blank" className="font-medium text-foreground underline">
            {t("landing.contact.consentLink")}
          </Link>
          {t("landing.contact.consentEnd")}
        </label>
      </div>
      {p.siteKey === undefined ? (
        <p className="text-xs text-muted-foreground">{t("landing.contact.captchaLoading")}</p>
      ) : p.siteKey ? (
        <TurnstileWidget siteKey={p.siteKey} resetKey={p.resetKey} onToken={p.setToken} />
      ) : null}
    </div>
  );
}

/** Country as sent (max 80 chars, the DB limit). */
function countryValue(country: string, other: string): string {
  return (country === "Otro" ? `Otro: ${other.trim()}` : country).slice(0, 80);
}

/* ---------- Forms ---------- */

function HireForm({ plan, setPlan }: { plan: string; setPlan: (v: string) => void }) {
  const { t } = useT();
  const [country, setCountry] = useState("");
  const [otherCountry, setOtherCountry] = useState("");
  const [contactMethod, setContactMethod] = useState("");
  const [companySize, setCompanySize] = useState("");
  const [source, setSource] = useState("");
  const [timeSlot, setTimeSlot] = useState("");
  const [demoOpen, setDemoOpen] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [error, setError] = useState("");
  const needsDemo = contactMethod === "Llamada" || contactMethod === "Videollamada";
  const [sending, setSending] = useState(false);
  const [demo, setDemo] = useState<DemoRequest | null>(null);
  const protections = useFormProtections();

  useEffect(() => {
    // "Empresas" is for more than 200 employees.
    if (plan === "Empresas (+200)") setCompanySize("+200");
  }, [plan]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (
      !plan ||
      !country ||
      !companySize ||
      !source ||
      !contactMethod ||
      !timeSlot ||
      (country === "Otro" && !otherCountry.trim())
    ) {
      setError(t("landing.contact.errors.required"));
      return;
    }
    const blocked = protectionError(protections);
    if (blocked) {
      setError(t(blocked));
      return;
    }
    setError("");
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
    setSending(true);
    try {
      const result = await submitContactForm({
        data: {
          form: "hire",
          firstName: d.firstName,
          lastName: d.lastName,
          email: d.email,
          company: d.company ?? "",
          country: countryValue(country, otherCountry),
          phone: `${d.phoneCode ?? ""} ${d.phone ?? ""}`.trim().slice(0, 40),
          plan,
          employees: companySize,
          source,
          contactMethod,
          timeSlot,
          comment: d.comment ?? "",
          demo: needsDemo ? demo : null,
          consent: true,
          website: d.website ?? "",
          turnstileToken: protections.token,
        },
      });
      if (!result.ok) {
        setError(t(ERROR_KEYS[result.code]));
        return;
      }
      setThanks(true);
      form.reset();
      setCountry("");
      setOtherCountry("");
      setSource("");
      setContactMethod("");
      setTimeSlot("");
      setCompanySize("");
      setPlan("");
      setDemo(null);
      protections.setConsent(false);
    } catch {
      setError(t("landing.contact.errors.sendFailed"));
    } finally {
      protections.afterAttempt();
      setSending(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={submit}>
      <RequiredLegend />
      <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t("landing.contact.fields.firstName")} htmlFor="hire-first-name" required>
          <Input id="hire-first-name" required name="firstName" placeholder="Ailu" />
        </Field>
        <Field label={t("landing.contact.fields.lastName")} htmlFor="hire-last-name" required>
          <Input id="hire-last-name" required name="lastName" placeholder="Sommer" />
        </Field>
        <Field label={t("landing.contact.fields.email")} htmlFor="hire-email" required>
          <Input
            id="hire-email"
            required
            name="email"
            type="email"
            placeholder={t("landing.contact.placeholders.email")}
          />
        </Field>
        <Field label={t("landing.contact.fields.company")} htmlFor="hire-company" required>
          <Input
            id="hire-company"
            required
            name="company"
            placeholder={t("landing.contact.placeholders.company")}
          />
        </Field>
        <Field label={t("landing.contact.fields.companySize")} htmlFor="hire-company-size" required>
          <Select value={companySize} onValueChange={setCompanySize}>
            <SelectTrigger id="hire-company-size" aria-required>
              <SelectValue placeholder={t("landing.contact.placeholders.pickOption")} />
            </SelectTrigger>
            <SelectContent>
              {COMPANY_SIZES.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t("landing.contact.fields.country")} htmlFor="hire-country" required>
          <Select value={country} onValueChange={setCountry}>
            <SelectTrigger id="hire-country" aria-required>
              <SelectValue placeholder={t("landing.contact.placeholders.pickCountry")} />
            </SelectTrigger>
            <SelectContent>
              {COUNTRIES.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {t(p.labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {country === "Otro" && (
          <Field
            label={t("landing.contact.fields.otherCountry")}
            htmlFor="hire-other-country"
            required
          >
            <Input
              id="hire-other-country"
              required
              value={otherCountry}
              onChange={(e) => setOtherCountry(e.target.value)}
              placeholder={t("landing.contact.placeholders.typeCountry")}
            />
          </Field>
        )}
        <Field label={t("landing.contact.fields.plan")} htmlFor="hire-plan" required>
          <Select value={plan} onValueChange={setPlan}>
            <SelectTrigger id="hire-plan" aria-required>
              <SelectValue placeholder={t("landing.contact.placeholders.pickPlan")} />
            </SelectTrigger>
            <SelectContent>
              {PLAN_OPTIONS.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t("landing.contact.fields.phone")} required>
          <div className="flex gap-2">
            <Input
              required
              name="phoneCode"
              placeholder="+54 11"
              className="w-24"
              aria-label={t("landing.contact.areaCodeAria")}
            />
            <Input
              required
              name="phone"
              placeholder="5555 5555"
              aria-label={t("landing.contact.phoneNumberAria")}
            />
          </div>
        </Field>
        <Field label={t("landing.contact.fields.source")} htmlFor="hire-source" required>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger id="hire-source" aria-required>
              <SelectValue placeholder={t("landing.contact.placeholders.pickOption")} />
            </SelectTrigger>
            <SelectContent>
              {SOURCES.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {t(o.labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field
          label={t("landing.contact.fields.contactMethod")}
          htmlFor="hire-contact-method"
          required
        >
          <Select value={contactMethod} onValueChange={setContactMethod}>
            <SelectTrigger id="hire-contact-method" aria-required>
              <SelectValue placeholder={t("landing.contact.placeholders.pickOption")} />
            </SelectTrigger>
            <SelectContent>
              {CONTACT_METHODS.map((m) => (
                <SelectItem key={m.value} value={m.value}>
                  {t(m.labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label={t("landing.contact.fields.timeSlot")} htmlFor="hire-time-slot" required>
          <Select value={timeSlot} onValueChange={setTimeSlot}>
            <SelectTrigger id="hire-time-slot" aria-required>
              <SelectValue placeholder={t("landing.contact.placeholders.pickOption")} />
            </SelectTrigger>
            <SelectContent>
              {TIME_SLOTS.map((h) => (
                <SelectItem key={h.value} value={h.value}>
                  {t(h.labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {needsDemo && demo && (
        <DemoSummary
          value={demo}
          onChange={() => setDemoOpen(true)}
          onRemove={() => setDemo(null)}
        />
      )}

      {needsDemo && !demo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4">
          <p className="text-sm font-medium">{t("landing.contact.demo.bookNow")}</p>
          <Button
            type="button"
            variant="secondary"
            className="gap-2"
            onClick={() => setDemoOpen(true)}
          >
            <CalendarDays className="h-4 w-4" /> {t("landing.contact.demo.title")}
          </Button>
        </div>
      )}

      <Field label={t("landing.contact.fields.comment")} htmlFor="hire-comment">
        <Textarea
          id="hire-comment"
          name="comment"
          rows={2}
          placeholder={t("landing.contact.placeholders.commentHire")}
        />
      </Field>

      <ProtectionFields p={protections} />

      {error && <p className="text-sm font-medium text-destructive">{error}</p>}

      <Button
        type="submit"
        disabled={sending}
        className="w-full rounded-none py-4 text-sm font-black uppercase tracking-[0.15em]"
      >
        {sending ? t("landing.contact.sending") : t("landing.contact.submitHire")}
      </Button>

      <DemoScheduler open={demoOpen} onOpenChange={setDemoOpen} onSave={setDemo} />
      <ThanksDialog open={thanks} onOpenChange={setThanks} />
    </form>
  );
}

function PartnerForm() {
  const { t } = useT();
  const [country, setCountry] = useState("");
  const [otherCountry, setOtherCountry] = useState("");
  const [source, setSource] = useState("");
  const [thanks, setThanks] = useState(false);
  const [error, setError] = useState("");

  const [sending, setSending] = useState(false);
  const protections = useFormProtections();
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!country || !source || (country === "Otro" && !otherCountry.trim())) {
      setError(t("landing.contact.errors.required"));
      return;
    }
    const blocked = protectionError(protections);
    if (blocked) {
      setError(t(blocked));
      return;
    }
    setError("");
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
    setSending(true);
    try {
      const result = await submitContactForm({
        data: {
          form: "partner",
          firstName: d.firstName,
          lastName: d.lastName,
          email: d.email,
          company: d.company ?? "",
          country: countryValue(country, otherCountry),
          phone: `${d.phoneCode ?? ""} ${d.phone ?? ""}`.trim().slice(0, 40),
          source,
          contribution: d.contribution ?? "",
          comment: d.comment ?? "",
          consent: true,
          website: d.website ?? "",
          turnstileToken: protections.token,
        },
      });
      if (!result.ok) {
        setError(t(ERROR_KEYS[result.code]));
        return;
      }
      setThanks(true);
      form.reset();
      setCountry("");
      setOtherCountry("");
      setSource("");
      protections.setConsent(false);
    } catch {
      setError(t("landing.contact.errors.sendFailed"));
    } finally {
      protections.afterAttempt();
      setSending(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={submit}>
      <RequiredLegend />
      <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t("landing.contact.fields.firstName")} htmlFor="partner-first-name" required>
          <Input
            id="partner-first-name"
            required
            name="firstName"
            placeholder={t("landing.contact.placeholders.firstName")}
          />
        </Field>
        <Field label={t("landing.contact.fields.lastName")} htmlFor="partner-last-name" required>
          <Input
            id="partner-last-name"
            required
            name="lastName"
            placeholder={t("landing.contact.placeholders.lastName")}
          />
        </Field>
        <Field label={t("landing.contact.fields.email")} htmlFor="partner-email" required>
          <Input
            id="partner-email"
            required
            name="email"
            type="email"
            placeholder={t("landing.contact.placeholders.email")}
          />
        </Field>
        <Field label={t("landing.contact.fields.company")} htmlFor="partner-company" required>
          <Input
            id="partner-company"
            required
            name="company"
            placeholder={t("landing.contact.placeholders.company")}
          />
        </Field>
        <Field label={t("landing.contact.fields.country")} htmlFor="partner-country" required>
          <Select value={country} onValueChange={setCountry}>
            <SelectTrigger id="partner-country" aria-required>
              <SelectValue placeholder={t("landing.contact.placeholders.pickCountry")} />
            </SelectTrigger>
            <SelectContent>
              {COUNTRIES.map((p) => (
                <SelectItem key={p.value} value={p.value}>
                  {t(p.labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {country === "Otro" && (
          <Field
            label={t("landing.contact.fields.otherCountry")}
            htmlFor="partner-other-country"
            required
          >
            <Input
              id="partner-other-country"
              required
              value={otherCountry}
              onChange={(e) => setOtherCountry(e.target.value)}
              placeholder={t("landing.contact.placeholders.typeCountry")}
            />
          </Field>
        )}
        <Field label={t("landing.contact.fields.phone")} required>
          <div className="flex gap-2">
            <Input
              required
              name="phoneCode"
              placeholder="+54 11"
              className="w-24"
              aria-label={t("landing.contact.areaCodeAria")}
            />
            <Input
              required
              name="phone"
              placeholder="5555 5555"
              aria-label={t("landing.contact.phoneNumberAria")}
            />
          </div>
        </Field>
        <Field label={t("landing.contact.fields.source")} htmlFor="partner-source" required>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger id="partner-source" aria-required>
              <SelectValue placeholder={t("landing.contact.placeholders.pickOption")} />
            </SelectTrigger>
            <SelectContent>
              {SOURCES.map((o) => (
                <SelectItem key={o.value} value={o.value}>
                  {t(o.labelKey)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Field
          label={t("landing.contact.fields.contribution")}
          htmlFor="partner-contribution"
          required
        >
          <Textarea
            id="partner-contribution"
            required
            name="contribution"
            rows={3}
            placeholder={t("landing.contact.placeholders.contribution")}
          />
        </Field>
        <Field label={t("landing.contact.fields.comment")} htmlFor="partner-comment">
          <Textarea
            id="partner-comment"
            name="comment"
            rows={3}
            placeholder={t("landing.contact.placeholders.commentPartner")}
          />
        </Field>
      </div>

      <ProtectionFields p={protections} />

      {error && <p className="text-sm font-medium text-destructive">{error}</p>}

      <Button
        type="submit"
        disabled={sending}
        className="w-full rounded-none py-4 text-sm font-black uppercase tracking-[0.15em]"
      >
        {sending ? t("landing.contact.sending") : t("landing.contact.submitPartner")}
      </Button>

      <ThanksDialog open={thanks} onOpenChange={setThanks} />
    </form>
  );
}

/* ---------- Section ---------- */

export function ContactSection() {
  const { t } = useT();
  const [tab, setTab] = useState<"hire" | "partner">("hire");
  const [plan, setPlan] = useState("");

  useEffect(() => {
    const onPlan = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setTab("hire");
      setPlan(detail);
    };
    window.addEventListener("huma-select-plan", onPlan);
    return () => window.removeEventListener("huma-select-plan", onPlan);
  }, []);

  return (
    <section
      id="contact"
      className="relative scroll-mt-[84px] overflow-hidden bg-rosa py-16 lg:flex lg:min-h-[calc(100svh-84px)] lg:flex-col lg:justify-center lg:py-4"
    >
      {/* Palette shapes around the form (decorative). */}
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -left-20 -top-20 h-64 w-64 bg-lima" />
        <div className="absolute -right-12 top-12 h-52 w-52 bg-ciruela" />
        <div className="absolute -bottom-24 left-[8%] h-72 w-72 bg-ciruela" />
        <div className="absolute -bottom-16 right-[14%] h-40 w-40 bg-lima" />
        <HumaIsotype
          variant="rosa"
          className="absolute right-[4%] top-[42%] hidden h-20 w-28 xl:block"
        />
        <span className="absolute left-[3%] top-[44%] hidden -rotate-6 bg-lima px-4 py-2 text-sm font-semibold uppercase tracking-[0.14em] text-ciruela shadow-sm xl:block">
          {t("landing.contact.tagCloseness")}
        </span>
        <span className="absolute left-[5%] top-[60%] hidden rotate-3 bg-ciruela px-4 py-2 text-sm font-semibold uppercase tracking-[0.14em] text-lima shadow-sm xl:block">
          {t("landing.contact.tagOrder")}
        </span>
        <HandArrow className="absolute left-[9%] top-[30%] hidden h-14 w-24 rotate-12 text-ciruela xl:block" />
      </div>

      <div className="relative mx-auto w-full max-w-4xl px-4 sm:px-6">
        <div className="mb-4 text-center text-ciruela">
          <h2 className="text-4xl sm:text-5xl lg:text-4xl">
            {tab === "hire" ? (
              <>
                {t("landing.contact.hireTitleStart")}{" "}
                <span className="relative inline-block">
                  {t("landing.contact.hireTitleHighlight")}
                  <HandUnderline
                    className="absolute -bottom-2 left-0 h-3 w-full text-white"
                    width={3}
                  />
                </span>{" "}
                {t("landing.contact.hireTitleEnd")}
              </>
            ) : (
              <>
                {t("landing.contact.partnerTitleStart")}{" "}
                <span className="relative inline-block">
                  HUMA
                  <HandUnderline
                    className="absolute -bottom-2 left-0 h-3 w-full text-white"
                    width={3}
                  />
                </span>
              </>
            )}
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-sm text-ciruela/85 sm:text-base">
            {tab === "hire"
              ? t("landing.contact.hireSubtitle")
              : t("landing.contact.partnerSubtitle")}
          </p>
        </div>

        <div className="relative rounded-md border-[3px] border-ciruela bg-card p-5 sm:p-6 lg:p-5">
          {/* Humi waves from the edge of the card */}
          <div
            aria-hidden
            className="absolute -right-5 -top-10 hidden h-20 w-20 place-items-center rounded-full border-[3px] border-ciruela bg-lima sm:grid"
          >
            <HumiAvatar className="humi-float h-14 w-14" waving />
          </div>

          <div className="mx-auto mb-4 grid max-w-lg grid-cols-2 gap-2 rounded-none border border-border/60 bg-secondary/60 p-1.5">
            {(
              [
                ["hire", t("landing.contact.tabHire")],
                ["partner", t("landing.contact.tabPartner")],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setTab(id)}
                className={`rounded-none px-4 py-2.5 text-xs font-semibold uppercase tracking-[0.12em] transition-all ${
                  tab === id
                    ? "bg-ciruela text-crema"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {tab === "hire" ? <HireForm plan={plan} setPlan={setPlan} /> : <PartnerForm />}
        </div>
      </div>
    </section>
  );
}

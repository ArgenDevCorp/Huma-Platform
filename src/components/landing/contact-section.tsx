import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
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
import { submitContactForm } from "@/lib/contact.functions";
import { INTEREST_OPTIONS } from "@/lib/pricing";
import { useT } from "@/lib/i18n";

export const HUMA_INBOX = "opsbyhuma@gmail.com";

// Values are sent as-is to the contact inbox/sheet; only the labels are translated.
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1">
      <Label className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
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

/* ---------- Demo scheduling modal ---------- */

function DemoScheduler({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  const { t, lang } = useT();
  const locale = lang === "en" ? "en-US" : "es-AR";
  const [day, setDay] = useState<Date | null>(null);
  const [slot, setSlot] = useState<string | null>(null);
  const [confirmed, setConfirmed] = useState(false);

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

  const slots = ["09:00", "10:00", "11:00", "12:00", "14:00", "15:00", "16:00", "17:00"];

  const reset = () => {
    setDay(null);
    setSlot(null);
    setConfirmed(false);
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
          <DialogDescription>{t("landing.contact.demo.description")}</DialogDescription>
        </DialogHeader>

        {confirmed ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <CheckCircle2 className="h-12 w-12 text-success" />
            <p className="text-lg font-semibold">{t("landing.contact.demo.confirmed")}</p>
            <p className="text-sm text-muted-foreground">
              {day?.toLocaleDateString(locale, { weekday: "long", day: "numeric", month: "long" })}{" "}
              · {t("landing.contact.demo.slotTime", { slot: slot ?? "" })}
            </p>
            <Button className="mt-3" onClick={() => onOpenChange(false)}>
              {t("landing.contact.demo.done")}
            </Button>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {t("landing.contact.demo.pickDay")}
              </p>
              <div className="grid grid-cols-3 gap-2">
                {days.map((d) => {
                  const active = day?.toDateString() === d.toDateString();
                  return (
                    <button
                      key={d.toISOString()}
                      type="button"
                      onClick={() => {
                        setDay(d);
                        setSlot(null);
                      }}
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
                {t("landing.contact.demo.availableSlots")}
              </p>
              {day ? (
                <div className="grid grid-cols-2 gap-2">
                  {slots.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setSlot(s)}
                      className={`rounded-xl border px-3 py-2 text-sm font-semibold transition-colors ${
                        slot === s
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border hover:border-primary/50 hover:bg-secondary"
                      }`}
                    >
                      {s}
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
                onClick={() => setConfirmed(true)}
              >
                {t("landing.contact.demo.confirm")}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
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
    setError("");
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
    setSending(true);
    try {
      await submitContactForm({
        data: {
          form: "Contratar HUMA",
          firstName: d.firstName,
          lastName: d.lastName,
          email: d.email,
          company: d.company ?? "",
          country: country === "Otro" ? `Otro: ${otherCountry}` : country,
          phone: `${d.phoneCode ?? ""} ${d.phone ?? ""}`.trim(),
          plan,
          employees: companySize,
          extra: {
            "¿Cómo nos conociste?": source,
            "¿Cómo preferís que te contactemos?": contactMethod,
            "¿En qué horario?": timeSlot,
            Comentario: d.comment ?? "",
          },
        },
      });
      setThanks(true);
      form.reset();
      setCountry("");
      setOtherCountry("");
      setSource("");
      setContactMethod("");
      setTimeSlot("");
      setCompanySize("");
      setPlan("");
    } catch {
      setError(t("landing.contact.errors.sendFailed"));
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t("landing.contact.fields.firstName")}>
          <Input required name="firstName" placeholder="Ailu" />
        </Field>
        <Field label={t("landing.contact.fields.lastName")}>
          <Input required name="lastName" placeholder="Sommer" />
        </Field>
        <Field label={t("landing.contact.fields.email")}>
          <Input
            required
            name="email"
            type="email"
            placeholder={t("landing.contact.placeholders.email")}
          />
        </Field>
        <Field label={t("landing.contact.fields.company")}>
          <Input required name="company" placeholder={t("landing.contact.placeholders.company")} />
        </Field>
        <Field label={t("landing.contact.fields.companySize")}>
          <Select value={companySize} onValueChange={setCompanySize}>
            <SelectTrigger>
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
        <Field label={t("landing.contact.fields.country")}>
          <Select value={country} onValueChange={setCountry}>
            <SelectTrigger>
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
          <Field label={t("landing.contact.fields.otherCountry")}>
            <Input
              required
              value={otherCountry}
              onChange={(e) => setOtherCountry(e.target.value)}
              placeholder={t("landing.contact.placeholders.typeCountry")}
            />
          </Field>
        )}
        <Field label={t("landing.contact.fields.plan")}>
          <Select value={plan} onValueChange={setPlan}>
            <SelectTrigger>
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
        <Field label={t("landing.contact.fields.phone")}>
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
        <Field label={t("landing.contact.fields.source")}>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger>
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
        <Field label={t("landing.contact.fields.contactMethod")}>
          <Select value={contactMethod} onValueChange={setContactMethod}>
            <SelectTrigger>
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
        <Field label={t("landing.contact.fields.timeSlot")}>
          <Select value={timeSlot} onValueChange={setTimeSlot}>
            <SelectTrigger>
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

      {needsDemo && (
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

      <Field label={t("landing.contact.fields.comment")}>
        <Textarea
          name="comment"
          rows={2}
          placeholder={t("landing.contact.placeholders.commentHire")}
        />
      </Field>

      {error && <p className="text-sm font-medium text-destructive">{error}</p>}

      <Button
        type="submit"
        disabled={sending}
        className="w-full rounded-none py-4 text-sm font-black uppercase tracking-[0.15em]"
      >
        {sending ? t("landing.contact.sending") : t("landing.contact.submitHire")}
      </Button>

      <DemoScheduler open={demoOpen} onOpenChange={setDemoOpen} />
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
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!country || !source || (country === "Otro" && !otherCountry.trim())) {
      setError(t("landing.contact.errors.required"));
      return;
    }
    setError("");
    const form = e.currentTarget;
    const d = Object.fromEntries(new FormData(form).entries()) as Record<string, string>;
    setSending(true);
    try {
      await submitContactForm({
        data: {
          form: "Convertirte en Partner",
          firstName: d.firstName,
          lastName: d.lastName,
          email: d.email,
          company: d.company ?? "",
          country: country === "Otro" ? `Otro: ${otherCountry}` : country,
          phone: `${d.phoneCode ?? ""} ${d.phone ?? ""}`.trim(),
          extra: {
            "¿Cómo nos conociste?": source,
            Aporte: d.contribution ?? "",
            Comentario: d.comment ?? "",
          },
        },
      });
      setThanks(true);
      form.reset();
      setCountry("");
      setOtherCountry("");
      setSource("");
    } catch {
      setError(t("landing.contact.errors.sendFailed"));
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label={t("landing.contact.fields.firstName")}>
          <Input
            required
            name="firstName"
            placeholder={t("landing.contact.placeholders.firstName")}
          />
        </Field>
        <Field label={t("landing.contact.fields.lastName")}>
          <Input
            required
            name="lastName"
            placeholder={t("landing.contact.placeholders.lastName")}
          />
        </Field>
        <Field label={t("landing.contact.fields.email")}>
          <Input
            required
            name="email"
            type="email"
            placeholder={t("landing.contact.placeholders.email")}
          />
        </Field>
        <Field label={t("landing.contact.fields.company")}>
          <Input required name="company" placeholder={t("landing.contact.placeholders.company")} />
        </Field>
        <Field label={t("landing.contact.fields.country")}>
          <Select value={country} onValueChange={setCountry}>
            <SelectTrigger>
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
          <Field label={t("landing.contact.fields.otherCountry")}>
            <Input
              required
              value={otherCountry}
              onChange={(e) => setOtherCountry(e.target.value)}
              placeholder={t("landing.contact.placeholders.typeCountry")}
            />
          </Field>
        )}
        <Field label={t("landing.contact.fields.phone")}>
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
        <Field label={t("landing.contact.fields.source")}>
          <Select value={source} onValueChange={setSource}>
            <SelectTrigger>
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
        <Field label={t("landing.contact.fields.contribution")}>
          <Textarea
            required
            name="contribution"
            rows={3}
            placeholder={t("landing.contact.placeholders.contribution")}
          />
        </Field>
        <Field label={t("landing.contact.fields.comment")}>
          <Textarea
            name="comment"
            rows={3}
            placeholder={t("landing.contact.placeholders.commentPartner")}
          />
        </Field>
      </div>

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

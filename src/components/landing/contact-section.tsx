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

export const HUMA_INBOX = "opsbyhuma@gmail.com";

const PAISES = [
  "Argentina 🇦🇷",
  "Chile 🇨🇱",
  "México 🇲🇽",
  "Colombia 🇨🇴",
  "Perú 🇵🇪",
  "Ecuador 🇪🇨",
  "Uruguay 🇺🇾",
  "Otro",
];
const ORIGENES = ["RRSS", "LinkedIn", "Recomendación", "Búsqueda en Google", "Evento", "Otro"];
const MEDIOS = ["Llamada", "Videollamada", "WhatsApp", "Correo electrónico"];
const HORARIOS = ["Mañana", "Tarde", "Noche"];
const TAMANIOS = ["1–30", "31–100", "101–200", "+200"];
// Mismas opciones que los planes de la sección Precios (src/lib/pricing.ts).
export const PLANES = INTEREST_OPTIONS;

/** Permite que los botones de precios preseleccionen un plan y hagan scroll. */
export function selectPlanAndScroll(plan: string) {
  window.dispatchEvent(new CustomEvent("huma-select-plan", { detail: plan }));
  document.getElementById("contacto")?.scrollIntoView({ behavior: "smooth", block: "start" });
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

/** Modal de agradecimiento tras enviar una solicitud. */
function ThanksDialog({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="sr-only">Solicitud enviada</DialogTitle>
          <DialogDescription className="sr-only">Confirmación de envío</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col items-center gap-4 py-6 text-center">
          <CheckCircle2 className="h-12 w-12 text-success" />
          <p className="text-lg font-semibold leading-relaxed text-foreground">
            ¡Gracias! Tu solicitud está completa. Un representante de HUMA se contactará contigo en
            las próximas horas.
          </p>
          <Button className="mt-2" onClick={() => onOpenChange(false)}>
            Cerrar
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Modal de agenda de demo ---------- */

function DemoScheduler({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (v: boolean) => void;
}) {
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
          <DialogTitle className="text-2xl tracking-tight">Agendar demo</DialogTitle>
          <DialogDescription>
            Elegí un día y un horario disponible. Te enviamos la invitación por mail.
          </DialogDescription>
        </DialogHeader>

        {confirmed ? (
          <div className="flex flex-col items-center gap-3 py-10 text-center">
            <CheckCircle2 className="h-12 w-12 text-success" />
            <p className="text-lg font-semibold">¡Reunión confirmada!</p>
            <p className="text-sm text-muted-foreground">
              {day?.toLocaleDateString("es-AR", { weekday: "long", day: "numeric", month: "long" })}{" "}
              · {slot} h
            </p>
            <Button className="mt-3" onClick={() => onOpenChange(false)}>
              Listo
            </Button>
          </div>
        ) : (
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Elegí un día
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
                        {d.toLocaleDateString("es-AR", { weekday: "short" })}
                      </span>
                      <span className="block text-lg font-bold">{d.getDate()}</span>
                      <span className="block text-[10px] text-muted-foreground">
                        {d.toLocaleDateString("es-AR", { month: "short" })}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div>
              <p className="mb-3 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                Horarios disponibles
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
                  Seleccioná primero un día.
                </p>
              )}

              <Button
                className="mt-6 w-full"
                disabled={!day || !slot}
                onClick={() => setConfirmed(true)}
              >
                Confirmar reunión
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/* ---------- Formularios ---------- */

function HireForm({ plan, setPlan }: { plan: string; setPlan: (v: string) => void }) {
  const [pais, setPais] = useState("");
  const [otroPais, setOtroPais] = useState("");
  const [medio, setMedio] = useState("");
  const [empleados, setEmpleados] = useState("");
  const [origen, setOrigen] = useState("");
  const [horario, setHorario] = useState("");
  const [demoOpen, setDemoOpen] = useState(false);
  const [thanks, setThanks] = useState(false);
  const [error, setError] = useState("");
  const necesitaDemo = medio === "Llamada" || medio === "Videollamada";
  const [sending, setSending] = useState(false);

  useEffect(() => {
    // Empresas es para más de 200 colaboradores.
    if (plan === "Empresas (+200)") setEmpleados("+200");
  }, [plan]);

  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (
      !plan ||
      !pais ||
      !empleados ||
      !origen ||
      !medio ||
      !horario ||
      (pais === "Otro" && !otroPais.trim())
    ) {
      setError("Completá todos los campos obligatorios antes de enviar.");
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
          nombre: d.nombre,
          apellido: d.apellido,
          email: d.email,
          empresa: d.empresa ?? "",
          pais: pais === "Otro" ? `Otro: ${otroPais}` : pais,
          telefono: `${d.area ?? ""} ${d.telefono ?? ""}`.trim(),
          plan,
          empleados,
          extra: {
            "¿Cómo nos conociste?": origen,
            "¿Cómo preferís que te contactemos?": medio,
            "¿En qué horario?": horario,
            Comentario: d.comentario ?? "",
          },
        },
      });
      setThanks(true);
      form.reset();
      setPais("");
      setOtroPais("");
      setOrigen("");
      setMedio("");
      setHorario("");
      setEmpleados("");
      setPlan("");
    } catch {
      setError("No pudimos enviar tu solicitud. Probá de nuevo en unos minutos.");
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Nombre">
          <Input required name="nombre" placeholder="Ailu" />
        </Field>
        <Field label="Apellido">
          <Input required name="apellido" placeholder="Sommer" />
        </Field>
        <Field label="Correo empresarial">
          <Input required name="email" type="email" placeholder="nombre@empresa.com" />
        </Field>
        <Field label="Nombre de la empresa">
          <Input required name="empresa" placeholder="Empresa S.A." />
        </Field>
        <Field label="Cantidad de colaboradores">
          <Select value={empleados} onValueChange={setEmpleados}>
            <SelectTrigger>
              <SelectValue placeholder="Elegí una opción" />
            </SelectTrigger>
            <SelectContent>
              {TAMANIOS.map((t) => (
                <SelectItem key={t} value={t}>
                  {t}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="País">
          <Select value={pais} onValueChange={setPais}>
            <SelectTrigger>
              <SelectValue placeholder="Elegí tu país" />
            </SelectTrigger>
            <SelectContent>
              {PAISES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {pais === "Otro" && (
          <Field label="¿De qué país sos?">
            <Input
              required
              value={otroPais}
              onChange={(e) => setOtroPais(e.target.value)}
              placeholder="Escribí tu país"
            />
          </Field>
        )}
        <Field label="Plan de interés">
          <Select value={plan} onValueChange={setPlan}>
            <SelectTrigger>
              <SelectValue placeholder="Elegí un plan" />
            </SelectTrigger>
            <SelectContent>
              {PLANES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="Teléfono">
          <div className="flex gap-2">
            <Input
              required
              name="area"
              placeholder="+54 11"
              className="w-24"
              aria-label="Código de área"
            />
            <Input
              required
              name="telefono"
              placeholder="5555 5555"
              aria-label="Número de teléfono"
            />
          </div>
        </Field>
        <Field label="¿Cómo nos conociste?">
          <Select value={origen} onValueChange={setOrigen}>
            <SelectTrigger>
              <SelectValue placeholder="Elegí una opción" />
            </SelectTrigger>
            <SelectContent>
              {ORIGENES.map((o) => (
                <SelectItem key={o} value={o}>
                  {o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="¿Cómo preferís que te contactemos?">
          <Select value={medio} onValueChange={setMedio}>
            <SelectTrigger>
              <SelectValue placeholder="Elegí una opción" />
            </SelectTrigger>
            <SelectContent>
              {MEDIOS.map((m) => (
                <SelectItem key={m} value={m}>
                  {m}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field label="¿En qué horario?">
          <Select value={horario} onValueChange={setHorario}>
            <SelectTrigger>
              <SelectValue placeholder="Elegí una opción" />
            </SelectTrigger>
            <SelectContent>
              {HORARIOS.map((h) => (
                <SelectItem key={h} value={h}>
                  {h}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {necesitaDemo && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-primary/30 bg-primary/10 p-4">
          <p className="text-sm font-medium">Podés reservar tu demo ahora mismo.</p>
          <Button
            type="button"
            variant="secondary"
            className="gap-2"
            onClick={() => setDemoOpen(true)}
          >
            <CalendarDays className="h-4 w-4" /> Agendar demo
          </Button>
        </div>
      )}

      <Field label="¿Algo más que quieras contarnos? (opcional)">
        <Textarea name="comentario" rows={2} placeholder="Contanos qué necesitás" />
      </Field>

      {error && <p className="text-sm font-medium text-destructive">{error}</p>}

      <Button
        type="submit"
        disabled={sending}
        className="w-full rounded-none py-4 text-sm font-black uppercase tracking-[0.15em]"
      >
        {sending ? "Enviando..." : "Enviar solicitud"}
      </Button>

      <DemoScheduler open={demoOpen} onOpenChange={setDemoOpen} />
      <ThanksDialog open={thanks} onOpenChange={setThanks} />
    </form>
  );
}

function PartnerForm() {
  const [pais, setPais] = useState("");
  const [otroPais, setOtroPais] = useState("");
  const [origen, setOrigen] = useState("");
  const [thanks, setThanks] = useState(false);
  const [error, setError] = useState("");

  const [sending, setSending] = useState(false);
  const submit = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!pais || !origen || (pais === "Otro" && !otroPais.trim())) {
      setError("Completá todos los campos obligatorios antes de enviar.");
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
          nombre: d.nombre,
          apellido: d.apellido,
          email: d.email,
          empresa: d.empresa ?? "",
          pais: pais === "Otro" ? `Otro: ${otroPais}` : pais,
          telefono: `${d.area ?? ""} ${d.telefono ?? ""}`.trim(),
          extra: {
            "¿Cómo nos conociste?": origen,
            Aporte: d.aporte ?? "",
            Comentario: d.comentario ?? "",
          },
        },
      });
      setThanks(true);
      form.reset();
      setPais("");
      setOtroPais("");
      setOrigen("");
    } catch {
      setError("No pudimos enviar tu solicitud. Probá de nuevo en unos minutos.");
    } finally {
      setSending(false);
    }
  };

  return (
    <form className="space-y-3" onSubmit={submit}>
      <div className="grid gap-x-3 gap-y-2.5 sm:grid-cols-2 lg:grid-cols-3">
        <Field label="Nombre">
          <Input required name="nombre" placeholder="Nombre" />
        </Field>
        <Field label="Apellido">
          <Input required name="apellido" placeholder="Apellido" />
        </Field>
        <Field label="Correo empresarial">
          <Input required name="email" type="email" placeholder="nombre@empresa.com" />
        </Field>
        <Field label="Nombre de la empresa">
          <Input required name="empresa" placeholder="Empresa S.A." />
        </Field>
        <Field label="País">
          <Select value={pais} onValueChange={setPais}>
            <SelectTrigger>
              <SelectValue placeholder="Elegí tu país" />
            </SelectTrigger>
            <SelectContent>
              {PAISES.map((p) => (
                <SelectItem key={p} value={p}>
                  {p}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        {pais === "Otro" && (
          <Field label="¿De qué país sos?">
            <Input
              required
              value={otroPais}
              onChange={(e) => setOtroPais(e.target.value)}
              placeholder="Escribí tu país"
            />
          </Field>
        )}
        <Field label="Teléfono">
          <div className="flex gap-2">
            <Input
              required
              name="area"
              placeholder="+54 11"
              className="w-24"
              aria-label="Código de área"
            />
            <Input
              required
              name="telefono"
              placeholder="5555 5555"
              aria-label="Número de teléfono"
            />
          </div>
        </Field>
        <Field label="¿Cómo nos conociste?">
          <Select value={origen} onValueChange={setOrigen}>
            <SelectTrigger>
              <SelectValue placeholder="Elegí una opción" />
            </SelectTrigger>
            <SelectContent>
              {ORIGENES.map((o) => (
                <SelectItem key={o} value={o}>
                  {o}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        <Field label="¿Qué aporte podrías dar a nuestra comunidad?">
          <Textarea
            required
            name="aporte"
            rows={3}
            placeholder="Contanos sobre tu red, tu experiencia o tu propuesta"
          />
        </Field>
        <Field label="¿Algo más que quieras contarnos? (opcional)">
          <Textarea name="comentario" rows={3} placeholder="Algo más que quieras contarnos" />
        </Field>
      </div>

      {error && <p className="text-sm font-medium text-destructive">{error}</p>}

      <Button
        type="submit"
        disabled={sending}
        className="w-full rounded-none py-4 text-sm font-black uppercase tracking-[0.15em]"
      >
        {sending ? "Enviando..." : "Quiero ser partner"}
      </Button>

      <ThanksDialog open={thanks} onOpenChange={setThanks} />
    </form>
  );
}

/* ---------- Sección ---------- */

export function ContactSection() {
  const [tab, setTab] = useState<"contratar" | "partner">("contratar");
  const [plan, setPlan] = useState("");

  useEffect(() => {
    const onPlan = (e: Event) => {
      const detail = (e as CustomEvent<string>).detail;
      setTab("contratar");
      setPlan(detail);
    };
    window.addEventListener("huma-select-plan", onPlan);
    return () => window.removeEventListener("huma-select-plan", onPlan);
  }, []);

  return (
    <section
      id="contacto"
      className="relative scroll-mt-[84px] overflow-hidden bg-rosa py-16 lg:flex lg:min-h-[calc(100svh-84px)] lg:flex-col lg:justify-center lg:py-4"
    >
      {/* Formas de la paleta alrededor del formulario (decorativas). */}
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
          Cercanía
        </span>
        <span className="absolute left-[5%] top-[60%] hidden rotate-3 bg-ciruela px-4 py-2 text-sm font-semibold uppercase tracking-[0.14em] text-lima shadow-sm xl:block">
          Orden
        </span>
        <HandArrow className="absolute left-[9%] top-[30%] hidden h-14 w-24 rotate-12 text-ciruela xl:block" />
      </div>

      <div className="relative mx-auto w-full max-w-4xl px-4 sm:px-6">
        <div className="mb-4 text-center text-ciruela">
          <h2 className="text-4xl sm:text-5xl lg:text-4xl">
            {tab === "contratar" ? (
              <>
                ¿Listo para{" "}
                <span className="relative inline-block">
                  potenciar
                  <HandUnderline
                    className="absolute -bottom-2 left-0 h-3 w-full text-white"
                    width={3}
                  />
                </span>{" "}
                a tu empresa?
              </>
            ) : (
              <>
                Crecé junto a{" "}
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
            {tab === "contratar"
              ? "Contanos de tu equipo y te contactamos en menos de 48 h."
              : "¿Tenés un producto o servicio para equipos de trabajo? Sumate como partner. Las empresas que usan HUMA acceden a beneficios exclusivos de nuestros partners: catering, viandas, merch de bienvenida, servicio técnico y más. Vos sumás un descuento y llegás a equipos que buscan exactamente lo que ofrecés."}
          </p>
        </div>

        <div className="relative rounded-md border-[3px] border-ciruela bg-card p-5 sm:p-6 lg:p-5">
          {/* Humi saluda desde el borde de la tarjeta */}
          <div
            aria-hidden
            className="absolute -right-5 -top-10 hidden h-20 w-20 place-items-center rounded-full border-[3px] border-ciruela bg-lima sm:grid"
          >
            <HumiAvatar className="humi-float h-14 w-14" waving />
          </div>

          <div className="mx-auto mb-4 grid max-w-lg grid-cols-2 gap-2 rounded-none border border-border/60 bg-secondary/60 p-1.5">
            {(
              [
                ["contratar", "Contratar HUMA"],
                ["partner", "Convertite en partner"],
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

          {tab === "contratar" ? <HireForm plan={plan} setPlan={setPlan} /> : <PartnerForm />}
        </div>
      </div>
    </section>
  );
}

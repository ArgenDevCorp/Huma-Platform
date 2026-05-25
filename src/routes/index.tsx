import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Slider } from "@/components/ui/slider";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  ArrowRight, CheckCircle2, Sparkles, Mail, Instagram, MessageCircle,
} from "lucide-react";

export const Route = createFileRoute("/")({
  component: Landing,
  head: () => ({
    meta: [
      { title: "HUMA — Entendé cómo se siente tu empresa por dentro" },
      { name: "description", content: "HUMA es la plataforma de RRHH para onboarding, clima laboral y analítica de personas." },
    ],
  }),
});

function Nav() {
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/80 backdrop-blur">
      <div className="mx-auto flex h-16 max-w-7xl items-center justify-between px-6">
        <Link to="/" className="flex items-center gap-2">
          <div className="grid h-8 w-8 place-items-center rounded-lg bg-primary text-primary-foreground font-bold">H</div>
          <span className="text-lg font-semibold tracking-tight">HUMA</span>
        </Link>
        <nav className="hidden items-center gap-8 text-sm text-muted-foreground md:flex">
          <a href="#producto" className="hover:text-foreground">Producto</a>
          <a href="#precios" className="hover:text-foreground">Precios</a>
          <a href="#clientes" className="hover:text-foreground">Clientes</a>
        </nav>
        <div className="flex items-center gap-1">
          <ThemeToggle />
          <Link to="/login"><Button variant="ghost" size="sm">Iniciar sesión</Button></Link>
          <Link to="/register"><Button size="sm">Comenzar</Button></Link>
        </div>
      </div>
    </header>
  );
}

function Hero() {
  return (
    <section className="relative overflow-hidden">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-1/2 top-0 h-[480px] w-[900px] -translate-x-1/2 rounded-full bg-primary/15 blur-3xl" />
        <div className="absolute right-10 top-40 h-[260px] w-[260px] rounded-full bg-accent/60 blur-3xl" />
        <div className="absolute left-10 top-60 h-[200px] w-[200px] rounded-full bg-warning/40 blur-3xl" />
      </div>
      <div className="mx-auto max-w-7xl px-6 py-24 text-center">
        <Badge variant="secondary" className="mb-6 rounded-full px-3 py-1 text-xs font-medium">
          <Sparkles className="mr-1 h-3 w-3" /> La plataforma de RRHH humana
        </Badge>
        <h1 className="mx-auto max-w-3xl text-5xl font-semibold tracking-tight text-foreground sm:text-6xl">
          Entendé cómo se siente tu empresa por dentro.
        </h1>
        <p className="mx-auto mt-6 max-w-2xl text-lg text-muted-foreground">
          HUMA ayuda a los equipos de RRHH a mejorar el onboarding, medir el clima
          laboral y visualizar las métricas que realmente importan — en un solo lugar.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link to="/register"><Button size="lg">Empezar gratis <ArrowRight className="ml-2 h-4 w-4" /></Button></Link>
          <Link to="/dashboard"><Button size="lg" variant="outline">Ver demo en vivo</Button></Link>
        </div>
        <p className="mt-4 text-xs text-muted-foreground">Prueba gratis de 14 días · Sin tarjeta de crédito</p>

        <div className="mx-auto mt-16 max-w-5xl">
          <MockDashboard />
        </div>
      </div>
    </section>
  );
}

function MockDashboard() {
  return (
    <Card className="overflow-hidden border-border/60 p-0 shadow-2xl shadow-primary/10">
      <div className="flex items-center gap-2 border-b border-border bg-muted/40 px-4 py-3">
        <div className="flex gap-1.5">
          <span className="h-2.5 w-2.5 rounded-full bg-destructive/60" />
          <span className="h-2.5 w-2.5 rounded-full bg-warning/80" />
          <span className="h-2.5 w-2.5 rounded-full bg-success/80" />
        </div>
        <div className="ml-3 text-xs text-muted-foreground">app.huma.io/dashboard</div>
      </div>
      <div className="grid grid-cols-12 gap-4 p-6 text-left">
        <div className="col-span-12 grid grid-cols-2 gap-4 md:col-span-8 md:grid-cols-3">
          {[
            { label: "Ingresos", v: "142", d: "+12%" },
            { label: "Rotación", v: "8.4%", d: "-1.2%" },
            { label: "Satisfacción", v: "4.3 / 5", d: "+0.2" },
          ].map((k) => (
            <div key={k.label} className="rounded-lg border border-border bg-card p-4">
              <p className="text-xs text-muted-foreground">{k.label}</p>
              <p className="mt-2 text-2xl font-semibold">{k.v}</p>
              <p className="mt-1 text-xs text-success-foreground"><span className="rounded bg-success/40 px-1.5 py-0.5">{k.d}</span></p>
            </div>
          ))}
          <div className="col-span-2 rounded-lg border border-border bg-card p-4 md:col-span-3">
            <div className="mb-3 flex items-center justify-between">
              <p className="text-sm font-medium">Evolución mensual</p>
              <span className="text-xs text-muted-foreground">Últimos 12 meses</span>
            </div>
            <div className="flex h-32 items-end gap-1.5">
              {[30, 45, 55, 40, 70, 60, 85, 75, 55, 65, 50, 35].map((h, i) => (
                <div key={i} className="flex-1 rounded-t bg-gradient-to-t from-primary/40 to-primary" style={{ height: `${h}%` }} />
              ))}
            </div>
          </div>
        </div>
        <div className="col-span-12 space-y-3 md:col-span-4">
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-sm font-medium">Onboarding</p>
            <p className="mt-1 text-xs text-muted-foreground">17 nuevos ingresos este mes</p>
            <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-muted">
              <div className="h-full w-[68%] rounded-full bg-primary" />
            </div>
            <p className="mt-2 text-xs text-muted-foreground">68% de checklists completos</p>
          </div>
          <div className="rounded-lg border border-border bg-card p-4">
            <p className="text-sm font-medium">Clima por equipo</p>
            <div className="mt-3 space-y-2">
              {[["Diseño", 92], ["Ingeniería", 86], ["Ventas", 71]].map(([n, v]) => (
                <div key={n as string} className="flex items-center gap-2 text-xs">
                  <span className="w-20 text-muted-foreground">{n}</span>
                  <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted">
                    <div className="h-full rounded-full bg-chart-2" style={{ width: `${v}%` }} />
                  </div>
                  <span className="w-8 text-right">{v}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ============== FEATURES — organic, dynamic layout ============== */

type Feature = {
  emoji: string;
  title: string;
  desc: string;
  tint: string;
  glow: string;
  className: string;
};

function Features() {
  const items: Feature[] = [
    {
      emoji: "🪄",
      title: "Onboarding inteligente",
      desc: "Checklists, documentos y bienvenidas automatizadas con mails programados y templates personalizables.",
      tint: "#E9D5FF",
      glow: "oklch(0.72 0.16 295 / 0.25)",
      className: "md:col-span-5 md:row-span-2 md:translate-y-0",
    },
    {
      emoji: "📊",
      title: "Insights y datos",
      desc: "Métricas que importan: ingresos, bajas, rotación y evolución del equipo en tiempo real.",
      tint: "#9de5de",
      glow: "oklch(0.85 0.08 195 / 0.3)",
      className: "md:col-span-4 md:translate-y-8",
    },
    {
      emoji: "💬",
      title: "Encuestas de clima",
      desc: "Templates de clima, onboarding y motivos de baja, segmentados por antigüedad o área.",
      tint: "#dbf4d6",
      glow: "oklch(0.9 0.1 145 / 0.3)",
      className: "md:col-span-3 md:-translate-y-4",
    },
    {
      emoji: "📅",
      title: "Calendarios",
      desc: "Ingresos, aniversarios y cumpleaños del equipo en un solo lugar.",
      tint: "#F6E7A1",
      glow: "oklch(0.9 0.13 95 / 0.3)",
      className: "md:col-span-3 md:translate-y-4",
    },
    {
      emoji: "🧠",
      title: "Resúmenes inteligentes",
      desc: "Análisis automáticos de métricas y encuestas para detectar tendencias antes de que aparezcan.",
      tint: "#896bcf",
      glow: "oklch(0.6 0.18 295 / 0.3)",
      className: "md:col-span-4 md:-translate-y-6",
    },
  ];

  return (
    <section id="producto" className="relative overflow-hidden border-t border-border/40 bg-background py-28">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-[5%] top-20 h-72 w-72 rounded-full bg-[#E9D5FF]/60 blur-3xl" />
        <div className="absolute right-[8%] top-1/3 h-80 w-80 rounded-full bg-[#9de5de]/40 blur-3xl" />
        <div className="absolute bottom-10 left-1/3 h-72 w-72 rounded-full bg-[#F6E7A1]/40 blur-3xl" />
        <div className="absolute right-1/4 bottom-20 h-60 w-60 rounded-full bg-[#dbf4d6]/50 blur-3xl" />
      </div>

      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-20 text-center">
          <h2 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            El termómetro real de cómo está tu equipo.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-muted-foreground">
            Todo lo que necesitás en una sola herramienta.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-6 md:grid-cols-12">
          {items.map((f, idx) => (
            <FeatureBlock key={f.title} f={f} large={idx === 0} />
          ))}
        </div>
      </div>
    </section>
  );
}

function FeatureBlock({ f, large }: { f: Feature; large?: boolean }) {
  return (
    <div
      className={`group relative overflow-hidden rounded-[2rem] border border-border/40 bg-card/70 p-7 backdrop-blur-sm transition-all duration-500 ease-out hover:-translate-y-2 hover:scale-[1.02] hover:border-primary/30 hover:shadow-[0_24px_70px_-20px_var(--feat-glow)] ${f.className} ${large ? "md:p-10" : ""}`}
      style={{ ["--feat-glow" as string]: f.glow }}
    >
      <div
        className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
        style={{ background: `radial-gradient(80% 100% at 20% 0%, ${f.tint}80, transparent 70%)` }}
      />
      <div
        className="pointer-events-none absolute -right-10 -top-10 h-32 w-32 rounded-full opacity-30 blur-2xl transition-all duration-700 group-hover:scale-150 group-hover:opacity-60"
        style={{ background: f.tint }}
      />
      <span
        className={`inline-flex shrink-0 items-center justify-center rounded-2xl shadow-sm transition-transform duration-500 group-hover:scale-110 group-hover:rotate-[-6deg] ${large ? "h-20 w-20 text-5xl" : "h-14 w-14 text-3xl"}`}
        style={{ backgroundColor: `${f.tint}cc` }}
      >
        {f.emoji}
      </span>
      <h3 className={`mt-5 font-semibold tracking-tight text-foreground transition-colors duration-300 group-hover:text-primary ${large ? "text-2xl" : "text-lg"}`}>
        {f.title}
      </h3>
      <p className={`mt-2 leading-relaxed text-muted-foreground transition-colors duration-300 group-hover:text-foreground/80 ${large ? "text-base" : "text-sm"}`}>
        {f.desc}
      </p>
    </div>
  );
}

function Metrics() {
  const stats = [
    { v: "−42%", l: "tiempo de onboarding" },
    { v: "+0.4", l: "puntos de satisfacción" },
    { v: "98%", l: "respuestas anónimas" },
    { v: "12 min", l: "para poner HUMA en marcha" },
  ];
  return (
    <section className="py-20">
      <div className="mx-auto grid max-w-6xl grid-cols-2 gap-8 px-6 md:grid-cols-4">
        {stats.map((s) => (
          <div key={s.l} className="text-center">
            <p className="text-4xl font-semibold text-primary">{s.v}</p>
            <p className="mt-2 text-sm text-muted-foreground">{s.l}</p>
          </div>
        ))}
      </div>
    </section>
  );
}

/* ============== TESTIMONIALS ============== */

type Testimonial = {
  q: string;
  name: string;
  role: string;
  company: string;
  country: string;
  flag: string;
  initials: string;
  bg: string;
  fg: string;
};

function TestimonialCard({ t }: { t: Testimonial }) {
  return (
    <div
      className="group relative flex w-[340px] shrink-0 flex-col items-center rounded-[2rem] border border-border/40 px-6 pb-6 pt-14 text-center shadow-sm transition-all duration-500 hover:-translate-y-1 hover:shadow-[0_20px_50px_-15px_rgba(110,27,135,0.3)] sm:w-[360px]"
      style={{ backgroundColor: t.bg, color: t.fg }}
    >
      <div className="absolute -top-9">
        <div
          className="grid h-[72px] w-[72px] place-items-center rounded-full border-4 border-background text-xl font-semibold shadow-md"
          style={{ backgroundColor: t.fg, color: t.bg }}
        >
          {t.initials}
        </div>
      </div>
      <p className="text-sm leading-relaxed opacity-90">"{t.q}"</p>
      <div className="mt-5 space-y-0.5">
        <p className="text-sm font-semibold">{t.name}</p>
        <p className="text-xs opacity-75">{t.role} — {t.company}</p>
        <p className="mt-1 text-xs opacity-75"><span className="mr-1">{t.flag}</span>{t.country}</p>
      </div>
    </div>
  );
}

function Testimonials() {
  const palette = [
    { bg: "#6e1b87", fg: "#ffffff" },
    { bg: "#896bcf", fg: "#ffffff" },
    { bg: "#9de5de", fg: "#1a2e2c" },
    { bg: "#dbf4d6", fg: "#1f3a1d" },
    { bg: "#896bcf", fg: "#ffffff" },
    { bg: "#6e1b87", fg: "#ffffff" },
  ];
  const base = [
    { q: "Reducimos el trabajo administrativo del onboarding un 60% en el primer mes. Y los nuevos ingresos lo aman.", name: "Sofía Martínez", role: "People Manager", company: "Nuvex", country: "Argentina", flag: "🇦🇷", initials: "SM" },
    { q: "Por fin un producto de RRHH que no parece de 2006. Los dashboards son hermosos y útiles.", name: "James Rivera", role: "CHRO", company: "Lumen Labs", country: "México", flag: "🇲🇽", initials: "JR" },
    { q: "Las encuestas son realmente anónimas y los managers actúan sobre los datos.", name: "Aiko Suzuki", role: "People Ops", company: "Kasa", country: "España", flag: "🇪🇸", initials: "AS" },
    { q: "Detectamos un problema de clima en ventas antes de que se nos fuera nadie. Un cambio total.", name: "Lucía Gómez", role: "Head of Talent", company: "Brio", country: "Colombia", flag: "🇨🇴", initials: "LG" },
    { q: "HUMA se sintió cálido desde el primer día. El equipo lo usa sin que tengamos que insistir.", name: "Tomás Pereira", role: "People Lead", company: "Orbita", country: "Uruguay", flag: "🇺🇾", initials: "TP" },
    { q: "Los resúmenes inteligentes me ahorran horas cada trimestre. Es como tener un analista extra.", name: "Camila Rojas", role: "HR Director", company: "Vento", country: "Chile", flag: "🇨🇱", initials: "CR" },
  ];
  const items: Testimonial[] = base.map((b, i) => ({ ...b, ...palette[i] }));
  const loop = [...items, ...items];

  return (
    <section
      id="clientes"
      className="relative overflow-hidden py-24"
      style={{ background: "linear-gradient(135deg, #dbf4d6 0%, #ffffff 45%, #f0e4f7 75%, #6e1b87 160%)" }}
    >
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Personas que confían en{" "}
            <span className="bg-gradient-to-r from-[#6e1b87] via-[#896bcf] to-[#9de5de] bg-clip-text text-5xl font-extrabold tracking-tight text-transparent sm:text-6xl">
              HUMA
            </span>
          </h2>
        </div>
      </div>

      <div className="marquee-mask mt-14 overflow-hidden">
        <div className="animate-marquee flex w-max gap-6 pt-12">
          {loop.map((t, i) => (
            <TestimonialCard key={`${t.name}-${i}`} t={t} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============== PRICING ============== */

function Pricing() {
  const tiers = [
    {
      name: "Plan Prueba",
      price: "Gratis",
      suffix: "",
      tag: "2 meses",
      desc: "Probá la plataforma durante 2 meses. La única condición es responder una encuesta cada 15 días con tu feedback.",
      features: ["Onboarding", "Analytics", "Encuestas", "Calendarios", "Resúmenes inteligentes"],
      cta: "Empezar prueba",
      gradient: "linear-gradient(160deg, #dbf4d6 0%, #ffffff 100%)",
      accent: "#1f3a1d",
    },
    {
      name: "Gold",
      price: "USD 3",
      suffix: "/persona/mes",
      tag: "Hasta 20 personas",
      desc: "Para equipos pequeños que quieren toda la magia de HUMA.",
      features: ["Onboarding", "Analytics", "Calendarios", "Encuestas", "Resúmenes inteligentes"],
      cta: "Elegir Gold",
      gradient: "linear-gradient(160deg, #F6E7A1 0%, #fff7d6 60%, #ffffff 100%)",
      accent: "#7a5a00",
      featured: true,
    },
    {
      name: "Platinum",
      price: "USD 6",
      suffix: "/persona/mes",
      tag: "Hasta 100 personas",
      desc: "Para equipos en crecimiento que necesitan escala y datos.",
      features: ["Onboarding", "Analytics", "Calendarios", "Encuestas", "Resúmenes inteligentes"],
      cta: "Elegir Platinum",
      gradient: "linear-gradient(160deg, #896bcf 0%, #6e1b87 100%)",
      accent: "#ffffff",
      dark: true,
    },
  ];

  return (
    <section id="precios" className="relative border-t border-border/40 bg-background py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">Precios</h2>
          <p className="mt-4 text-muted-foreground">Pagás solo por empleados activos y cancelás cuando quieras.</p>
        </div>

        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {tiers.map((t) => (
            <div
              key={t.name}
              className={`group relative overflow-hidden rounded-[2rem] border border-border/40 p-8 shadow-[0_10px_40px_-15px_rgba(110,27,135,0.15)] transition-all duration-500 hover:-translate-y-2 hover:shadow-[0_25px_70px_-20px_rgba(110,27,135,0.35)] ${t.featured ? "md:scale-[1.03]" : ""}`}
              style={{ background: t.gradient, color: t.accent }}
            >
              {t.featured && (
                <span className="absolute right-6 top-6 rounded-full bg-white/80 px-3 py-1 text-xs font-medium text-[#7a5a00] shadow-sm backdrop-blur">
                  Más elegido
                </span>
              )}
              <p className="text-sm font-medium opacity-80">{t.name}</p>
              <p className="mt-4 text-5xl font-bold tracking-tight">
                {t.price}
                <span className="ml-1 text-base font-normal opacity-70">{t.suffix}</span>
              </p>
              <p className="mt-1 text-sm font-medium opacity-80">{t.tag}</p>
              <p className="mt-4 text-sm leading-relaxed opacity-85">{t.desc}</p>
              <ul className="mt-6 space-y-2.5 text-sm">
                {t.features.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: t.accent }} />
                    <span className="opacity-90">{f}</span>
                  </li>
                ))}
              </ul>
              <Link to="/register" className="mt-8 block">
                <button
                  className={`w-full rounded-2xl px-5 py-3 text-sm font-medium transition-all hover:scale-[1.02] ${
                    t.dark ? "bg-white text-[#6e1b87] hover:bg-white/90" : "bg-[#6e1b87] text-white hover:bg-[#5a1370]"
                  }`}
                >
                  {t.cta}
                </button>
              </Link>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============== ROI CALCULATOR ============== */

function Calculator() {
  const [employees, setEmployees] = useState(25);

  const stats = useMemo(() => {
    const hoursPerMonth = Math.round(employees * 2.4);
    const savingsPerMonth = Math.round(employees * 38);
    const optimizedHours = Math.round(employees * 1.6);
    const reduction = Math.min(72, Math.round(35 + employees * 0.35));
    return { hoursPerMonth, savingsPerMonth, optimizedHours, reduction };
  }, [employees]);

  return (
    <section className="relative overflow-hidden py-28">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-[10%] top-10 h-80 w-80 rounded-full bg-[#896bcf]/30 blur-3xl" />
        <div className="absolute right-[5%] bottom-10 h-96 w-96 rounded-full bg-[#6e1b87]/20 blur-3xl" />
      </div>

      <div className="mx-auto grid max-w-6xl items-center gap-12 px-6 md:grid-cols-2">
        <div>
          <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Transformá tu <span className="bg-gradient-to-r from-[#6e1b87] to-[#896bcf] bg-clip-text text-transparent">onboarding</span> hoy
          </h2>
          <p className="mt-5 max-w-md text-lg text-muted-foreground">
            Descubrí cuánto tiempo y dinero puede ahorrar tu empresa con una experiencia de integración diseñada para PYMEs.
          </p>
          <div className="mt-8 flex items-center gap-3 text-sm text-muted-foreground">
            <Sparkles className="h-4 w-4 text-primary" />
            Movés el slider y los números se ajustan en vivo.
          </div>
        </div>

        <div
          className="relative rounded-[2.5rem] border border-white/30 p-8 shadow-[0_30px_80px_-20px_rgba(110,27,135,0.45)] backdrop-blur-2xl"
          style={{
            background: "linear-gradient(160deg, rgba(137,107,207,0.85) 0%, rgba(110,27,135,0.9) 100%)",
            color: "#ffffff",
          }}
        >
          <div className="pointer-events-none absolute -right-10 -top-10 h-40 w-40 rounded-full bg-white/20 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-10 -left-10 h-40 w-40 rounded-full bg-[#9de5de]/30 blur-3xl" />

          <p className="text-xs uppercase tracking-widest text-white/70">Cantidad de empleados</p>
          <div className="mt-2 flex items-baseline justify-between">
            <p className="text-6xl font-bold tracking-tight">{employees}</p>
            <p className="text-sm text-white/70">personas</p>
          </div>

          <div className="mt-6">
            <Slider
              value={[employees]}
              min={5}
              max={200}
              step={1}
              onValueChange={(v) => setEmployees(v[0])}
              className="[&_[data-slot=slider-track]]:bg-white/20 [&_[data-slot=slider-range]]:bg-white [&_[data-slot=slider-thumb]]:h-6 [&_[data-slot=slider-thumb]]:w-6 [&_[data-slot=slider-thumb]]:border-white [&_[data-slot=slider-thumb]]:bg-white"
            />
            <div className="mt-2 flex justify-between text-xs text-white/60">
              <span>5</span><span>200</span>
            </div>
          </div>

          <div className="mt-8 grid grid-cols-2 gap-3">
            <Stat label="Horas ahorradas / mes" value={`${stats.hoursPerMonth}h`} />
            <Stat label="Ahorro mensual" value={`$${stats.savingsPerMonth}`} />
            <Stat label="Tiempo optimizado" value={`${stats.optimizedHours}h`} />
            <Stat label="Reducción operativa" value={`${stats.reduction}%`} />
          </div>
        </div>
      </div>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-2xl border border-white/15 bg-white/10 p-4 backdrop-blur-md transition-all hover:scale-[1.03] hover:bg-white/15">
      <p className="text-2xl font-bold tracking-tight">{value}</p>
      <p className="mt-1 text-xs text-white/70">{label}</p>
    </div>
  );
}

/* ============== FINAL CTA ============== */

function FinalCTA() {
  return (
    <section
      className="relative overflow-hidden py-28"
      style={{
        background:
          "linear-gradient(135deg, #dbf4d6 0%, #9de5de 30%, #896bcf 65%, #6e1b87 100%)",
      }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-[10%] top-10 h-72 w-72 rounded-full bg-white/20 blur-3xl" />
        <div className="absolute right-[10%] bottom-10 h-80 w-80 rounded-full bg-[#dbf4d6]/30 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-5xl px-6 text-center text-white">
        <h2 className="text-4xl font-extrabold uppercase leading-tight tracking-tight sm:text-6xl">
          Lleva calma y claridad a tu equipo,
          <br />
          <span className="bg-gradient-to-r from-white via-[#dbf4d6] to-[#9de5de] bg-clip-text text-transparent">
            sumate vos también a HUMA
          </span>
        </h2>

        <p className="mt-8 text-lg font-medium uppercase tracking-[0.3em] text-white/90">
          Contactanos
        </p>

        <div className="mt-8 flex items-center justify-center gap-5">
          <SocialIcon href="mailto:hola@huma.io" label="Email"><Mail className="h-5 w-5" /></SocialIcon>
          <SocialIcon href="https://wa.me/" label="WhatsApp"><MessageCircle className="h-5 w-5" /></SocialIcon>
          <SocialIcon href="https://instagram.com" label="Instagram"><Instagram className="h-5 w-5" /></SocialIcon>
        </div>
      </div>
    </section>
  );
}

function SocialIcon({ href, label, children }: { href: string; label: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      aria-label={label}
      target="_blank"
      rel="noreferrer"
      className="grid h-14 w-14 place-items-center rounded-2xl border border-white/30 bg-white/15 text-white backdrop-blur-md transition-all duration-300 hover:-translate-y-1 hover:scale-110 hover:bg-white hover:text-[#6e1b87] hover:shadow-[0_15px_40px_-10px_rgba(0,0,0,0.3)]"
    >
      {children}
    </a>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border py-10">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-sm text-muted-foreground md:flex-row">
        <div className="flex items-center gap-2">
          <div className="grid h-6 w-6 place-items-center rounded-md bg-primary text-primary-foreground text-xs font-bold">H</div>
          <p>© 2026 HUMA Labs. Hecho con cariño para equipos de Personas.</p>
        </div>
        <div className="flex gap-6">
          <a href="#" className="hover:text-foreground">Privacidad</a>
          <a href="#" className="hover:text-foreground">Términos</a>
          <a href="#" className="hover:text-foreground">Seguridad</a>
        </div>
      </div>
    </footer>
  );
}

function Landing() {
  return (
    <div className="min-h-screen bg-background">
      <Nav />
      <main>
        <Hero />
        <Metrics />
        <Features />
        <Testimonials />
        <Pricing />
        <Calculator />
        <FinalCTA />
      </main>
      <Footer />
    </div>
  );
}

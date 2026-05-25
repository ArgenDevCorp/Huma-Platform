import { createFileRoute, Link } from "@tanstack/react-router";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ThemeToggle } from "@/components/theme-toggle";
import {
  ArrowRight, BarChart3, CheckCircle2, ClipboardList,
  HeartPulse, Shield, Sparkles, Users, Calendar, LineChart,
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
    </Card>
  );
}

function Features() {
  const items = [
    {
      emoji: "🪄",
      title: "Onboarding que enamora",
      desc: "Checklists, documentos y bienvenidas automatizadas con mails programados y templates personalizables.",
      tint: "oklch(0.92 0.07 300 / 0.55)",
      glow: "oklch(0.72 0.16 295 / 0.18)",
    },
    {
      emoji: "📊",
      title: "Insights que hablan tu idioma",
      desc: "Cargá tu planilla de personal y obtené las métricas que importan: ingresos, bajas, rotación y evolución del equipo.",
      tint: "oklch(0.93 0.08 175 / 0.6)",
      glow: "oklch(0.82 0.12 175 / 0.2)",
    },
    {
      emoji: "💬",
      title: "Encuestas que escuchan de verdad",
      desc: "Templates de clima, onboarding, satisfacción y motivos de baja segmentados por antigüedad o área.",
      tint: "oklch(0.94 0.08 145 / 0.6)",
      glow: "oklch(0.85 0.12 145 / 0.2)",
    },
    {
      emoji: "📅",
      title: "Calendarios con corazón",
      desc: "Organizá ingresos, eventos importantes, aniversarios y cumpleaños del equipo en un solo lugar.",
      tint: "oklch(0.95 0.1 95 / 0.6)",
      glow: "oklch(0.88 0.13 95 / 0.22)",
    },
    {
      emoji: "🧠",
      title: "Resúmenes inteligentes",
      desc: "Análisis automáticos de métricas y encuestas para detectar tendencias y oportunidades antes de que aparezcan.",
      tint: "oklch(0.93 0.06 35 / 0.6)",
      glow: "oklch(0.82 0.12 35 / 0.2)",
    },
  ];

  return (
    <section id="producto" className="relative overflow-hidden border-t border-border/40 bg-background py-28">
      <div className="pointer-events-none absolute inset-0 -z-10">
        <div className="absolute left-[10%] top-20 h-72 w-72 rounded-full bg-[oklch(0.92_0.07_300/0.4)] blur-3xl" />
        <div className="absolute right-[8%] top-1/2 h-80 w-80 rounded-full bg-[oklch(0.93_0.08_175/0.35)] blur-3xl" />
        <div className="absolute bottom-10 left-1/3 h-64 w-64 rounded-full bg-[oklch(0.95_0.1_95/0.35)] blur-3xl" />
      </div>

      <div className="mx-auto max-w-4xl px-6">
        <div className="mb-20 text-center">
          <h2 className="text-4xl font-semibold tracking-tight text-foreground sm:text-5xl">
            El termómetro real de cómo está tu equipo.
          </h2>
          <p className="mx-auto mt-5 max-w-xl text-lg text-muted-foreground">
            Todo lo que necesitás en una sola herramienta.
          </p>
        </div>

        <div className="flex flex-col gap-5">
          {items.map((f) => (
            <div
              key={f.title}
              className="group relative flex items-start gap-6 overflow-hidden rounded-[2rem] border border-border/40 bg-card/70 px-8 py-8 backdrop-blur-sm transition-all duration-500 ease-out hover:-translate-y-1 hover:border-primary/30 hover:shadow-[0_20px_60px_-20px_var(--feat-glow)] sm:items-center sm:gap-8"
              style={{ ["--feat-glow" as string]: f.glow }}
            >
              <div
                className="pointer-events-none absolute inset-0 -z-10 opacity-0 transition-opacity duration-500 group-hover:opacity-100"
                style={{ background: `radial-gradient(60% 80% at 0% 50%, ${f.tint}, transparent 70%)` }}
              />
              <span
                className="mt-0.5 flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-3xl shadow-sm transition-transform duration-500 group-hover:scale-110 group-hover:rotate-[-3deg] sm:mt-0"
                style={{ backgroundColor: f.tint }}
              >
                {f.emoji}
              </span>
              <div className="flex-1">
                <h3 className="text-lg font-semibold tracking-tight text-foreground transition-colors duration-300 group-hover:text-primary">
                  {f.title}
                </h3>
                <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground transition-colors duration-300 group-hover:text-foreground/80">
                  {f.desc}
                </p>
              </div>
            </div>
          ))}
        </div>
      </div>
    </section>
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

type Testimonial = {
  q: string;
  name: string;
  role: string;
  company: string;
  country: string;
  flag: string;
  initials: string;
  photo?: string;
  tint: string;
};

function TestimonialCard({ t }: { t: Testimonial }) {
  return (
    <div
      className="group relative flex w-[340px] shrink-0 flex-col items-center rounded-[2rem] border border-border/50 bg-card/80 px-6 pb-6 pt-14 text-center shadow-sm backdrop-blur-sm transition-all duration-500 hover:-translate-y-1 hover:border-primary/30 hover:shadow-[0_20px_50px_-15px_oklch(0.72_0.16_295/0.25)] sm:w-[360px]"
      style={{ background: `linear-gradient(180deg, ${t.tint}, var(--card) 60%)` }}
    >
      <div className="absolute -top-9">
        {t.photo ? (
          <img src={t.photo} alt={t.name} className="h-[72px] w-[72px] rounded-full border-4 border-background object-cover shadow-md" />
        ) : (
          <div className="grid h-[72px] w-[72px] place-items-center rounded-full border-4 border-background bg-gradient-to-br from-primary to-[oklch(0.78_0.14_320)] text-xl font-semibold text-primary-foreground shadow-md">
            {t.initials}
          </div>
        )}
      </div>
      <p className="text-sm leading-relaxed text-foreground/90">"{t.q}"</p>
      <div className="mt-5 space-y-0.5">
        <p className="text-sm font-semibold text-foreground">{t.name}</p>
        <p className="text-xs text-muted-foreground">{t.role} — {t.company}</p>
        <p className="mt-1 text-xs text-muted-foreground"><span className="mr-1">{t.flag}</span>{t.country}</p>
      </div>
    </div>
  );
}

function Testimonials() {
  const items: Testimonial[] = [
    { q: "Reducimos el trabajo administrativo del onboarding un 60% en el primer mes. Y los nuevos ingresos lo aman.", name: "Sofía Martínez", role: "People Manager", company: "Nuvex", country: "Argentina", flag: "🇦🇷", initials: "SM", tint: "oklch(0.92 0.07 300 / 0.45)" },
    { q: "Por fin un producto de RRHH que no parece de 2006. Los dashboards son hermosos y útiles.", name: "James Rivera", role: "CHRO", company: "Lumen Labs", country: "México", flag: "🇲🇽", initials: "JR", tint: "oklch(0.93 0.08 175 / 0.5)" },
    { q: "Las encuestas son realmente anónimas y los managers actúan sobre los datos.", name: "Aiko Suzuki", role: "People Ops", company: "Kasa", country: "España", flag: "🇪🇸", initials: "AS", tint: "oklch(0.95 0.1 95 / 0.5)" },
    { q: "Detectamos un problema de clima en ventas antes de que se nos fuera nadie. Un cambio total.", name: "Lucía Gómez", role: "Head of Talent", company: "Brio", country: "Colombia", flag: "🇨🇴", initials: "LG", tint: "oklch(0.94 0.08 145 / 0.5)" },
    { q: "HUMA se sintió cálido desde el primer día. El equipo lo usa sin que tengamos que insistir.", name: "Tomás Pereira", role: "People Lead", company: "Orbita", country: "Uruguay", flag: "🇺🇾", initials: "TP", tint: "oklch(0.93 0.06 35 / 0.5)" },
    { q: "Los resúmenes inteligentes me ahorran horas cada trimestre. Es como tener un analista extra.", name: "Camila Rojas", role: "HR Director", company: "Vento", country: "Chile", flag: "🇨🇱", initials: "CR", tint: "oklch(0.92 0.07 300 / 0.5)" },
  ];

  const loop = [...items, ...items];

  return (
    <section id="clientes" className="overflow-hidden py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">
            Personas que confían en{" "}
            <span className="bg-gradient-to-r from-[oklch(0.55_0.18_295)] via-[oklch(0.68_0.2_315)] to-[oklch(0.78_0.14_175)] bg-clip-text text-5xl font-extrabold tracking-tight text-transparent sm:text-6xl">
              HUMA
            </span>
          </h2>
          <p className="mt-4 text-muted-foreground">Equipos de RRHH en toda Latinoamérica ya lo están usando.</p>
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

function Pricing() {
  const tiers = [
    { name: "Starter", price: "€0", desc: "Para equipos de hasta 15.", features: ["Checklists de onboarding", "Analítica básica", "1 encuesta activa"], cta: "Empezar gratis" },
    { name: "Growth", price: "€6", suffix: "/empleado/mes", desc: "Para equipos en crecimiento.", features: ["Encuestas ilimitadas", "Analítica completa", "Resúmenes inteligentes", "Slack y email"], cta: "Iniciar prueba", featured: true },
    { name: "Enterprise", price: "A medida", desc: "SSO, seguridad y SLAs.", features: ["SSO y SCIM", "Logs de auditoría", "CSM dedicado"], cta: "Hablar con ventas" },
  ];
  return (
    <section id="precios" className="border-t border-border bg-muted/40 py-24">
      <div className="mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Precios simples y justos</h2>
          <p className="mt-4 text-muted-foreground">Pagás solo por empleados activos. Cancelás cuando quieras.</p>
        </div>
        <div className="mt-14 grid gap-6 md:grid-cols-3">
          {tiers.map((t) => (
            <Card key={t.name} className={`relative p-6 ${t.featured ? "border-primary shadow-lg shadow-primary/10" : ""}`}>
              {t.featured && <Badge className="absolute -top-3 left-6">Más elegido</Badge>}
              <p className="text-sm font-medium text-muted-foreground">{t.name}</p>
              <p className="mt-3 text-4xl font-semibold">
                {t.price}<span className="text-base font-normal text-muted-foreground">{t.suffix ?? ""}</span>
              </p>
              <p className="mt-2 text-sm text-muted-foreground">{t.desc}</p>
              <ul className="mt-6 space-y-2 text-sm">
                {t.features.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 text-primary" /> {f}
                  </li>
                ))}
              </ul>
              <Link to="/register" className="mt-6 block">
                <Button className="w-full" variant={t.featured ? "default" : "outline"}>{t.cta}</Button>
              </Link>
            </Card>
          ))}
        </div>
      </div>
    </section>
  );
}

function CTA() {
  return (
    <section className="py-24">
      <div className="mx-auto max-w-4xl px-6">
        <Card className="overflow-hidden bg-gradient-to-br from-primary to-primary/70 p-12 text-center text-primary-foreground">
          <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">Llevá calma y claridad a tu equipo de Personas.</h2>
          <p className="mx-auto mt-3 max-w-xl text-primary-foreground/80">Probá HUMA gratis por 14 días. Lo configurás en menos de 10 minutos.</p>
          <div className="mt-8 flex justify-center gap-3">
            <Link to="/register"><Button size="lg" variant="secondary">Crear cuenta gratis</Button></Link>
          </div>
        </Card>
      </div>
    </section>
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
        <CTA />
      </main>
      <Footer />
    </div>
  );
}

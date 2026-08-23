import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";

import { CheckCircle2, Sparkles, Mail, Clock, MoreHorizontal, TrendingUp, TrendingDown } from "lucide-react";
import { HumaLogo } from "@/components/huma-logo";
import { HeroDecor } from "@/components/hero-decor";

// Reemplazar por el link real del Google Form cuando esté creado.
const HUMA_FORM_URL = "https://forms.gle/REEMPLAZAR-HUMA";


export const Route = createFileRoute("/")({
  component: Landing,
  head: () => ({
    meta: [
      { title: "HUMA — Recursos Humanos, más simple. Más inteligente." },
      {
        name: "description",
        content:
          "HUMA conecta onboarding, nómina, legajos, documentos, encuestas y analytics de RRHH en un solo lugar.",
      },
      { property: "og:title", content: "HUMA — Recursos Humanos, más simple. Más inteligente." },
      {
        property: "og:description",
        content:
          "Gestioná cada etapa de la experiencia de tus colaboradores desde un solo lugar.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
});

/* ============== NAV ============== */

function useScrollProgress() {
  const [p, setP] = useState(0);
  useEffect(() => {
    const onScroll = () => {
      const h = document.documentElement;
      const total = h.scrollHeight - h.clientHeight;
      setP(total > 0 ? Math.min(1, Math.max(0, h.scrollTop / total)) : 0);
    };
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);
  return p;
}

function smoothScrollTo(id: string) {
  const el = document.getElementById(id);
  if (el) el.scrollIntoView({ behavior: "smooth", block: "start" });
}

function Nav() {
  const progress = useScrollProgress();
  const handle = (id: string) => (e: React.MouseEvent) => {
    e.preventDefault();
    smoothScrollTo(id);
  };
  return (
    <header className="sticky top-0 z-40 border-b border-border/60 bg-background/70 backdrop-blur-md">
      <div className="mx-auto flex h-24 max-w-7xl items-center justify-between px-6">
        <Link to="/" className="flex items-center">
          <HumaLogo size="lg" />
        </Link>
        <nav className="hidden items-center gap-10 text-base font-medium text-muted-foreground md:flex">
          <a href="#producto" onClick={handle("producto")} className="transition-colors hover:text-foreground">
            Producto
          </a>
          <a href="#precios" onClick={handle("precios")} className="transition-colors hover:text-foreground">
            Precios
          </a>
          <a href="#contacto" onClick={handle("contacto")} className="transition-colors hover:text-foreground">
            Contacto
          </a>
        </nav>
        <div className="flex items-center gap-3">
          <Link to="/login">
            <Button variant="ghost" className="h-10 text-sm font-medium">
              Iniciar sesión
            </Button>
          </Link>
          <a href={HUMA_FORM_URL} target="_blank" rel="noopener noreferrer">
            <Button
              className="h-10 rounded-full bg-gradient-to-r from-[#6e1b87] to-[#896bcf] px-6 text-sm font-semibold text-white shadow-md shadow-[#896bcf]/30 hover:opacity-95"
            >
              Quiero ser parte
            </Button>
          </a>
        </div>
      </div>

      {/* Scroll progress bar */}
      <div className="relative h-[3px] w-full bg-transparent">
        <div
          className="h-full rounded-r-full transition-[width] duration-150 ease-out"
          style={{
            width: `${progress * 100}%`,
            background:
              "linear-gradient(90deg, #c9a8ff 0%, #896bcf 35%, #6e1b87 70%, #4723a3 100%)",
            boxShadow: "0 0 14px rgba(137,107,207,0.55)",
          }}
        />
      </div>
    </header>
  );
}

/* ============== HERO ============== */

function Hero() {
  return (
    <section className="relative overflow-hidden">
      {/* Hero halo: integrates with logo color, fades into background by the headline */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 -z-10 h-[520px]"
        style={{
          background:
            "linear-gradient(180deg, #d9c9ee 0%, #e6dcf3 22%, #f0e8f7 50%, var(--background) 92%)",
        }}
      />
      {/* Organic background decor */}
      <HeroDecor className="z-0" />
      <div className="relative z-10 mx-auto max-w-7xl px-6 py-28 text-center">

        <h1 className="mx-auto max-w-4xl text-5xl font-black leading-[1.05] tracking-tight sm:text-7xl">
          <span
            className="bg-clip-text text-transparent"
            style={{
              backgroundImage:
                "linear-gradient(120deg, #6e1b87 0%, #896bcf 38%, #6fb7a4 78%, #5ea38a 100%)",
            }}
          >
            Entendé cómo se siente tu empresa por dentro.
          </span>
        </h1>
        <p className="mx-auto mt-8 max-w-2xl text-lg leading-relaxed text-muted-foreground">
          HUMA es una plataforma que ayuda a los equipos de RRHH a mejorar el
          onboarding, medir el clima laboral y visualizar las métricas que
          realmente importan, todo en un solo lugar.
        </p>
        <div className="mt-10 flex items-center justify-center">
          <button
            onClick={() => smoothScrollTo("contacto")}
            className="rounded-full bg-gradient-to-r from-[#6e1b87] to-[#896bcf] px-8 py-4 text-base font-semibold text-white shadow-xl shadow-[#896bcf]/30 transition-all hover:-translate-y-0.5 hover:scale-[1.02] hover:shadow-2xl hover:shadow-[#6e1b87]/40"
          >
            Contactarme con HUMA
          </button>
        </div>
      </div>
    </section>
  );
}

/* ============== FEATURES ============== */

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
    <section id="producto" className="relative overflow-hidden border-t border-border/40 py-28">
      <div className="pointer-events-none absolute inset-0 -z-10 bg-background" />
      <HeroDecor className="z-0 opacity-90" />
      <div className="pointer-events-none absolute inset-0 z-0">
        <div className="absolute left-[5%] top-20 h-72 w-72 rounded-full bg-[#E9D5FF]/40 blur-3xl" />
        <div className="absolute right-[8%] top-1/3 h-80 w-80 rounded-full bg-[#dbf4d6]/40 blur-3xl" />
        <div className="absolute bottom-10 left-1/3 h-72 w-72 rounded-full bg-[#d4e0cc]/40 blur-3xl" />
        <div className="absolute right-1/4 bottom-20 h-60 w-60 rounded-full bg-[#8d64c6]/25 blur-3xl" />
      </div>


      <div className="relative z-10 mx-auto max-w-6xl px-6">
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

/* ============== PREVIEW: ANALYTICS ============== */

function AnalyticsPreview() {
  const bars = [
    { m: "Ene", in: 14, out: 18, rot: 7.2 },
    { m: "Feb", in: 11, out: 20, rot: 7.8 },
    { m: "Mar", in: 9, out: 24, rot: 8.4 },
    { m: "Abr", in: 13, out: 21, rot: 7.9 },
    { m: "May", in: 15, out: 19, rot: 6.8 },
    { m: "Jun", in: 12, out: 22, rot: 6.1 },
  ];
  const max = 28;
  const rotation = bars.map((b) => b.rot);
  const rotationTrendDown = rotation[rotation.length - 1] < rotation[0];
  const rotColor = rotationTrendDown ? "#1f9d6e" : "#e0524a";
  const teams = [
    { n: "Marketing", v: 28, c: "#896bcf" },
    { n: "Comercial", v: 34, c: "#4723a3" },
    { n: "RRHH", v: 18, c: "#8fe3d2" },
    { n: "Finanzas", v: 20, c: "#F6E7A1" },
  ];
  // Pie segments
  let acc = 0;
  const total = teams.reduce((s, t) => s + t.v, 0);
  const segments = teams.map((t) => {
    const start = (acc / total) * 360;
    acc += t.v;
    const end = (acc / total) * 360;
    return { ...t, start, end };
  });
  const pieBg = segments
    .map((s) => `${s.c} ${s.start}deg ${s.end}deg`)
    .join(", ");

  return (
    <section className="huma-section-a relative overflow-hidden py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-16 text-center">
          <h2 className="mx-auto max-w-4xl text-5xl font-black leading-[1.05] tracking-tight sm:text-7xl">
            <span
              className="bg-clip-text text-transparent"
              style={{
                backgroundImage:
                  "linear-gradient(120deg, #6e1b87 0%, #8d64c6 50%, #c9a8ff 100%)",
              }}
            >
              Así se ve HUMA por dentro
            </span>
          </h2>
        </div>
        <div className="mb-10 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-[#896bcf] dark:text-[#c9a8ff]">People Analytics</p>
          <h3 className="huma-ink mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Tu equipo, en una sola vista.
          </h3>
        </div>

        <div className="huma-glass relative overflow-hidden rounded-[2rem] p-6 shadow-[0_40px_100px_-30px_rgba(71,35,163,0.35)] backdrop-blur-xl sm:p-8">
          <div className="pointer-events-none absolute -right-20 -top-20 h-72 w-72 rounded-full bg-[#6c6af2]/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-20 -left-20 h-72 w-72 rounded-full bg-[#8fe3d2]/30 blur-3xl" />

          {/* Browser chrome */}
          <div className="mb-6 flex items-center gap-2">
            <span className="h-2.5 w-2.5 rounded-full bg-[#ff6b6b]/70" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#ffd66b]/80" />
            <span className="h-2.5 w-2.5 rounded-full bg-[#8fe3d2]" />
            <div className="huma-ink-soft ml-3 text-xs">app.huma.io/analytics</div>
          </div>

          {/* KPI cards */}
          <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
            {[
              { l: "Ingresos", v: "122", delta: 12, good: true },
              { l: "Bajas", v: "22", delta: -10, good: true },
              { l: "Rotación", v: "18%", delta: -4, good: true },
              { l: "Nuevos ingresos", v: "17", delta: 8, good: true },
            ].map((k) => {
              const positive = k.delta > 0;
              const isGood = k.good;
              const badgeBg = isGood
                ? "bg-[#e6f7ee] text-[#1f9d6e] dark:bg-[#1f9d6e]/15 dark:text-[#7fe3b6]"
                : "bg-[#fde9e7] text-[#c44339] dark:bg-[#c44339]/15 dark:text-[#ffb3ad]";
              const Icon = positive ? TrendingUp : TrendingDown;
              return (
                <div
                  key={k.l}
                  className="huma-card rounded-2xl p-5 shadow-[0_8px_30px_-12px_rgba(71,35,163,0.15)] backdrop-blur-md transition-all hover:-translate-y-0.5 hover:shadow-[0_12px_40px_-12px_rgba(71,35,163,0.25)]"
                >
                  <p className="huma-ink-soft text-xs font-medium">{k.l}</p>
                  <p className="huma-ink mt-2 text-4xl font-black tracking-tight">{k.v}</p>
                  <div className={`mt-3 inline-flex items-center gap-1 rounded-full px-2 py-1 text-[11px] font-semibold ${badgeBg}`}>
                    <Icon className="h-3 w-3" />
                    {positive ? "+" : ""}{k.delta}% vs. mes anterior
                  </div>
                </div>
              );
            })}
          </div>

          <div className="mt-6 grid gap-4 md:grid-cols-5">
            {/* Bar + line chart */}
            <div className="huma-card rounded-2xl p-5 shadow-[0_8px_30px_-12px_rgba(71,35,163,0.15)] backdrop-blur-md md:col-span-3">
              <div className="flex items-center justify-between">
                <p className="huma-ink text-sm font-semibold">Ingresos vs bajas</p>
                <div className="huma-ink-soft flex gap-3 text-[10px]">
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#896bcf]" /> Ingresos</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm bg-[#F6E7A1]" /> Bajas</span>
                  <span className="flex items-center gap-1"><span className="h-2 w-2 rounded-sm" style={{ background: rotColor }} /> Rotación %</span>
                </div>
              </div>
              <div className="relative mt-5 h-48">
                <div className="absolute inset-0 flex items-end justify-between gap-3 px-1">
                  {bars.map((b) => (
                    <div key={b.m} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                      <div className="flex h-full w-full items-end justify-center gap-1.5">
                        <div className="w-2/5 rounded-t-md bg-[#896bcf]" style={{ height: `${(b.in / max) * 100}%` }} />
                        <div className="w-2/5 rounded-t-md bg-[#F6E7A1]" style={{ height: `${(b.out / max) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
                <svg viewBox="0 0 600 180" preserveAspectRatio="none" className="absolute inset-0 h-full w-full">
                  <polyline
                    fill="none"
                    stroke={rotColor}
                    strokeWidth="3"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    points={rotation
                      .map((r, i) => `${(i / (rotation.length - 1)) * 580 + 10},${180 - (r / 12) * 160}`)
                      .join(" ")}
                  />
                  {rotation.map((r, i) => (
                    <circle
                      key={i}
                      cx={(i / (rotation.length - 1)) * 580 + 10}
                      cy={180 - (r / 12) * 160}
                      r="4"
                      fill={rotColor}
                    />
                  ))}
                </svg>
              </div>
              <div className="huma-ink-soft mt-2 flex justify-between text-[10px]">
                {bars.map((b) => <span key={b.m}>{b.m}</span>)}
              </div>
            </div>

            {/* Pie chart — protagonist */}
            <div className="huma-card rounded-2xl p-5 shadow-[0_8px_30px_-12px_rgba(71,35,163,0.15)] backdrop-blur-md md:col-span-2">
              <p className="huma-ink text-sm font-semibold">Distribución de personal por área</p>
              <div className="mt-4 flex flex-col items-center gap-4">
                <div
                  className="relative h-52 w-52 shrink-0 rounded-full shadow-[inset_0_0_30px_rgba(71,35,163,0.08)]"
                  style={{ background: `conic-gradient(${pieBg})` }}
                >
                  <div className="absolute inset-[22%] grid place-items-center rounded-full bg-white shadow-sm dark:bg-[#1a1132]">
                    <div className="text-center">
                      <p className="huma-ink text-2xl font-black">{total}</p>
                      <p className="huma-ink-soft text-[10px]">personas</p>
                    </div>
                  </div>
                </div>
                <ul className="grid w-full grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
                  {teams.map((t) => (
                    <li key={t.n} className="flex items-center justify-between">
                      <span className="huma-ink flex items-center gap-2">
                        <span className="h-2.5 w-2.5 rounded-sm" style={{ background: t.c }} />
                        {t.n}
                      </span>
                      <span className="huma-ink-soft font-semibold">{t.v}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ============== PREVIEW: CALENDAR ============== */

function CalendarPreview() {
  const days = Array.from({ length: 35 }, (_, i) => i - 2);
  const events: Record<number, { label: string; color: string; team: string }[]> = {
    8: [{ label: "🎂 Raquel Márquez", color: "#F6E7A1", team: "Comercial" }],
    14: [{ label: "✨ Ingresa Felipe González", color: "#dbf4d6", team: "MKT" }],
    19: [{ label: "🥂 Aniversario Camila Torres", color: "#9de5de", team: "RRHH" }],
    22: [{ label: "🌱 1er mes · Gustavo Indigo", color: "#E9D5FF", team: "Comercial" }],

  };

  const cards = [
    { day: 8, title: "Cumpleaños Raquel Márquez", team: "Team Comercial", color: "#F6E7A1" },
    { day: 14, title: "Ingresa Felipe González", team: "Team MKT", color: "#dbf4d6" },
    { day: 19, title: "Aniversario Camila Torres", team: "Team RRHH", color: "#9de5de" },
    { day: 22, title: "Primer mes en la empresa · Gustavo Indigo", team: "Team Comercial", color: "#E9D5FF" },

  ];

  return (
    <section className="huma-section-b relative overflow-hidden py-24">
      <div className="mx-auto max-w-6xl px-6">
        <div className="mb-10 text-center">

          <p className="text-xs font-bold uppercase tracking-[0.3em] text-[#896bcf] dark:text-[#c9a8ff]">Calendario</p>
          <h3 className="huma-ink mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Nunca más olvides un cumple, un ingreso o un aniversario.
          </h3>
        </div>

        <div className="huma-card rounded-[2rem] p-6 shadow-[0_40px_100px_-30px_rgba(71,35,163,0.25)] backdrop-blur-xl sm:p-8">
          <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="huma-ink-soft text-xs uppercase tracking-widest">Mes</p>
              <p className="huma-ink text-2xl font-bold">Enero</p>
            </div>
            <div className="huma-ink-soft flex flex-wrap gap-2 text-xs">
              <span className="rounded-full bg-[#F6E7A1]/70 px-3 py-1 text-[#5a4a14]">🎂 Cumpleaños</span>
              <span className="rounded-full bg-[#dbf4d6] px-3 py-1 text-[#1f3a1d]">✨ Ingresos</span>
              <span className="rounded-full bg-[#9de5de] px-3 py-1 text-[#0e3a36]">🥂 Aniversario</span>
              <span className="rounded-full bg-[#E9D5FF] px-3 py-1 text-[#3b1758]">🌱 Primer mes en la empresa</span>

            </div>
          </div>

          <div className="huma-ink-soft grid grid-cols-7 gap-2 text-center text-[10px] font-semibold uppercase">
            {["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"].map((d) => (
              <div key={d} className="py-1">{d}</div>
            ))}

          </div>
          <div className="mt-1 grid grid-cols-7 gap-2">
            {days.map((d, i) => {
              const valid = d >= 1 && d <= 31;
              const evs = valid ? events[d] ?? [] : [];
              return (
                <div
                  key={i}
                  className={`min-h-[88px] rounded-xl border p-2 text-left transition-all ${
                    valid
                      ? "border-[#362f48]/10 bg-white hover:-translate-y-0.5 hover:border-[#896bcf]/40 hover:shadow-md dark:border-white/10 dark:bg-white/5 dark:hover:border-[#c9a8ff]/40"
                      : "border-transparent bg-transparent"
                  }`}
                >
                  {valid && (
                    <>
                      <p className="huma-ink-soft text-xs font-semibold">{d}</p>
                      <div className="mt-1 space-y-1">
                        {evs.map((e, j) => (
                          <div
                            key={j}
                            className="truncate rounded-md px-1.5 py-1 text-[10px] font-medium text-[#362f48]"
                            style={{ background: e.color }}
                            title={`${e.label} — Team ${e.team}`}
                          >
                            {e.label}
                          </div>
                        ))}
                      </div>
                    </>
                  )}
                </div>
              );
            })}
          </div>

          {/* Event cards — premium Google Calendar style */}
          <div className="mt-8 grid gap-4 sm:grid-cols-2">
            {cards.map((e) => (
              <div
                key={e.title}
                className="group relative flex items-stretch gap-4 rounded-2xl border border-white/60 bg-white/70 p-4 shadow-[0_10px_40px_-15px_rgba(71,35,163,0.2)] backdrop-blur-xl transition-all hover:-translate-y-0.5 hover:shadow-[0_18px_50px_-15px_rgba(71,35,163,0.35)] dark:border-white/10 dark:bg-white/5"
              >
                {/* Big day number */}
                <div className="flex shrink-0 items-center">
                  <p className="huma-ink text-5xl font-black leading-none tracking-tight tabular-nums">
                    {String(e.day).padStart(2, "0")}
                  </p>
                </div>
                {/* Vertical pastel separator */}
                <span
                  className="my-1 w-[3px] shrink-0 rounded-full"
                  style={{ background: `linear-gradient(180deg, ${e.color}, ${e.color}80)` }}
                />
                {/* Right side */}
                <div className="flex min-w-0 flex-1 flex-col justify-between gap-3">
                  <div className="min-w-0">
                    <p className="huma-ink truncate text-sm font-bold">{e.title}</p>
                    <p className="huma-ink-soft text-xs">{e.team}</p>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <button className="inline-flex items-center gap-1 rounded-full border border-[#896bcf]/30 bg-[#E9D5FF]/50 px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#6e1b87] transition-all hover:bg-[#E9D5FF] dark:border-[#c9a8ff]/30 dark:bg-[#6e1b87]/30 dark:text-[#e9d5ff] dark:hover:bg-[#6e1b87]/50">
                      <Mail className="h-3 w-3" />
                      Enviar mail
                    </button>
                    <button className="inline-flex items-center gap-1 rounded-full border border-[#362f48]/15 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#362f48] transition-all hover:bg-[#dbf4d6]/50 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/20">
                      <Clock className="h-3 w-3" />
                      Programar
                    </button>
                    <button className="inline-flex items-center gap-1 rounded-full border border-[#362f48]/15 bg-white px-2.5 py-1 text-[10px] font-bold uppercase tracking-wider text-[#362f48] transition-all hover:bg-[#F6E7A1]/50 dark:border-white/15 dark:bg-white/10 dark:text-white dark:hover:bg-white/20">
                      <MoreHorizontal className="h-3 w-3" />
                      Acciones
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

/* ============== PREVIEW: AI SUMMARIES ============== */

function AISummaryPreview() {
  const insights = [
    "El 70% de las personas en la compañía entiende claramente los objetivos organizacionales.",
    "El equipo Comercial muestra menor percepción de acompañamiento por parte de sus líderes.",
    "Marketing presenta menor claridad sobre los objetivos del próximo Q.",
    "Finanzas obtuvo el porcentaje más positivo en satisfacción general dentro de las encuestas.",
  ];

  return (
    <section className="huma-section-a relative overflow-hidden py-24">
      <div className="mx-auto max-w-5xl px-6">
        <div className="mb-10 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.3em] text-[#896bcf] dark:text-[#c9a8ff]">Resúmenes inteligentes</p>
          <h3 className="huma-ink mt-3 text-3xl font-bold tracking-tight sm:text-4xl">
            Insights generados con IA, listos para accionar.
          </h3>
        </div>

        <div className="huma-glass-violet relative overflow-hidden rounded-[2rem] p-8 shadow-[0_40px_100px_-30px_rgba(71,35,163,0.35)] backdrop-blur-xl">
          <div className="pointer-events-none absolute -right-10 -top-10 h-48 w-48 rounded-full bg-[#896bcf]/25 blur-3xl" />
          <div className="pointer-events-none absolute -bottom-10 -left-10 h-48 w-48 rounded-full bg-[#9de5de]/30 blur-3xl" />

          <div className="flex items-center gap-3">
            <div className="grid h-10 w-10 place-items-center rounded-2xl bg-gradient-to-br from-[#6e1b87] to-[#896bcf] text-white shadow-md">
              <Sparkles className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs font-medium uppercase tracking-widest text-[#896bcf] dark:text-[#c9a8ff]">Generado por HUMA AI</p>
              <p className="huma-ink text-lg font-bold">Resumen — Encuesta Q1</p>
            </div>
          </div>

          <ul className="mt-6 space-y-3">
            {insights.map((i, idx) => (
              <li
                key={idx}
                className="huma-card group flex items-start gap-3 rounded-2xl p-4 transition-all hover:-translate-y-0.5 hover:shadow-md"
              >
                <span className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#dbf4d6] to-[#9de5de] text-xs font-bold text-[#1f3a1d]">
                  {idx + 1}
                </span>
                <p className="huma-ink text-sm leading-relaxed">{i}</p>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}

/* ============== PRICING ============== */

function Pricing() {
  const tiers = [
    {
      name: "START",
      price: "$120",
      suffix: "USD / mes",
      tag: "Hasta 30 empleados",
      cta: "ELEGIR START",
    },
    {
      name: "GROWTH",
      price: "$249",
      suffix: "USD / mes",
      tag: "Hasta 100 empleados",
      cta: "ELEGIR GROWTH",
    },
    {
      name: "SCALE",
      price: "$449",
      suffix: "USD / mes",
      tag: "Hasta 200 empleados",
      cta: "ELEGIR SCALE",
    },
  ];

  const features = [
    "Onboarding",
    "Analytics",
    "Calendarios",
    "Encuestas",
    "Resúmenes inteligentes",
  ];

  return (
    <section id="precios" className="relative overflow-hidden border-t border-border/40 bg-background py-28">
      <HeroDecor className="z-0 opacity-80" />
      <div className="relative z-10 mx-auto max-w-7xl px-6">
        <div className="mx-auto max-w-2xl text-center">
          <h2 className="text-6xl font-black uppercase tracking-tight text-[#6a0b6f] sm:text-7xl">
            Precios
          </h2>
          <p className="mt-5 text-lg text-muted-foreground">
            Elegí tu plan según la cantidad de empleados
          </p>
        </div>

        <div className="mt-16 grid gap-6 md:grid-cols-3">
          {tiers.map((t) => (
            <div
              key={t.name}
              className="group relative flex flex-col overflow-hidden rounded-[2rem] border border-white/60 p-8 shadow-[0_15px_50px_-20px_rgba(106,11,111,0.25)] transition-all duration-500 hover:-translate-y-2 hover:shadow-[0_30px_80px_-20px_rgba(106,11,111,0.4)]"
              style={{ background: "#f6d0cc", color: "#6a0b6f" }}
            >
              <p className="text-4xl font-black uppercase tracking-tight sm:text-5xl">{t.name}</p>
              <div className="mt-6 flex items-baseline gap-2">
                <p className="text-5xl font-black tracking-tight">{t.price}</p>
                <p className="text-sm font-medium opacity-80">{t.suffix}</p>
              </div>
              <p className="mt-3 text-sm font-semibold opacity-90">{t.tag}</p>

              <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                {features.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: "#6a0b6f" }} />
                    <span className="opacity-90">{f}</span>
                  </li>
                ))}
              </ul>

              <Link to="/register" className="mt-8 block">
                <button
                  className="w-full rounded-2xl px-5 py-4 text-sm font-black uppercase tracking-[0.15em] shadow-md transition-all duration-300 hover:-translate-y-0.5 hover:scale-[1.02] hover:shadow-lg"
                  style={{ background: "#fbfbca", color: "#6a0b6f" }}
                  onMouseEnter={(e) => (e.currentTarget.style.background = "#a7ecd9")}
                  onMouseLeave={(e) => (e.currentTarget.style.background = "#fbfbca")}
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
      <HeroDecor className="z-0 opacity-80" />
      <div className="pointer-events-none absolute inset-0 z-0">
        <div className="absolute left-[10%] top-10 h-80 w-80 rounded-full bg-[#896bcf]/30 blur-3xl" />
        <div className="absolute right-[5%] bottom-10 h-96 w-96 rounded-full bg-[#6e1b87]/20 blur-3xl" />
      </div>

      <div className="relative z-10 mx-auto grid max-w-6xl items-center gap-12 px-6 md:grid-cols-2">
        <div>
          <h2 className="text-4xl font-bold tracking-tight sm:text-5xl">
            Transformá tu{" "}
            <span className="bg-gradient-to-r from-[#6e1b87] to-[#896bcf] bg-clip-text text-transparent">
              onboarding
            </span>{" "}
            hoy
          </h2>
          <p className="mt-5 max-w-md text-lg text-muted-foreground">
            Descubrí cuánto tiempo y dinero puede ahorrar tu empresa con una
            experiencia de integración diseñada para PYMEs.
          </p>
          <div className="mt-8 flex items-center gap-3 text-sm text-muted-foreground">
            <Sparkles className="h-4 w-4 text-primary" />
            Movés el slider y los números se ajustan en vivo.
          </div>
        </div>

        <div
          className="relative rounded-[2.5rem] border border-white/30 p-8 shadow-[0_30px_80px_-20px_rgba(110,27,135,0.45)] backdrop-blur-2xl"
          style={{
            background:
              "linear-gradient(160deg, rgba(137,107,207,0.88) 0%, rgba(110,27,135,0.92) 100%)",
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
            />
            <div className="mt-2 flex justify-between text-xs text-white/60">
              <span>5</span>
              <span>200</span>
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

/* ============== FINAL CTA / CONTACTO ============== */

function FinalCTA() {
  return (
    <section
      id="contacto"
      className="relative overflow-hidden py-28"
      style={{
        background:
          "linear-gradient(135deg, #dbf4d6 0%, #9de5de 28%, #896bcf 65%, #6e1b87 100%)",
      }}
    >
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute left-[10%] top-10 h-72 w-72 rounded-full bg-white/20 blur-3xl" />
        <div className="absolute right-[10%] bottom-10 h-80 w-80 rounded-full bg-[#dbf4d6]/30 blur-3xl" />
      </div>

      <div className="relative mx-auto max-w-5xl px-6 text-center text-white">
        <h2 className="text-4xl font-black uppercase leading-tight tracking-tight sm:text-6xl">
          Lleva calma y claridad a tu equipo,
          <br />
          <span className="bg-gradient-to-r from-white via-[#dbf4d6] to-[#9de5de] bg-clip-text text-transparent">
            sumate vos también a HUMA
          </span>
        </h2>

        <p className="mt-10 text-lg font-medium uppercase tracking-[0.3em] text-white/90">
          Contactanos
        </p>

        <div className="mt-8 flex items-center justify-center gap-5">
          <SocialIcon href="mailto:hola@huma.io" label="Gmail" bg="#ffffff">
            <GmailIcon />
          </SocialIcon>
          <SocialIcon href="https://wa.me/" label="WhatsApp" bg="#ffffff">
            <WhatsappIcon />
          </SocialIcon>
          <SocialIcon href="https://instagram.com" label="Instagram" bg="#ffffff">
            <InstagramIcon />
          </SocialIcon>
        </div>
      </div>
    </section>
  );
}

function SocialIcon({
  href,
  label,
  children,
  bg,
}: {
  href: string;
  label: string;
  children: React.ReactNode;
  bg: string;
}) {
  return (
    <a
      href={href}
      aria-label={label}
      target="_blank"
      rel="noreferrer"
      className="grid h-20 w-20 place-items-center rounded-3xl border border-white/70 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.35)] ring-1 ring-white/40 transition-all duration-300 hover:-translate-y-1 hover:scale-110"

      style={{ background: bg }}
    >
      {children}
    </a>
  );
}

function GmailIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" aria-hidden>

      <path fill="#4285F4" d="M22 6.5v11a1.5 1.5 0 0 1-1.5 1.5H18V8.3l-6 4.5-6-4.5V19H3.5A1.5 1.5 0 0 1 2 17.5v-11A1.5 1.5 0 0 1 3.5 5H4l8 6 8-6h.5A1.5 1.5 0 0 1 22 6.5Z" />
      <path fill="#34A853" d="M18 19V8.3l4-3V17.5a1.5 1.5 0 0 1-1.5 1.5H18Z" />
      <path fill="#FBBC04" d="M6 19V8.3L2 5.3V17.5A1.5 1.5 0 0 0 3.5 19H6Z" />
      <path fill="#EA4335" d="M6 8.3 12 12.8 18 8.3V5L12 9.5 6 5v3.3Z" />
      <path fill="#C5221F" d="M2 5.3 6 8.3V5H3.5A1.5 1.5 0 0 0 2 6.5v-1.2Z" />
    </svg>
  );
}

function WhatsappIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" aria-hidden>

      <path
        fill="#25D366"
        d="M20.5 3.5A11 11 0 0 0 3.2 17l-1.2 4.5L6.7 20a11 11 0 0 0 13.8-16.5Zm-8.5 17a9 9 0 0 1-4.6-1.3l-.3-.2-2.7.8.8-2.6-.2-.3A9 9 0 1 1 12 20.5Zm5-6.7c-.3-.1-1.6-.8-1.9-.9-.3-.1-.4-.1-.6.1l-.8 1c-.2.2-.3.2-.6.1-1.6-.8-2.7-1.4-3.8-3.2-.3-.5.3-.4.8-1.4.1-.2 0-.3 0-.5l-.9-2c-.2-.5-.4-.4-.6-.5h-.5c-.2 0-.5.1-.8.4-.3.3-1 1-1 2.5s1.1 2.9 1.2 3.1c.2.2 2.2 3.4 5.3 4.6 2 .8 2.7.8 3.7.7.6-.1 1.7-.7 2-1.3.2-.7.2-1.2.2-1.3-.1-.1-.3-.2-.6-.3Z"
      />
    </svg>
  );
}

function InstagramIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" aria-hidden>

      <defs>
        <radialGradient id="igGrad" cx="30%" cy="110%" r="120%">
          <stop offset="0%" stopColor="#FED576" />
          <stop offset="30%" stopColor="#F47133" />
          <stop offset="60%" stopColor="#BC3081" />
          <stop offset="100%" stopColor="#4C63D2" />
        </radialGradient>
      </defs>
      <rect x="2" y="2" width="20" height="20" rx="6" fill="url(#igGrad)" />
      <circle cx="12" cy="12" r="4.2" fill="none" stroke="#fff" strokeWidth="1.8" />
      <circle cx="17.3" cy="6.7" r="1.2" fill="#fff" />
    </svg>
  );
}

function Footer() {
  return (
    <footer className="border-t border-border py-10">
      <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-4 px-6 text-sm text-muted-foreground md:flex-row">
        <div className="flex items-center gap-2">
          <div className="grid h-7 w-7 place-items-center rounded-lg bg-gradient-to-br from-[#6e1b87] to-[#896bcf] text-xs font-black text-white">
            H
          </div>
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
        <Features />
        <AnalyticsPreview />
        <CalendarPreview />
        <AISummaryPreview />
        <Pricing />
        <Calculator />
        <FinalCTA />
      </main>
      <Footer />
    </div>
  );
}

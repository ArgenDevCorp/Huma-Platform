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
          <a href="#modulos" onClick={handle("modulos")} className="transition-colors hover:text-foreground">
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
          <Button
            onClick={() => smoothScrollTo("contacto")}
            className="h-10 rounded-full bg-gradient-to-r from-[#6e1b87] to-[#896bcf] px-6 text-sm font-semibold text-white shadow-md shadow-[#896bcf]/30 hover:opacity-95"
          >
            Quiero ser parte
          </Button>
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
            Recursos Humanos, más simple. Más inteligente.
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

/* ============== MÓDULOS ============== */

function ModulesSection() {
  return (
    <section id="modulos" className="relative overflow-hidden border-t border-border/40 py-28">
      <HeroDecor className="z-0 opacity-90" />
      <div className="pointer-events-none absolute inset-0 z-0">
        <div className="absolute left-[5%] top-20 h-72 w-72 rounded-full bg-[#E9D5FF]/40 blur-3xl" />
        <div className="absolute right-[8%] top-1/3 h-80 w-80 rounded-full bg-[#dbf4d6]/40 blur-3xl" />
        <div className="absolute bottom-10 left-1/3 h-72 w-72 rounded-full bg-[#9de5de]/30 blur-3xl" />
      </div>

      <div className="relative z-10 mx-auto max-w-6xl px-6">
        <div className="mb-16 text-center">
          <h2 className="text-4xl font-black tracking-tight text-foreground sm:text-5xl">
            HUMA te acompaña en cada etapa.
          </h2>
          <p className="mx-auto mt-5 max-w-2xl text-lg text-muted-foreground">
            Gestioná cada etapa de la experiencia de tus colaboradores desde un solo lugar.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <ModuleCard key={m.name} m={m} />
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

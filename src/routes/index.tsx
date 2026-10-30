import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

import { CheckCircle2 } from "lucide-react";
import { HumaLogo } from "@/components/huma-logo";
import { HeroDecor } from "@/components/hero-decor";
import { MODULES, ModuleCard } from "@/components/landing/module-cards";
import { ContactSection, selectPlanAndScroll } from "@/components/landing/contact-section";
import { COUNTRIES, formatLocal, getExchangeRates, type FxRates } from "@/lib/fx";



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
      <div className="mx-auto flex h-24 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center">
          {/* En celulares el logo grande y los dos botones no entran en una sola fila */}
          <span className="sm:hidden"><HumaLogo size="sm" /></span>
          <span className="hidden sm:inline-flex"><HumaLogo size="lg" /></span>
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
        <div className="flex items-center gap-1.5 sm:gap-3">
          <Link to="/login">
            <Button variant="ghost" className="h-10 px-2 text-xs font-semibold uppercase tracking-wide sm:px-4 sm:text-sm">
              Soy Humate
            </Button>
          </Link>
          <Button
            onClick={() => smoothScrollTo("contacto")}
            className="h-10 rounded-full bg-gradient-to-r from-[#6e1b87] to-[#896bcf] px-3 text-xs font-semibold sm:px-6 sm:text-sm text-white shadow-md shadow-[#896bcf]/30 hover:opacity-95"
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

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <ModuleCard key={m.name} m={m} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============== PRICING ============== */

const TIERS = [
  {
    name: "START",
    usd: 120,
    cta: "ELEGIR START",
    limits: ["Hasta 30 empleados", "Hasta 1 administrador", "Hasta 5 personas con permisos"],
  },
  {
    name: "GROWTH",
    usd: 249,
    cta: "ELEGIR GROWTH",
    limits: ["Hasta 100 empleados", "Hasta 3 administradores", "Hasta 10 personas con permisos"],
  },
  {
    name: "SCALE",
    usd: 449,
    cta: "ELEGIR SCALE",
    limits: ["Hasta 200 empleados", "Hasta 5 administradores", "Hasta 20 personas con permisos"],
  },
];

function Pricing() {
  const features = [
    "Onboarding",
    "Nómina",
    "Legajos",
    "Documentos",
    "Offboarding",
    "Calendarios",
    "Analytics",
    "Encuestas + Resúmenes inteligentes",
    "Plantillas",
  ];

  const [rates, setRates] = useState<FxRates | null>(null);
  const [countryCode, setCountryCode] = useState<string>("");

  useEffect(() => {
    let alive = true;
    getExchangeRates().then((r) => alive && setRates(r));
    return () => {
      alive = false;
    };
  }, []);

  const country = useMemo(
    () => COUNTRIES.find((c) => c.code === countryCode) ?? null,
    [countryCode],
  );

  const rate = country && rates ? rates.rates[country.currency] : null;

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

        {/* Conversor de moneda */}
        <div className="mx-auto mt-10 flex max-w-xl flex-col items-center gap-3 rounded-3xl border border-border/60 bg-card/70 p-5 backdrop-blur-sm">
          <p className="text-sm font-black uppercase tracking-[0.15em] text-muted-foreground">
            🌎 Elegí tu moneda
          </p>
          <Select value={countryCode} onValueChange={setCountryCode}>
            <SelectTrigger className="w-full max-w-xs rounded-full">
              <SelectValue placeholder="Seleccioná tu país" />
            </SelectTrigger>
            <SelectContent>
              {COUNTRIES.map((c) => (
                <SelectItem key={c.code} value={c.code}>
                  {c.flag} {c.name} ({c.currency})
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {country && rate ? (
            <p className="text-sm font-semibold text-foreground">
              1 USD ={" "}
              {rate.toLocaleString("es-AR", { maximumFractionDigits: 2 })} {country.currency}
              <span className="ml-2 text-xs font-normal text-muted-foreground">
                ({rates?.source})
              </span>
            </p>
          ) : null}
        </div>

        <div className="mt-12 grid gap-6 md:grid-cols-3">
          {TIERS.map((t) => (
            <div
              key={t.name}
              className="group relative flex flex-col overflow-hidden rounded-[2rem] border border-white/60 p-8 shadow-[0_15px_50px_-20px_rgba(106,11,111,0.25)] transition-all duration-500 hover:-translate-y-2 hover:shadow-[0_30px_80px_-20px_rgba(106,11,111,0.4)]"
              style={{ background: "#f6d0cc", color: "#6a0b6f" }}
            >
              <p className="text-4xl font-black uppercase tracking-tight sm:text-5xl">{t.name}</p>
              <div className="mt-6 flex items-baseline gap-2">
                <p className="text-5xl font-black tracking-tight">${t.usd}</p>
                <p className="text-sm font-medium opacity-80">USD / mes</p>
              </div>
              {country && rates ? (
                <p className="mt-2 text-sm font-semibold opacity-75">
                  ≈ {formatLocal(t.usd, country, rates)} / mes
                </p>
              ) : null}

              <ul className="mt-5 space-y-1.5 text-sm font-semibold opacity-90">
                {t.limits.map((l) => (
                  <li key={l}>· {l}</li>
                ))}
              </ul>

              <ul className="mt-6 flex-1 space-y-2.5 text-sm">
                {features.map((f) => (
                  <li key={f} className="flex items-center gap-2">
                    <CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: "#6a0b6f" }} />
                    <span className="opacity-90">{f}</span>
                  </li>
                ))}
              </ul>

              <button
                onClick={() => selectPlanAndScroll(t.name)}
                className="mt-8 w-full rounded-2xl px-5 py-4 text-sm font-black uppercase tracking-[0.15em] shadow-md transition-all duration-300 hover:-translate-y-0.5 hover:scale-[1.02] hover:shadow-lg"
                style={{ background: "#fbfbca", color: "#6a0b6f" }}
                onMouseEnter={(e) => (e.currentTarget.style.background = "#a7ecd9")}
                onMouseLeave={(e) => (e.currentTarget.style.background = "#fbfbca")}
              >
                {t.cta}
              </button>
            </div>
          ))}
        </div>

        <p className="mx-auto mt-8 max-w-2xl text-center text-xs text-muted-foreground">
          El valor en moneda local es aproximado y puede variar según el tipo de cambio vigente.
        </p>
      </div>
    </section>
  );
}

/* ============== CONTACTANOS (FINAL) ============== */

function FinalCTA() {
  return (
    <section
      id="contactanos"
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
          <SocialIcon href="https://mail.google.com/mail/?view=cm&fs=1&to=opsbyhuma@gmail.com" label="Gmail" bg="#ffffff">
            <GmailIcon />
          </SocialIcon>
          <SocialIcon label="WhatsApp" bg="#ffffff">
            <WhatsappIcon />
          </SocialIcon>
          <SocialIcon label="Instagram" bg="#ffffff">
            <InstagramIcon />
          </SocialIcon>
          <SocialIcon label="LinkedIn" bg="#ffffff">
            <LinkedinIcon />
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
  href?: string;
  label: string;
  children: React.ReactNode;
  bg: string;
}) {
  const cls =
    "grid h-20 w-20 place-items-center rounded-3xl border border-white/70 shadow-[0_20px_50px_-10px_rgba(0,0,0,0.35)] ring-1 ring-white/40 transition-all duration-300 hover:-translate-y-1 hover:scale-110";
  if (!href) {
    // Canal preparado: se activa al cargar la URL o el número real.
    return (
      <span aria-label={`${label} (próximamente)`} title={`${label} — próximamente`} className={`${cls} opacity-60`} style={{ background: bg }}>
        {children}
      </span>
    );
  }
  return (
    <a href={href} aria-label={label} target="_blank" rel="noreferrer" className={cls} style={{ background: bg }}>
      {children}
    </a>
  );
}

function LinkedinIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-11 w-11" aria-hidden>
      <rect x="2" y="2" width="20" height="20" rx="4" fill="#0A66C2" />
      <path
        fill="#fff"
        d="M7.2 9.6h2.2v8H7.2v-8Zm1.1-3.4a1.3 1.3 0 1 1 0 2.6 1.3 1.3 0 0 1 0-2.6Zm3.1 3.4h2.1v1.1h.03c.3-.55 1.05-1.15 2.17-1.15 2.3 0 2.73 1.5 2.73 3.45v4.6h-2.2v-4.08c0-.97-.02-2.22-1.36-2.22-1.36 0-1.57 1.05-1.57 2.15v4.15h-2.2v-8Z"
      />
    </svg>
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
        <ModulesSection />
        <Pricing />
        <ContactSection />
        <FinalCTA />
      </main>
      <Footer />
    </div>
  );
}

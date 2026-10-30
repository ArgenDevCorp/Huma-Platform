import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";

import { CheckCircle2 } from "lucide-react";
import { HumaLogo } from "@/components/huma-logo";
import { BrandPatternRow, HandCircle, HandPlus, HandUnderline, Sparkle } from "@/components/brand";
import { cn } from "@/lib/utils";
import { MODULES, ModuleCard } from "@/components/landing/module-cards";
import { ContactSection, selectPlanAndScroll } from "@/components/landing/contact-section";
import { COUNTRIES, formatLocal, getExchangeRates, type FxRates } from "@/lib/fx";
import { PLANS, planLimits } from "@/lib/plans";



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

/** Alto visible debajo del menú fijo: cada sección entra en una pantalla en escritorio. */
export const SCREEN = "scroll-mt-[84px] lg:flex lg:min-h-[calc(100svh-84px)] lg:flex-col lg:justify-center";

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
    <header className="sticky top-0 z-40 border-b border-ciruela/10 bg-crema/85 backdrop-blur-md dark:border-crema/10 dark:bg-[#24102D]/85">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center" aria-label="huma, inicio">
          {/* En celulares el logo grande y los dos botones no entran en una sola fila */}
          <span className="sm:hidden"><HumaLogo size="sm" /></span>
          <span className="hidden sm:inline-flex"><HumaLogo size="md" /></span>
        </Link>
        <nav className="hidden items-center gap-10 text-base font-medium md:flex">
          <a href="#modulos" onClick={handle("modulos")} className="transition-opacity hover:opacity-70">Producto</a>
          <a href="#precios" onClick={handle("precios")} className="transition-opacity hover:opacity-70">Precios</a>
          <a href="#contacto" onClick={handle("contacto")} className="transition-opacity hover:opacity-70">Contacto</a>
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-3">
          <Link to="/login">
            <Button variant="ghost" className="h-10 px-2 text-xs font-semibold sm:px-4 sm:text-sm">
              Soy Humate
            </Button>
          </Link>
          <Button
            onClick={() => smoothScrollTo("contacto")}
            className="h-10 rounded-full px-3 text-xs font-semibold sm:px-6 sm:text-sm"
          >
            Quiero ser parte
          </Button>
        </div>
      </div>

      {/* Barra de progreso de lectura */}
      <div className="h-[3px] w-full">
        <div className="h-full bg-rosa transition-[width] duration-150 ease-out" style={{ width: `${progress * 100}%` }} />
      </div>
    </header>
  );
}

/* ============== HERO ============== */

// Valores de marca sueltos sobre el lima, como etiquetas pegadas (brief, pág. 7).
// Sobre lima no se usa lima: esas etiquetas van en ciruela con texto lima.
// Una etiqueta por "renglón", alternando izquierda y derecha para que queden dispersas en vertical.
const VALUES = [
  { label: "Cercanía", cls: "bg-rosa text-ciruela -rotate-6", pos: "left-[4%] top-[0%]" },
  { label: "Inteligencia", cls: "bg-ciruela text-lima rotate-6", pos: "left-[50%] top-[15%]" },
  { label: "Orden", cls: "bg-rosa text-ciruela rotate-3", pos: "left-[18%] top-[31%]" },
  { label: "Comprensión", cls: "bg-celeste text-ciruela -rotate-3", pos: "left-[46%] top-[47%]" },
  { label: "Innovador", cls: "bg-lila text-ciruela rotate-6", pos: "left-[2%] top-[63%]" },
  { label: "Guía", cls: "bg-ciruela text-lima -rotate-2", pos: "left-[40%] top-[80%]" },
];

function HeroValues() {
  return (
    <div className="relative mx-auto w-full max-w-md lg:max-w-none">
      <div aria-hidden className="relative mb-6 h-72 sm:h-80">
        {VALUES.map((v) => (
          <span
            key={v.label}
            className={cn(
              // Al pasar el mouse la etiqueta sube y se endereza levemente.
              "absolute cursor-default whitespace-nowrap px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] shadow-sm transition-[translate,rotate,scale,box-shadow] duration-300 ease-out hover:-translate-y-1.5 hover:rotate-0 hover:scale-105 hover:shadow-md motion-reduce:transition-none sm:px-4 sm:py-2 sm:text-sm",
              v.cls,
              v.pos,
            )}
          >
            {v.label}
          </span>
        ))}
      </div>
      <div className="rounded-3xl bg-lila p-6 text-ciruela sm:ml-auto sm:max-w-sm">
        <p className="text-lg font-medium leading-snug">Orden, claridad y cercanía para hacer crecer a tu equipo.</p>
        <svg viewBox="0 0 200 40" className="mt-4 w-full text-lima" aria-hidden>
          <path d="M4 26C40 2 70 40 104 22C138 4 160 30 196 16" fill="none" stroke="currentColor" strokeWidth="10" strokeLinecap="round" />
        </svg>
      </div>
    </div>
  );
}

function Hero() {
  return (
    <section className={cn("relative overflow-hidden bg-lima text-ciruela", SCREEN)}>
      <div className="mx-auto grid w-full max-w-7xl items-center gap-10 px-6 py-14 sm:py-16 lg:grid-cols-[1.1fr_1fr] lg:py-8">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.28em]">Plataforma de RR.HH.</p>
          <h1 className="mt-5 text-5xl leading-[1.02] sm:text-7xl lg:text-6xl xl:text-7xl">
            <span className="sr-only">Recursos Humanos, más simple, más inteligente.</span>
            <span aria-hidden>
              Recursos Humanos,
              <span className="mt-2 flex items-center gap-2 sm:mt-3 sm:gap-3">
                <HandPlus className="h-9 w-9 shrink-0 -rotate-6 text-rosa sm:h-14 sm:w-14" />
                <span className="relative inline-block">
                  simple
                  <HandUnderline className="absolute -bottom-3 left-0 h-4 w-full text-rosa sm:-bottom-4 sm:h-5" />
                </span>
              </span>
              <span className="mt-3 flex items-center gap-2 sm:mt-4 sm:gap-3">
                <HandPlus className="h-9 w-9 shrink-0 rotate-[8deg] text-rosa sm:h-14 sm:w-14" />
                inteligente
              </span>
            </span>
          </h1>
          <p className="mt-7 max-w-xl text-lg leading-relaxed">
            <span className="font-display text-[1.15em] font-extrabold lowercase tracking-[-0.045em]">huma</span>{" "}
            ordena y simplifica la gestión de personas en pymes y startups. Tecnología, datos y una
            mirada humana para acompañar a tu equipo en cada etapa, todo en un solo lugar.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-3">
            <Button size="lg" className="h-12 rounded-full px-7 text-base" onClick={() => smoothScrollTo("contacto")}>
              Contactarme con HUMA
            </Button>
            <Button
              size="lg"
              variant="outline"
              className="h-12 rounded-full border-2 border-ciruela bg-transparent px-7 text-base text-ciruela hover:bg-ciruela hover:text-crema"
              onClick={() => smoothScrollTo("modulos")}
            >
              Conocé más
            </Button>
          </div>
        </div>
        <HeroValues />
      </div>
    </section>
  );
}

/* ============== MÓDULOS ============== */

function ModulesSection() {
  return (
    <section id="modulos" className={cn("relative overflow-hidden bg-background py-20", SCREEN, "lg:py-6")}>
      <div className="relative z-10 mx-auto w-full max-w-6xl px-6">
        <div className="mb-6 text-center">
          <h2 className="relative mx-auto inline-block text-4xl sm:text-5xl lg:text-4xl xl:text-5xl">
            HUMA te acompaña en cada etapa.
            <Sparkle className="absolute -right-9 -top-6 h-9 w-9 sm:-right-12 sm:h-11 sm:w-11" />
          </h2>
          <p className="mx-auto mt-2 max-w-2xl text-base text-muted-foreground sm:text-lg">
            Gestioná cada etapa de la experiencia de tus colaboradores desde un solo lugar.
          </p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map((m) => (
            <ModuleCard key={m.name} m={m} />
          ))}
        </div>
      </div>
    </section>
  );
}

/* ============== PRICING ============== */

// Mismos planes que Administración (src/lib/plans.ts).
const TIERS = PLANS.map((p) => ({
  name: p.name.toUpperCase(),
  usd: p.usd,
  cta: `ELEGIR ${p.name.toUpperCase()}`,
  limits: planLimits(p),
}));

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
    <section id="precios" className={cn("relative overflow-hidden bg-white py-20 dark:bg-[#2D1338]", SCREEN, "lg:py-8")}>
      <div className="relative z-10 mx-auto w-full max-w-6xl px-6">
        <div className="flex flex-wrap items-end justify-between gap-6">
          <div>
            <h2 className="relative inline-block text-5xl sm:text-6xl">
              Precios
              <HandCircle className="absolute -inset-x-6 -inset-y-3 h-[calc(100%+1.5rem)] w-[calc(100%+3rem)] text-rosa" />
            </h2>
            <p className="mt-4 text-lg text-muted-foreground">
              Elegí tu plan según la cantidad de empleados
            </p>
          </div>

        {/* Conversor de moneda */}
        <div className="flex flex-col items-start gap-2 sm:items-end">
          <p className="text-xs font-black uppercase tracking-[0.15em] text-muted-foreground">
            🌎 Elegí tu moneda
          </p>
          <Select value={countryCode} onValueChange={setCountryCode}>
            <SelectTrigger className="w-64 rounded-full">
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
        </div>

        <div className="mt-8 grid gap-5 md:grid-cols-3">
          {TIERS.map((t, i) => (
            <div
              key={t.name}
              className={cn(
                "group relative flex flex-col overflow-hidden rounded-[2rem] p-6 text-ciruela transition-transform duration-300 hover:-translate-y-1.5 lg:p-7",
                ["bg-lila", "bg-lima ring-4 ring-ciruela", "bg-celeste"][i],
              )}
            >
              {i === 1 && (
                <span className="mb-3 self-start rounded-full bg-ciruela px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-lima">
                  Más elegido
                </span>
              )}
              <p className="font-display text-4xl font-extrabold tracking-tight">{t.name.charAt(0) + t.name.slice(1).toLowerCase()}</p>
              <div className="mt-3 flex items-baseline gap-2">
                <p className="text-5xl font-black tracking-tight">${t.usd}</p>
                <p className="text-sm font-medium opacity-80">USD / mes</p>
              </div>
              {country && rates ? (
                <p className="mt-2 text-sm font-semibold opacity-75">
                  ≈ {formatLocal(t.usd, country, rates)} / mes
                </p>
              ) : null}

              <ul className="mt-4 flex-1 space-y-2 text-sm font-semibold">
                {t.limits.map((l) => (
                  <li key={l} className="flex items-center gap-2"><CheckCircle2 className="h-4 w-4 shrink-0" style={{ color: "#3A1747" }} />{l}</li>
                ))}
              </ul>

              <button
                onClick={() => selectPlanAndScroll(t.name)}
                className="mt-6 w-full rounded-full bg-ciruela px-5 py-4 text-sm font-semibold uppercase tracking-[0.14em] text-crema transition-opacity hover:opacity-90"
              >
                {t.cta}
              </button>
            </div>
          ))}
        </div>

        {/* Todos los planes incluyen todos los módulos: se muestran una sola vez. */}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-2">
          <span className="mr-1 text-xs font-black uppercase tracking-[0.15em] text-muted-foreground">Todos los planes incluyen</span>
          {features.map((f) => (
            <span key={f} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-card px-3 py-1 text-xs font-medium">
              <CheckCircle2 className="h-3.5 w-3.5" style={{ color: "#3A1747" }} />{f}
            </span>
          ))}
        </div>
        <p className="mx-auto mt-4 max-w-2xl text-center text-xs text-muted-foreground">
          El valor en moneda local es aproximado y puede variar según el tipo de cambio vigente.
        </p>
      </div>
    </section>
  );
}

/* ============== CONTACTANOS (FINAL) ============== */

function FinalCTA() {
  return (
    <section id="contactanos" className={cn("relative overflow-hidden bg-ciruela py-24 sm:py-28", "scroll-mt-[84px]")}>
      <div className="relative mx-auto max-w-5xl px-6 text-center text-crema">
        {/* El patrón va sobre rosa, como en el brief (pág. 6) */}
        <div className="mb-12 inline-flex rounded-full bg-rosa px-5 py-2.5">
          <BrandPatternRow count={7} className="flex-nowrap justify-center" />
        </div>
        <h2 className="text-4xl leading-tight sm:text-6xl">
          Llevá calma y claridad a tu equipo,
          <br />
          <span className="text-lima">sumate vos también a HUMA.</span>
        </h2>

        <p className="mt-10 text-sm font-semibold uppercase tracking-[0.3em] text-crema/80">
          Contactanos
        </p>

        <div className="mt-8 flex items-center justify-center gap-5">
          <SocialIcon href="https://mail.google.com/mail/?view=cm&fs=1&to=opsbyhuma@gmail.com" label="Gmail" bg="#F7F5EE">
            <GmailIcon />
          </SocialIcon>
          <SocialIcon label="WhatsApp" bg="#F7F5EE">
            <WhatsappIcon />
          </SocialIcon>
          <SocialIcon label="Instagram" bg="#F7F5EE">
            <InstagramIcon />
          </SocialIcon>
          <SocialIcon label="LinkedIn" bg="#F7F5EE">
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
    "grid h-16 w-16 place-items-center rounded-3xl transition-transform duration-300 hover:-translate-y-1 sm:h-20 sm:w-20";
  // Canal sin link todavía: no se muestra. Aparece solo al cargarle la URL o el número real.
  if (!href) return null;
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
        <div className="flex flex-col items-center gap-3 sm:flex-row">
          <HumaLogo size="sm" />
          <p>© 2026 HUMA Labs. Recursos más simples, inteligentes y humanos.</p>
        </div>
        <div className="flex gap-6">
          <Link to="/privacidad" className="hover:text-foreground">Privacidad</Link>
          <Link to="/terminos" className="hover:text-foreground">Términos</Link>
          <Link to="/seguridad" className="hover:text-foreground">Seguridad</Link>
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

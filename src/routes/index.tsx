import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { HumaLogo } from "@/components/huma-logo";
import { BrandPointer, HandCircle, HandUnderline } from "@/components/brand";
import { cn } from "@/lib/utils";
import { MODULES, ModuleCard } from "@/components/landing/module-cards";
import { ContactSection } from "@/components/landing/contact-section";
import { PricingSection } from "@/components/landing/pricing-section";



export const Route = createFileRoute("/")({
  component: Landing,
  head: () => ({
    meta: [
      { title: "HUMA — Recursos Humanos, más simple. Más inteligente." },
      {
        name: "description",
        content:
          "HUMA conecta onboarding, tu base de colaboradores, legajos, documentos, encuestas y analytics de RRHH en un solo lugar.",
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
    <header className="sticky top-0 z-40 border-b border-ciruela/15 bg-white/90 backdrop-blur-md dark:border-crema/10 dark:bg-[#24102D]/90">
      <div className="mx-auto flex h-20 max-w-7xl items-center justify-between gap-2 px-4 sm:px-6">
        <Link to="/" className="flex shrink-0 items-center" aria-label="huma, inicio">
          {/* En celulares el logo grande y los dos botones no entran en una sola fila */}
          <span className="sm:hidden"><HumaLogo size="sm" /></span>
          <span className="hidden sm:inline-flex"><HumaLogo size="md" /></span>
        </Link>
        <nav className="hidden items-center gap-10 text-base font-medium md:flex">
          <a href="#modulos" onClick={handle("modulos")} className="font-display transition-opacity hover:opacity-70">Producto</a>
          <a href="#precios" onClick={handle("precios")} className="font-display transition-opacity hover:opacity-70">Precios</a>
          <a href="#contacto" onClick={handle("contacto")} className="font-display transition-opacity hover:opacity-70">Contacto</a>
        </nav>
        <div className="flex items-center gap-1.5 sm:gap-3">
          <Link to="/login">
            <Button variant="ghost" className="h-10 px-2 text-xs font-semibold sm:px-4 sm:text-sm">
              Soy Humate
            </Button>
          </Link>
          <Button
            onClick={() => smoothScrollTo("contacto")}
            className="h-10 rounded-none px-3 text-xs font-semibold sm:px-6 sm:text-sm"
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

function Hero() {
  return (
    <section className={cn("huma-hero-gradient relative overflow-hidden text-ciruela", SCREEN)}>
      <div className="mx-auto w-full max-w-6xl px-6 py-20 sm:py-24 lg:py-10">
        <div className="max-w-3xl">
          <h1 className="text-[2.6rem] leading-[1.08] sm:text-6xl lg:text-[4.2rem]">
            El{" "}
            <span className="relative inline-block">
              software ideal
              <HandUnderline className="absolute -bottom-2 left-[2%] h-3 w-[96%] text-rosa sm:-bottom-3 sm:h-4" width={3} />
            </span>{" "}
            para gestionar a tus equipos de{" "}
            <span className="relative inline-block">
              <BrandPointer className="absolute -left-9 top-[0.18em] h-6 w-6 sm:-left-11 sm:h-8 sm:w-8" />
              forma
            </span>{" "}
            <span className="relative inline-block whitespace-nowrap">
              simple y humana.
              <HandCircle className="absolute -inset-x-[6%] -inset-y-[28%] h-[156%] w-[112%] text-rosa" width={3} />
            </span>
          </h1>
          <p className="mt-8 max-w-xl text-lg leading-relaxed text-ciruela/85">
            Centralizá tus procesos de RR.HH., transformá datos en claridad y liberá tiempo para acompañar a las personas de tu empresa.
          </p>
          <div className="mt-9 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => smoothScrollTo("contacto")}
              className="border border-ciruela bg-rosa px-6 py-3 text-sm font-medium text-ciruela transition-colors hover:bg-[#ffb3d4]"
            >
              Quiero asesoramiento
            </button>
            <button
              type="button"
              onClick={() => smoothScrollTo("modulos")}
              className="border border-ciruela bg-ciruela px-6 py-3 text-sm font-medium text-white transition-opacity hover:opacity-90"
            >
              Ver soluciones
            </button>
          </div>
        </div>
      </div>
      {/* "Conocé más" en lima, abajo a la derecha, como en la propuesta */}
      <button
        type="button"
        onClick={() => smoothScrollTo("modulos")}
        className="absolute bottom-8 right-6 border border-ciruela bg-lima px-6 py-3 text-sm font-medium text-ciruela transition-transform hover:-translate-y-0.5 sm:right-10"
      >
        Conocé más
      </button>
    </section>
  );
}

/* ============== MÓDULOS ============== */

function ModulesSection() {
  return (
    <section id="modulos" className={cn("relative overflow-hidden bg-background py-20", SCREEN, "lg:py-6")}>
      <div className="relative z-10 mx-auto w-full max-w-6xl px-6">
        <div className="mb-6 text-center">
          <h2 className="mx-auto text-4xl sm:text-5xl lg:text-4xl xl:text-5xl">
            HUMA te acompaña en{" "}
            <span className="relative inline-block">
              cada etapa.
              <HandUnderline className="absolute -bottom-2 left-0 h-3 w-full text-rosa" width={3} />
            </span>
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

/* ============== CONTACTANOS (FINAL) ============== */

// Atributos de la marca como etiquetas rectas apenas giradas (manual, pág. 31).
const VALUE_TAGS = [
  { label: "Cercanía", cls: "bg-rosa text-ciruela -rotate-6" },
  { label: "Inteligencia", cls: "bg-lima text-ciruela rotate-3" },
  { label: "Orden", cls: "bg-ciruela text-white ring-1 ring-white/40 -rotate-2" },
  { label: "Comprensión", cls: "bg-celeste text-ciruela rotate-2" },
  { label: "Guía", cls: "bg-lima text-ciruela -rotate-3" },
  { label: "Innovador", cls: "bg-white text-rosa rotate-6" },
  { label: "Humano", cls: "bg-rosa text-ciruela -rotate-1" },
];

function FinalCTA() {
  return (
    <section id="contactanos" className={cn("relative overflow-hidden bg-ciruela py-24 sm:py-28", "scroll-mt-[84px]")}>
      <div className="relative mx-auto max-w-5xl px-6 text-center text-crema">
        <div aria-hidden className="mx-auto mb-12 flex max-w-xl flex-wrap justify-center gap-2">
          {VALUE_TAGS.map((v) => (
            <span key={v.label} className={cn("px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.14em] transition-transform duration-300 hover:-translate-y-1 hover:rotate-0", v.cls)}>{v.label}</span>
          ))}
        </div>
        <h2 className="text-4xl leading-tight sm:text-6xl">
          Llevá calma y claridad a tu equipo,
          <br />
          <span className="text-lima">
            sumate vos también a{" "}
            <span className="relative inline-block">
              HUMA.
              <HandCircle className="absolute -inset-x-[14%] -inset-y-[24%] h-[148%] w-[128%] text-rosa" width={2.5} />
            </span>
          </span>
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
    "grid h-16 w-16 place-items-center rounded-md transition-transform duration-300 hover:-translate-y-1 sm:h-20 sm:w-20";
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
        <PricingSection />
        <ContactSection />
        <FinalCTA />
      </main>
      <Footer />
    </div>
  );
}
